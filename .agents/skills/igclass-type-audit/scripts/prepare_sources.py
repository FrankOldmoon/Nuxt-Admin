#!/usr/bin/env python3
"""按题型分组清单批量抽取原卷 QP/MS 文本（调用共享 source_pdf_extract.py，不生成页面截图）。

输入：tmp/qa-<SUBJ>/type-audit/v1/groups/<group>.json（先运行 type_worklist.mjs --type ...）
输出：tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json（共享脚本默认位置）+ logs/source-<pid>.log

用法（仓库根）：
  python3 .workbuddy/skills/igclass-type-audit/scripts/prepare_sources.py 0580 --type fill
  python3 .workbuddy/skills/igclass-type-audit/scripts/prepare_sources.py 0606 --type drawing --dry-run
  python3 .workbuddy/skills/igclass-type-audit/scripts/prepare_sources.py 0580 --type free_response --only-missing
可选：--limit N 只处理前 N 道题（先小批冒烟）；--subtype 仅 fill；--out-dir 覆盖 pdf-source 目录。
退出码：有抽取失败（非零退出/产物缺失）时 1，其余 0。
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SHARED = ROOT / '.workbuddy/skills/igclass-conversion-audit/scripts/source_pdf_extract.py'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('subject')
    ap.add_argument('--type', '-t', required=True)
    ap.add_argument('--subtype', default='')
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--only-missing', action='store_true')
    ap.add_argument('--out-dir', default='')
    args = ap.parse_args()
    subject = args.subject
    group = args.type if args.type in ('proof', 'free_response', 'free_drawing') or not args.subtype else f'{args.type}-{args.subtype}'
    gfile = ROOT / f'tmp/qa-{subject}/type-audit/v1/groups/{group}.json'
    if not gfile.is_file():
        sys.exit(f'缺少分组清单 {gfile.relative_to(ROOT)}；先运行 type_worklist.mjs --subject {subject} --type {args.type}' + (f' --subtype {args.subtype}' if args.subtype else ''))
    gdata = json.loads(gfile.read_text())
    items = gdata['items']
    if args.limit:
        items = items[:args.limit]
    out_dir = Path(args.out_dir) if args.out_dir else ROOT / f'tmp/qa-{subject}/pdf-source'
    logs = ROOT / f'tmp/qa-{subject}/type-audit/v1/logs'
    logs.mkdir(parents=True, exist_ok=True)

    by_paper = {}
    for it in items:
        pid = it.get('paperId')
        if not pid or not str(it.get('question', '')).isdigit():
            print('skip (no paper/question):', it['code'])
            continue
        by_paper.setdefault(pid, set()).add(str(it['question']))
    print(f'group {group}: {len(items)} items, {len(by_paper)} papers, out_dir={out_dir.relative_to(ROOT)}')
    if args.dry_run:
        for pid, qs in sorted(by_paper.items()):
            print(f'  {pid}: q{",".join(sorted(qs, key=int))}')
        return 0

    failed, flagged, total_q = 0, 0, 0
    for pid, qs in sorted(by_paper.items()):
        qlist = sorted(qs, key=int)
        if args.only_missing:
            qlist = [q for q in qlist if not (out_dir / f'{pid}-q{q}.json').is_file()]
            if not qlist:
                print(f'{pid}: all cached ({len(qs)} q)')
                continue
        total_q += len(qlist)
        cmd = [sys.executable, str(SHARED), pid, ','.join(qlist)]
        if args.out_dir:
            cmd += ['--out-dir', str(out_dir)]
        log = logs / f'source-{pid}.log'
        with log.open('w', encoding='utf8') as fh:
            res = subprocess.run(cmd, cwd=str(ROOT), stdout=fh, stderr=subprocess.STDOUT)
        flags = {}
        missing = []
        for q in qlist:
            fp = out_dir / f'{pid}-q{q}.json'
            if not fp.is_file():
                missing.append(q)
                continue
            rec = json.loads(fp.read_text())
            if rec.get('flags'):
                flags[f'q{q}'] = rec['flags']
        total_flags = sum(len(v) for v in flags.values())
        flagged += 1 if flags else 0
        if res.returncode != 0 or missing:
            failed += 1
        print(f'{pid}: {len(qlist)} q, rc={res.returncode}, flags={total_flags}{" " + json.dumps(flags, ensure_ascii=False) if flags else ""}{" missing=" + ",".join(missing) if missing else ""} -> {log.relative_to(ROOT)}')
    print(f'summary: papers={len(by_paper)} questions={total_q} papers_with_flags={flagged} failed={failed}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
