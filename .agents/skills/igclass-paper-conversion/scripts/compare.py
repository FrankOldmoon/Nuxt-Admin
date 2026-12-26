"""Build a local side-by-side review. Run from repo root after screenshot audit.
Pass a JSON mapping from question number to [QP page, [MS pages], review note].
"""
import argparse
import base64
from html import escape
import json
from pathlib import Path
import fitz

parser = argparse.ArgumentParser()
parser.add_argument('paper')
parser.add_argument('mapping', type=Path)
parser.add_argument('--screens', type=Path, default=Path('/tmp'))
args = parser.parse_args()
paper = args.paper
mapping = json.loads(args.mapping.read_text())
audit = json.loads(Path(f'reports/{paper}-web-audit.json').read_text())
data = json.loads(Path(f'modules/igclass/server/data/papers/{paper}.json').read_text())
folder = Path('modules/igclass/papers/igcse_' + paper[:4])
def paper_pdf(kind):
    code, session, component = paper.split('_')
    month = {'m':'March', 's':'June', 'w':'November'}.get(session[0])
    for filename in [f'{code}{component}_20{session[1:]}_{month}20{session[1:]}_{kind.lower()}.pdf',f'{code}_{session}_{kind.lower()}_{component}.pdf',f'{paper}_{kind}.pdf']:
        path = next(folder.rglob(filename), None)
        if path:
            return fitz.open(path)
    raise FileNotFoundError(f'{paper} {kind}')


docs = {kind: paper_pdf(kind) for kind in ('QP','MS')}
items = {r['id']: r for r in audit}
assert len(items) == len(audit) == sum(len(q['parts']) for q in data['questions'])
pages = {}


def image(blob, alt):
    return '<img loading="lazy" alt="' + escape(alt) + '" src="data:image/png;base64,' + base64.b64encode(blob).decode() + '">'


def page(kind, num):
    key = kind + str(num)
    if key not in pages:
        pix = docs[kind][num-1].get_pixmap(matrix=fitz.Matrix(1.6,1.6))
        pages[key] = image(pix.tobytes('png'), key)
    return key


out = ['''<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{background:#f1f5f9;color:#172e44;font:15px/1.55 system-ui;margin:0}
header,nav,main{padding:12px 3vw}h1{font-size:24px;margin:0}p{margin:.3em 0}
nav{position:sticky;top:0;background:#fff;z-index:2;display:flex;gap:5px;overflow:auto}
a{color:#155e75;text-decoration:none;background:#e0f2fe;padding:4px 10px;border-radius:5px}
article{scroll-margin-top:85px;margin-bottom:38px}h2{font-size:19px;margin-bottom:4px}
.row{display:grid;grid-template-columns:1fr 1.2fr;gap:16px;align-items:start}
aside{position:sticky;top:70px;max-height:calc(100vh - 90px);overflow:auto}
img{width:100%;display:block;cursor:zoom-in}img:active{width:140%}
figure,details{margin:10px 0;background:white;border-radius:8px;overflow:auto}
summary,figcaption{padding:9px 14px;background:#15455c;color:white}
summary{cursor:pointer}figcaption{background:#08675e}b{color:#0d6056}
@media(max-width:760px){.row{display:block}aside{position:static;max-height:none}}
</style>''']
title = escape(f"{data['variant']} · {data['session']} {data['year']}")
out.append(f'<title>{title} 逐题对照</title><header><h1>{title}　逐题对照</h1>')
out.append(f'''<p>{len(mapping)} 道大题 · {len(items)} 个小问　左侧可展开评分表，右侧为 Chromium 教师答案截图。按住图片放大。</p>
<p>截图使用本地评分数据和真实答题组件。共享题干可能重复展示，组件测试不代表人工判分一致率。文件含答案，仅供内部复核。</p></header><nav>''')
out.extend(f'<a href="#q{n}">{n}</a>' for n in mapping)
out.append('</nav><main>')
for q in data['questions']:
    n = q['number']
    qp, ms, note = mapping[n]
    out.append(f'<article id="q{n}"><h2>第 {n} 题</h2><p>{escape(note)}</p><div class="row"><aside>')
    for kind, idx in [('QP',m) for m in (qp if isinstance(qp,list) else [qp])] + [('MS',m) for m in ms]:
        label = '试卷' if kind == 'QP' else '评分表'
        opened = ' open' if kind == 'QP' else ''
        out.append(f'<details{opened}><summary>{label} · 第 {idx} 页</summary><div data-page="{page(kind,idx)}"></div></details>')
    out.append('</aside><section>')
    for p in q['parts']:
        code = paper.replace('_','-') + '-q' + n + p['label']
        r = items[code]
        result = '组件检查通过' if not r['issues'] else escape(', '.join(r['issues']))
        out.append(f'<figure><figcaption>{escape(code)}　{r["type"]} · {p["marks"]} 分　{result}</figcaption>')
        out.append(image((args.screens / (code+'.png')).read_bytes(), code))
        out.append('</figure>')
    out.append('</section></div></article>')
out.append('</main>')
out.extend(f'<template id="{key}">{markup}</template>' for key,markup in pages.items())
out.append("""<script>for(const el of document.querySelectorAll('[data-page]')){
el.append(document.getElementById(el.dataset.page).content.cloneNode(true))
}</script></html>""")
Path('reports',paper+'-compare.html').write_text(''.join(out))
