#!/usr/bin/env python3
r"""体检一份（或多份）试卷 JSON：结构、判分空位、图形、知识点编码。

    python3 validate_paper.py <paper.json|dir|glob> [...]

检查项：
- 题号连续、每小问有 marks 与 officialAnswer；
- `text` 里的 `___` 数 == `answerSpec.blanks`/`kind` 数，kind 取值合法，
  regex 能编译且没有误写成 LaTeX（`\d` 在 JS 正则里是数字类，会永远匹配不上）；
- `figure`/`answerFigure` 是单行内联 SVG 且不过大（超过 200 KB 通常是
  tiling pattern，应改用 figureSpec）；
- `syllabusCodes` 都存在于知识库编码表里（从 `server/utils/igcse0580.ts` 读取）。
"""
import glob
import json
import os
import re
import sys

KINDS = {'regex', 'formula', 'set', 'exact', 'numeric', 'keywords', 'ai'}
STRUCTURED_KEYS = {
    'timeline',
    'select', 'choice', 'multipleChoice', 'matching', 'transform', 'drawing',
    'slots', 'computing', 'codeTask', 'binarySum',
    'transmission', 'sketch', 'chemistry', 'construction', 'diagram', 'editor',
    'response', 'rubric',
    # legacy spelling (pre-drawing) kept so old backups still validate
    'grid', 'venn', 'hotspot', 'numberline', 'dial',
}
TOPICS = {'Number', 'Algebra', 'Graphs', 'Geometry', 'Mensuration', 'Trigonometry',
          'Vectors and Transformations', 'Statistics', 'Probability', 'Functions'}
TOPICS |= {'Coordinate Geometry', 'Coordinate geometry', 'Transformations and vectors',
           'Ratio, Proportion and Rates of Change'}
LATEX_IN_REGEX = re.compile(r'\\(?:d?frac|sqrt|times|div|begin|mathrm|circ|pi)')
FIGURE_LIMIT = 200 * 1024


# LaTeX commands that only make sense inside a maths span; if one shows up
# outside `$...$` / `$$...$$` / `\(...\)` / `\[...\]` it leaks to the page as
# raw source. 0580_m24_32 Q2(a)(iii) wrote `\\$63 \\qquad \\$84.50 ...` and
# rendered a literal `\qquad`.
LATEX_OUTSIDE = re.compile(
    r'\\(?:qquad|quad|frac|dfrac|tfrac|sqrt|times|div|cdot|begin|end|'
    r'mathrm|mathbb|text|boxed|underline|overline|left|right|circ|degree|'
    r'pi|theta|alpha|beta|gamma|lambda|mu|sigma|omega|leq?|geq?|neq|approx|'
    r'sim|propto|infty|sum|prod|int|lim|to|rightarrow|leftarrow|Rightarrow|'
    r'binom|choose|overline|vec|hat|dot|ldots|cdots|vdots|ddots|'
    r'overline|stackrel|overset|underset|rule|hspace|vspace|phantom|'
    r'operatorname|textstyle|displaystyle|scriptstyle|'
    r'qquad|quad)(?![A-Za-z])'
)

def strip_math(text: str) -> str:
    """Remove every maths span so only literal prose is left."""
    out = re.sub(r'\$\$.*?\$\$', ' ', text, flags=re.S)
    out = re.sub(r'\\\[.*?\\\]', ' ', out, flags=re.S)
    out = re.sub(r'\\\(.*?\\\)', ' ', out, flags=re.S)
    # inline $...$ (not the currency-escaped \$)
    out = re.sub(r'(?<!\\)\$(?!\$).*?(?<!\\)\$', ' ', out, flags=re.S)
    return out

def latex_outside_math(text: str):
    return LATEX_OUTSIDE.findall(strip_math(text))

CONTENT_SVG_RE = re.compile(r'<svg\b.*?</svg>', re.S)
CONTENT_IMG_RE = re.compile(r'<img\b[^>]*>|!\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)')
HAND_AUTHORED = ('<text', 'aria-label=', 'font-size=')


def _check_content_images(tag, label, text, problems):
    """content 图文混排（2026-12-30）：part.text / question.stem 里的展示图。
    检查每个 <svg> 有 viewBox、非手绘（<text>/aria-label/font-size）、尺寸不过大；
    每个 <img>/![alt](url) 的 /igclass-assets/ 文件存在。"""
    if not isinstance(text, str) or not text:
        return 0
    n = 0
    for m in CONTENT_SVG_RE.finditer(text):
        svg = m.group(0)
        n += 1
        if 'viewBox' not in svg[:400]:
            problems.append(f'{tag} {label} content <svg> missing viewBox')
        if any(tok in svg for tok in HAND_AUTHORED):
            problems.append(f'{tag} {label} content <svg> looks hand-authored (text/aria-label/font-size)')
        if len(svg.encode('utf-8')) > FIGURE_LIMIT:
            problems.append(f'{tag} {label} content <svg> {len(svg) // 1024} KB (>200KB, use external <img>)')
        if '<image' in svg and 'data:image' in svg:
            problems.append(f'{tag} {label} content <svg> has inline base64 image (use external .svg)')
    for mm in CONTENT_IMG_RE.finditer(text or ''):
        src = (mm.group(1) or '')
        if not src and '<img' in mm.group(0):
            ms = re.search(r'src="([^"]+)"', mm.group(0))
            src = ms.group(1) if ms else ''
        if src and src.startswith('/igclass-assets/'):
            n += 1
            if not os.path.isfile(asset_path(src)):
                problems.append(f'{tag} {label} content image missing asset: {src}')
        elif '<img' in mm.group(0) or mm.group(0).startswith('!['):
            n += 1
    return n


def figure_srcs(html: str):
    return re.findall(r'src="(/igclass-assets/papers/[^"]+)"', html or '')

def asset_path(svc: str):
    """Map /igclass-assets/... to the file under modules/igclass/public/."""
    tail = svc.replace('/igclass-assets/', '', 1).lstrip('/')
    return os.path.join(find_module_dir(), 'public', tail)


def find_module_dir():
    """从当前目录向上寻找 doc-igclass 的 modules/igclass；也可用 IGCLASS_MODULE_DIR 指定。"""
    env = os.environ.get('IGCLASS_MODULE_DIR')
    if env:
        return env
    cur = os.path.abspath(os.getcwd())
    while True:
        cand = os.path.join(cur, 'modules', 'igclass')
        if os.path.isfile(os.path.join(cand, 'server', 'utils', 'paperImport.ts')):
            return cand
        parent = os.path.dirname(cur)
        if parent == cur:
            return os.path.join(os.getcwd(), 'modules', 'igclass')
        cur = parent


def load_codes():
    path = os.path.join(find_module_dir(), 'server/utils/igcse0580.ts')
    if not os.path.isfile(path):
        return set()
    src = open(path).read()
    return set(re.findall(r"code: '((?:C|E)[0-9]+\.[0-9]+)'", src))



STD_FORM_PAT = re.compile(r'10\s*(?:\^|\\\^|⁻|⁰|¹|²|³|⁴|⁵|⁶|⁷|⁸|⁹)')

# A grid-drawing task that tells the learner to write a letter on the diagram
# must carry `answerSpec.drawing.grid.labels`, otherwise grading never requires
# the label (and the submit button never waits for it). Region mode already
# requires the R region selection, and curves mode labels its curve tabs, so
# those two modes are exempt.
GRID_LABEL_ASK_RE = re.compile(
    r"\blabel(?:\s+(?:it|this|that|each|both|all|your"
    r"|the\s+(?:image|position|point|normal|end|region|graph|curves?|line|arrow)"
    r"|vector|line)\b|\s+\$?[A-Z]\b)"
    r"|with the letter\s+[A-Z]\b|\bdraw and label\b",
    re.I,
)
GRID_LABEL_EXEMPT_MODES = {'region', 'curves', 'curve'}

# 数学单值答案不得留在 regex：负纯数应 numeric（避免正则取样把 -7 显示成 7），
# 分数/带分数/根式/π 应 formula（MathLive 输入框，避免 Correct answer 显示 51/3）。
MATH_REGEX_NEG_NUM = re.compile(r'^[-−–]\s?\d+(?:\.\d+)?\s*(?:°C|%|cm|m|kg|s)?$')
MATH_REGEX_PURE_FRAC = re.compile(
    r'^-?\s*(?:\\?frac\{[^{}]+\}\{[^{}]+\}(?:\\(?:pi|π))?|\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+\s*\\?pi|\d+\s*π)$'
)
MATH_REGEX_ONLY = re.compile(r'^[\^\\s()\[\]0-9.\-−–|+*?{}$]+$')
MATH_REGEX_FRAC_PAT = re.compile(r'/|\\.\d|\\?frac|π|pi')

def _std_form_regex_blanks(blanks, kinds):
    """Regex blanks that expect a power-of-10 answer -> should be kind=formula."""
    out = []
    for i, b in enumerate(blanks or []):
        if i < len(kinds) and kinds[i] == 'regex' and isinstance(b, str) and STD_FORM_PAT.search(b):
            out.append(i)
    return out

def _formula_blank_is_regex(b):
    """A kind=formula blank must be a maths expression, not a ^...$ regex."""
    return isinstance(b, str) and b.startswith('^') and b.endswith('$')


def check(path, codes):
    data = json.load(open(path))
    is_0580 = str(data.get('id') or '').startswith('0580')
    problems = []
    total = 0
    crops = specs = answers = 0
    for q in data['questions']:
        parts_q = q.get('parts') or []
        if len(parts_q) >= 2 and not q.get('stem'):
            texts = [str(pp.get('text') or '') for pp in parts_q]
            heads = []
            for t in texts:
                m = re.match(r'^([^\n]{12,140}?[.:])\n\n', t)
                heads.append(m.group(1) if m else None)
            # a shared instruction is printed once above the parts: if two parts share the same
            # leading sentence but the question has no stem, it was left duplicated in each part.
            h0 = heads[0]
            _task_start = re.compile(r'^(?:On the|Using|Write|Find|Calculate|Work|Solve|Simplify|Expand|Factorise|Complete|Show|Give|Draw|Plot|Sketch|State|Explain|Describe|Round|Estimate|Convert|Express|Solve|Use|List|Select|Tick|Ring|Change|Evaluate|Determine|Mark|Shade|Label|Add|Subtract|Multiply|Divide|Compare|Order|Copy|Read|Put|Fill|Insert|Measure|Construct|Reflect|Rotate|Translate|Enlarge|Identify|Name|Factorize|Substitute|Substitute|Prove|Verify|Justify|Suggest|Interpret|Deduce)', re.I)
            if h0 and _task_start.match(h0) and any(h == h0 for h in heads[1:]):
                problems.append(f'Q{q["number"]} stem-not-hoisted: shared instruction "{h0[:50]}" repeated in parts (set question.stem)')
            # broader shared-context block: a table / key / shared instruction ("Complete these statements.")
            # or data preamble sits at the start of part (a) while later parts are bare/dependent and parts
            # do not share a common prefix (so paperImport.sharedStem cannot auto-hoist it).
            _paras0 = [x.strip() for x in texts[0].lstrip().split('\n\n') if x.strip()]
            if len(_paras0) >= 2:
                _t1 = re.sub(r'^\s*(?:\([a-z0-9]+\)\s*)+', '', texts[1])
                _no_autohoist = texts[0][:20] != _t1[:20]
                _shared_instr = any(re.match(r'^(?:Complete (?:these|the) (?:statements?|sentences?|table)|Give your answers|Write your answers)', x, re.I) for x in _paras0[:-1])
                _data_block = any(('|' in x and x.count('|') >= 4) or re.match(r'^key\s*[:：]', x, re.I) for x in _paras0[:-1])
                _ctx_head = not _task_start.match(_paras0[0]) and len(_paras0[0]) >= 20
                _later_bare = all(not re.match(r'^(?:The|This|These|Here|A|An)\b[^\n]{0,90}(?:shows|is drawn|are drawn|displays|gives|represents)\b', t.strip(), re.I) for t in texts[1:])
                _later_blanks = any('___' in t for t in texts[1:]) or any(bool((pp.get('answerSpec') or {}).get(k)) for pp in parts_q[1:] for k in ('drawing', 'grid', 'venn', 'numberline', 'hotspot', 'transform', 'construction', 'slots', 'dial'))
                _own_table_task = bool(re.match(r'^Complete the table of values', _paras0[0], re.I)) or any(('|' in x and x.count('|') >= 4 and '___' in x) for x in _paras0[:-1])
                # A context sentence that only serves part (a) (e.g. "Bella is b years old..."
                # or "Points A and B lie on a circle...") is NOT a shared stem: if no later
                # part references any content word from the context, it is (a)'s own info.
                _STOP = {'the','and','that','this','with','from','have','has','are','was','were','for','not','but','its','his','her','they','them','their','shown','diagram','below','above','each','which','when','then','than','into','onto','also','only','more','most','such','some','any','all','can','may','will','would','should','could','one','two','three','four','five','six','seven','eight','nine','ten'}
                _ctx_src = []
                for x in _paras0[:-1]:
                    if _task_start.match(x):
                        break
                    _ctx_src.append(x)
                _ctx_words = {w.lower() for x in _ctx_src for w in re.findall(r'[A-Za-z]{4,}', x) if w.lower() not in _STOP}
                _later_words = {w.lower() for t in texts[1:] for w in re.findall(r'[A-Za-z]{4,}', t)}
                _later_refs = bool(_ctx_words & _later_words)
                if _no_autohoist and _later_bare and _later_blanks and not _own_table_task and (_shared_instr or _data_block or (_ctx_head and len(texts[0]) > 120 and _later_refs)):
                    problems.append(f'Q{q["number"]} context-not-hoisted: shared data/instruction in part (a) not in question.stem ("{_paras0[0][:50]}")')
            _ctx_short = re.compile(r'^(?:The|A|An|This|These|Here)\b[^\n]{6,140}?\b(?:is|are)\s+(?:shown|drawn|displayed|sketched|plotted|given|represents?|shows?)\b', re.I)
            _ctx_obj = re.compile(r'\b(?:grid|diagram|graph|chart|figure|box|table|number line|curve|lines?|shape|scatter)\b', re.I)
            _pp0 = [x.strip() for x in texts[0].split('\n\n') if x.strip()]
            if _pp0 and _ctx_short.match(_pp0[0]) and _ctx_obj.search(_pp0[0]) and len(_pp0[0]) <= 140 and not q.get('stem'):
                problems.append(f'Q{q["number"]} context-not-hoisted: "{_pp0[0][:50]}" printed before (a) must be question.stem')
            if len(_pp0) >= 2 and _pp0[0].startswith('|') and _pp0[0].count('|') >= 4 and re.search(r'Complete the table', ' '.join(_pp0[1:]), re.I):
                problems.append(f'Q{q["number"]} table-before-part-a: table printed above (a) must be hoisted into question.stem')
            _bare = lambda t: len(t.strip()) < 40 and '___' in t and not _task_start.match(t.strip())
            if h0 and _task_start.match(h0) and not any(heads[1:]) and texts[1:] and all(_bare(t) for t in texts[1:]):
                problems.append(f'Q{q["number"]} stem-not-hoisted: instruction "{h0[:50]}" in first part only, later parts bare (set question.stem)')
            # context sentence (e.g. 'The diagram shows a cuboid...') only in part (a), later parts
            # refer back to 'the cuboid' without restating it or carrying their own numbers.
            _ctx_m = re.match(r'^(The (?:diagram|graph|grid|table|figure|box|shape|net|sketch) [^\n]{10,200}?\.)\n\n', texts[0])
            if _ctx_m and not any(re.match(r'^The (?:diagram|graph|grid|table|figure|box|shape|net|sketch) ', t) for t in texts[1:]):
                _ctx = _ctx_m.group(1)
                _refs = [t for t in texts[1:] if len(t) < 160 and re.search(r'\bthe (?:open box|box|net|diagram|graph|grid|shape|prism|triangle|rectangle|square|cuboid|angle|line|curve|field|tank|cone|sphere|cylinder|pyramid|pyramid)\b', t, re.I) and not re.search(r'\d', t)]
                if _refs:
                    problems.append(f'Q{q["number"]} context-not-hoisted: "{_ctx[:50]}" only in first part, later parts refer back (set question.stem)')
        _stem_q = (q.get('stem') or '').strip()
        if _stem_q:
            _sp = [x.strip() for x in _stem_q.split('\n\n') if x.strip()]
            if len(_sp) >= 2 and re.match(r'^(?:Complete|Fill in|Write down|Write|Insert|Choose|Tick|Circle|Ring|Put a ring|Copy)\b[^\n]{0,80}\b(?:statement|sentence|table|box|blank|gap)\b', _sp[-1], re.I) and any('___' in str(pp.get('text') or '') or bool((pp.get('answerSpec') or {}).get('blanks')) for pp in parts_q[:1]):
                problems.append(f'Q{q["number"]} stem-trailing-instruction: "{_sp[-1][:50]}" introduces the blank in part (a) — move it into part (a).text')
            if any(re.match(r'^\([a-z0-9]+\)\s', x) for x in _sp):
                problems.append(f'Q{q["number"]} label-in-stem: a part label paragraph ("(a) …") is left inside question.stem')
        if is_0580:
            toks = [t.strip() for t in str(q.get('topic') or '').split('/') if t.strip()]
            bad = [t for t in toks if t not in TOPICS]
            if not toks or bad:
                problems.append(f"Q{q['number']} topic={q['topic']!r}")
        for p in q['parts']:
            tag = f"Q{q['number']}{p['label']}"
            total += p.get('marks') or 0
            spec = p.get('answerSpec') or {}
            # Unified `drawing` block (grid / venn / numberline / hotspot / dial):
            # `mode` must name an existing child object; legacy top-level keys are banned.
            _DRAW_MODES = ('grid', 'venn', 'numberline', 'hotspot', 'dial')
            _legacy = [k for k in _DRAW_MODES if k in spec]
            if 'drawing' in spec:
                if _legacy:
                    problems.append(f"{tag} answerSpec.drawing and legacy {','.join(_legacy)} both present")
                _dr = spec.get('drawing')
                if not isinstance(_dr, dict):
                    problems.append(f'{tag} answerSpec.drawing is not an object')
                else:
                    _mode = _dr.get('mode')
                    if _mode not in _DRAW_MODES:
                        problems.append(f'{tag} answerSpec.drawing.mode {_mode!r} invalid')
                    elif not isinstance(_dr.get(_mode), dict):
                        problems.append(f'{tag} answerSpec.drawing.mode {_mode!r} but drawing.{_mode} missing')
                    else:
                        _extra = [k for k in _DRAW_MODES if k in _dr and k != _mode]
                        if _extra:
                            problems.append(f"{tag} answerSpec.drawing has unrelated key(s): {','.join(_extra)}")
                        if _mode == 'grid':
                            _gm = _dr['grid'].get('mode')
                            if _gm is not None and _gm not in ('shape', 'point', 'curve', 'line', 'shade', 'region', 'lines', 'curves', 'scatter_line'):
                                problems.append(f'{tag} answerSpec.drawing.grid.mode {_gm!r} invalid')
                            _grid_text = re.sub(r'<svg[\s\S]*?</svg>', ' ', f"{q.get('stem') or ''} {p.get('text') or ''}")
                            if (_gm not in GRID_LABEL_EXEMPT_MODES
                                    and GRID_LABEL_ASK_RE.search(_grid_text)
                                    and not (_dr['grid'].get('labels') or [])):
                                problems.append(f"{tag} grid-label-missing: task asks to label but answerSpec.drawing.grid.labels is empty")
            elif _legacy:
                problems.append(f"{tag} legacy answerSpec.{_legacy[0]} (use answerSpec.drawing)")
            blanks, kinds = spec.get('blanks') or [], spec.get('kind') or []
            if len(blanks) == 1 and (kinds[0] if kinds else 'regex') == 'regex':
                _pat = str(blanks[0] or '')
                _ans = str(p.get('officialAnswer') or '').strip().strip('$').strip()
                _clean = re.sub(r'\\[dt]?dfrac', 'frac', _ans)
                _clean = re.sub(r'\s+', ' ', _clean).strip()
                if MATH_REGEX_NEG_NUM.match(_clean) and MATH_REGEX_ONLY.match(_pat):
                    problems.append(f'{tag} math-answer-as-regex (numeric expected): {_clean!r}')
                elif (not re.search(r'[=<>≤≥]|\bor\b|,|\be\.g\b|—|\(|\)', _clean)
                      and MATH_REGEX_PURE_FRAC.match(_clean) and MATH_REGEX_FRAC_PAT.search(_pat)):
                    problems.append(f'{tag} math-answer-as-regex (formula/MathLive expected): {_clean!r}')
            structured = any(key in spec for key in STRUCTURED_KEYS)
            _ai_part = 'ai' in kinds  # ai 判分题（MathsWork 作答）没有 blanks
            if not structured and not _ai_part:
                text = p.get('text') or ''
                n_blank = len(re.findall(r'_{2,}', text))
                if n_blank == 0 and blanks:
                    # 表格/挖空块上提到 question.stem（如 "Complete the table." 的子题），空位在 stem 里
                    _sn = len(re.findall(r'_{2,}', q.get('stem') or ''))
                    if _sn == len(blanks): n_blank = _sn
                if n_blank != len(blanks):
                    problems.append(f'{tag} blanks {n_blank} vs {len(blanks)}')
                if kinds and len(kinds) != len(blanks):
                    problems.append(f'{tag} kind {len(kinds)} vs blanks {len(blanks)}')
            for i, b in enumerate(blanks):
                k = kinds[i] if i < len(kinds) else 'regex'
                if k not in KINDS:
                    problems.append(f'{tag} unknown kind {k!r}')
                if k == 'regex':
                    if LATEX_IN_REGEX.search(b):
                        problems.append(f'{tag} LaTeX in regex: {b[:50]}')
                    try:
                        re.compile(b)
                    except re.error as exc:
                        problems.append(f'{tag} bad regex {b[:40]}: {exc}')
            sf = _std_form_regex_blanks(blanks, kinds)
            if sf:
                problems.append(f'{tag} regex blanks expect 10^n (use kind=formula + rubric.criteria.form=standard-form): {sf}')
            for i, k in enumerate(kinds):
                if k == 'formula' and i < len(blanks) and _formula_blank_is_regex(blanks[i]):
                    problems.append(f'{tag} formula blank {i} looks like a regex (^...$): {blanks[i][:40]}')
            if not p.get('officialAnswer'):
                problems.append(f'{tag} missing officialAnswer')
            if not p.get('marks'):
                problems.append(f'{tag} missing marks')
            if not p.get('syllabusCodes'):
                problems.append(f'{tag} no syllabusCodes')
            for code in (p.get('syllabusCodes') or []):
                if not is_0580 or not codes:
                    break
                if code not in codes:
                    problems.append(f'{tag} unknown code {code}')
            # LaTeX leaking outside maths spans (raw \\qquad / \\frac on the page)
            for fld in ('text', 'officialAnswer', 'explanation', 'markscheme'):
                val = p.get(fld)
                if isinstance(val, str) and val:
                    leaked = latex_outside_math(val)
                    if leaked:
                        problems.append(f'{tag} latex-outside-math in {fld}: {sorted(set(leaked))[:6]}')
            for field in ('figure', 'stemFigure', 'answerFigure'):
                svg = p.get(field)
                if not svg:
                    continue
                if field == 'figure':
                    crops += 1
                if field == 'answerFigure':
                    answers += 1
                if not (svg.lstrip().startswith('<svg') or svg.lstrip().startswith('<img')
                        or svg.lstrip().startswith('![')):
                    problems.append(f'{tag} {field} not svg/img')
                if '\n' in svg:
                    problems.append(f'{tag} {field} has newlines')
                if len(svg) > FIGURE_LIMIT:
                    problems.append(f'{tag} {field} {len(svg) // 1024} KB')
                # A crop that is 100% glyph outlines (no <path>/<line>/<rect> geometry)
                # is a table/text re-drawn as vector text: the stem already carries it.
                if field in ('figure', 'stemFigure'):
                    for chunk in [svg] + [open(asset_path(svc), encoding='utf-8', errors='replace').read() for svc in figure_srcs(svg) if os.path.isfile(asset_path(svc))]:
                        if not chunk.lstrip().startswith('<svg'):
                            continue
                        # Glyph outlines live in <path> inside <defs>; a table rule
                        # can also add 1-2 unfilled <path> boxes. Real geometry means
                        # drawable primitives OUTSIDE <defs>; a crop dominated by
                        # glyph <use data-text=...> is a stem re-drawn as vector text.
                        body = re.sub(r'<defs>.*?</defs>', '', chunk, flags=re.S)
                        geom = sum(body.count(k) for k in (
                            '<path', '<line', '<polyline', '<polygon', '<rect', '<circle', '<image'))
                        glyphs = ''.join(re.findall(r'data-text="([^"]*)"', chunk))
                        # A crop with no drawable geometry beyond 1-2 rules, whose
                        # glyph text repeats the stem wording, is the stem re-drawn
                        # as vector text (the page already shows the same words).
                        def _n(x: str) -> str:
                            return re.sub(r'[^a-z0-9]', '', (x or '').lower())
                        ng = _n(glyphs)
                        if geom == 0 and len(ng) >= 12 and ng[:18] in _n(p.get('text') or ''):
                            problems.append(f'{tag} {field} is text-only SVG (duplicates stem)')
                            break

            # 2026-12-30 图文混排：展示图写在 content（part.text / question.stem）
            for _kind, _t in (('part', p.get('text')), ('stem', q.get('stem'))):
                if _kind == 'stem' and p is not q.get('parts', [None])[0]:
                    continue  # stem 只查一次（首个 part）
                _n = _check_content_images(tag, _kind, _t, problems)
                if _kind == 'part':
                    crops += _n
            if p.get('figureSpec'):
                specs += 1
            if p.get('answerFigureSpec'):
                answers += 1
    numbers = [int(q['number']) for q in data['questions']]
    # CIE erratum: a few papers print 'Due to an issue with question N, the question has been
    # removed from the question paper.' (confirmed against the QP OCR text) -> N is legitimately absent.
    _removed = {'0580_w25_33': {20, 27}}.get(str(data.get('id') or '').replace('-', '_'), set())
    _expect = [n for n in range(1, len(numbers) + len(_removed) + 1) if n not in _removed]
    if numbers != _expect:
        problems.append(f'question numbers {numbers}')
    parts = sum(len(q['parts']) for q in data['questions'])
    print(f'{os.path.basename(path):22s} Q{len(data["questions"]):3d} parts{parts:3d} marks{total:4d} '
          f'crops{crops:3d} specs{specs:3d} ansFig{answers:3d} | {len(problems)} problems')
    for pr in problems:
        print('    !', pr)
    return problems


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    codes = load_codes()
    targets = []
    for arg in sys.argv[1:]:
        if os.path.isdir(arg):
            targets += sorted(glob.glob(os.path.join(arg, '*.json')))
        else:
            targets += sorted(glob.glob(arg)) or [arg]
    bad = sum(len(check(t, codes)) for t in targets)
    print('total problems', bad)
    sys.exit(1 if bad else 0)


main()
