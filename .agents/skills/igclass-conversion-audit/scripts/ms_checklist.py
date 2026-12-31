#!/usr/bin/env python3
"""逐题 MS 对照清单（配合 source_pdf_extract.py 从 MS PDF 抽取的逐题文本人工核对）。

对每套卷导出 `tmp/qa-<SUBJ>/ms-checklist/<pid>.md`：
  题号 / 小问 / 分数 / officialAnswer / markscheme Answer 行 / explanation 有无
并自动标出可疑项：
  - officialAnswer 与 markscheme 的 `**Answer:**` 行明显不一致（ans-ms-mismatch）
  - part marks 与 markscheme `**Marks:** n` 不一致（marks-mismatch）
  - explanation 为空（no-explanation）
  - markscheme 为空或没有 Answer 行（no-ms-answer）
用法：python3 ms_checklist.py <pid> [<pid> ...]  或  --all-0580
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
PAPER_DIR = os.path.join(ROOT, 'modules/igclass/server/data/papers')
def out_dir_for(pid):
    subj = str(pid or '').split('_')[0] or '0580'
    return os.path.join(ROOT, 'tmp', f'qa-{subj}', 'ms-checklist')


def norm(t):
    t = re.sub(r'\\[a-zA-Z]+', ' ', str(t or ''))
    t = t.lower()
    t = re.sub(r'\\[a-zA-Z]+', ' ', t)
    return re.sub(r'[^a-z0-9]+', '', t)


def ms_answer_line(ms):
    m = re.search(r'\*\*Answer:\*\*\s*(.+)', str(ms or ''))
    return m.group(1).strip() if m else ''


def ms_marks(ms):
    m = re.search(r'\*\*Marks:\*\*\s*(\d+)', str(ms or ''))
    return int(m.group(1)) if m else None


def answer_matches(official, ms_line):
    a, b = norm(official), norm(ms_line)
    if not a or not b:
        return True
    if a in b or b in a:
        return True
    aw = set(re.findall(r'[a-z0-9]{2,}', str(official or '').lower()))
    bw = set(re.findall(r'[a-z0-9]{2,}', ms_line.lower()))
    if not aw:
        return True
    return len(aw & bw) / len(aw) >= 0.6


def run(pid):
    d = json.load(open(os.path.join(PAPER_DIR, f'{pid}.json'), encoding='utf8'))
    lines = [f'# {pid} 逐题 MS 对照清单', '', '> 与 `source_pdf_extract.py <pid> <q>` 抽出的 MS 逐行文本对照使用。', '']
    rows = []
    flagged = 0
    for q in d.get('questions', []):
        qn = str(q['number'])
        for p in q.get('parts', []):
            ans = p.get('officialAnswer')
            ms = p.get('markscheme') or ''
            expl = p.get('explanation') or ''
            marks = int(p.get('marks') or 0)
            flags = []
            if not str(expl).strip():
                flags.append('no-explanation')
            if not str(ms).strip():
                flags.append('no-markscheme')
            else:
                al = ms_answer_line(ms)
                if not al:
                    flags.append('no-ms-answer')
                elif not answer_matches(ans, al):
                    flags.append('ans-ms-mismatch')
                mm = ms_marks(ms)
                if mm is not None and mm != marks and p.get('answerSpec', {}).get('allowPartial') is not True and 'rubric' not in (p.get('answerSpec') or {}):
                    flags.append(f'marks-mismatch({marks}vs{mm})')
            if flags:
                flagged += 1
            rows.append((qn, p.get('label', ''), marks, str(ans or '')[:120], ms_answer_line(ms)[:120],
                         'yes' if str(expl).strip() else 'NO', ','.join(flags)))
    lines += ['| 题号 | 小问 | 分 | officialAnswer | MS Answer 行 | 解析 | 标记 |', '|---|---|---|---|---|---|---|']
    for r in rows:
        lines.append('| ' + ' | '.join(str(x).replace('|', '\\|') for x in r) + ' |')
    od = out_dir_for(pid)
    os.makedirs(od, exist_ok=True)
    open(os.path.join(od, f'{pid}.md'), 'w', encoding='utf8').write('\n'.join(lines) + '\n')
    return rows, flagged


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all-0580' in sys.argv:
        args = sorted(os.path.basename(x)[:-5] for x in glob.glob(os.path.join(PAPER_DIR, '0580_*.json')))
    total_flag = 0
    for pid in args:
        try:
            rows, flagged = run(pid)
        except Exception as e:  # noqa: BLE001
            print(f'{pid}: ERROR {e}')
            continue
        total_flag += flagged
        if flagged:
            print(f'== {pid}: {flagged}/{len(rows)} 小问有标记')
            for r in rows:
                if r[-1]:
                    print(f"   Q{r[0]}{r[1]} marks={r[2]} | ans={r[3][:50]} | ms={r[4][:50]} | {r[-1]}")
    print('TOTAL flagged parts:', total_flag)


if __name__ == '__main__':
    main()
