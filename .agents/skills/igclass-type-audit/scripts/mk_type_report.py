"""按题型审核 ledger（v1）与 fail-closed 报告。在仓库根运行。

流程：
  1. node .workbuddy/skills/igclass-type-audit/scripts/type_worklist.mjs --subject 0580 --type fill
  2. python3 .workbuddy/skills/igclass-type-audit/scripts/mk_type_report.py 0580 --type fill --init
  3. 逐题写 checks（16 列，见下方 CHECKS；explanation=解析内容，answerDisplay=答案展示），再运行
     python3 .workbuddy/skills/igclass-type-audit/scripts/mk_type_report.py 0580 --type fill
  4. 报告写到 reports/type-audit/<SUBJ>-<group>.md；结论再回写逐卷 ledger。

ledger 位置：tmp/qa-<SUBJ>/type-audit/v1/<group>.json
分组清单（输入）：tmp/qa-<SUBJ>/type-audit/v1/groups/<group>.json

fail-closed 规则：
  - 分组清单必须存在且与 ledger 的题目集合完全一致（有新增/删除题目必须用新 --ledger 复审）；
  - 每个题目的 itemHash（DB payload/content/summary/type 的 SHA-256）必须与分组清单一致，
    否则题目/规则/DB 已变化 → 证据失效，拒绝生成；
  - 依赖代码（判分引擎、组件、导入器、标签生成器等）SHA-256 变化同样拒绝生成；
  - 任何一项没有证据（证据为空）按 pending；只有 pass/na 且至少一个 pass 才算通过。
"""
import argparse
from evidence_gate import validate
import hashlib
import json
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE = ROOT / 'modules/igclass'
TAGS = {'proof', 'free_response', 'free_drawing'}
CHECKS = dict(source='原卷', marks='分数', metadata='元数据', structure='结构与图',
              positive='正例', negative='反例', blank='空白', variants='等价与边界',
              rubric='评分细则', explanation='解析', answerDisplay='答案展示', desktop='桌面', touch='触屏',
              preview='独立预览', api='真实接口', human='人工复核')
ICONS = {'pass': '✅', 'fail': '❌', 'review': '⚠️', 'pending': '⬜', 'na': '➖'}
DEPS = ['types/content.ts', 'types/grading.ts', 'types/gridDrawing.ts',
        'composables/useIgclassFormula.ts', 'components/IgclassQuestion.vue',
        'components/IgclassComposite.vue', 'components/IgclassFill.vue',
        'components/IgclassFormulaInput.vue', 'components/IgclassGridAnswer.vue',
        'components/IgclassDrawingAnswer.vue',
        'server/utils/paperImport.ts', 'server/utils/followThrough.ts',
        'server/utils/questionReviewTags.ts', 'server/api/igclass/answer.post.ts']


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def status(cell):
    if not isinstance(cell, dict) or not isinstance(cell.get('evidence'), str) or not cell['evidence'].strip():
        return 'pending'
    result = cell.get('status')
    return result if result in ICONS else 'pending'


def rollup(states):
    if 'fail' in states:
        return '需修复'
    if not states or 'pass' not in states or {'pending', 'review'}.intersection(states):
        return '待审核'
    return '通过'


def group_dir(subject):
    return ROOT / f'tmp/qa-{subject}/type-audit/v1'


def main():
    p = argparse.ArgumentParser()
    p.add_argument('subject')
    p.add_argument('--type', '-t', required=True, help='fill|drawing|transform|select|timeline|matching|multiple_choice|proof|free_response|free_drawing')
    p.add_argument('--subtype', default='', help='仅限 --type fill 的子型：formula|numeric|formula+numeric|regex|keywords|set|exact|...')
    p.add_argument('--check-only', action='store_true')
    p.add_argument('--init', action='store_true')
    p.add_argument('--ledger', type=Path)
    p.add_argument('--report', type=Path)
    p.add_argument('--full', action='store_true', help='缺口清单列出全部（默认最多 200 行）')
    p.add_argument('--dependency', action='append', default=[], help='额外依赖文件（相对仓库根）')
    args = p.parse_args()
    subject = args.subject
    if not re.fullmatch(r'[0-9]{4}', subject):
        p.error('subject 应为 4 位数字，如 0580')
    if args.subtype and args.type != 'fill':
        p.error('--subtype 仅支持 --type fill')
    if args.type in TAGS:
        group = args.type
    elif args.subtype:
        group = f'{args.type}-{args.subtype}'
    else:
        group = args.type
    gdir = group_dir(subject)
    group_file = gdir / 'groups' / f'{group}.json'
    if not group_file.is_file():
        p.error(f'缺少分组清单 {group_file.relative_to(ROOT)}；先运行 type_worklist.mjs --subject {subject} --type {args.type}' + (f' --subtype {args.subtype}' if args.subtype else ''))
    gdata = json.loads(group_file.read_text())
    items = gdata['items']
    if not items:
        p.error(f'分组 {group} 为空，无法初始化/生成报告')
    by_code = {it['code']: it for it in items}
    if len(by_code) != len(items):
        p.error('分组清单存在重复 code')
    ledger = args.ledger or gdir / f'{group}.json'
    report = args.report or ROOT / f'reports/type-audit/{subject}-{group}.md'

    if args.init:
        deps = [MODULE / d for d in DEPS]
        deps += [MODULE / d for d in ['composables/useIgclassAnswerText.ts','server/utils/hideAnswers.ts','server/utils/compositeParts.ts','components/IgclassQuestionBody.vue']]
        if args.type=='select':
            deps += [MODULE / d for d in ['components/IgclassSelect.vue','components/IgclassRichSelect.vue','types/answerSlots.ts']]
        else:
            widget=MODULE / 'components' / ('Igclass'+''.join(x.title() for x in args.type.split('_'))+'.vue')
            if widget.exists(): deps.append(widget)
        deps.append(group_file)
        deps.extend((ROOT / d).resolve() for d in args.dependency)
        record = dict(version=1, evidenceVersion=2, subject=subject, group=group, type=args.type, subtype=args.subtype or None,
                      date=str(date.today()), slug=gdata.get('slug'),
                      dependencies={str(f.relative_to(ROOT)): digest(f) for f in deps if f.is_file()},
                      notes=[], items={it['code']: dict(it, checks={}) for it in items})
        ledger.parent.mkdir(exist_ok=True, parents=True)
        with ledger.open('x') as out:
            json.dump(record, out, ensure_ascii=False, indent=1)
        print(f'{ledger}  ({len(items)} items / {gdata.get("marks", sum(i["marks"] for i in items))} marks)')
        return

    if not ledger.is_file():
        p.error(f'缺少 ledger {ledger}；先运行 --init')
    data = json.loads(ledger.read_text())
    if data.get('version') != 1 or data.get('subject') != subject or data.get('group') != group:
        p.error('ledger schema / subject / group 不匹配')
    litems = data.get('items', {})
    added = sorted(set(by_code) - set(litems))
    removed = sorted(set(litems) - set(by_code))
    if added or removed:
        p.error(f'题目集合变化（新增 {len(added)}：{added[:10]}；移除 {len(removed)}：{removed[:10]}）。用 --ledger 新路径复审。')
    changed_dep = [f for f, h in data.get('dependencies', {}).items() if not (ROOT / f).is_file() or digest(ROOT / f) != h]
    changed_item = [c for c, it in by_code.items() if litems[c].get('itemHash') != it['itemHash']]
    if changed_dep or changed_item:
        p.error(f'证据版本失效，拒绝生成。变更依赖 {changed_dep}，变更题目 {len(changed_item)}（{changed_item[:10]}）。用 --ledger 新路径复审。')
    unknown = set()
    for c, it in litems.items():
        unknown |= set(it.get('checks', {})) - set(CHECKS)
    if unknown:
        p.error('未知检查项 ' + ','.join(sorted(unknown)))

    try:
        validate(data,ROOT)
    except (ValueError,KeyError,IndexError,TypeError) as e:
        p.error(str(e))
    if args.check_only: return
    rows, details, verdicts, blockers = [], [], [], []
    sub_stats = {}
    marks_fixed = 0
    for code, it in litems.items():
        checks = it.get('checks', {})
        states = [status(checks.get(k)) for k in CHECKS]
        verdict = rollup(states)
        verdicts.append(verdict)
        marks_fixed += int(it.get('marks') or 0)
        sub = sub_stats.setdefault(it['subtype'], {'n': 0, '需修复': 0, '待审核': 0, '通过': 0})
        sub['n'] += 1
        sub[verdict] += 1
        missing = [CHECKS[k] for k, s in zip(CHECKS, states) if s != 'pass' and s != 'na']
        if verdict != '通过':
            blockers.append((code, it, verdict, ['全部未测'] if len(missing) == len(CHECKS) else missing))
        if any(s != 'pending' for s in states):
            cells = [f"`{code}`", it['paperId'], it.get('subtype', ''), str(it.get('marks', '')), *(ICONS[s] for s in states), verdict]
            rows.append('| ' + ' | '.join(cells) + ' |')
            details.append(f"### {code} · {verdict}")
            for k, s in zip(CHECKS, states):
                if s != 'pending':
                    details.append(f"- {ICONS[s]} {CHECKS[k]}　{checks[k]['evidence']}")
            details.append('')

    summary = '需修复' if '需修复' in verdicts else '待审核' if '待审核' in verdicts else '通过'
    dep_hash = hashlib.sha256(json.dumps(data['dependencies'], sort_keys=True).encode()).hexdigest()[:16]
    lines = [f'# {subject} · {group} 按题型审核报告', '',
             f"**{summary}** · {data['date']} · v1.2 · {len(litems)} 题 / {marks_fixed} 分",
             '', '，'.join(f'{v} {verdicts.count(v)}' for v in ['需修复', '待审核', '通过']),
             '', f"分组清单 `{group_file.relative_to(ROOT)}` · 证据 SHA-256 `{digest(ledger)}` · 依赖摘要 `{dep_hash}`",
             '', *data.get('notes', []), '',
             '## 子型分布', '', '| 子型 | 题数 | 需修复 | 待审核 | 通过 |', '|---|---|---|---|---|']
    for sub, st in sorted(sub_stats.items(), key=lambda kv: -kv[1]['n']):
        lines.append(f"| {sub} | {st['n']} | {st['需修复']} | {st['待审核']} | {st['通过']} |")
    lines += ['', '## 缺口（需修复 / 待审核）', '']
    limit = len(blockers) if args.full else 200
    for code, it, verdict, missing in blockers[:limit]:
        lines.append(f"- `{code}`（{it['paperId']} Q{it['question']}{it['label']} · {it.get('subtype', '')} · {it.get('marks', '')}分）{verdict}：{'、'.join(missing) if missing else '—'}")
    if len(blockers) > limit:
        lines.append(f'- …… 其余 {len(blockers) - limit} 项见 ledger `{ledger.relative_to(ROOT)}`（加 --full 展开）')
    lines += ['', '## 检查矩阵（已填证据的题目）', '',
              '✅ 有证据通过　❌ 失败　⚠️ 待复核　⬜ 未验证　➖ 不适用',
              '', '| 题目 | 卷 | 子型 | 分值 | ' + ' | '.join(CHECKS.values()) + ' | 综合 |',
              '|' + '---|' * (len(CHECKS) + 5)]
    lines += rows if rows else ['| （暂无已填证据的题目） | | | |' + ' |' * (len(CHECKS) + 1)]
    lines += ['', '## 逐题证据', ''] + (details if details else ['（暂无）'])
    report.parent.mkdir(exist_ok=True, parents=True)
    report.write_text('\n'.join(lines) + '\n')
    print(subject, group, summary, {v: verdicts.count(v) for v in ['需修复', '待审核', '通过']}, f'-> {report.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
