#!/usr/bin/env python3
"""Convert remaining IGCSE 0580 past papers (PDF QP+MS) into igclass PaperFileSpec JSON.

Vision LLM (deepseek-flash via project LLM gateway) reads per-question page crops and returns
clean Markdown/LaTeX part texts; answers/marks come from the generated QP+MS overlay JSON;
diagrams are auto-cropped from QP pages; answerSpec is built conservatively (regex when the
official answer is numeric/short, self-assessment otherwise).
"""
import argparse, base64, collections, concurrent.futures, glob, io, json, os, re, sys, time, urllib.request, urllib.error

import importlib.util
_ov_candidates = [
    os.environ.get('IGCLASS_OVERLAY_SCRIPT') or '',
    os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'igclass-paper-overlay', 'scripts', 'build_overlay.py'),
    '/tmp/pc/build_overlay_all.py',
    '/tmp/pc/build_overlay.py',
]
_ov_path = next((p for p in _ov_candidates if p and os.path.exists(p)), None)
if not _ov_path:
    raise SystemExit('build_overlay.py not found; set IGCLASS_OVERLAY_SCRIPT')
_spec = importlib.util.spec_from_file_location('build_overlay_all', _ov_path)
B = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(B)
import fitz

ROOT = '.'
PAPERS = 'modules/igclass/papers/igcse_0580'
DATA = 'modules/igclass/server/data/papers'
PUB = 'modules/igclass/public/papers'
CACHE = 'tmp/0580-convert'
ALLOWED_TOPICS = ['Number','Algebra','Graphs','Geometry','Mensuration','Trigonometry','Vectors and Transformations','Statistics','Probability']
TOPIC_DEFAULT_CODE = {'Number':'C1.1','Algebra':'C2.1','Graphs':'C2.10','Geometry':'C4.1','Mensuration':'C5.1','Trigonometry':'C6.1','Vectors and Transformations':'C7.1','Statistics':'C9.1','Probability':'C8.1'}

def load_env():
    env={}
    for line in open('.env'):
        m=re.match(r'^([A-Z0-9_]+)=(.*)$', line.strip())
        if m: env[m.group(1)]=m.group(2).strip()
    return env
ENV=load_env()
LLM_KEY=ENV.get('LLM_API_KEY','')
LLM_BASE=(ENV.get('LLM_BASE_URL') or 'https://tokenhub.tencentmaas.com/plan/v3').rstrip('/')
LLM_MODEL=ENV.get('LLM_MODEL') or 'deepseek/deepseek-flash'

def valid_codes():
    src=open('modules/igclass/server/utils/igcse0580.ts').read()
    return set(re.findall(r"code: '((?:C|E)[0-9]+\.[0-9]+)'", src))
CODES=valid_codes()

def clean_ov_answer(a):
    a=(a or '').strip()
    a=re.sub(r'[ \t]+',' ',a)
    return a

def clean_text(s):
    if not s: return ''
    s=s.replace('\r','')
    s=re.sub(r'[ \t]+\n','\n',s)
    s=re.sub(r'\n{3,}','\n\n',s)
    return s.strip()

# ---------------- regex answerSpec builder ----------------
WORD_BAN = re.compile(r'\b(draw|drawn|line|lines|curve|graph|shade|shaded|point|points|triangle|vertex|vertices|translation|rotation|reflection|enlargement|correct|accept|award|mark|marks|perpendicular|parallel|arc|arcs|image|region|regions|reason|explain|describe|plot|sketch|construct|compass|ruler|symmetry|net|table|box|boxes|tick|circle|label|sequence|continued|answer)\b', re.I)

def _case_pattern(word):
    out=''
    for ch in word:
        if ch.isalpha():
            if ch.lower()+' '+ch.upper() in '': pass
            out += '['+ch.lower()+ch.upper()+']' if ch.lower()!=ch.upper() else re.escape(ch)
        elif ch.isspace():
            out += r'\s+'
        else:
            out += re.escape(ch)
    return out

def _num_pattern(tok):
    neg = tok.startswith('-')
    t = tok.lstrip('-').strip().replace(' ','').replace(',','')
    if t.startswith('.'):
        t='0'+t
    mint = r'[-−–]?\s*' if neg else r''
    if '.' in t:
        ip, fp = t.split('.')
        ip_pat = r'[\s,]*'.join(re.escape(c) for c in ip) if len(ip)>=4 else re.escape(ip)
        pat = mint + '0*' + ip_pat + r'\.' + re.escape(fp) + r'0*'
    else:
        ip_pat = r'[\s,]*'.join(re.escape(c) for c in t) if len(t)>=4 else re.escape(t)
        pat = mint + '0*' + ip_pat + r'(?:\.0+)?'
    return pat

def _atomic_pattern(a):
    """Return (regex body without anchors, sample) or None."""
    a=a.strip()
    if not a or len(a)>70: return None
    if re.search(r'[\\$]|\\frac|\\sqrt|\^\{', a): return None
    s=a
    # strip trailing scheme words / guidance
    s=re.sub(r'\s*\b(cao|oe|nfww|isw|awrt|final answer|approx\.?|approximately)\b\.?\s*$','',s,flags=re.I).strip()
    s=re.sub(r'\s*\(([^)]*any order[^)]*)\)\s*$','',s,flags=re.I).strip()
    s=re.sub(r'\s+in any order\s*$','',s,flags=re.I).strip()
    s=re.sub(r'\[(?:\.?0*\.\.\.|\.\.\.)\]\s*$','',s).strip()
    if not s: return None
    # currency / percent / unit affixes
    prefix_cur = ''
    if s[0] in '$£€':
        prefix_cur = re.escape(s[0]); s = s[1:].strip()
        if s.startswith('$'): s=s[1:].strip()
    suffix_pct = False
    if s.endswith('%'):
        suffix_pct=True; s=s[:-1].strip()
    unit=None
    m=re.search(r'\s*\[([A-Za-z°%²³/]+)\]\s*$', s)
    if m:
        unit=m.group(1); s=s[:m.start()].strip()
    if unit is None:
        m=re.match(r'^(.*?)\s+(cm2|cm3|cm²|cm³|cm|mm|km|kg|g|mg|ml|litres?|seconds?|minutes?|hours?|mins?|secs?|hrs?|h|min|s|°C|°|m2|m3|m/s|km/h|units?)$', s)
        if m:
            unit=m.group(2); s=m.group(1).strip()
    if WORD_BAN.search(s):
        return None
    if not s: return None
    # Alternatives: "A or B" / "A / B"? keep slash numbers as fraction below
    if re.search(r'\s+or\s+', s):
        alts = re.split(r'\s+or\s+', s)
        pats=[]; samples=[]
        for alt in alts:
            r=_atomic_pattern(alt)
            if not r: return None
            pats.append(r[0]); samples.append(r[1])
        body='(?:'+'|'.join(pats)+')'
        return body, samples[0]
    # optional leading bracketed digit e.g. [0]71, [0].5
    opt = ''
    m=re.match(r'^\[([0-9]+)\](\d+(?:\.\d+)?)$', s)
    if m:
        opt = re.escape(m.group(1))+'?'
        s = m.group(2)
    elif s.startswith('[0].'):
        opt='0?'; s=s[3:]
    # number?
    m=re.fullmatch(r'-?\s*(?:\d{1,3}(?:[ ,]\d{3})+|\d+(?:\.\d+)?|\.\d+)', s)
    if m:
        tok=m.group(0)
        # preserve space-grouped integer
        tok=re.sub(r'\s+',' ',tok)
        if tok.startswith('[0]'): pass
        body=_num_pattern(tok)
        if opt: body=opt+body
        if prefix_cur: body=r'\s*\$?\s*'+body
        if suffix_pct: body=body+r'\s*%?'
        if unit:
            body=body+r'(?:\s*'+_case_pattern(unit)+r')?'
        sample=tok.replace(' ','')
        if prefix_cur: sample='$'+sample
        if suffix_pct: sample=sample+'%'
        return body, sample
    # fraction a/b
    m=re.fullmatch(r'(\d+)\s*/\s*(\d+)', s)
    if m:
        body=re.escape(m.group(1))+r'\s*/\s*'+re.escape(m.group(2))
        return body, f'{m.group(1)}/{m.group(2)}'
    # tuple / numeric list with only punctuation separators
    if re.search(r'\d', s):
        rest=re.sub(r'-?\d+(?:\.\d+)?|\.\d+','',s)
        if re.fullmatch(r'[\s,;()\[\]and]+', rest):
            nums=re.findall(r'-?\d+(?:\.\d+)?|\.\d+', s)
            if 1 <= len(nums) <= 8:
                has_paren = '(' in s and ')' in s
                pats=[_num_pattern(n) for n in nums]
                body=r'[\s,;]*'.join(pats)
                if has_paren: body=r'\(?\s*'+body+r'\s*\)?'
                sample=('(' if has_paren else '') + ', '.join(nums) + (')' if has_paren else '')
                return body, sample
    # letters / short phrase
    if re.fullmatch(r"[A-Za-z][A-Za-z\-' ]{0,35}", s) and not WORD_BAN.search(s):
        body=_case_pattern(s.strip())
        return body, s.strip()
    return None

def build_answer_spec(answer, notes=''):
    raw = clean_ov_answer(answer)
    if not raw:
        return None
    s = raw.replace('\u2212','-').replace('–','-').replace('—','-')
    s = re.sub(r'\s+',' ', s).strip()
    # multi-line answers usually carry mark-scheme guidance -> self
    r = _atomic_pattern(s)
    if not r:
        return None
    body, sample = r
    pattern = r'^\s*' + body + r'\s*$'
    # verify regex compiles in Python & matches sample
    try:
        if not re.match(pattern, sample):
            # try katex-free sample fallback: use regex witness? bail
            return None
    except re.error:
        return None
    # reject patterns likely invalid in JS (lookbehind etc not used)
    return {'blanks':[pattern], 'kind':['regex'], 'example':[sample]}

# ---------------- vision extraction ----------------
def call_llm(messages, max_tokens=2200, timeout=120):
    body=json.dumps({'model':LLM_MODEL,'messages':messages,'temperature':0.1,'max_tokens':max_tokens,'thinking':{'type':'disabled'}}).encode()
    req=urllib.request.Request(LLM_BASE+'/chat/completions', data=body, headers={'content-type':'application/json','authorization':'Bearer '+LLM_KEY})
    last=None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                j=json.loads(resp.read().decode())
            return j['choices'][0]['message']['content']
        except Exception as e:
            last=e; time.sleep(1.5*(attempt+1))
    raise last

SYS_PROMPT = ("You are an expert Cambridge IGCSE 0580 Mathematics examiner and typesetter. "
    "You transcribe exam question page images into clean Markdown + LaTeX JSON. Output ONLY valid JSON, no code fence.")

def question_prompt(qnum, parts_expected, npages):
    plist=json.dumps([{'label':p['label'],'marks':p.get('marks')} for p in parts_expected], ensure_ascii=False)
    return f'''Transcribe Question {qnum} from the attached Cambridge IGCSE 0580 question paper page image(s) (in reading order, {npages} image(s)).

Return JSON with exactly this shape:
{{"number":"{qnum}","topic":"Number","parts":[{{"label":"(a)","text":"...","marks":2}}]}}

Rules:
1. Output exactly one part per entry in expected_parts (same order, same label, same marks): {plist}
2. `text` is clean Markdown with LaTeX for ALL mathematics: fractions \\frac{{a}}{{b}}, mixed numbers, powers x^{{2}}, roots \\sqrt{{x}}, degrees ^{{\\circ}}, currency \\$, percentages \\%, multiplication \\times, division \\div, vectors, matrices, inequalities, units. Keep the original wording and command words (Find, Work out, Show that, Explain, Give a reason...). Tables must be preserved as Markdown tables. Preserve multi-line layout with blank lines between paragraphs/instructions.
3. Each part text must be SELF-CONTAINED: if the question has a shared stem/material/instructions/table above its parts, repeat the needed stem/material at the start of EVERY part (so a student doing only that part can answer it). Include all follow-up instructions belonging to that part (e.g. "Give your answer correct to 2 decimal places.").
4. Do NOT include answer lines/dots/underscores, do NOT write `___`, and do NOT include mark allocations like [2]. Do NOT answer the question. Do NOT invent text or numbers not printed in the image.
5. Diagrams are supplied separately: if the image contains a diagram/graph/grid, describe only the printed prose (you may mention "The diagram shows ..." as printed); do not try to redraw it.
6. `topic` must be one of: Number, Algebra, Graphs, Geometry, Mensuration, Trigonometry, Vectors and Transformations, Statistics, Probability.
Respond with the JSON object only.'''

def parse_json_obj(txt):
    txt=(txt or '').strip()
    txt=re.sub(r'^```(?:json)?\s*','',txt)
    txt=re.sub(r'\s*```$','',txt)
    i=txt.find('{'); j=txt.rfind('}')
    if i>=0 and j>i:
        return json.loads(txt[i:j+1])
    raise ValueError('no json object')

def extract_question_vision(pid, qnum, parts_expected, img_paths, cache_dir):
    cf=os.path.join(cache_dir, f'{pid}_q{qnum}.json')
    if os.path.exists(cf):
        try: return json.load(open(cf))
        except Exception: pass
    content=[{'type':'text','text':question_prompt(qnum, parts_expected, len(img_paths))}]
    for p in img_paths:
        b64=base64.b64encode(open(p,'rb').read()).decode()
        content.append({'type':'image_url','image_url':{'url':'data:image/png;base64,'+b64}})
    last_err=None
    for attempt in range(3):
        try:
            raw=call_llm([{'role':'system','content':SYS_PROMPT},{'role':'user','content':content}], max_tokens=2200)
            obj=parse_json_obj(raw)
            ps=obj.get('parts') or []
            if len(ps)!=len(parts_expected):
                # retry with stronger note
                content[0]['text']=question_prompt(qnum, parts_expected, len(img_paths))+f"\n\nIMPORTANT: previous answer had {len(ps)} parts, expected {len(parts_expected)}; return exactly {len(parts_expected)} parts in the same order."
                continue
            # match returned parts to expected labels when labels are present
            def nlab(x): return re.sub(r'\s+','',str(x or '')).lower()
            got_by_lab={nlab(g.get('label')):g for g in ps}
            if len(got_by_lab)==len(ps) and all(nlab(e['label']) in got_by_lab for e in parts_expected):
                ps=[got_by_lab[nlab(e['label'])] for e in parts_expected]
            # normalize labels & marks to expected, texts
            outp=[]
            for exp, got in zip(parts_expected, ps):
                txt=clean_text(str(got.get('text') or ''))
                txt=re.sub(r'_{2,}','',txt)
                txt=re.sub(r'[ \t]*\n[ \t]*\n[ \t]*','\n\n',txt).strip()
                if not txt:
                    raise ValueError('empty text for '+exp['label'])
                outp.append({'label':exp['label'], 'text':txt, 'marks':exp.get('marks') or got.get('marks') or 1})
            topic=str(obj.get('topic') or '').strip()
            if topic not in ALLOWED_TOPICS:
                topic=None
            res={'number':str(qnum),'topic':topic,'parts':outp,'model':LLM_MODEL}
            json.dump(res, open(cf,'w'), ensure_ascii=False)
            return res
        except Exception as e:
            last_err=e; time.sleep(1.5*(attempt+1))
    raise RuntimeError(f'vision failed {pid} Q{qnum}: {last_err}')

# ---------------- geometry / figures ----------------
def find_figure_bbox(page, y0, y1, top_lim, bot_lim):
    H=page.rect.height; W=page.rect.width
    lo=max(y0, top_lim); hi=min(y1, bot_lim)
    clip=fitz.Rect(30, lo, W-15, hi)
    rects=[]
    try:
        for dr in page.get_drawings():
            r=fitz.Rect(dr['rect'])
            if r.y1 < lo or r.y0 > hi: continue
            if r.width > W-60 and r.height > H*0.7: continue
            if r.width < 3 and r.height < 3: continue
            if r.height < 2.2 and r.width < 45: continue
            cx0=max(r.x0,clip.x0); cy0=max(r.y0,clip.y0); cx1=min(r.x1,clip.x1); cy1=min(r.y1,clip.y1)
            if cx1 < cx0 or cy1 < cy0 or (cx1-cx0 < 1 and cy1-cy0 < 1): continue
            rects.append((cx0,cy0,cx1,cy1))
    except Exception:
        pass
    try:
        for info in page.get_image_info(xrefs=True):
            r=fitz.Rect(info['bbox'])
            cx0=max(r.x0,clip.x0); cy0=max(r.y0,clip.y0); cx1=min(r.x1,clip.x1); cy1=min(r.y1,clip.y1)
            if cx1-cx0 < 15 or cy1-cy0 < 15: continue
            rects.append((cx0,cy0,cx1,cy1))
    except Exception:
        pass
    if not rects: return None
    xs0=min(r[0] for r in rects); ys0=min(r[1] for r in rects)
    xs1=max(r[2] for r in rects); ys1=max(r[3] for r in rects)
    if (xs1-xs0) < 42 or (ys1-ys0) < 18:
        if not any((r[2]-r[0])>=20 and (r[3]-r[1])>=18 for r in rects):
            return None
    bbox=fitz.Rect(max(18,xs0-8), max(lo,ys0-8), min(W-12,xs1+8), min(hi,ys1+8))
    try:
        for _ in range(2):
            add=[]
            for blk in page.get_text('dict')['blocks']:
                if blk['type']!=0: continue
                for ln in blk['lines']:
                    for sp in ln['spans']:
                        st=sp['text'].strip()
                        if not st or len(st)>28: continue
                        r=fitz.Rect(sp['bbox'])
                        if r.x0 < bbox.x0-78 or r.x0 > bbox.x1+25: continue
                        if r.y0 > bbox.y1+3 or r.y1 < bbox.y0-3: continue
                        if r.y0<52 or r.y1>H-20 or r.width>280: continue
                        add.append(r)
            if not add: break
            nb=fitz.Rect(bbox)
            for r in add: nb |= r
            nb=fitz.Rect(max(18,nb.x0-6), max(lo,nb.y0-6), min(W-12,nb.x1+6), min(hi,nb.y1+6))
            if nb == bbox: break
            bbox=nb
    except Exception:
        pass
    return bbox

def crop_figure(pid, qnum, qp_path, qregion, out_dir):
    """qregion: list of (page_index0, top_y, bottom_y). Returns figure html or None."""
    os.makedirs(out_dir, exist_ok=True)
    d=fitz.open(qp_path)
    unions=[]
    for pno, ty, by in qregion:
        if pno < 0 or pno >= len(d): continue
        pg=d[pno]
        H=pg.rect.height
        bbox=find_figure_bbox(pg, ty, by, 54, H-24)
        if bbox:
            unions.append((pno,bbox))
    if not unions: return None
    # crop each page union; usually one
    imgs=[]
    for idx,(pno,bbox) in enumerate(unions[:2]):
        pg=d[pno]
        pix=pg.get_pixmap(dpi=150, clip=bbox)
        fn=f'{pid}_q{qnum}_{idx+1}.png'
        path=os.path.join(out_dir, fn)
        # keep file size sane
        if pix.width*pix.height > 1_200_000:
            pix=pg.get_pixmap(dpi=110, clip=bbox)
        pix.save(path)
        imgs.append(f'<img src="/igclass-assets/papers/{pid}/{fn}" alt="diagram" style="max-width:100%;height:auto" />')
    return ' '.join(imgs)

# ---------------- raw fallback text ----------------
def raw_part_text(qp_path, qnum, parts_expected, overlay_parts):
    out=[]
    for p in parts_expected:
        out.append({'label':p['label'],'text':f'Question {qnum}{p["label"]} 见原卷。','marks':p.get('marks') or 1})
    return {'number':str(qnum),'topic':None,'parts':out}

# ---------------- paper build ----------------
def build_paper(pid, papers, cache_dir, use_vision=True, save=True):
    paths=papers[pid]
    qp=paths['QP']
    ov_path=os.path.join(os.path.dirname(qp), f'{pid}.answers.json')
    ov=json.load(open(ov_path))
    by_q=collections.defaultdict(list)
    for p in ov['parts']:
        by_q[int(p['q'])].append(p)
    # question tokens
    st,ev,dims=B.extract_qp(qp)
    # filter readable questions by expected nums
    expnum={q:None for q in by_q}
    ev2=[e for e in ev if e['type']!='q']
    qevents={}
    for e in ev:
        if e['type']=='q':
            n=e.get('num')
            if n in by_q and n not in qevents:
                qevents[n]=e; ev2.append(e)
    # ensure ordering
    d=fitz.open(qp)
    W=612; H=792
    qnums=sorted(by_q)
    qmeta={}
    for i,qn in enumerate(qnums):
        qev=qevents.get(qn)
        if qev:
            spage=qev['page']; sy=qev['y']-3
        else:
            parts=by_q[qn]; spage=min(p['page'] for p in parts); sy=max(55, min(p['anchor']['y'] for p in parts)-3)
        qmeta[qn]={'page':spage,'y':sy,'parts':by_q[qn]}
    # compute regions
    regions={}
    for i,qn in enumerate(qnums):
        meta=qmeta[qn]; sp=meta['page']; sy=meta['y']
        # find next question start in reading order
        nxt=None
        for j in range(i+1,len(qnums)):
            m2=qmeta[qnums[j]]
            if (m2['page'],m2['y']) > (sp,sy):
                nxt=m2; break
        parts_pages=[p['page'] for p in meta['parts']]
        last_part_page=max(parts_pages) if parts_pages else sp
        if nxt:
            end_page=nxt['page']
        else:
            end_page=max(last_part_page, sp)
        end_page=min(end_page, len(d)-1) if False else min(end_page, len(d))
        regs=[]
        for pno1 in range(sp, end_page+1):
            pg=d[pno1-1]; ph=pg.rect.height; top_lim=54; bot_lim=ph-24
            if pno1==sp: top=max(top_lim, sy)
            else: top=top_lim
            if nxt and pno1==nxt['page']: bottom=min(bot_lim, nxt['y']-3)
            else: bottom=bot_lim
            if pno1==sp and nxt and nxt['page']==sp:
                bottom=min(bot_lim, nxt['y']-3)
            if bottom-top < 12: continue
            # if this page far beyond last part page and no content? still include page if spans question
            regs.append((pno1-1, top, bottom))
        regions[qn]=regs
    # render question crops
    crop_dir=os.path.join(cache_dir,'crops')
    os.makedirs(crop_dir, exist_ok=True)
    qimgs={}
    for qn in qnums:
        imgs=[]
        for idx,(pno,ty,by) in enumerate(regions[qn][:3]):
            fn=os.path.join(crop_dir, f'{pid}_q{qn}_{idx+1}.png')
            if not os.path.exists(fn):
                pg=d[pno]
                pix=pg.get_pixmap(dpi=130, clip=fitz.Rect(36, ty, 580, by))
                pix.save(fn)
            imgs.append(fn)
        qimgs[qn]=imgs
    return ov, qmeta, regions, qimgs, d

# ---------------- answer/self assembly ----------------
def topic_for(text, given):
    if given in ALLOWED_TOPICS: return given
    t=text.lower()
    rules=[('Probability',['probability','dice','coin','random','tree diagram','frequency tree','chosen at random']),
           ('Statistics',['mean','median','mode','range','histogram','cumulative frequency','stem-and-leaf','scatter','correlation','pie chart','bar chart']),
           ('Trigonometry',['sin','cos','tan','angle of','bearing','triangle abc','sine','cosine','hypotenuse']),
           ('Vectors and Transformations',['vector','translation','reflect','rotation','enlargement','transformation','matrix','image of']),
           ('Graphs',['graph','gradient','curve','tangent','coordinate','y =','x-axis','y-axis','sketch']),
           ('Algebra',['solve','simplify','expand','factorise','equation','expression','formula','make ','subject','sequence','function','inequality','simultaneous','quadratic']),
           ('Mensuration',['area','volume','surface area','perimeter','cylinder','sphere','cone','prism','pyramid','density','sector']),
           ('Geometry',['angle','triangle','circle','polygon','parallel','perpendicular','symmetry','quadrilateral','circle theorem','arc','chord','tangent']),
           ('Number',['fraction','decimal','percentage','ratio','standard form','prime','factor','multiple','hcf','lcm','reciprocal','estimate','bounds','standard'])]
    for tp,kws in rules:
        if any(k in t for k in kws): return tp
    return 'Number'

def assemble(pid, ov, visions, figures, d):
    year=2000+int(pid[6:8]); sess={'m':'March','s':'June','w':'November'}[pid[5]]
    paper=pid[9:11]
    questions=[]
    fig_by_q={}
    for qn in sorted(visions):
        v=visions[qn]
        parts_out=[]
        texts=[p['text'] for p in v['parts']]
        topic_in=v.get('topic')
        topic=topic_for(' '.join(texts), topic_in)
        qfig=figures.get(qn)
        for p in v['parts']:
            ans_clean=clean_ov_answer(p.get('answer') or '')
            notes=p.get('notes') or ''
            spec=build_answer_spec(ans_clean, notes)
            txt=clean_text(p['text'])
            # remove any leftover blanks / dotted lines / mark tags from model output
            txt=re.sub(r'_{2,}','',txt)
            txt=re.sub(r'(?:\.\s*){4,}\[?\d*\]?','',txt)
            txt=re.sub(r'\[\d{1,2}\]\s*$','',txt).strip()
            if spec:
                txt = (txt+'\n\n___').strip() if txt else '___'
                answer_spec=spec
            else:
                answer_spec={'self':True}
            part={'label':p['label'],'text':txt,'marks':p.get('marks') or 1,
                  'needsDiagram': bool(qfig),
                  'syllabusCodes':[TOPIC_DEFAULT_CODE[topic]],
                  'answerSpec':answer_spec,
                  'officialAnswer':ans_clean or (notes.split('\n')[0] if notes else 'See mark scheme')}
            if notes: part['notes']=notes
            if qfig: part['figure']=qfig
            parts_out.append(part)
        questions.append({'number':str(qn),'topic':topic,'parts':parts_out})
    return {'id':pid,'year':year,'session':sess,'paper':paper,'variant':f'{pid[:4]}/{paper}','questions':questions}

# ---------------- main ----------------
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--papers', default='')
    ap.add_argument('--dry', action='store_true')
    ap.add_argument('--no-vision', action='store_true')
    ap.add_argument('--concurrency', type=int, default=12)
    args=ap.parse_args()
    os.makedirs(CACHE, exist_ok=True)
    papers=B.collect_papers(['igcse-0580'])
    missing=[p for p in sorted(papers) if not os.path.exists(os.path.join(DATA,f'{p}.json'))]
    if args.papers:
        want={x.strip() for x in args.papers.split(',') if x.strip()}
        missing=[p for p in missing if p in want]
    print('papers',len(missing))
    # phase 0 prepare metadata/questions/crops & figures
    meta={}
    for pid in missing:
        ov,qmeta,regions,qimgs,d=build_paper(pid,papers,CACHE,use_vision=False,save=False)
        meta[pid]={'ov':ov,'qmeta':qmeta,'regions':regions,'qimgs':qimgs,'dims':[(round(pg.rect.width),round(pg.rect.height)) for pg in d]}
        print('prep',pid,'questions',len(qmeta))
    if args.dry:
        return
    # phase 1 vision parallel
    tasks=[]
    if not args.no_vision:
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as ex:
            futs={}
            for pid in missing:
                qmeta=meta[pid]['qmeta']
                for qn in sorted(qmeta):
                    parts_expected=sorted(qmeta[qn]['parts'], key=lambda p: 0)  # overlay parts order as-is
                    # overlay parts are sorted by (q,label) in answers.json; preserve label order from JSON? use answers list order filtered
                    parts_expected=[p for p in meta[pid]['ov']['parts'] if int(p['q'])==qn]
                    fut=ex.submit(extract_question_vision,pid,qn,parts_expected,meta[pid]['qimgs'][qn],CACHE)
                    futs[fut]=(pid,qn)
            for fut in concurrent.futures.as_completed(futs):
                pid,qn=futs[fut]
                try:
                    r=fut.result()
                    meta[pid].setdefault('visions',{})[qn]=r
                    print('vision ok',pid,qn,len(r['parts']))
                except Exception as e:
                    print('VISION FAIL',pid,qn,str(e)[:160])
                    meta[pid].setdefault('visions',{})[qn]=None
    # phase 2 assemble + figures + write
    summary=[]
    for pid in missing:
        if args.no_vision:
            continue
        # fallback missing visions
        visions={}
        ok=True
        for qn in sorted(meta[pid]['qmeta']):
            v=meta[pid].get('visions',{}).get(qn)
            if not v:
                # raw fallback using overlay parts
                parts=[{'label':p['label'],'text':'见原卷（自动转写失败）。','marks':p.get('marks') or 1} for p in meta[pid]['ov']['parts'] if int(p['q'])==qn]
                v={'number':str(qn),'topic':None,'parts':parts}
                ok=False
            # attach answer/notes from overlay
            ovparts={p['label']:p for p in meta[pid]['ov']['parts'] if int(p['q'])==qn}
            for pp in v['parts']:
                src=ovparts.get(pp['label'])
                if src:
                    pp['answer']=src.get('answer',''); pp['notes']=src.get('notes','')
            visions[qn]=v
        # figures
        figures={}
        out_fig=os.path.join(PUB,pid)
        if not args.no_vision:
            for qn in sorted(visions):
                try:
                    fig=crop_figure(pid,qn,papers[pid]['QP'],meta[pid]['regions'][qn],out_fig)
                    if fig: figures[qn]=fig
                except Exception as e:
                    print('fig fail',pid,qn,str(e)[:100])
        data=assemble(pid,meta[pid]['ov'],visions,figures,None)
        n_auto=sum(1 for q in data['questions'] for p in q['parts'] if 'blanks' in p['answerSpec'])
        n_self=sum(1 for q in data['questions'] for p in q['parts'] if p['answerSpec'].get('self'))
        print(f"built {pid} Q={len(data['questions'])} parts={sum(len(q['parts']) for q in data['questions'])} auto={n_auto} self={n_self} figs={sum(1 for q in data['questions'] for p in q['parts'] if p.get('figure'))} vision_ok={ok}")
        summary.append((pid,ok))
        if not args.dry:
            json.dump(data, open(os.path.join(DATA,f'{pid}.json'),'w'), ensure_ascii=False, indent=1)
    print('DONE', len(summary), 'fails', [p for p,ok in summary if not ok])

if __name__=='__main__':
    main()
