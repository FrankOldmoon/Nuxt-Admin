#!/usr/bin/env python3
"""图形来源 / 保真度体检（只读）。

针对用户反馈暴露的三类图形缺陷做全量静态扫描（不能只看文本/overlay）：
  svg-broken-stroke-attr  svgcrop.factor_repeats 曾把 stroke-width/stroke-linecap/… 改坏成
                          width/linecap/…（零长度圆头点线会整条消失）。已在 svgcrop.py 修复；
                          旧数据用同样规则可逆修复后应为 0。
  svg-hand-authored       裁图 SVG 里出现 <text>/aria-label/font-size= —— 原卷矢量裁图都是
                          字形轮廓（text_as_path），这些是手绘/重画，必须改回 PDF 裁图。
  figure-spec-replacement 题目只有 figureSpec（numberline/tree/grid/...）且没有任何
                          figure/stemFigure，题干又提到 diagram/graph/tree/grid 等：疑似用结构化
                          图顶替了原卷印刷图（figureSpec 只允许作为答题交互区，不能替代印刷图）。
  figure-missing          needsDiagram 或题干有图形提示词，但整题没有任何 figure/stemFigure/figureSpec。
  figure-from-dangling    figureFrom 指向不存在的 label。
  figure-text-cut         裁图 viewBox 边上切到原卷文字（OCR 行 bbox 与裁切框半进半出，如 s26_21 Q5 旧裁图
                          上边切成 'The composite bar chart…' 一半、左边切掉 'number of hours' 的 n）。
  figure-contains-part-text  裁图内完整包进了小问标号/指令行（如 '(a) Complete the statement…'），
                          说明裁切框越界把下一小问题干裁进了图（#329468 用户反馈）。
  figure-ink-cut          裁切框紧贴边缘的内/外两侧都有墨迹（图形线/刻度数字被裁断；150dpi 像素检测，
                          覆盖 OCR 认不出的轴刻度小数字，位图/矢量页通用）。
  svg-raster-inline       figure 字段直接把位图 base64 内联在 JSON/DB（data:image）—— 应外链 .svg 文件
                          （public/papers/<pid>/q*_fig.svg + <img src="/igclass-assets/...">），不论大小。
  svg-image-offset        内嵌位图 <image> 缺 x/y 或与 viewBox 原点不一致（viewBox 原点非 0 时图像被画在
                          用户坐标 (0,0)，浏览器只露出错位的一角——0580_s26_21 Q5 渲染残缺根因）。
  svg-raster-figure       裁图是嵌入位图（<image href=data:image/png>，整页扫描位图页的兜底），
                          必须人工对照原页看裁切框（vector 裁图不会有这个问题但边界检查同样适用）。

用法（仓库根）：python3 .agents/skills/igclass-conversion-audit/scripts/figure_provenance_audit.py \
  --subject 0580 [--out reports/0580-figure-audit.json]
"""
import argparse, glob, json, os, re, collections
try:
    import pymupdf
except Exception:
    pymupdf = None

# Bare "figure(s)" is excluded on purpose: "Write the number ... in figures" is not a diagram.
HINT = re.compile(
    r'diagram|graph|grid|number line|tree diagram|chart|scatter (?:diagram|graph|plot)|histogram|'
    r'box[- ]and[- ]whisker|cumulative frequency|venn|\bnet\b|shade|stem-and-leaf|on the (?:axes|grid)|'
    r'axes below|draw (?:the|a) (?:diagram|graph|line|curve|image|bar|shape)',
    re.I)
BAD_ATTR = re.compile(r'<path\b[^>]*?\s(?:width|linecap|linejoin|miterlimit|dasharray)="')

def strip_latex(s):
    s = re.sub(r'\$\$.*?\$\$', ' ', s or '', flags=re.S)
    s = re.sub(r'\$[^$]*\$', ' ', s)
    s = re.sub(r'\\[a-zA-Z]+', ' ', s)
    return re.sub(r'[{}^_\\]', ' ', s)

def _load_svg(v):
    """返回 SVG 文本：内联 <svg> 直接返回；<img src=/igclass-assets/...svg> 外链读文件。"""
    if not isinstance(v, str):
        return ''
    if '<svg' in v:
        return v
    m = re.search(r'<img[^>]+src="([^"]+\.svg[^"]*)"', v)
    if m:
        fp = 'modules/igclass/public/' + m.group(1).lstrip('/').replace('igclass-assets/', '')
        if os.path.exists(fp):
            try:
                return open(fp, encoding='utf-8', errors='ignore').read()
            except Exception:
                return ''
    return ''

def svg_strings(p):
    out = []
    for k in ('figure', 'stemFigure', 'answerFigure'):
        v = p.get(k)
        sv = _load_svg(v)
        if sv:
            out.append((k, sv))
    # 2026-12-30 图文混排：展示图写在 part.text（content）里
    txt = p.get('text') or ''
    for m in re.finditer(r'<svg\b.*?</svg>', txt, re.S):
        out.append(('text', m.group(0)))
    for m in re.finditer(r'<img\b[^>]*src="([^"]+)"', txt):
        sv = _load_svg('<img src="%s">' % m.group(1))
        if sv:
            out.append(('text', sv))
    for m in re.finditer(r'!\[[^\]\n]*\]\(([^)\s]+)', txt):
        sv = _load_svg('<img src="%s">' % m.group(1))
        if sv:
            out.append(('text', sv))
    return out

CONTENT_IMG_RE = re.compile(r'<svg\b|<img\b|!\[[^\]\n]*\]\([^)\s]+', re.S)

def content_has_image(*texts):
    """content（part.text / question.stem）里的展示图：<svg> / <img> / ![alt](url)。"""
    for t in texts:
        if isinstance(t, str) and CONTENT_IMG_RE.search(t):
            return True
    return False

def parse_vb(sv):
    m = re.search(r'viewBox="([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)"', sv)
    if not m:
        return None
    x, y, w, h = map(float, m.groups())
    if not (0 <= x <= 700 and 0 <= y <= 950 and 4 < w < 900 and 4 < h < 1000):
        return None
    # (0,0,w,h) 起点不是原页 pt 坐标（自绘/组件图）→ 无法与 OCR/页面对照
    if x == 0 and y == 0:
        return None
    return (x, y, x + w, y + h)

def line_overlap(l, r):
    """OCR 行 bbox 与裁切框的交叠比例 (fx, fy)：1=整行在框内，0=整行在框外。"""
    lx0, ly0, lx1, ly1 = l['x'], l['y'], l['x'] + l['w'], l['y'] + l['h']
    ix0, iy0, ix1, iy1 = max(lx0, r[0]), max(ly0, r[1]), min(lx1, r[2]), min(ly1, r[3])
    if ix1 <= ix0 or iy1 <= iy0:
        return 0.0, 0.0
    return (ix1 - ix0) / max(l['w'], 1e-6), (iy1 - iy0) / max(l['h'], 1e-6)

PART_INSTR = re.compile(r'^\((?:[a-z]|[ivx]+)\)\s+\S')
TASK_WORD = re.compile(r'^(?:Complete|Find|Calculate|Work out|Write down|Show that|Explain|Give|State|Describe|Solve|Draw|On the grid|Use)\b')

def anchor_pages(q, ocr_pages, strip_latex):
    """按题目文字（stem + parts）估算锚定页：对每页统计命中的内容词，取最高分页集合（容忍 OCR 错字）。"""
    probe = strip_latex(' '.join([q.get('stem') or ''] + [p.get('text') or '' for p in q.get('parts', [])]))
    toks = [w for w in re.findall(r'[a-z]{4,}', probe.lower()) if w not in ('this', 'that', 'these', 'those', 'with', 'from', 'what', 'which', 'their', 'there', 'then', 'than', 'have', 'been', 'will', 'each', 'into', 'over', 'such', 'when', 'where', 'show', 'shown', 'below', 'above', 'answer', 'answers', 'your', 'given', 'find', 'work', 'using', 'used', 'make', 'more', 'most', 'only', 'also', 'same', 'very', 'just', 'some', 'other', 'many', 'much')]
    toks = list(dict.fromkeys(toks))
    if not toks:
        return None
    scores = []
    for pg in ocr_pages:
        pa = re.sub(r'[^a-z0-9]+', '', ' '.join((l.get('t') or '') for l in pg.get('lines', [])).lower())
        if not pa:
            continue
        sc = sum(1 for w in toks if w in pa or w[:-1] in pa or (len(w) >= 6 and w[:5] in pa))
        scores.append((sc, pg.get('page')))
    if not scores:
        return None
    top = max(sc for sc, _ in scores)
    if top < max(2, int(len(toks) * 0.12)):
        return None
    return {pg for sc, pg in scores if sc >= top - 1}

def _draw_score(pg, rect):
    """该页有多少矢量绘制/位图落在裁切框内（用来确认图真正属于哪一页）。"""
    score = 0
    try:
        drs = pg.get_drawings()
    except Exception:
        drs = []
    for d in drs:
        rr = d['rect']; it = rr & rect
        if not it.is_empty and rr.get_area() > 0 and it.get_area() / rr.get_area() >= 0.6 and rr.get_area() < rect.get_area() * 1.5:
            score += 1
    try:
        for im in pg.get_image_info():
            rr = pymupdf.Rect(im['bbox']); it = rr & rect
            if not it.is_empty and it.get_area() / max(rr.get_area(), 1e-6) >= 0.5:
                score += 10
    except Exception:
        pass
    return score

def _is_front_matter(pg):
    """封面/说明页（含 CANDIDATE NAME、Cambridge IGCSE、INSTRUCTIONS 等，绘图多且与题目无关）。"""
    try:
        t = (pg.get_text() or '')[:600]
    except Exception:
        t = ''
    return ('CANDIDATE' in t) or ('Cambridge IGCSE' in t) or ('INSTRUCTIONS' in t) or ('You must answer on the question paper' in t)

def pick_figure_page(rect, doc, anchors, front_pages=None):
    """选图所在页：优先限定锚定页（若有），跳过封面/说明页，按框内绘制数量打分；
    最高分必须明显领先次高（否则跳过，宁漏勿误报）。"""
    if doc is None:
        return None
    front_pages = front_pages or set()
    def _collect(use_anchors):
        res = []
        for i, pg in enumerate(doc):
            if (i + 1) in front_pages or _is_front_matter(pg):
                continue
            if use_anchors and anchors and (i + 1) not in anchors:
                continue
            sc = _draw_score(pg, rect)
            if sc > 0:
                res.append((sc, i + 1))
        return res
    scores = _collect(True)
    if not scores and anchors:
        scores = _collect(False)
    if not scores:
        return None
    scores.sort(reverse=True)
    top_sc, top_p = scores[0]
    sec_sc = scores[1][0] if len(scores) > 1 else 0
    if top_sc < 1:
        return None
    if sec_sc >= max(1, top_sc * 0.5):
        return None
    return top_p

def ink_bbox(pg, rect):
    """裁切框内实际墨迹 bbox：位图页直接用整框；矢量图用框内 drawings/images 并集。"""
    try:
        for im in pg.get_image_info():
            rr = pymupdf.Rect(im['bbox']); it = rr & rect
            if not it.is_empty and it.get_area() / max(rect.get_area(), 1e-6) >= 0.5:
                return (rect.x0, rect.y0, rect.x1, rect.y1)
    except Exception:
        pass
    xs0 = []; ys0 = []; xs1 = []; ys1 = []
    try:
        drs = pg.get_drawings()
    except Exception:
        drs = []
    for d in drs:
        rr = d['rect']; it = rr & rect
        if it.is_empty or rr.get_area() <= 0:
            continue
        # 与裁切框有交叠的绘制都算墨迹（含被框边切断的残留字形/线段），这样被切的文字才落在墨迹 bbox 内
        if it.get_area() / rr.get_area() >= 0.05 and rr.get_area() < rect.get_area() * 3:
            xs0.append(rr.x0); ys0.append(rr.y0); xs1.append(rr.x1); ys1.append(rr.y1)
    if not xs0:
        return None
    return (min(xs0), min(ys0), max(xs1), max(ys1))


def check_svg_image_offset(sv):
    """内嵌位图 <image> 必须与 viewBox 原点对齐：x/y 缺省为 0，若 viewBox 原点非 0 则图像会偏移被浏览器裁窗。"""
    if '<image' not in sv or 'data:image' not in sv:
        return None
    vb = parse_vb(sv)
    if not vb:
        return None
    m = re.search(r'<image\b[^>]*>', sv)
    if not m:
        return None
    tag = m.group(0)
    gx = re.search(r'\bx="([-\d.]+)"', tag); gy = re.search(r'\by="([-\d.]+)"', tag)
    ix = float(gx.group(1)) if gx else 0.0
    iy = float(gy.group(1)) if gy else 0.0
    if abs(ix - vb[0]) > 0.5 or abs(iy - vb[1]) > 0.5:
        return 'viewBox origin (%s,%s) vs image x=%s y=%s' % (vb[0], vb[1], gx.group(1) if gx else 'missing', gy.group(1) if gy else 'missing')
    return None


def is_inline_raster(v):
    """figure 字段是否把位图 base64 直接内联在 JSON/DB（<svg> ... data:image/...）。应改外链 .svg 文件。"""
    return isinstance(v, str) and '<svg' in v and 'data:image' in v

def check_crop_boundary(pid, qn, label, field, sv, ocr_pages, anchors=None, doc=None, front_pages=None):
    """裁图框边界检查：定页后用「框内墨迹 bbox」对照 OCR 行，报切边与包进小问题干。"""
    r = parse_vb(sv)
    if not r or not ocr_pages or pymupdf is None or doc is None:
        return []
    rect = pymupdf.Rect(r[0], r[1], r[2], r[3])
    pno = pick_figure_page(rect, doc, anchors, front_pages)
    if pno is None:
        return []
    out = []
    # 像素层切边检测：框内/框外紧贴边缘两侧都有墨迹 → 图形线或刻度数字被裁断（覆盖 OCR 认不出的轴刻度小数字，位图/矢量页通用）
    try:
        import numpy as np
        from PIL import Image
        DPI = 150; sc = DPI / 72.0; ne = 3.5
        clip = pymupdf.Rect(rect.x0 - ne - 1, rect.y0 - ne - 1, rect.x1 + ne + 1, rect.y1 + ne + 1)
        pix = doc[pno - 1].get_pixmap(clip=clip, dpi=DPI)
        arr = np.array(Image.frombytes('RGB', (pix.width, pix.height), pix.samples).convert('L')) < 235
        def _pct(a0, b0, a1, b1):
            ix0 = max(0, int((a0 - clip.x0) * sc)); iy0 = max(0, int((b0 - clip.y0) * sc))
            ix1 = min(arr.shape[1], int((a1 - clip.x0) * sc)); iy1 = min(arr.shape[0], int((b1 - clip.y0) * sc))
            if ix1 <= ix0 or iy1 <= iy0:
                return 0.0
            return float(arr[iy0:iy1, ix0:ix1].mean() * 100)
        edges = {
            'top': (_pct(rect.x0 + 2, rect.y0, rect.x1 - 2, rect.y0 + ne), _pct(rect.x0 + 2, rect.y0 - ne, rect.x1 - 2, rect.y0)),
            'bottom': (_pct(rect.x0 + 2, rect.y1 - ne, rect.x1 - 2, rect.y1), _pct(rect.x0 + 2, rect.y1, rect.x1 - 2, rect.y1 + ne)),
            'left': (_pct(rect.x0, rect.y0 + 2, rect.x0 + ne, rect.y1 - 2), _pct(rect.x0 - ne, rect.y0 + 2, rect.x0, rect.y1 - 2)),
            'right': (_pct(rect.x1 - ne, rect.y0 + 2, rect.x1, rect.y1 - 2), _pct(rect.x1, rect.y0 + 2, rect.x1 + ne, rect.y1 - 2)),
        }
        for name, (vin, vout) in edges.items():
            if vin >= 2.0 and vout >= 2.0:
                out.append({'kind': 'figure-ink-cut', 'paper': pid, 'q': qn, 'label': label, 'field': field,
                            'detail': 'p%d %s | ink crosses %s edge (in %.1f%%/out %.1f%%)' % (pno, [round(v, 1) for v in r], name, vin, vout)})
    except Exception:
        pass
    pg_ocr = next((x for x in ocr_pages if x.get('page') == pno), None)
    if pg_ocr is None:
        return out
    # 用裁切框本身做边界判定（位图页 image=rect 同样适用；矢量页的文本不属于 drawings，必须用 OCR 行对框）
    box = (rect.x0, rect.y0, rect.x1, rect.y1)
    for l in pg_ocr.get('lines', []):
        t = (l.get('t') or '').strip()
        if not re.search(r'[A-Za-z0-9]', t):
            continue
        ilx0, ily0, ilx1, ily1 = l['x'], l['y'], l['x'] + l['w'], l['y'] + l['h']
        ix0, iy0, ix1, iy1 = max(ilx0, box[0]), max(ily0, box[1]), min(ilx1, box[2]), min(ily1, box[3])
        if ix1 <= ilx0 or iy1 <= ily0:
            continue
        fx = (ix1 - ix0) / max(l['w'], 1e-6); fy = (iy1 - iy0) / max(l['h'], 1e-6)
        if fx >= 0.95 and fy >= 0.95:
            # 整行落在图的墨迹框内且像小问标号/任务指令 → 裁图越界把题干裁进来了
            if PART_INSTR.match(t) or (TASK_WORD.match(t) and re.search(r'\b(the|this|these|that)\b', t, re.I) and len(t) >= 18):
                out.append({'kind': 'figure-contains-part-text', 'paper': pid, 'q': qn, 'label': label, 'field': field,
                            'detail': 'p%d %s | %s' % (pno, [round(v, 1) for v in r], t[:70])})
        else:
            # 文字被墨迹框边缘切断：overhang >= 2.5pt 且文字与图确有交叠
            over_x = l['w'] * (1 - fx) if fx < 0.95 else 0.0
            over_y = l['h'] * (1 - fy) if fy < 0.95 else 0.0
            _alnum = len(re.sub(r'[^A-Za-z0-9]', '', t))
            if _alnum >= 18 and (over_x >= max(4.0, 0.3 * l['w']) or over_y >= max(3.5, 0.35 * l['h'])) and fx >= 0.15 and fy >= 0.15:
                out.append({'kind': 'figure-text-cut', 'paper': pid, 'q': qn, 'label': label, 'field': field,
                            'detail': 'p%d %s | %s' % (pno, [round(v, 1) for v in r], t[:60])})
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--subject', default='0580')
    ap.add_argument('--out', default='')
    ap.add_argument('--limit', type=int, default=400)
    ap.add_argument('--only', default='', help='comma-separated paper ids for quick debug')
    a = ap.parse_args()
    files = sorted(glob.glob(f'modules/igclass/server/data/papers/{a.subject}_*.json'))
    if a.only:
        _keep = {x.strip() for x in a.only.split(',') if x.strip()}
        files = [f for f in files if os.path.basename(f)[:-5] in _keep]
    issues = []
    def add(kind, pid, qn, label, detail=''):
        issues.append({'kind': kind, 'paper': pid, 'q': str(qn), 'label': label or '', 'detail': detail})
    pdf_by_pid = {}
    for _p in glob.glob('modules/igclass/papers/**/*_QP.pdf', recursive=True):
        pdf_by_pid.setdefault(os.path.basename(_p).split('_QP')[0], _p)
    for f in files:
        d = json.load(open(f, encoding='utf-8'))
        pid = d.get('id') or os.path.basename(f)[:-5]
        _doc = pymupdf.open(pdf_by_pid[pid]) if (pymupdf is not None and pid in pdf_by_pid) else None
        ocr_fp = os.path.join('tmp', 'qa-%s' % a.subject, 'ocr', '%s.json' % pid)
        ocr_pages = json.load(open(ocr_fp, encoding='utf-8')).get('pages', []) if os.path.exists(ocr_fp) else []
        _front = set()
        for _pg in ocr_pages:
            _t = ' '.join((l.get('t') or '') for l in _pg.get('lines', [])).lower()
            if ('candidate' in _t and ('name' in _t or 'number' in _t)) or 'instructions' in _t or 'you must answer on the question paper' in _t or 'cambridge igcse' in _t or 'total mark for this paper' in _t or 'curved surface area' in _t or 'volume, v, of cone' in _t or 'volume, v, of cylinder' in _t or 'list of formulas' in _t:
                _front.add(_pg.get('page'))
        for q in d.get('questions', []):
            qn = q.get('number'); stem = q.get('stem') or ''
            _anchors = anchor_pages(q, ocr_pages, strip_latex)
            qtext = ' '.join([stem] + [p.get('text') or '' for p in q.get('parts', [])])
            labels = [p.get('label') or '' for p in q.get('parts', [])]
            q_has_fig = bool(q.get('stemFigure')) or any(
                p.get(k) for p in q.get('parts', []) for k in ('figure', 'stemFigure', 'figureSpec', 'figureFrom'))
            # content 图文混排（2026-12-30）：展示图直接写在 part.text / question.stem 的 Markdown 里
            q_has_content_img = content_has_image(q.get('stem'), *[p.get('text') for p in q.get('parts', [])],
                                                  *[p.get('previewStem') for p in q.get('parts', [])])
            q_has_fig = q_has_fig or q_has_content_img
            # A question-level stemFigure / any original PDF crop inherited through figureFrom means
            # a structured figureSpec on one part is only the interactive answer area, not a redraw.
            q_has_crop = bool(q.get('stemFigure')) or any(
                p.get('figure') or p.get('stemFigure') for p in q.get('parts', [])) or q_has_content_img
            _figs = []
            if isinstance(q.get('stemFigure'), str) and q.get('stemFigure').strip():
                _figs.append(('', 'stemFigure', _load_svg(q.get('stemFigure'))))
            for p in q.get('parts', []):
                label = p.get('label') or ''
                _figs.append((label, None, None))
            for _sm in re.finditer(r'<svg\b.*?</svg>', stem, re.S):
                _ss = _sm.group(0)
                if BAD_ATTR.search(_ss):
                    add('svg-broken-stroke-attr', pid, qn, 'stem', 'stem content')
                if ('<text' in _ss) or ('aria-label' in _ss) or ('font-size' in _ss):
                    add('svg-hand-authored', pid, qn, 'stem', 'stem content')
                if '<image' in _ss and 'data:image' in _ss:
                    add('svg-raster-inline', pid, qn, 'stem', 'stem content inline base64')
            for p in q.get('parts', []):
                label = p.get('label') or ''
                for k, s in svg_strings(p):
                    if BAD_ATTR.search(s):
                        add('svg-broken-stroke-attr', pid, qn, label, k)
                    if ('<text' in s) or ('aria-label' in s) or ('font-size' in s):
                        add('svg-hand-authored', pid, qn, label, k)
                        issues[-1]['field'] = k
                    if '<image' in s and 'data:image' in s:
                        add('svg-raster-figure', pid, qn, label, k + ' ' + str(parse_vb(s)))
                        issues[-1]['field'] = k
                        _off = check_svg_image_offset(s)
                        if _off:
                            add('svg-image-offset', pid, qn, label, k + ': ' + _off)
                            issues[-1]['field'] = k
            for label, field, sv in _figs:
                if field == 'stemFigure' and sv:
                    if '<image' in sv and 'data:image' in sv:
                        r = parse_vb(sv)
                        add('svg-raster-figure', pid, qn, 'stem', 'stemFigure ' + str(r))
                        issues[-1]['field'] = 'stemFigure'
                        _off = check_svg_image_offset(sv)
                        if _off:
                            add('svg-image-offset', pid, qn, 'stem', 'stemFigure: ' + _off)
                            issues[-1]['field'] = 'stemFigure'
                    for it in check_crop_boundary(pid, qn, 'stem', 'stemFigure', sv, ocr_pages, _anchors, _doc, _front):
                        issues.append(it)
            if is_inline_raster(q.get('stemFigure')):
                add('svg-raster-inline', pid, qn, 'stem', 'stemFigure inline base64 (move to public/papers/<pid>/q*_fig.svg)')
                issues[-1]['field'] = 'stemFigure'
            for p in q.get('parts', []):
                label = p.get('label') or ''
                for k, sv in svg_strings(p):
                    if is_inline_raster(p.get(k)):
                        add('svg-raster-inline', pid, qn, label, k + ' inline base64')
                        issues[-1]['field'] = k
                    # content 内嵌图（k == 'text'）不做裁切边界检查：内容图常一小问多张、
                    # 没有逐图 overlay 裁图矩形，边界检查会大量误报；边界检查只对旧 figure 字段做。
                    if k == 'text':
                        continue
                    for it in check_crop_boundary(pid, qn, label, k, sv, ocr_pages, _anchors, _doc, _front):
                        issues.append(it)
            for p in q.get('parts', []):
                label = p.get('label') or ''
                fs = p.get('figureSpec')
                if isinstance(fs, dict) and fs.get('type') and not p.get('figure') and not p.get('stemFigure') \
                        and not p.get('figureFrom') and not q_has_crop and HINT.search((p.get('text') or '') + ' ' + stem):
                    add('figure-spec-replacement', pid, qn, label, 'figureSpec=%s' % fs.get('type'))
                if p.get('figureFrom') and p['figureFrom'] not in labels:
                    add('figure-from-dangling', pid, qn, label, 'from=%s' % p['figureFrom'])
            for p in q.get('parts', []):
                label = p.get('label') or ''
                if (p.get('needsDiagram') or HINT.search((p.get('text') or ''))) and not q_has_fig:
                    add('figure-missing', pid, qn, label, (p.get('text') or '')[:60].replace('\n', ' '))
    by = collections.Counter(i['kind'] for i in issues)
    byp = collections.Counter((i['kind'], i['paper']) for i in issues)
    print('papers', len(files), 'issues', len(issues), dict(by))
    for kind in by:
        top = [(p, n) for (k, p), n in byp.most_common() if k == kind][:12]
        print('  %-24s papers=%d  top=%s' % (kind, len({p for (k, p) in byp if k == kind}), top))
    shown = issues if a.limit >= len(issues) else issues[:a.limit]
    for i in shown[:80]:
        print('   ', i['kind'], i['paper'], 'Q%s%s' % (i['q'], i['label']), i['detail'][:60])
    if a.out:
        os.makedirs(os.path.dirname(a.out), exist_ok=True)
        json.dump({'papers': len(files), 'summary': dict(by), 'issues': issues}, open(a.out, 'w'), ensure_ascii=False, indent=1)
        print('wrote', a.out)

if __name__ == '__main__':
    main()
