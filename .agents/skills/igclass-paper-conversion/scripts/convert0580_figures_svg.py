import sys, os, json, re, shutil
import importlib.util
_sdir=os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0,_sdir)
import convert0580 as C
import svgcrop


# A stem only "needs a diagram" when its own wording points at picture/table
# material. Used to keep needsDiagram honest instead of true-for-every-part.
import re as _re
DIAGRAM_HINT = _re.compile(
    r'diagram|graph|grid|table|chart|scatter|histogram|box[- ]and[- ]whisker|'
    r'cumulative frequency|Venn|circle|sector|cylinder|cone|sphere|prism|'
    r'pyramid|cuboid|net\\\\b|map|scale drawing|plot|shade|image of|reflection|'
    r'rotation|enlargement|translation|vector|bearing|triangle|shows the|'
    r'the figure|on the axes|axes below', _re.I)

import argparse
_ap=argparse.ArgumentParser()
_ap.add_argument('--papers', required=True, help='comma-separated paper ids')
_args=_ap.parse_args()
papers=C.B.collect_papers(['igcse-0580'])
built=[x.strip() for x in _args.papers.split(',') if x.strip()]
tmp_svg='/tmp/pc/_page_tmp.svg'
INLINE_LIMIT=200*1024-1200
summary=[]
for pid in built:
    jf=f'modules/igclass/server/data/papers/{pid}.json'
    data=json.load(open(jf))
    ov,qmeta,regions,qimgs,d=C.build_paper(pid,papers,C.CACHE,False,False)
    pdir=f'modules/igclass/public/papers/{pid}'
    os.makedirs(pdir,exist_ok=True)
    for oldf in os.listdir(pdir):
        if oldf.lower().endswith(('.svg','.png')):
            os.remove(os.path.join(pdir,oldf))
    ok=0; fail=[]; ext=0
    for q in data['questions']:
        qn=int(q['number']); parts=q['parts']
        has_fig=any(p.get('figure') or p.get('figureFrom') for p in parts)
        if not has_fig: continue
        pieces=[]
        for idx,(pno,ty,by) in enumerate(regions.get(qn,[])[:2]):
            pg=d[pno]
            bbox=C.find_figure_bbox(pg, ty, by, 54, pg.rect.height-24)
            if not bbox: continue
            rect=(bbox.x0,bbox.y0,bbox.x1,bbox.y1)
            full=pg.get_svg_image(text_as_path=True)
            open(tmp_svg,'w').write(full)
            prefix=f'f{qn}_{idx}_'
            svg=svgcrop.extract(tmp_svg, rect, prefix=prefix, knockout='#fff')
            if not svg.startswith('<svg'):
                continue
            pieces.append(svg)
        figs=[]
        if pieces:
            if len(pieces)==1 and len(pieces[0]) <= INLINE_LIMIT:
                figs=[pieces[0]]
            else:
                # Multiple vector unions or oversize: external SVG assets keep one
                # well-formed root per file and keep the inline JSON small.
                for idx,svg in enumerate(pieces):
                    fn=f'q{qn}_{idx}_fig.svg'
                    open(os.path.join(pdir,fn),'w').write(svg)
                    figs.append(f'<img src="/igclass-assets/papers/{pid}/{fn}" alt="diagram" style="max-width:100%;height:auto" />')
                    ext+=1
        if figs:
            figure_html=' '.join(figs)
            first=parts[0]
            first['figure']=figure_html
            first['needsDiagram']=True
            first.pop('figureFrom',None)
            for p in parts[1:]:
                p.pop('figure',None)
                p['figureFrom']=first['label']
                # Only mark a part as diagram-dependent when it truly inherits a
                # diagram; a stem that never mentions one stays False so
                # `needsDiagram-without-figure` audits stay meaningful.
                p['needsDiagram']=DIAGRAM_HINT.search(p.get('text') or '') is not None
            ok+=1
        elif has_fig:
            fail.append(qn)
    json.dump(data, open(jf,'w'), ensure_ascii=False, indent=1)
    # remove PNG leftovers for this pid, keep .svg externals
    for f in os.listdir(pdir):
        if f.lower().endswith('.png'):
            os.remove(os.path.join(pdir,f))
    summary.append((pid,ok,ext,fail))
    print(pid,'svg figs',ok,'ext',ext,'fail',fail[:4])
print('DONE',len(summary),'figs',sum(x[1] for x in summary),'ext',sum(x[2] for x in summary),'failQ',sum(len(x[3]) for x in summary))
