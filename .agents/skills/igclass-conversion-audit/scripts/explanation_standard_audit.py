#!/usr/bin/env python3
"""Audit past-paper `explanation` fields against the 0580 step standard.

Reference standard (0580 bank, 5523/5523 parts): every explanation is exactly

    **Step 1:** <rule / substitution / simplification>
    **Step 2:** ...
    ...
    **Answer:** <final answer in LaTeX, consistent with the official answer>

one line per step, no blank lines, no bullets, 2-6 steps, one **Answer:** line.

Usage (repo root):
  python3 .agents/skills/igclass-conversion-audit/scripts/explanation_standard_audit.py \
      [--papers 0606,0625] [--all] [--report reports/explanations-standard.json] [--show 20]

Exit code 1 when any part violates the standard.
"""
import argparse
import glob
import json
import os
import re
import sys
from collections import Counter

DATA_DIR = 'modules/igclass/server/data/papers'

STEP_RE = re.compile(r'^\*\*Step (\d+):\*\*\s+\S.*$')
ANSWER_RE = re.compile(r'^\*\*Answer:\*\*\s+\S.*$')
STANDARD_RE = re.compile(
    r'^\*\*Step 1:\*\* \S[^\n]*\n(?:\*\*Step \d+:\*\* \S[^\n]*\n)+\*\*Answer:\*\* \S[^\n]*$'
)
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


def numbers(text):
    return re.findall(r'\d+(?:\.\d+)?', text)


HARD_KINDS = {
    'empty', 'not_step_format', 'step_numbering', 'too_few_steps', 'too_many_steps',
    'too_long', 'unbalanced_dollar', 'bracket_delimiter', 'bare_tex', 'control_char',
    'chinese', 'escaped_backslash',
}


def check_part(exp, part):
    """Return list of dicts {kind, detail, severity} for one explanation.

    'error' = breaks the 0580 step standard (format / structure / rendering).
    'warn'  = style or consistency issue worth a manual look (ellipsis, mark codes,
              answer line wording, meta wording).
    """
    issues = []

    def add(kind, detail=''):
        issues.append({'kind': kind, 'detail': detail,
                       'severity': 'error' if kind in HARD_KINDS else 'warn'})

    exp = (exp or '').strip()
    if not exp:
        add('empty')
        return issues
    if not STANDARD_RE.match(exp):
        lines = exp.split('\n')
        if len(lines) < 2:
            add('not_step_format', 'single line')
        elif '\n\n' in exp:
            add('not_step_format', 'blank line between steps')
        elif not ANSWER_RE.match(lines[-1]):
            add('not_step_format', 'last line is not **Answer:**')
        elif not STEP_RE.match(lines[0]):
            add('not_step_format', 'first line is not **Step 1:**')
        else:
            bad = [l for l in lines[:-1] if not STEP_RE.match(l)]
            add('not_step_format', f'extra line: {(bad or [""])[0][:80]}')
        return issues
    lines = exp.split('\n')
    nums = [int(STEP_RE.match(l).group(1)) for l in lines[:-1]]
    if nums != list(range(1, len(nums) + 1)):
        add('step_numbering', str(nums))
    if len(nums) < 2:
        add('too_few_steps', str(len(nums)))
    if len(nums) > 6:
        add('too_many_steps', str(len(nums)))
    if len(exp) > 1100:
        add('too_long', str(len(exp)))
    if len(exp) < 30:
        add('too_short', str(len(exp)))
    if '...' in exp or '…' in exp:
        add('ellipsis')
    if '\\u005c' in exp:
        add('escaped_backslash', 'JSON-escaped \\u005c in LaTeX')
    if '\ufffd' in exp or re.search(r'[\x00-\x08\x0b-\x1f]', exp):
        add('control_char')
    m = SUSPICIOUS_RE.search(exp)
    if m:
        add('meta_wording', m.group(0))
    m = MARK_CODE_RE.search(exp)
    if m:
        add('mark_code', m.group(0))
    if re.search(r'[\u4e00-\u9fa5]', exp):
        add('chinese')
    if len(re.findall(r'(?<!\\)\$', exp)) % 2:
        add('unbalanced_dollar')
    stripped = strip_math_spans(exp.replace('\\\\[', '').replace('\\\\]', ''))
    if BARE_TEX_RE.search(stripped):
        add('bare_tex')
    if re.search(r'\\\(|\\\)|\\\[|\\\]', exp):
        add('bracket_delimiter')
    ans = lines[-1][len('**Answer:**'):].strip()
    official = str(part.get('officialAnswer') or '')
    off_nums = numbers(re.sub(r'log_?\{?10\}?', 'log', official))
    if off_nums and len(official) < 160 and not SENTENCE_RE.search(official):
        flat = re.sub(r'[\s${}\\]', '', ans.replace('\\,', ''))
        missing = [n for n in off_nums if n not in flat and n.rstrip('0').rstrip('.') not in flat]
        if missing and len(missing) == len(off_nums):
            add('answer_mismatch', f'official {off_nums} not in answer {ans[:60]!r}')
    return issues


def audit_papers(pids):
    out = {}
    for pid in pids:
        path = f'{DATA_DIR}/{pid}.json'
        if not os.path.exists(path):
            continue
        data = json.load(open(path))
        rows, kinds, errors, warnings = [], Counter(), 0, 0
        total = 0
        for q in data.get('questions', []):
            for p in q.get('parts', []):
                total += 1
                bad = check_part(p.get('explanation'), p)
                for issue in bad:
                    kinds[issue['kind']] += 1
                if any(i['severity'] == 'error' for i in bad):
                    errors += 1
                elif bad:
                    warnings += 1
                for issue in bad:
                    rows.append({
                        'paper': pid, 'question': q.get('number'), 'label': p.get('label'),
                        'kind': issue['kind'], 'detail': issue['detail'], 'severity': issue['severity'],
                    })
        out[pid] = {'parts': total, 'errorParts': errors, 'warnParts': warnings,
                    'kinds': dict(kinds), 'violations': rows}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--papers', default='', help='comma separated prefixes/ids, e.g. 0606,0580_m22_12')
    ap.add_argument('--all', action='store_true', help='audit every subject bank')
    ap.add_argument('--report', default='')
    ap.add_argument('--show', type=int, default=15)
    args = ap.parse_args()

    if args.all:
        pids = sorted(os.path.basename(f)[:-5] for f in glob.glob(f'{DATA_DIR}/*_*.json'))
    elif args.papers:
        pids = []
        for token in [t.strip() for t in args.papers.split(',') if t.strip()]:
            matches = sorted(os.path.basename(f)[:-5] for f in glob.glob(f'{DATA_DIR}/{token}*.json'))
            pids += matches or [token]
    else:
        ap.error('pass --papers or --all')

    res = audit_papers(pids)
    subj = {}
    for pid, r in res.items():
        subj.setdefault(pid[:4], {'papers': 0, 'parts': 0, 'errorParts': 0, 'warnParts': 0})
        subj[pid[:4]]['papers'] += 1
        subj[pid[:4]]['parts'] += r['parts']
        subj[pid[:4]]['errorParts'] += r['errorParts']
        subj[pid[:4]]['warnParts'] += r['warnParts']

    print(f'{len(res)} papers audited')
    for code in sorted(subj):
        s = subj[code]
        print(f"  {code}: papers={s['papers']} parts={s['parts']} "
              f"errors={s['errorParts']} warnings={s['warnParts']}")
    shown = 0
    for pid, r in res.items():
        for v in r['violations']:
            if v['severity'] != 'error':
                continue
            if shown >= args.show:
                break
            print(f"  {v['paper']} Q{v['question']}{v['label'] or ''} [{v['kind']}] {v['detail'][:110]}")
            shown += 1
    if args.report:
        os.makedirs(os.path.dirname(args.report) or '.', exist_ok=True)
        json.dump(res, open(args.report, 'w'), ensure_ascii=False, indent=1)
        print('report ->', args.report)
    sys.exit(1 if any(r['errorParts'] for r in res.values()) else 0)


if __name__ == '__main__':
    main()
