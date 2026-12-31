"""v8 review ledger and fail-closed report. Run from the repository root."""
import argparse
import hashlib
import json
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE = ROOT / 'modules/igclass'
PAPERS = MODULE / 'server/data/papers'
CHECKS = dict(source='原卷', marks='分数', metadata='元数据', structure='结构与图',
              positive='正例', negative='反例', blank='空白', variants='等价与边界',
              rubric='评分细则', explanation='解析', desktop='桌面', touch='触屏',
              preview='独立预览', api='真实接口', human='人工复核')
ICONS = {'pass':'✅', 'fail':'❌', 'review':'⚠️', 'pending':'⬜', 'na':'➖'}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('pid')
    parser.add_argument('--init', action='store_true')
    parser.add_argument('--dependency', action='append', default=[])
    parser.add_argument('--ledger', type=Path)
    args = parser.parse_args()
    pid = args.pid
    if not re.fullmatch(r'[0-9]{4}_[a-z][0-9]{2}_[0-9]{2}', pid):
        parser.error('Expected paper ID such as 0580_w25_12')
    subject = pid[:4]
    slug = ('alevel-' if subject.startswith('9') else 'igcse-') + subject
    ledger = args.ledger or ROOT / f'tmp/qa-{subject}/v8/{pid}/review.json'
    src = PAPERS / (pid + '.json')
    paper = json.loads(src.read_text())
    parts = {}
    titles = {}
    for q in paper['questions']:
        for p in q['parts']:
            key = str(q['number']) + p.get('label', '')
            if key in parts:
                parser.error('duplicate part ' + key)
            titles[key] = key if len(q['parts']) > 1 else str(q['number'])
            material = {k: v for k, v in q.items() if k != 'parts'}
            parts[key] = dict(number=q['number'], marks=p['marks'], version=fingerprint([material,p]))
    if not parts:
        parser.error('empty paper')
    if args.dependency and not args.init:
        parser.error('--dependency only applies to --init')
    if args.init:
        deps = [MODULE / f for f in ('types/content.ts', 'types/grading.ts', 'types/gridDrawing.ts',
                'composables/useIgclassFormula.ts','components/IgclassQuestion.vue',
                'components/IgclassComposite.vue','server/api/igclass/answer.post.ts')]
        deps.extend((ROOT / f).resolve() for f in args.dependency)
        if len({p.resolve() for p in deps if p.suffix.lower()=='.pdf'}) < 2:
            parser.error('初始化需 --dependency QP路径 --dependency MS路径')
        record = dict(version=8, paper=pid, date=str(date.today()), source=digest(src),
                      dependencies={str(f.relative_to(ROOT)):digest(f) for f in deps},
                      notes=[], parts={k:dict(**v, checks={}) for k,v in parts.items()})
        ledger.parent.mkdir(exist_ok=True,parents=True)
        with ledger.open('x') as out:
            json.dump(record,out,ensure_ascii=False,indent=2)
        print(ledger)
        return
    data = json.loads(ledger.read_text())
    if data.get('version') != 8 or data.get('paper') != pid or set(data['parts']) != set(parts):
        parser.error('ledger schema or part list mismatch')
    if sum(name.lower().endswith('.pdf') for name in data['dependencies']) < 2:
        parser.error('缺少 PDF 依赖，初始化时提供 QP 和 MS 路径')
    changed = [f for f,h in data['dependencies'].items() if not (ROOT/f).is_file() or digest(ROOT/f)!=h]
    outdated = [k for k,v in parts.items() if data['parts'][k]['version'] != v['version']]
    if changed or outdated or digest(src)!=data['source'] or not data['dependencies']:
        parser.error(f'证据版本失效，拒绝生成。变更依赖 {changed}，变更小问 {outdated}。用新清单复审。')
    url = f'/paper-check/{slug}/{pid}'
    rows, details, verdicts = [], [], []
    for key, part in parts.items():
        item = data['parts'][key]
        checks = item['checks']
        if set(checks)-CHECKS.keys():
            parser.error('unknown checks '+key)
        states = [status(checks.get(k)) for k in CHECKS]
        verdict = rollup(states)
        verdicts.append(verdict)
        cells = [f"[Q{titles[key]}]({url}#{part['number']})", str(part['marks']), *(ICONS[s] for s in states), verdict]
        rows.append('| ' + ' | '.join(cells) + ' |')
        details.append(f'### Q{titles[key]} · {verdict}\n')
        for k,s in zip(CHECKS,states):
            if s != 'pending':
                details.append(f"- {ICONS[s]} {CHECKS[k]}　{checks[k]['evidence']}")
        details.append('')
    summary = '需修复' if '需修复' in verdicts else '待审核' if '待审核' in verdicts else '通过'
    labels = ['小问','分值',*CHECKS.values(),'综合']
    lines = [f'# {pid} 逐题审核报告', '', f"**{summary}** · {data['date']} · v8 · {len(paper['questions'])} 题 / {len(parts)} 小问 / {sum(int(v['marks']) for v in parts.values())} 分",
             '', '，'.join(f'{v} {verdicts.count(v)}' for v in ['需修复','待审核','通过']),
             '',f"[审核页面]({url}) · 题源 SHA-256 `{data['source']}` · 证据 SHA-256 `{digest(ledger)}`",
             '', *data['notes'], '', '## 检查矩阵', '', '✅ 有证据通过　❌ 失败　⚠️ 待复核　⬜ 未验证　➖ 不适用。人工栏仅反映本次核验，实时状态以管理员页面为准。','',
             '| '+' | '.join(labels)+' |','|'+'---|'*len(labels), *rows,'','## 逐问证据','',*details]
    src.with_suffix('.md').write_text('\n'.join(lines))
    print(pid,summary, {v:verdicts.count(v) for v in set(verdicts)})


if __name__ == '__main__':
    main()
