#!/usr/bin/env python3
"""Per-paper figure-fix helper: list audit flags + drawing clusters per page + render page PNG/SVG.

usage (repo root):
  python3 .agents/skills/igclass-paper-conversion/scripts/fig_locate_helper.py <pid> [--render] [--audit /tmp/0580-fig-audit.json]
Prereq: python3 .agents/skills/igclass-conversion-audit/scripts/figure_provenance_audit.py --subject 0580 --out /tmp/0580-fig-audit.json
Output: /tmp/<pid>/pages_png/pNN.png + pages_svg/page-NN.svg when --render.
"""
import sys, json, glob, warnings, re, os
warnings.filterwarnings('ignore')
import pymupdf as fitz
pid = sys.argv[1]
do_render = '--render' in sys.argv
# audit flags
audit_path = sys.argv[sys.argv.index('--audit')+1] if '--audit' in sys.argv else '/tmp/0580-fig-audit.json'
aud = json.load(open(audit_path))
flags = [i for i in aud['issues'] if i['paper'] == pid]
d = json.load(open(f'modules/igclass/server/data/papers/{pid}.json', encoding='utf-8'))
want = {}
for i in flags:
    want.setdefault(str(i['q']), []).append((i['label'], i['kind'], i['detail']))
print(f'### {pid}  flags={len(flags)}')
for q in d['questions']:
    n = str(q['number'])
    if n not in want and not q.get('stemFigure'):
        continue
    print(f'Q{n} (stemFigure={"yes" if q.get("stemFigure") else "no"}): {[(lb,k,det) for lb,k,det in want.get(n,[])]}')
    for p in q['parts']:
        lb = p.get('label')
        fs = p.get('figureSpec')
        asp = p.get('answerSpec') or {}
        print(f'   {lb} fs={fs.get("type") if isinstance(fs,dict) else None} asp={list(asp.keys())} fig={"Y" if p.get("figure") else "-"} nd={p.get("needsDiagram")} | {(p.get("text") or "")[:120].replace(chr(10)," ")}')
# clusters and pages
pdf = sorted(glob.glob(f'modules/igclass/papers/**/{pid}_QP.pdf', recursive=True))
if not pdf:
    print('NO PDF'); sys.exit()
pdf = pdf[0]
doc = fitz.open(pdf)
ocr = json.load(open(f'tmp/qa-0580/ocr/{pid}.json', encoding='utf-8'))
ocr_pages = {p['page']: p for p in ocr['pages']}
def cluster(rects, tol=4.0):
    clusters = []
    for r in rects:
        for c in clusters:
            if r[0] <= c[2]+tol and r[2] >= c[0]-tol and r[1] <= c[3]+tol and r[3] >= c[1]-tol:
                c[0]=min(c[0],r[0]); c[1]=min(c[1],r[1]); c[2]=max(c[2],r[2]); c[3]=max(c[3],r[3]); c[4].append(r)
                break
        else:
            clusters.append([r[0],r[1],r[2],r[3],[r]])
    changed=True
    while changed:
        changed=False; out=[]
        for c in clusters:
            for o in out:
                if c[0] <= o[2]+tol and c[2] >= o[0]-tol and c[1] <= o[3]+tol and c[3] >= o[1]-tol:
                    o[0]=min(o[0],c[0]); o[1]=min(o[1],c[1]); o[2]=max(o[2],c[2]); o[3]=max(o[3],c[3]); o[4].extend(c[4]); changed=True; break
            else: out.append(c)
        clusters=out
    return clusters
outdir = f'/tmp/{pid}'
if do_render: os.makedirs(f'{outdir}/pages_png', exist_ok=True)
print(f'PDF {pdf} pages={len(doc)}')
for pno in range(1, len(doc)+1):
    page = doc[pno-1]
    dr = page.get_drawings()
    rects = [(d_['rect'].x0, d_['rect'].y0, d_['rect'].x1, d_['rect'].y1, d_) for d_ in dr
             if not (d_['rect'].width < 0.5 and d_['rect'].height < 0.5)]
    cl = [c for c in cluster(rects) if (c[2]-c[0]) >= 25 and (c[3]-c[1]) >= 18]
    cl.sort(key=lambda c: (c[1], c[0]))
    if not cl:
        if do_render:
            page.get_pixmap(dpi=150).save(f'{outdir}/pages_png/p{pno:02d}.png')
            os.makedirs(f'{outdir}/pages_svg', exist_ok=True)
            open(f'{outdir}/pages_svg/page-{pno:02d}.svg', 'w').write(page.get_svg_image(text_as_path=True))
        continue
    lines = ocr_pages[pno]['lines']
    print(f'--- p{pno}')
    for i, c in enumerate(cl):
        x0,y0,x1,y1,items = c
        above = [l for l in lines if l['y']+l['h'] <= y0+2 and l['y'] >= y0-45]
        above.sort(key=lambda l: -l['y'])
        ctx = above[0]['t'][:60] if above else ''
        print(f'  c{i} ({x0:.0f},{y0:.0f},{x1:.0f},{y1:.0f}) items={len(items)} | {ctx}')
    if do_render:
        page.get_pixmap(dpi=150).save(f'{outdir}/pages_png/p{pno:02d}.png')
        # also make page svg once
        if do_render:
            os.makedirs(f'{outdir}/pages_svg', exist_ok=True)
            open(f'{outdir}/pages_svg/page-{pno:02d}.svg', 'w').write(page.get_svg_image(text_as_path=True))
