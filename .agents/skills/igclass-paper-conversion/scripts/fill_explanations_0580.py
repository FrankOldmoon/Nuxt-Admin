#!/usr/bin/env python3
"""Generate worked `explanation` text for IGCSE 0580 paper JSON parts.

For each question (all of its parts at once) the project LLM gateway writes a
concise English model explanation from:
- the printed question text (with blanks),
- the official mark-scheme answer (`officialAnswer`),
- the detailed MS row (`markscheme`: Answer / Marks / Partial Marks / Guidance).

Cache: tmp/0580-explanations/<pid>_q<number>.json (one file per question).
Writing: part['explanation'] in server/data/papers/<pid>.json (indent=1).

Usage:
  python3 .agents/skills/igclass-paper-conversion/scripts/fill_explanations_0580.py \
      --papers 0580_m22_12 [--write] [--force] [--workers 10] [--report ...]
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
CACHE_DIR = 'tmp/0580-explanations'
REPORT_DEFAULT = 'reports/0580-explanations.json'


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


def build_prompt(data, q, parts):
    """Prompt for one question (all its not-yet-explained parts)."""
    qn = str(q.get('number', ''))
    lines = []
    for i, p in parts:
        txt = re.sub(r'\n*_{2,}\s*$', '', (p.get('text') or '')).strip()
        ms = (p.get('markscheme') or '').strip()
        lines.append(
            f'### Part index {i} (label "{p.get("label", "")}", {p.get("marks")} mark(s))\n'
            f'Question text:\n{txt}\n'
            f'Official answer:\n{(p.get("officialAnswer") or "").strip()}\n'
            + (f'Mark scheme row:\n{ms}\n' if ms else '')
        )
    body = '\n'.join(lines)
    return f'''You are an experienced Cambridge IGCSE Mathematics (0580) teacher writing concise worked explanations for students, to be shown after they submit their answer.

Paper {data.get('id')} ({data.get('variant')}), Question {qn}, topic: {q.get('topic', '')}.

{body}

Write one explanation for EVERY part index listed above. Requirements:
- Write in English, 1-4 sentences or short steps per part (no headings, no bullet lists unless genuinely needed).
- Show the method and the key calculation(s) that lead to the official answer; make the final answer consistent with the official answer above. The official answer is authoritative: never disagree with it or write an answer different from it.
- Write ONLY the final, clean explanation. Do NOT think aloud or narrate a correction path: never write "...instead", "correcting", "careful", "checking the ...", "more precisely", "but the mark scheme", or a question mark about your own working. If your first idea does not match the official answer, discard it silently from the first word and present ONLY the method that leads to the official answer.
- Stay concise: at most about 120 words per part.
- Use inline LaTeX with dollar delimiters: $...$ (NEVER use \\(...\\) or \\[...\\]). Use \\times, \\div, \\frac{{a}}{{b}}, \\sqrt{{...}}, \\pi, ^\\circ as needed.
- Dollar amounts MUST escape the currency sign as \\$ (e.g. "\\$700", "worth \\$805"), never write a bare $ before a number as currency. Every math span opens and closes with a single unescaped $, and the total number of unescaped $ must be even.
- If the part refers to a diagram, graph, table or construction (and the image is not visible), describe the required reading/drawing steps using the values stated in the official answer and mark scheme.
- Do not mention mark codes (M1/A1/B1) or quote the mark scheme verbatim.
- Do NOT translate into Chinese. Do NOT add commentary outside the JSON.

Return ONLY valid JSON mapping each part index (as a string) to its explanation:
{{{", ".join(f'"{i}": "..."' for i, _ in parts)}}}'''


def call_llm(prompt, timeout=120, temperature=0.1):
    body = json.dumps({
        'model': LLM_MODEL,
        'messages': [{'role': 'user', 'content': prompt}],
        'temperature': temperature,
        'max_tokens': 3000,
        'thinking': {'type': 'disabled'},
    }).encode()
    req = urllib.request.Request(
        LLM_BASE + '/chat/completions', data=body,
        headers={'content-type': 'application/json', 'authorization': 'Bearer ' + LLM_KEY},
    )
    resp = json.load(urllib.request.urlopen(req, timeout=timeout))
    text = resp['choices'][0]['message']['content'].strip()
    text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text)
    # Models sometimes emit LaTeX with a single backslash (\frac, \times, \$)
    # which is invalid JSON or silently mis-parsed (\t -> tab, \f -> formfeed).
    # Double every lone backslash, leaving \" and already-doubled \\ intact.
    fixed = re.sub(r'(?<!\\)\\(?!\\|")', r'\\\\', text)
    if fixed != text:
        try:
            return json.loads(fixed)
        except json.JSONDecodeError:
            pass
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return json.loads(fixed)


SUSPICIOUS_RE = re.compile(
    r'(?:\bwait\b|\brecheck\b|\bsorry\b|\boops\b|\bhmm\b|\blet me\b|\blet us check\b|'
    r"\blet's check\b|\bNo —|\bNo, that\b|\bNo\?\b|"
    r'\bcorrecting\b|\bcorrectly,\b|\bcorrect result\b|\bcorrect combination\b|\bcareful\b|'
    r'\bmore precisely\b|\bnot matching\b|\bnot consistent\b|\bdoes not match\b|'
    r'\binstead use\b|\binstead,\s|\binstead the\b|\binstead keep\b|\bis not the answer\b|'
    r'\bbut the mark scheme\b|\bas stated in the mark scheme\b|\bchecking the\b|'
    r'\?\s*This equals\b|\?\s*Checking\b|\bis impossible;\s)',
    re.I)


def clean_explanation(s):
    s = str(s or '').strip()
    if not s:
        return ''
    s = re.sub(r'^(?:Explanation|Answer)\s*[::]\s*', '', s, flags=re.I)
    # bracket math delimiters -> dollar delimiters
    s = re.sub(r'\\\[([\s\S]*?)\\\]', lambda m: '$$' + m.group(1).strip() + '$$', s)
    s = re.sub(r'\\\(([\s\S]*?)\\\)', lambda m: '$' + m.group(1).strip() + '$', s)
    s = s.replace('\\n', '\n')
    s = re.sub(r'[ \t]+\n', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s).strip()
    # strip surrounding quotes the model sometimes adds
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"':
        s = s[1:-1]
    return s.strip()


def validate_explanations(raw, parts):
    out = {}
    if not isinstance(raw, dict):
        raise ValueError('model output is not a JSON object')
    for i, p in parts:
        val = raw.get(str(i))
        if not isinstance(val, str):
            raise ValueError(f'missing explanation for index {i}')
        exp = clean_explanation(val)
        if len(exp) < 8:
            raise ValueError(f'explanation too short for index {i}: {exp!r}')
        if '\ufffd' in exp:
            raise ValueError(f'replacement char in index {i}')
        if re.search(r'[\x00-\x08\x0b-\x1f]', exp):
            raise ValueError(f'control char in index {i} (mis-parsed backslash escape)')
        m = SUSPICIOUS_RE.search(exp)
        if m:
            raise ValueError(f'self-correction/thinking aloud in index {i}: {m.group(0)!r}')
        if len(exp) > 1100:
            raise ValueError(f'explanation too long in index {i} ({len(exp)})')
        if len(re.findall(r'(?<!\\)\$', exp)) % 2:
            raise ValueError(f'unbalanced $ in index {i}: {exp[:120]!r}')
        out[str(i)] = exp
    return out


def cache_path(pid, qn):
    safe = re.sub(r'[^0-9a-zA-Z_-]', '_', str(qn))
    return f'{CACHE_DIR}/{pid}_q{safe}.json'


def explain_question(pid, data, q, parts, force=False):
    cp = cache_path(pid, q.get('number'))
    if not force and os.path.exists(cp):
        try:
            cached = json.load(open(cp))
            if all(str(i) in cached and cached[str(i)] for i, _ in parts):
                return cached
        except Exception:
            pass
    prompt = build_prompt(data, q, parts)
    last_err = None
    for attempt in range(3):
        try:
            raw = call_llm(prompt, temperature=0.1 if attempt == 0 else 0.5)
            out = validate_explanations(raw, parts)
            os.makedirs(CACHE_DIR, exist_ok=True)
            json.dump(out, open(cp, 'w'), ensure_ascii=False, indent=1)
            return out
        except Exception as exc:
            last_err = exc
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f'{pid} Q{q.get("number")}: {last_err}')


def process_paper(pid, args):
    data = json.load(open(f'{DATA_DIR}/{pid}.json'))
    result = {'pid': pid, 'questions': 0, 'parts': 0, 'errors': [], 'warnings': []}
    for q in data['questions']:
        parts = [(i, p) for i, p in enumerate(q.get('parts', []))
                 if args.overwrite or not (p.get('explanation') or '').strip()]
        if not parts:
            continue
        result['questions'] += 1
        try:
            exps = explain_question(pid, data, q, parts, force=args.force)
        except Exception as exc:
            result['errors'].append(str(exc))
            continue
        for i, p in parts:
            exp = exps[str(i)]
            p['explanation'] = exp
            result['parts'] += 1
            # simple sanity warnings (kept in report, not fatal)
            dollars = len(re.findall(r'(?<!\\)\$', exp))
            if dollars % 2:
                result['warnings'].append(f'Q{q.get("number")} part {i}: unbalanced $')
            if '\\(' in exp or '\\[' in exp:
                result['warnings'].append(f'Q{q.get("number")} part {i}: bracket math delimiter')
            if len(exp) > 900:
                result['warnings'].append(f'Q{q.get("number")} part {i}: long ({len(exp)})')
    if args.write and result['parts']:
        with open(f'{DATA_DIR}/{pid}.json', 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
            f.write('\n')
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--papers', default='', help='comma separated ids; empty = all 0580')
    ap.add_argument('--write', action='store_true')
    ap.add_argument('--force', action='store_true', help='ignore question cache')
    ap.add_argument('--overwrite', action='store_true', help='regenerate even if explanation exists')
    ap.add_argument('--workers', type=int, default=10)
    ap.add_argument('--report', default=REPORT_DEFAULT)
    args = ap.parse_args()

    if args.papers:
        pids = [p.strip() for p in args.papers.split(',') if p.strip()]
    else:
        pids = sorted(os.path.basename(f)[:-5] for f in glob.glob(f'{DATA_DIR}/0580_*.json'))
    os.makedirs(os.path.dirname(args.report) or '.', exist_ok=True)
    summary = []
    t0 = time.time()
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
            print(f"{pid}: questions={res['questions']} parts={res['parts']} errors={len(res['errors'])} warnings={len(res['warnings'])}", flush=True)
            if res['errors']:
                print('   ', res['errors'][:2], flush=True)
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
    print(f'TOTAL parts written {total_parts}, errors {total_errors} in {len(summary)} papers ({report["elapsedSec"]}s) -> {args.report}')


if __name__ == '__main__':
    main()
