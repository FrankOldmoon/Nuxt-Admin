#!/usr/bin/env python3
"""静态体检：papers/* 下所有已生成的 answers.json 与 SVG 页是否齐全、叠加/回退覆盖率。
用法（仓库根）：python3 .agents/skills/igclass-paper-overlay/scripts/verify_overlay.py [--subject igcse-0620]
"""
import argparse, collections, glob, json, os, sys

ap = argparse.ArgumentParser()
ap.add_argument('--subject', default='', help='只查某个学科目录，如 igcse-0620')
args = ap.parse_args()

BASE = 'modules/igclass/papers' + (f'/{args.subject}' if args.subject else '')
if args.subject and not os.path.isdir(BASE):
    candidate='modules/igclass/papers/'+args.subject.replace('-','_')
    if os.path.isdir(candidate): BASE=candidate
problems = []
stats = collections.defaultdict(lambda: {'papers': 0, 'total': 0, 'fallback': 0, 'expl': 0})
for f in sorted(glob.glob(f'{BASE}/**/*.answers.json', recursive=True)):
    d = json.load(open(f))
    pid = d.get('id', '')
    slug = pid.split('_')[0]
    st = stats[slug]
    s = d.get('stats', {})
    st['papers'] += 1
    st['total'] += s.get('total', 0)
    st['fallback'] += s.get('fallback', 0)
    st['expl'] += s.get('withExplanation', 0)
    base = os.path.dirname(f)
    svg_dir = os.path.join(base, f'{pid}_svg')
    pages = d.get('pageCount', 0)
    if not os.path.isdir(svg_dir):
        problems.append(f'{pid}: missing svg dir')
        continue
    for i in range(1, pages + 1):
        p = os.path.join(svg_dir, f'p{i:02d}.svg.gz')
        if not os.path.isfile(p) or os.path.getsize(p) == 0:
            problems.append(f'{pid}: missing svg page {i}')
    for part in d.get('parts', []):
        if not part.get('answer'):
            problems.append(f"{pid} Q{part.get('q')}{part.get('label')}: empty answer")
        a = part.get('anchor') or {}
        page = part.get('page', 0)
        if page < 1 or page > pages:
            problems.append(f"{pid} Q{part.get('q')}{part.get('label')}: bad page {page}")
        if not (0 <= a.get('x', -1) <= 700 and 0 <= a.get('y', -1) <= 900):
            problems.append(f"{pid} Q{part.get('q')}{part.get('label')}: anchor out of page {a}")

print(f'{"subject":12s} {"papers":>6s} {"parts":>6s} {"anchored":>8s} {"fallback":>8s} {"expl":>6s}')
for slug in sorted(stats):
    x = stats[slug]
    print(f'{slug:12s} {x["papers"]:6d} {x["total"]:6d} {x["total"]-x["fallback"]:8d} {x["fallback"]:8d} {x["expl"]:6d}')
if not stats: problems.append(f'No overlay files found in {BASE}')
for p in problems[:60]:
    print('PROBLEM', p)
print('total problems', len(problems))
sys.exit(1 if problems else 0)
