#!/usr/bin/env python3
"""为 IGCSE 真题生成「QP 页面 SVG + MS 答案叠加 JSON」。

产物写回真题 PDF 所在目录（该目录被 .gitignore 忽略，仅本地）：
  <paperId>.answers.json
  <paperId>_svg/p01.svg.gz ...

用法（仓库根执行）：
  python3 .agents/skills/igclass-paper-overlay/scripts/build_overlay.py \
      --explanation-dump /tmp/db_expl.json \
      [--subjects igcse-0580 | igcse-other | all-igcse | igcse-0625,igcse-0610] \
      [--papers 0580_s26_11] [--no-svg]
"""
import argparse, collections, gzip, itertools, json, os, re, sys

try:
    import fitz
except Exception as e:
    sys.exit('PyMuPDF (fitz) is required: ' + str(e))

PAPERS_BASE = 'modules/igclass/papers'
DATA = 'modules/igclass/server/data/papers'
ROMAN = {'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'}
ROMAN_RE = re.compile(r'^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)$')

# ---------- paper discovery ----------
MONTH_TO_SESSION = {'march': 'm', 'june': 's', 'november': 'w'}

def parse_paper_pdf_name(file_name):
    """Mirror server/utils/paperPdf.ts: parse a PDF name into (paperId, kind)."""
    base = re.sub(r'\.pdf$', '', file_name, flags=re.I)
    m = re.match(r'^(\d{4})_([msw])(\d{2})_(\d{2})_(qp|ms)$', base, re.I)
    if m:
        return f'{m.group(1)}_{m.group(2).lower()}{m.group(3)}_{m.group(4)}', m.group(5).lower()
    m = re.match(r'^(\d{4})_([msw])(\d{2})_(qp|ms)_(\d{2})$', base, re.I)
    if m:
        return f'{m.group(1)}_{m.group(2).lower()}{m.group(3)}_{m.group(5)}', m.group(4).lower()
    m = re.match(r'^(\d{6})_(\d{4})_([a-z]+)(\d{4})_(qp|ms)$', base, re.I)
    if m:
        sess = MONTH_TO_SESSION.get(m.group(3).lower())
        if not sess:
            return None
        return f'{m.group(1)[:4]}_{sess}{m.group(2)[2:]}_{m.group(1)[4:]}', m.group(5).lower()
    return None

def subject_dir(slug):
    # igcse-0625 -> igcse_0625, alevel-9709 -> alevel_9709
    return os.path.join(PAPERS_BASE, slug.replace('-', '_'))

def list_subject_slugs():
    out = []
    if os.path.isdir(PAPERS_BASE):
        for name in sorted(os.listdir(PAPERS_BASE)):
            if os.path.isdir(os.path.join(PAPERS_BASE, name)) and re.match(r'^(igcse|alevel)_\d{4}$', name):
                out.append(name.replace('_', '-'))
    return out

def collect_papers(subjects=None):
    papers = {}
    slugs = subjects or ['igcse-0580']
    for slug in slugs:
        root = subject_dir(slug)
        if not os.path.isdir(root):
            print('[warn] subject dir missing', root)
            continue
        for dp, dn, fn in os.walk(root):
            # skip generated svg asset folders
            if dp.endswith('_svg'):
                continue
            for f in fn:
                if not f.lower().endswith('.pdf'):
                    continue
                parsed = parse_paper_pdf_name(f)
                if slug == 'alevel-9709':
                    from alevel_sources import verified_source
                    parsed = verified_source(os.path.join(dp, f), parsed)
                if not parsed:
                    # Cambridge listening/speaking MS files etc. are simply ignored
                    continue
                pid, kind = parsed
                papers.setdefault(pid, {})[kind.upper()] = os.path.join(dp, f)
    return papers

def norm_label(l):
    return (l or '').replace(' ', '').lower()

def inner_tokens(label):
    return [x for x in re.findall(r'\(([^)]+)\)', (label or '').lower())]

# ---------- MS parsing ----------
HEADER_ALIASES = {
    'question': 'question', 'answer': 'answer', 'marks': 'marks', 'mark': 'marks',
    'partial marks': 'partial', 'partial mark': 'partial', 'guidance': 'guidance',
}

def squash(s):
    return re.sub(r'\s+', ' ', (s or '').replace('\u00a0', ' ')).strip()

def parse_ms(path):
    d = fitz.open(path)
    out = []
    for pno, pg in enumerate(d):
        try:
            tables = pg.find_tables().tables
        except Exception:
            tables = []
        for t in tables:
            extracted = t.extract()
            rows = t.rows
            if not extracted:
                continue
            hi = None; hdr_txt = None; hdr_boxes = None
            for ri, row in enumerate(rows):
                txtrow = extracted[ri]
                names = [squash(x).lower() for x in txtrow]
                if any(x == 'question' or x.endswith('estion') for x in names) and any('nswer' in x for x in names):
                    hi = ri; hdr_txt = txtrow; hdr_boxes = row.cells
                    break
            if hi is None:
                continue
            fields = []
            for ci, txt in enumerate(hdr_txt):
                name = squash(txt).lower()
                key = HEADER_ALIASES.get(name)
                if not key:
                    if name.endswith('estion'):
                        key = 'question'
                    elif 'nswer' in name:
                        key = 'answer'
                box = hdr_boxes[ci]
                if key and box:
                    fields.append([key, box[0], box[2]])
            if not fields:
                continue
            for i, f in enumerate(fields):
                f[2] = fields[i + 1][1] - 1 if i + 1 < len(fields) else t.bbox[2] + 2
            def field_for_x(x):
                for k, x0, x1 in fields:
                    if x0 - 3 <= x <= x1:
                        return k
                return None
            for ri in range(hi + 1, len(rows)):
                txtrow = extracted[ri]; boxes = rows[ri].cells
                rec = collections.defaultdict(list)
                for ci, txt in enumerate(txtrow):
                    if not txt or not txt.strip():
                        continue
                    box = boxes[ci] if ci < len(boxes) else None
                    if not box:
                        continue
                    cx = (box[0] + box[2]) / 2
                    f = field_for_x(cx) or field_for_x(box[0] + 1)
                    if f:
                        rec[f].append(txt.strip('\n'))
                q = squash('\n'.join(p for p in rec['question'] if p))
                if not q or q.lower() == 'question':
                    continue
                out.append({
                    'page': pno + 1, 'q': q,
                    'answer': '\n'.join(rec['answer']).strip(),
                    'marks': squash('\n'.join(rec['marks'])),
                    'partial': '\n'.join(rec['partial']).strip(),
                    'guidance': '\n'.join(rec['guidance']).strip(),
                })
    return out

MS_FIXES = {
    '\uf0b4': '×', '\uf0d6': '×', '\uf0b1': '−', '\uf02d': '−', '\uf0e6': '(', '\uf0f6': ')',
    '\uf0e7': '[', '\uf0f7': ']', '\uf0e8': '(', '\uf0f8': ')', '\uf0b8': '÷', '\uf0b0': '°',
    '\uf0a3': '£', '\uf0a5': '¥', '\uf0b7': '·', '\uf0ab': '≤', '\uf0b3': '≥', '\uf0b9': '≠',
    '\uf02b': '+', '\uf03d': '=', '\uf020': ' ', '\uf0a2': '′', '\uf0a6': '∫', '\uf0d7': '·',
}

def clean_ms(text):
    if not text:
        return ''
    s = text
    for k, v in MS_FIXES.items():
        s = s.replace(k, v)
    s = s.replace('\u00a0', ' ').replace('\r', '')
    s = re.sub(r'[ \t]+', ' ', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()

# ---------- QP extraction ----------
def page_spans(pg, pno):
    out = []
    W = pg.rect.width; H = pg.rect.height
    rd = pg.get_text('rawdict')
    for b in rd['blocks']:
        if b['type'] != 0:
            continue
        for l in b['lines']:
            for s in l['spans']:
                chars = [(c['c'], tuple(round(v, 1) for v in c['bbox'])) for c in s['chars']]
                out.append({
                    'x0': s['bbox'][0], 'y0': s['bbox'][1], 'x1': s['bbox'][2], 'y1': s['bbox'][3],
                    'font': s['font'], 'chars': chars, 'text': ''.join(c[0] for c in chars),
                    'W': W, 'H': H, 'page': pno + 1,
                })
    return out

def is_readable(path):
    d = fitz.open(path)
    txt = ' '.join(d[i].get_text() for i in range(2, min(5, len(d))))
    if len(re.findall(r'[\u4e00-\u9fff]', txt)) >= 10:
        return True
    words = len(re.findall(
        r'\b(the|and|that|with|from|this|your|which|what|write|explain|calculate|show|work|find|state|give|complete|below|answer|question|diagram)\b',
        txt, re.I))
    return words >= 4

def extract_readable(path):
    d = fitz.open(path)
    pages = [page_spans(pg, pno) for pno, pg in enumerate(d)]
    # Choose the question-number column: classic x≈49.6 when present, else x≈72.4
    has_left = False
    for pno, spans in enumerate(pages):
        if pno < 1:
            continue
        for s in spans:
            t = s['text'].strip()
            if s['x0'] < 60 and s['y0'] >= 50 and s['y1'] <= s['H'] - 20 and re.match(r'^(?:Question\s+)?\d{1,2}(?=\s|$|\()', t):
                has_left = True; break
        if has_left:
            break
    events = []
    for pno, spans in enumerate(pages):
        for s in spans:
            x0, y0, x1, y1 = s['x0'], s['y0'], s['x1'], s['y1']
            if pno < 1 or y0 < 50 or y1 > s['H'] - 20:
                continue
            t = s['text']; st = t.strip()
            # Question-number column: classic x<60, modern x≈72, but 0509 listening
            # prints a bare question number at x≈95. Wide bands also catch code line
            # numbers ("01 Exit" Courier at 93.7, 0478/9618 Paper 2), dotted answer
            # lines ("1 ........" at 93.7) and table numbers at 86-95. Beyond x=80 only
            # accept a bare number (or number + "(a)" label).
            in_q_col = (x0 < 60) if has_left else (65 <= x0 <= 96)
            if in_q_col:
                m = re.match(r'^(?:Question\s+)?(\d{1,2})(?=\s|$|\()', st)
                if m:
                    rest = st[m.end():].strip()
                    if x0 >= 80 and rest and not rest.startswith('('):
                        pass
                    else:
                        events.append({'type': 'q', 'page': pno + 1, 'y': round(y0, 1), 'x': round(x0, 1), 'num': int(m.group(1))})
                        for k, ml in enumerate(re.findall(r'\([a-z]\)|\([ivx]+\)', rest)):
                            events.append({'type': 'label', 'page': pno + 1, 'y': round(y0, 1), 'x': round(x0 + 17.5 + k * 14, 1), 'raw': ml})
                        continue
            if 60 <= x0 < 140:
                lead = re.match(r'^((?:\([a-z]\)|\([ivx]+\))\s*)+', st)
                if lead:
                    for k, ml in enumerate(re.findall(r'\([a-z]\)|\([ivx]+\)', lead.group(0))):
                        events.append({'type': 'label', 'page': pno + 1, 'y': round(y0, 1), 'x': round(x0 + k * 14, 1), 'raw': ml})
                    continue
            chars = s['chars']
            if not chars:
                continue
            full = s['text']
            marks = list(re.finditer(r'\[(\d{1,2})\]', full))
            if marks:
                runs = []; i = 0; n = len(chars)
                while i < n:
                    c = chars[i][0]; j = i + 1
                    while j < n and chars[j][0] == c:
                        j += 1
                    if c == '.' and (j - i) >= 4:
                        runs.append((i, j))
                    i = j
                for m in marks:
                    mx0 = chars[m.start()][1][0]; mx1 = chars[m.end() - 1][1][2]
                    line = None
                    for (a, b) in runs:
                        if b <= m.start():
                            line = (chars[a][1][0], chars[b - 1][1][2])
                    events.append({
                        'type': 'anchor', 'page': pno + 1, 'y': round(y0, 1), 'y1': round(y1, 1),
                        'kind': 'line' if line else 'marks', 'line': line,
                        'marks': int(m.group(1)), 'x0': round(mx0, 1), 'x1': round(mx1, 1),
                    })
    events.sort(key=lambda e: (e['page'], e['y'], e.get('x', e.get('x0', 0))))
    return events

def extract_obfuscated(path):
    d = fitz.open(path)
    pages = [page_spans(pg, pno) for pno, pg in enumerate(d)]
    counter = collections.Counter()
    for spans in pages:
        for s in spans:
            st = s['text'].strip()
            if 64 <= s['x0'] <= 82 and len(st) <= 2 and (s['x1'] - s['x0']) < 4.5 and st:
                counter[st] += 1
    space = counter.most_common(1)[0][0] if counter else 'z'
    pairs = collections.Counter()
    for spans in pages:
        for s in spans:
            if s['page'] < 2:
                continue
            t = s['text'].strip()
            if 88 <= s['x0'] <= 135 and 3 <= len(t) <= 9 and s['y0'] > 50 and s['y1'] < s['H'] - 20:
                if t.endswith(space):
                    t = t[:-len(space)].strip()
                if len(t) >= 3 and t[1:-1].strip():
                    pairs[(t[0], t[-1])] += 1
    bracket = pairs.most_common(1)[0][0] if pairs else None
    # First pass: learn the digit glyph set from question numbers that have a
    # neighbouring line/label (two-digit numbers expose both digit glyphs).
    # A single-digit question number sitting alone on its line (e.g. Q1 above
    # the first part, or Q3 above a diagram with no dotted answer line) has no
    # neighbour span; without this its q event is lost and every later question
    # number shifts down by one.
    digit_glyphs = set()
    for pno, spans in enumerate(pages):
        for s in spans:
            x0, y0, x1, y1 = s['x0'], s['y0'], s['x1'], s['y1']
            if pno < 1 or y0 < 57 or y1 > s['H'] - 20:
                continue
            if 71 <= x0 <= 75 and (x1 - x0) >= 4.0 and len(s['text']) <= 4:
                core = s['text'].replace(space, '').strip(' \t\r\n')
                if 1 <= len(core) <= 2:
                    has_line = any(
                        (o is not s) and 88 <= o['x0'] <= 145 and abs(o['y0'] - y0) <= 2.0 and len(o['text'].strip()) >= 3
                        for o in spans)
                    if has_line or len(core) == 2:
                        digit_glyphs.update(core)
    events = []
    for pno, spans in enumerate(pages):
        for s in spans:
            x0, y0, x1, y1 = s['x0'], s['y0'], s['x1'], s['y1']
            # Only page 1 is the cover for 0478 CS; question 1 starts on page 2.
            # Skip pno<2 loses all of Q1 and shifts every later question number.
            if pno < 1 or y0 < 57 or y1 > s['H'] - 20:
                continue
            t = s['text']; st = t.strip()
            if 71 <= x0 <= 75 and (x1 - x0) >= 4.0 and len(t) <= 4:
                core = t.replace(space, '').strip(' \t\r\n')
                if 1 <= len(core) <= 2:
                    has_line = any(
                        (o is not s) and 88 <= o['x0'] <= 145 and abs(o['y0'] - y0) <= 2.0 and len(o['text'].strip()) >= 3
                        for o in spans)
                    bare_digit = bool(core) and all(ch in digit_glyphs for ch in core)
                    if has_line or bare_digit:
                        events.append({'type': 'q', 'page': pno + 1, 'y': round(y0, 1), 'x': round(x0, 1), 'raw': core})
                        continue
            if bracket and 88 <= x0 <= 135 and 3 <= len(st) <= 9:
                tt = st[:-len(space)].strip() if st.endswith(space) else st
                if len(tt) >= 3 and tt[0] == bracket[0] and tt[-1] == bracket[1] and len(tt) <= 8 and (x1 - x0) <= 26:
                    events.append({'type': 'label', 'page': pno + 1, 'y': round(y0, 1), 'x': round(x0, 1), 'raw': tt[1:-1]})
                    continue
            chars = s['chars']
            if not chars:
                continue
            runs = []; i = 0; n = len(chars)
            while i < n:
                c = chars[i][0]; j = i + 1
                while j < n and chars[j][0] == c:
                    j += 1
                if (c != space and c.strip() and (j - i) >= 6 and c != '\u00a0') or (c == '\u00a0' and (j - i) >= 6):
                    runs.append((i, j, c))
                i = j
            if runs:
                i, j, c = runs[0]
                lx0 = chars[i][1][0]; lx1 = chars[j - 1][1][2]
                if lx0 >= 100 and (lx1 - lx0) >= 25:
                    events.append({'type': 'anchor', 'page': pno + 1, 'y': round(y0, 1), 'y1': round(y1, 1),
                                   'kind': 'line', 'line': (lx0, lx1), 'x0': round(lx0, 1), 'x1': round(lx1, 1)})
                    continue
            # Marks tokens are 3 glyphs (e.g. "[1]"), but 2026 obfuscated papers map
            # digits/brackets onto printable ASCII, so do not require non-ASCII.
            if x0 > s['W'] * 0.74 and len(st) == 3 and 10 <= (x1 - x0) <= 20:
                events.append({'type': 'anchor', 'page': pno + 1, 'y': round(y0, 1), 'y1': round(y1, 1),
                               'kind': 'marks', 'x0': round(x0, 1), 'x1': round(x1, 1), 'raw': st})
    # Question numbers are unique glyph strings; repeated glyphs are bullets/diagram labels.
    raw_count = collections.Counter(e['raw'] for e in events if e['type'] == 'q')
    events = [e for e in events if e['type'] != 'q' or raw_count[e['raw']] == 1]
    events.sort(key=lambda e: (e['page'], e['y'], e.get('x', e.get('x0', 0))))
    return events, space

def extract_qp(path):
    """Returns (style, events, page_dims)."""
    readable = is_readable(path)
    if readable:
        events = extract_readable(path)
        style = 'readable'
    else:
        events, _ = extract_obfuscated(path)
        style = 'obfuscated'
    d = fitz.open(path)
    dims = [{'w': round(pg.rect.width, 1), 'h': round(pg.rect.height, 1)} for pg in d]
    return style, events, dims

def build_questions(events, decode=None):
    """Build question list with slots. For obfuscated labels decode maps raw inner -> decoded inner."""
    qs = []; cur_q = None; parent = None; cur_slot = None
    def decoded(raw):
        if decode is not None:
            raw = decode.get(raw, raw)
        # raw may be a token sequence when decode maps multi-char tokens
        if raw in ROMAN:
            return raw
        return raw
    for e in events:
        if e['type'] == 'q':
            cur_q = {'num': e.get('num'), 'qev': e, 'slots': []}
            qs.append(cur_q); parent = None; cur_slot = None
        elif e['type'] == 'label':
            raw = e['raw']
            if decode is not None:
                raw = decode.get(raw, raw)
            inner = raw.strip('()')
            is_roman = inner in ROMAN
            if is_roman:
                lbl = (parent or '') + '(' + inner + ')'
            else:
                parent = '(' + inner + ')'
                lbl = parent
            cur_slot = {'label': lbl, 'raw_inner': e['raw'], 'label_ev': e, 'anchors': []}
            if cur_q is None:
                cur_q = {'num': None, 'qev': None, 'slots': []}; qs.append(cur_q)
            cur_q['slots'].append(cur_slot)
        elif e['type'] == 'anchor':
            if cur_q is None:
                cur_q = {'num': None, 'qev': None, 'slots': []}; qs.append(cur_q)
            if cur_slot is None:
                cur_slot = {'label': '', 'raw_inner': '', 'label_ev': None, 'anchors': []}
                cur_q['slots'].append(cur_slot)
            cur_slot['anchors'].append(e)
    return qs

def learn_decode(events, expected_by_q):
    """Learn raw glyph label -> plain inner text from questions where active slot count == expected part count."""
    votes = collections.defaultdict(collections.Counter)
    # build raw slots without decode first (only keep raw_inner directly per label event)
    qs_raw = build_questions([dict(e) for e in events if e['type'] != 'label' or True], decode=None)
    # Above build_questions already treats raw as text; simpler: manually derive ordered active slots per q.
    cur = None; slots = []; slot = None; parent = None
    qslots = []  # list of (num_index or None, [ (raw_inner, anchors) ])
    for e in events:
        if e['type'] == 'q':
            slot = {'raw': '', 'anchors': []}
            slots = [slot]
            qslots.append({'num': e.get('num'), 'slots': slots})
            parent = None
        elif e['type'] == 'label':
            slot = {'raw': e['raw'], 'anchors': []}
            if not qslots:
                qslots.append({'num': None, 'slots': []}); slots = qslots[0]['slots']
            slots.append(slot)
        elif e['type'] == 'anchor':
            if not qslots:
                qslots.append({'num': None, 'slots': [{'raw': '', 'anchors': []}]})
            if slot is None:
                slot = {'raw': '', 'anchors': []}; qslots[-1]['slots'].append(slot)
            slot['anchors'].append(e)
    for i, q in enumerate(qslots):
        num = q['num'] if q['num'] is not None else i + 1
        rows = expected_by_q.get(num, [])
        active = [s for s in q['slots'] if s['anchors']]
        if not rows or len(active) != len(rows):
            continue
        for s, row in zip(active, rows):
            raw = s['raw']
            toks = inner_tokens(row['label'])
            if not toks and not raw:
                continue
            if raw and toks:
                votes[raw][toks[-1]] += 1
    decode = {}
    for raw, c in votes.items():
        decode[raw] = c.most_common(1)[0][0]
    return decode

def expected_parts(pid, json_data, ms_rows):
    """Return dict qnum(int) -> list of {label, marks, answer, explanation, notes}."""
    out = collections.defaultdict(list)
    ms_by = {}
    for r in ms_rows:
        m = re.match(r'^(\d{1,2})(.*)$', r['q'].strip())
        if not m:
            continue
        qn = int(m.group(1)); lbl = norm_label(m.group(2))
        ms_by[(qn, lbl)] = r
    if json_data:
        for q in json_data.get('questions', []):
            m = re.match(r'(\d+)', str(q.get('number', '')))
            if not m:
                continue
            qn = int(m.group(1))
            for p in q.get('parts', []):
                lbl = norm_label(p.get('label', ''))
                r = ms_by.get((qn, lbl))
                msrow = r or {}
                ans = clean_ms(p.get('officialAnswer') or '') or clean_ms(msrow.get('answer', ''))
                notes_parts = [clean_ms(msrow.get('partial', '')), clean_ms(msrow.get('guidance', ''))]
                notes = '\n\n'.join(x for x in notes_parts if x)
                marks = p.get('marks')
                if marks is None and r:
                    mm = re.search(r'\d+', r.get('marks', ''))
                    marks = int(mm.group(0)) if mm else None
                out[qn].append({
                    'q': qn, 'label': p.get('label', ''), 'marks': marks,
                    'answer': ans,
                    'explanation_json': p.get('explanation') or '',
                    'ms_answer': clean_ms(msrow.get('answer', '')),
                    'notes': notes,
                })
    else:
        for qn in sorted({k[0] for k in ms_by}):
            # gather in file order
            pass
        for r in ms_rows:
            m = re.match(r'^(\d{1,2})(.*)$', r['q'].strip())
            if not m:
                continue
            qn = int(m.group(1)); raw_lbl = m.group(2).strip()
            notes_parts = [clean_ms(r.get('partial', '')), clean_ms(r.get('guidance', ''))]
            notes = '\n\n'.join(x for x in notes_parts if x)
            out[qn].append({
                'q': qn, 'label': raw_lbl, 'marks': (lambda s: int(s) if s and s.isdigit() else None)(squash(r.get('marks', ''))),
                'answer': clean_ms(r.get('answer', '')),
                'explanation_json': '', 'ms_answer': clean_ms(r.get('answer', '')), 'notes': notes,
            })
    return out

def anchor_rect(a):
    if a['kind'] == 'line':
        x0, x1 = a['line']
        return {'kind': 'line', 'x': round(x0, 1), 'y': round(a['y'], 1), 'w': round(max(1.0, x1 - x0), 1), 'h': round(a.get('y1', a['y'] + 11) - a['y'], 1)}
    return {'kind': 'marks', 'x': round(a['x0'], 1), 'y': round(a['y'], 1), 'w': round(max(1.0, a['x1'] - a['x0']), 1), 'h': round(a.get('y1', a['y'] + 11) - a['y'], 1)}

def choose_anchor(anchors):
    lines = [a for a in anchors if a['kind'] == 'line']
    if lines:
        return lines[0]
    return anchors[0]

def lookup_expl(explanations, num, label):
    lbl = norm_label(label)
    for key in (f"{num}@{lbl}", str(num), f"{num}@"):
        if key in explanations:
            return explanations[key]
    suffix = f"@{num}{lbl}"
    for k, v in explanations.items():
        if k.endswith(suffix):
            return v
    return ''

def filter_readable_questions(events, exp):
    want = sorted(exp.keys())
    wi = 0
    out = []
    for e in events:
        if e['type'] != 'q':
            out.append(e); continue
        num = e.get('num')
        while wi < len(want) and want[wi] < num:
            wi += 1
        if wi < len(want) and want[wi] == num:
            out.append(e); wi += 1
    return out

def build_one(pid, paths, json_data, ms_rows, explanations, render_svg=True):
    qp_path = paths['QP']
    style, events, page_dims = extract_qp(qp_path)
    exp = expected_parts(pid, json_data, ms_rows)
    if style == 'readable':
        events = filter_readable_questions(events, exp)
    decode = learn_decode(events, exp) if style == 'obfuscated' else None
    qs = build_questions(events, decode=decode)
    if pid.startswith('9') and style == 'obfuscated':
        qs = [q for q in qs if q['qev'] is not None]
    if style == 'obfuscated':
        # Assign question numbers by aligning detected q-glyph events to the expected
        # question numbers from JSON, requiring a consistent glyph->digit mapping.
        exp_nums = sorted(exp.keys())
        qevs = [q for q in qs if q['num'] is None]
        raws = [q['qev'].get('raw', '') for q in qevs]
        diff = len(exp_nums) - len(qevs)
        chosen = None
        if diff == 0 and len(qevs) == len(exp_nums):
            chosen = exp_nums
        elif 0 < diff <= 3 and qevs:
            for skipped in itertools.combinations(range(len(exp_nums)), diff):
                sel = [n for i, n in enumerate(exp_nums) if i not in skipped]
                dmap = {}; rmap = {}; ok = True
                for r, n in zip(raws, sel):
                    ds = str(n)
                    if len(r) != len(ds):
                        ok = False; break
                    for ch, dg in zip(r, ds):
                        if ch in dmap and dmap[ch] != dg: ok = False; break
                        if dg in rmap and rmap[dg] != ch: ok = False; break
                        dmap[ch] = dg; rmap[dg] = ch
                    if not ok: break
                if ok:
                    chosen = sel; break
        if chosen:
            for q, n in zip(qevs, chosen):
                q['num'] = n
    # map question numbers: readable uses e.num; obfuscated aligned above
    num_of = []
    for i, q in enumerate(qs):
        num_of.append(q['num'] if q['num'] is not None else i + 1)
    # align per question
    placed = {}
    last_q_page = 1
    fallbacks = []
    used_pages = page_dims
    for i, q in enumerate(qs):
        num = num_of[i]
        rows = exp.get(num, [])
        if not rows:
            continue
        slots = q['slots']
        active = [s for s in slots if s['anchors']]
        mapped = [None] * len(rows)
        # 1) exact label sequence
        active_labels = [norm_label(s['label']) for s in active]
        row_labels = [norm_label(r['label']) for r in rows]
        if len(active) == len(rows) and active_labels == row_labels:
            for k in range(len(rows)):
                mapped[k] = active[k]
        elif len(active) == len(rows):
            # single-part question where QP prints no label: both empty
            for k in range(len(rows)):
                mapped[k] = active[k]
        else:
            # label-based greedy matching in order: labeled slots first (an unlabeled
            # leading slot must not steal a labeled row), then unlabeled slots
            ri = 0
            for s in active:
                l = norm_label(s['label'])
                if not l:
                    continue
                found = None
                for k in range(ri, len(rows)):
                    if norm_label(rows[k]['label']) == l and mapped[k] is None:
                        found = k; break
                if found is not None:
                    mapped[found] = s; ri = found + 1
            unlabeled = [s for s in active if not norm_label(s['label'])]
            rem_rows = [k for k in range(len(rows)) if mapped[k] is None]
            if len(unlabeled) == len(rem_rows):
                for s, k in zip(unlabeled, rem_rows):
                    mapped[k] = s
            # pair remaining leftovers if counts allow
            rem_slots = [s for s in active if s not in mapped]
            rem_rows = [k for k in range(len(rows)) if mapped[k] is None]
            if len(rem_slots) == len(rem_rows):
                for s, k in zip(rem_slots, rem_rows):
                    mapped[k] = s
            elif len(rem_rows) == 1 and len(rem_slots) >= 1:
                mapped[rem_rows[0]] = rem_slots[0]
        # build parts
        qev = q['qev'] or {}
        base_page = qev.get('page', 1)
        base_y = qev.get('y', 70)
        last_q_page = max(last_q_page, base_page)
        fb_idx = 0
        for k, row in enumerate(rows):
            expl = lookup_expl(explanations, num, row['label'])
            if not expl:
                expl = row.get('explanation_json') or ''
            slot = mapped[k]
            if slot:
                a = choose_anchor(slot['anchors'])
                rect = anchor_rect(a)
                fallback = False
            else:
                pg = base_page
                h = page_dims[pg - 1]['h'] if 0 < pg <= len(page_dims) else 792
                y = min(h - 40, base_y + 8 + fb_idx * 12)
                fb_idx += 1
                rect = {'kind': 'float', 'x': 415.0, 'y': round(y, 1), 'w': 120.0, 'h': 11.0}
                fallback = True
            placed[(num, k)] = {
                '_k': (num, k),
                'q': num, 'label': row['label'], 'marks': row.get('marks'),
                'answer': row['answer'] or ((row.get('notes') or '').strip().split('\n')[0].strip() or 'See mark scheme'),
                'notes': row['notes'],
                'explanation': expl,
                'page': (slot['anchors'] and choose_anchor(slot['anchors'])['page']) if slot else base_page,
                'anchor': rect,
                'fallback': fallback,
            }
    # include expected parts that had no q container at all (image-only pages etc.)
    unattached = []
    for num, rows in sorted(exp.items()):
        for k, row in enumerate(rows):
            key = (num, k)
            if key in placed:
                continue
            expl = lookup_expl(explanations, num, row['label']) or row.get('explanation_json') or ''
            pg = max(1, min(len(page_dims), last_q_page + 1))
            h = page_dims[pg - 1]['h'] if page_dims else 792
            unattached.append({
                '_k': (num, k),
                'q': num, 'label': row['label'], 'marks': row.get('marks'),
                'answer': row['answer'] or ((row.get('notes') or '').strip().split('\n')[0].strip() or 'See mark scheme'),
                'notes': row['notes'], 'explanation': expl,
                'page': pg, 'anchor': {'kind': 'float', 'x': 415.0, 'y': round(min(h - 40, 70), 1), 'w': 120.0, 'h': 11.0},
                'fallback': True,
            })
    for idx, p in enumerate(unattached):
        pg = p['page']
        h = page_dims[pg - 1]['h'] if 0 < pg <= len(page_dims) else 792
        p['anchor']['y'] = round(min(h - 40, 70 + (idx % 12) * 13), 1)
        placed[('u', idx)] = p
    parts = sorted(placed.values(), key=lambda p: p['_k'])
    for p in parts:
        p.pop('_k', None)
    if pid.startswith('0580_') and parts:
        # Retain visually checked placements only on the exact source PDF.
        from hashlib import sha256
        from pathlib import Path
        config = json.loads(Path(__file__).with_name('0580-anchors.json').read_text()).get(pid)
        if config and sha256(Path(qp_path).read_bytes()).hexdigest() == config['qp']:
            remaining = dict(config['fixes'])
            for part in parts:
                key = str(part['q']) + (part.get('label') or '')
                fix = remaining.pop(key, None)
                if fix:
                    if part['marks'] != fix['marks']:
                        raise ValueError(f'{pid} {key} changed marks, review its anchor')
                    part.update(page=fix['page'], anchor=fix['anchor'], fallback=False)
            if remaining:
                raise ValueError(f'{pid} missing anchor labels {list(remaining)}')
    if pid.startswith('0460_') and parts:
        saved_path = sys.path[:]
        try:
            sys.path.insert(0, 'modules/igclass/scripts/igcse0460')
            from overlay0460 import align
        finally:
            sys.path[:] = saved_path
        align(qp_path, parts)
    # title: prefer curated JSON meta, fall back to the paper id
    title = pid
    if isinstance(json_data, dict) and json_data.get('variant'):
        sess = {'March': 'March', 'June': 'June', 'November': 'November'}.get(str(json_data.get('session', '')), str(json_data.get('session', '')))
        title = f"{json_data.get('variant')} · {sess} {json_data.get('year', '')}".strip()
    else:
        m = re.match(r'^(\d{4})_([msw])(\d{2})_(\d{2})$', pid)
        sess = {'m': 'March', 's': 'June', 'w': 'November'}.get(m.group(2), '') if m else ''
        title = f"{pid[:4]}/{m.group(4)} · {sess} 20{m.group(3)}" if m else pid
    data = {
        'id': pid, 'title': title, 'style': style,
        'pageCount': len(page_dims), 'pages': page_dims,
        'parts': parts,
        'stats': {
            'total': len(parts),
            'anchored': sum(1 for p in parts if not p['fallback']),
            'fallback': sum(1 for p in parts if p['fallback']),
            'withExplanation': sum(1 for p in parts if p['explanation']),
        },
    }
    # write JSON + SVG pages next to PDF
    base_dir = os.path.dirname(qp_path)
    out_json = os.path.join(base_dir, f'{pid}.answers.json')
    with open(out_json, 'w') as fh:
        json.dump(data, fh, ensure_ascii=False)
    if render_svg:
        svg_dir = os.path.join(base_dir, f'{pid}_svg')
        os.makedirs(svg_dir, exist_ok=True)
        d = fitz.open(qp_path)
        for i, pg in enumerate(d, start=1):
            svg = pg.get_svg_image(text_as_path=True)
            if pid.startswith('9868_'):
                # The path glyphs are sufficient. Control CIDs in data-text
                # produce invalid XML character references in some editions.
                svg = re.sub(r' data-text="[^"]*"', '', svg)
            # minify inter-tag whitespace safely
            svg = re.sub(r'>\s+<', '><', svg)
            with open(os.path.join(svg_dir, f'p{i:02d}.svg.gz'), 'wb') as fh:
                fh.write(gzip.compress(svg.encode('utf-8'), compresslevel=9, mtime=0))
    return data

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--explanation-dump', default='')
    ap.add_argument('--subjects', default='igcse-0580',
                    help="igcse-0580 | igcse-other | all-igcse | comma-separated slugs")
    ap.add_argument('--papers', default='')
    ap.add_argument('--no-svg', action='store_true')
    args = ap.parse_args()
    expl = {}
    if args.explanation_dump and os.path.exists(args.explanation_dump):
        expl = json.load(open(args.explanation_dump))
    all_slugs = list_subject_slugs()
    if args.subjects == 'all-igcse':
        subjects = [x for x in all_slugs if x.startswith('igcse-')]
    elif args.subjects == 'igcse-other':
        subjects = [x for x in all_slugs if x.startswith('igcse-') and x != 'igcse-0580']
    elif args.subjects == 'all':
        subjects = all_slugs
    else:
        subjects = [x.strip() for x in args.subjects.split(',') if x.strip()]
    papers = collect_papers(subjects)
    ids = sorted(papers)
    if args.papers:
        want = {x.strip() for x in args.papers.split(',') if x.strip()}
        ids = [p for p in ids if p in want]
    done = skipped = 0
    for pid in ids:
        paths = papers[pid]
        if 'QP' not in paths:
            print('skip no QP', pid)
            skipped += 1
            continue
        jf = os.path.join(DATA, f'{pid}.json')
        jd = json.load(open(jf)) if os.path.exists(jf) else None
        # 0510 JSON groups exercises by sequence index, not printed question numbers:
        # rely on MS tables (per printed question) for its overlay parts.
        if pid.startswith('0510_'):
            jd = None
        # Digitised papers: DB explanation is complete, skip slow MS table parsing.
        # Non-digitised papers: parse MS tables for answer rows.
        ms_rows = []
        if jd is None and 'MS' in paths:
            ms_rows = parse_ms(paths['MS'])
            if pid.startswith('9'):
                ms_rows = [r for r in ms_rows if clean_ms(r['answer'])]
        d = build_one(pid, paths, jd, ms_rows, expl.get(pid, {}), render_svg=not args.no_svg)
        s = d['stats']
        print(f"{pid} {d['style']:10s} parts={s['total']} anchored={s['anchored']} fallback={s['fallback']} expl={s['withExplanation']}")
        done += 1
    print('done', done, 'skipped', skipped, 'of', len(ids))

if __name__ == '__main__':
    main()
