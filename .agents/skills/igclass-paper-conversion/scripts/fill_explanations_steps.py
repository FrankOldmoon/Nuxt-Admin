#!/usr/bin/env python3
"""Regenerate `explanation` fields in the 0580 standard (step format) for any subject.

The 0580 bank is the reference standard: every explanation is exactly

    **Step 1:** <rule / substitution / simplification>
    **Step 2:** ...
    ...
    **Answer:** <final answer, LaTeX, matching the official answer>

(each step on its own line, no blank lines, no bullets, 2-5 steps, one `**Answer:**`
line that repeats the official answer). This script produces the same structure
for any subject whose paper JSON lives in modules/igclass/server/data/papers/.

Inputs per part: printed question text (+ stem), marks, officialAnswer, and the
MS row (`markscheme`) when present.
Outputs: part['explanation'] in the paper JSON (indent=1, trailing newline).

Usage (repo root):
  python3 .agents/skills/igclass-paper-conversion/scripts/fill_explanations_steps.py \
      --papers 0606 [--write] [--force] [--overwrite] [--limit 5] [--workers 16] \
      [--report reports/0606-explanations-steps.json]
"""
import argparse
import concurrent.futures
import glob
import json
import os
import re
import time
import urllib.request

ROOT = '.'
DATA_DIR = 'modules/igclass/server/data/papers'
CACHE_DIR = 'tmp/steps-explanations'
REPORT_DEFAULT = 'reports/steps-explanations.json'

SUBJECT_NAMES = {
    '0580': 'Cambridge IGCSE Mathematics (0580)',
    '0606': 'Cambridge IGCSE Additional Mathematics (0606)',
    '0625': 'Cambridge IGCSE Physics (0625)',
    '0620': 'Cambridge IGCSE Chemistry (0620)',
    '0610': 'Cambridge IGCSE Biology (0610)',
    '0455': 'Cambridge IGCSE Economics (0455)',
    '0460': 'Cambridge IGCSE Geography (0460)',
    '0478': 'Cambridge IGCSE Computer Science (0478)',
    '0510': 'Cambridge IGCSE English as a Second Language (0510)',
    '9709': 'Cambridge International A Level Mathematics (9709)',
    '9701': 'Cambridge International A Level Chemistry (9701)',
    '9702': 'Cambridge International A Level Physics (9702)',
    '9708': 'Cambridge International A Level Economics (9708)',
    '9700': 'Cambridge International A Level Biology (9700)',
    '9696': 'Cambridge International A Level Geography (9696)',
    '9231': 'Cambridge International A Level Further Mathematics (9231)',
    '9868': 'Cambridge International A Level Thinking Skills (9868)',
    '0509': 'Cambridge IGCSE First Language Chinese (0509)',
}

# --------------------------------------------------------------------------- env


def load_env():
    env = {}
    try:
        for line in open('.env'):
            m = re.match(r'^([A-Z0-9_]+)=(.*)$', line.strip())
            if m:
                env[m.group(1)] = m.group(2).strip()
    except FileNotFoundError:
        pass
    return env


ENV = load_env()
LLM_KEY = ENV.get('LLM_API_KEY', '')
LLM_BASE = (ENV.get('LLM_BASE_URL') or 'https://tokenhub.tencentmaas.com/plan/v3').rstrip('/')
LLM_MODEL = ENV.get('LLM_MODEL') or 'deepseek/deepseek-flash'

# --------------------------------------------------------------------------- format

STEP_RE = re.compile(r'^\*\*Step (\d+):\*\*\s+\S.*$')
ANSWER_RE = re.compile(r'^\*\*Answer:\*\*\s+\S.*$')
STANDARD_RE = re.compile(
    r'^\*\*Step 1:\*\* \S[^\n]*\n(?:\*\*Step \d+:\*\* \S[^\n]*\n)+\*\*Answer:\*\* \S[^\n]*$'
)


def strip_html(text):
    """Drop <img ...> / <br> tags that the paper JSON embeds in question text."""
    return re.sub(r'<[^>]+>', ' ', str(text or '')).strip()


def clean_part_text(text):
    text = strip_html(text)
    text = re.sub(r'\n?_{2,}\s*', ' ', text)
    text = re.sub(r'[ \t]+', ' ', text)
    return text.strip()


def building_of(pid):
    return SUBJECT_NAMES.get(str(pid)[:4], 'Cambridge IGCSE / A Level')


def build_prompt(paper, q, parts):
    qn = str(q.get('number', ''))
    lines = []
    if (q.get('stem') or '').strip():
        lines.append(f'Question stem (shared by all parts):\n{clean_part_text(q["stem"])}\n')
    for i, p in parts:
        spec = p.get('answerSpec') or {}
        drawing = 'drawing' in spec or p.get('needsDiagram')
        txt = clean_part_text(p.get('text') or '')
        ms = (p.get('markscheme') or '').strip()
        block = [
            f'### Part index {i} (label "{p.get("label", "")}", {p.get("marks")} mark(s))',
            f'Question text:\n{txt}',
            f'Official answer:\n{(p.get("officialAnswer") or "").strip()}',
        ]
        if ms:
            block.append(f'Mark scheme row:\n{ms}')
        if drawing:
            block.append('This part is answered by drawing on a grid/axes: the steps must say '
                         'exactly what to draw (shape, intercepts, vertices, asymptotes, labels) '
                         'with the exact values.')
        lines.append('\n'.join(block))
    body = '\n\n'.join(lines)
    return f'''You are an experienced {building_of(paper.get("id"))} teacher writing concise step-by-step model explanations for students, shown after they submit their answer.

Paper {paper.get("id")} ({paper.get("variant")}), Question {qn}, topic: {q.get("topic", "")}.

{body}

Write one explanation for EVERY part index listed above. Requirements (strict):
- Exact structure, one line per step, NO blank lines, NO bullet points, NO headings other than these markers:
**Step 1:** ...
**Step 2:** ...
**Answer:** ...
  Use 2 to 5 steps (2 for 1-mark parts, 3-4 for 2-4 marks, up to 5 for a long part).
- Each step is one or two short sentences: name the rule/formula/definition, substitute the values, and show the simplification or arithmetic that produces the next line. A student must be able to follow every number.
- Every equation you write must be algebraically correct and must chain into the final answer: expand brackets, collect terms and check signs carefully. If a derivation is long, keep only the decisive lines rather than risky intermediate leaps.
- The final line is **Answer:** followed by the final answer only, in LaTeX, consistent with the official answer above (same value, units, rounding and form). The official answer is authoritative: never disagree with it or give a different value.
- Write ONLY the final, clean steps. Never think aloud or narrate a correction: no "...", no ellipsis, no "wait", "actually", "note:", "instead", "hmm", "let me", "recheck", "careful", "more precisely", "correcting".
- Do not mention mark codes (M1/A1/B1/D1) and do not quote the mark scheme verbatim.
- If the part refers to a diagram, graph, table or construction whose image you cannot see, describe the required reading/drawing using the values stated in the official answer.
- Use inline maths with single dollar delimiters $...$ only; NEVER use \\(...\\) or \\[...\\]. Use \\times, \\div, \\frac{{a}}{{b}}, \\sqrt{{...}}, \\pi, ^\\circ as needed.
- Currency amounts MUST escape the dollar sign as \\$ (e.g. "\\$700"), never a bare $ before a number. Every unescaped $ must pair up.
- British English. Do NOT translate into Chinese. Keep each part under about 110 words.
- Do NOT add commentary outside the JSON.

Return ONLY valid JSON mapping each part index (as a string) to its explanation string (use \\n between the marker lines):
{{{", ".join(f'"{i}": "..."' for i, _ in parts)}}}'''


# --------------------------------------------------------------------------- llm


def call_llm(prompt, timeout=150, temperature=0.1):
    body = json.dumps({
        'model': LLM_MODEL,
        'messages': [{'role': 'user', 'content': prompt}],
        'temperature': temperature,
        'max_tokens': 4000,
        'thinking': {'type': 'disabled'},
    }).encode()
    req = urllib.request.Request(
        LLM_BASE + '/chat/completions', data=body,
        headers={'content-type': 'application/json', 'authorization': 'Bearer ' + LLM_KEY},
    )
    resp = json.load(urllib.request.urlopen(req, timeout=timeout))
    text = resp['choices'][0]['message']['content'].strip()
    text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text)
    fixed = fix_json_backslashes(text)
    try:
        return json.loads(fixed)
    except json.JSONDecodeError:
        return json.loads(text)


def fix_json_backslashes(text):
    """Escape LaTeX commands for JSON while keeping the real `\\n` line-break escapes.

    Models emit `\\frac` (invalid JSON) and `\\n` for a newline in the same string.
    A backslash is doubled unless it starts a JSON escape: `\\"`, `\\\\`, or a
    `\\n` / `\\t` that is NOT followed by a letter (i.e. a line break, not `\\neq`
    / `\\times`).
    """
    out, i, n = [], 0, len(text)
    while i < n:
        ch = text[i]
        if ch != '\\':
            out.append(ch)
            i += 1
            continue
        nxt = text[i + 1] if i + 1 < n else ''
        if nxt in ('\\', '"'):
            out.append('\\' + nxt)
            i += 2
            continue
        after = text[i + 2] if i + 2 < n else ''
        if nxt in ('n', 't') and not after.isalpha():
            out.append('\\' + nxt)
            i += 2
            continue
        out.append('\\\\' + nxt)
        i += 2
    return ''.join(out)


# --------------------------------------------------------------------------- validate

SUSPICIOUS_RE = re.compile(
    r'(?:\bwait\b|\brecheck\b|\bsorry\b|\boops\b|\bhmm\b|\blet me\b|\blet us check\b|'
    r"\blet's check\b|\bactually\b|\bnote:|\bcorrecting\b|\bcareful\b|\bmore precisely\b|"
    r'\bbut the mark scheme\b|\bchecking the\b|\bis not the answer\b|\binstead\b(?!\s+of\b))',
    re.I)

MARK_CODE_RE = re.compile(r'\b[ABCDM]\d\b')
SENTENCE_RE = re.compile(r'\b(?:the|they|are|is|not|and|with|accept|points?|graph|sketch|correct|draw|shape|does)\b', re.I)
BARE_TEX_RE = re.compile(
    r'\\(?:dfrac|tfrac|frac|text|times|rightarrow|boxed|begin|left|right|mathrm|quad|leqslant|sqrt|pi)\b')


def strip_math_spans(s):
    """Remove $...$ / $$...$$ spans, respecting escaped \\$ currency."""
    out, in_math, i = [], False, 0
    while i < len(s):
        ch = s[i]
        if ch == '\\' and i + 1 < len(s):
            if not in_math:
                out.append(ch + s[i + 1])
            i += 2
            continue
        if ch == '$':
            if s[i + 1:i + 2] == '$':
                in_math = not in_math
                i += 2
                continue
            in_math = not in_math
            i += 1
            continue
        if not in_math:
            out.append(ch)
        i += 1
    return ''.join(out)


def clean_explanation(s):
    s = str(s or '').strip()
    s = re.sub(r'^(?:Explanation|Answer)\s*[:：]\s*', '', s, flags=re.I)
    s = re.sub(r'\\\[([\s\S]*?)\\\]', lambda m: '$$' + m.group(1).strip() + '$$', s)
    s = re.sub(r'\\\(([\s\S]*?)\\\)', lambda m: '$' + m.group(1).strip() + '$', s)
    s = re.sub(r'\\n(?!\w)', '\n', s)
    # some model runs emit LaTeX backslashes as JSON-escaped \u005c
    s = s.replace('\\u005c', '\\')
    s = re.sub(r'[ \t]+\n', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s).strip()
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"':
        s = s[1:-1]
    return s.strip()


def _numbers(text):
    return re.findall(r'\d+(?:\.\d+)?', text)


def _norm_answer_text(text):
    return re.sub(r'[\s${}\\]', '', str(text).replace('\\,', ''))


def validate_explanation(exp, part):
    """Check one explanation against the 0580 step standard.

    Returns (errors, warnings): errors block acceptance (retry), warnings are
    kept in the report for manual review.
    """
    errors, warnings = [], []
    if not exp:
        return ['empty'], []
    if not STANDARD_RE.match(exp):
        lines = exp.split('\n')
        if len(lines) < 2:
            return [f'not step format (single line): {exp[:90]!r}'], []
        if '\n\n' in exp:
            return ['blank line between steps'], []
        if not ANSWER_RE.match(lines[-1]):
            return [f'last line is not **Answer:**: {lines[-1][:90]!r}'], []
        if not STEP_RE.match(lines[0]):
            return [f'first line is not **Step 1:**: {lines[0][:90]!r}'], []
        bad = [l for l in lines[:-1] if not STEP_RE.match(l)]
        return [f'bad step line: {(bad[0] if bad else lines[-2])[:110]!r}'], []
    lines = exp.split('\n')
    steps = lines[:-1]
    nums = []
    for line in steps:
        m = STEP_RE.match(line)
        if not m:
            return ['non-step line'], []
        nums.append(int(m.group(1)))
    if nums != list(range(1, len(nums) + 1)):
        errors.append(f'steps not sequential: {nums}')
    if len(nums) < 2:
        errors.append(f'only {len(nums)} step(s), need at least 2')
    if len(nums) > 6:
        errors.append(f'too many steps ({len(nums)})')
    if len(exp) > 1100:
        errors.append(f'too long ({len(exp)})')
    elif len(exp) > 900:
        warnings.append(f'long ({len(exp)})')
    if len(exp) < 30:
        errors.append('too short')
    if '...' in exp or '…' in exp:
        errors.append('ellipsis in text')
    if '\\u005c' in exp:
        errors.append('JSON-escaped backslash (\\u005c) in LaTeX')
    if '\ufffd' in exp:
        errors.append('replacement char')
    if re.search(r'[\x00-\x08\x0b-\x1f]', exp):
        errors.append('control char (mis-parsed backslash escape)')
    m = SUSPICIOUS_RE.search(exp)
    if m:
        errors.append(f'self-correction / meta wording: {m.group(0)!r}')
    m = MARK_CODE_RE.search(exp)
    if m:
        errors.append(f'mark code leaked: {m.group(0)!r}')
    if re.search(r'[\u4e00-\u9fa5]', exp):
        errors.append('chinese characters')
    dollars = len(re.findall(r'(?<!\\)\$', exp))
    if dollars % 2:
        errors.append('unbalanced $')
    stripped = strip_math_spans(exp.replace('\\\\[', '').replace('\\\\]', ''))
    if BARE_TEX_RE.search(stripped):
        errors.append('bare LaTeX outside $...$')
    if re.search(r'\\\(|\\\)|\\\[|\\\]', exp):
        errors.append('bracket math delimiter')
    # answer line must stay consistent with the official answer (numeric values)
    ans = lines[-1][len('**Answer:**'):].strip()
    official = str(part.get('officialAnswer') or '')
    off_nums = _numbers(re.sub(r'log_?\{?10\}?', 'log', official))
    # sentence-like official answers (mark-scheme prose) carry incidental numbers
    if off_nums and len(official) < 160 and not SENTENCE_RE.search(official):
        flat_ans = _norm_answer_text(ans)
        missing = [n for n in off_nums if n not in flat_ans and n.rstrip('0').rstrip('.') not in flat_ans]
        if missing and len(missing) == len(off_nums):
            warnings.append(f'answer line may not match official numbers {off_nums} (got {ans[:80]!r})')
    return errors, warnings


# --------------------------------------------------------------------------- cache


def cache_path(pid, qn):
    safe = re.sub(r'[^0-9a-zA-Z_-]', '_', str(qn))
    return f'{CACHE_DIR}/{pid}_q{safe}.json'


def labels_of(parts):
    return {i: (p.get('label') or '') for i, p in parts}


def explain_question(pid, paper, q, parts, force=False):
    cp = cache_path(pid, q.get('number'))
    want = labels_of(parts)
    if not force and os.path.exists(cp):
        try:
            cached = json.load(open(cp))
            if cached.get('labels') == want and all(str(i) in cached.get('expl', {}) for i, _ in parts):
                return cached['expl'], cached.get('warnings') or []
        except Exception:
            pass
    prompt = build_prompt(paper, q, parts)
    last_err = None
    for attempt in range(3):
        try:
            raw = call_llm(prompt, temperature=0.1 if attempt == 0 else 0.45)
            if not isinstance(raw, dict):
                raise ValueError('model output is not a JSON object')
            out, problems, soft = {}, [], []
            for i, p in parts:
                val = raw.get(str(i))
                if not isinstance(val, str):
                    problems.append(f'index {i}: missing')
                    continue
                exp = clean_explanation(val)
                errs, warns = validate_explanation(exp, p)
                for e in errs:
                    problems.append(f'index {i}: {e}')
                for w in warns:
                    soft.append(f'index {i}: {w}')
                out[str(i)] = exp
            if problems:
                raise ValueError('; '.join(problems[:4]))
            if soft and attempt == 0:
                # one corrective retry when only soft warnings remain
                raise ValueError('; '.join(soft[:4]))
            os.makedirs(CACHE_DIR, exist_ok=True)
            json.dump({'labels': want, 'expl': out, 'warnings': soft}, open(cp, 'w'), ensure_ascii=False, indent=1)
            return out, soft
        except Exception as exc:
            last_err = exc
            time.sleep(1.5 + attempt * 2)
    raise RuntimeError(f'{pid} Q{q.get("number")}: {last_err}')


# --------------------------------------------------------------------------- driver


def process_paper(pid, args):
    data = json.load(open(f'{DATA_DIR}/{pid}.json'))
    result = {'pid': pid, 'questions': 0, 'parts': 0, 'skipped': 0, 'errors': [], 'warnings': []}
    for q in data['questions']:
        parts = []
        for i, p in enumerate(q.get('parts', [])):
            cur = (p.get('explanation') or '').strip()
            errs, _ = validate_explanation(cur, p)
            ok = bool(STANDARD_RE.match(cur)) and not errs
            if ok and not args.overwrite and not args.force:
                result['skipped'] += 1
                continue
            parts.append((i, p))
        if args.limit and result['parts'] >= args.limit:
            break
        if not parts:
            continue
        result['questions'] += 1
        try:
            exps, soft = explain_question(pid, data, q, parts, force=args.force)
        except Exception as exc:
            result['errors'].append(str(exc))
            continue
        for w in soft:
            result['warnings'].append(f'Q{q.get("number")}: {w}')
        for i, p in parts:
            exp = exps[str(i)]
            p['explanation'] = exp
            result['parts'] += 1
    if args.write and result['parts']:
        with open(f'{DATA_DIR}/{pid}.json', 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
            f.write('\n')
    return result


def resolve_papers(spec):
    out = []
    for token in [t.strip() for t in spec.split(',') if t.strip()]:
        if re.match(r'^\d{4}(_[msw]\d\d_\d{2})?$', token):
            out += sorted(os.path.basename(f)[:-5] for f in glob.glob(f'{DATA_DIR}/{token}*.json'))
        else:
            out.append(token)
    seen, uniq = set(), []
    for p in out:
        if p not in seen:
            seen.add(p)
            uniq.append(p)
    return uniq


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--papers', required=True, help='prefix like 0606 / 0606_m25_12, comma separated')
    ap.add_argument('--write', action='store_true')
    ap.add_argument('--force', action='store_true', help='ignore question cache')
    ap.add_argument('--overwrite', action='store_true', help='regenerate even when already standard')
    ap.add_argument('--limit', type=int, default=0, help='stop after N parts per paper (debug)')
    ap.add_argument('--workers', type=int, default=12)
    ap.add_argument('--report', default=REPORT_DEFAULT)
    args = ap.parse_args()

    pids = resolve_papers(args.papers)
    if not pids:
        raise SystemExit(f'no papers matched {args.papers!r}')
    os.makedirs(os.path.dirname(args.report) or '.', exist_ok=True)
    summary, t0 = [], time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(process_paper, pid, args): pid for pid in pids}
        for fut in concurrent.futures.as_completed(futs):
            pid = futs[fut]
            try:
                res = fut.result()
            except Exception as exc:
                print(f'[ERR] {pid}: {exc}', flush=True)
                summary.append({'pid': pid, 'error': str(exc)})
                continue
            print(f"{pid}: questions={res['questions']} parts={res['parts']} "
                  f"kept={res['skipped']} errors={len(res['errors'])}", flush=True)
            if res['errors']:
                print('    ', res['errors'][:2], flush=True)
            summary.append(res)
    total_parts = sum(r.get('parts', 0) for r in summary)
    total_errors = sum(len(r.get('errors', [])) for r in summary) + sum(1 for r in summary if r.get('error'))
    report = {
        'papers': summary,
        'totalPartsWritten': total_parts,
        'totalErrors': total_errors,
        'elapsedSec': round(time.time() - t0, 1),
    }
    json.dump(report, open(args.report, 'w'), ensure_ascii=False, indent=1)
    print(f'TOTAL parts {total_parts}, errors {total_errors}, meta {args.report} ({report["elapsedSec"]}s)')


if __name__ == '__main__':
    main()
