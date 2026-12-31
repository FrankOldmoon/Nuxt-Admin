#!/usr/bin/env python3
"""图文顺序自动判定（content 图文混排版，2026-12-30；只读）。

原理：OCR 缓存的每一行文本带 pt 坐标（页顶为原点），content 里 SVG 的
viewBox 也是同一套 pt 坐标系。把 viewBox 叠到该小问的 QP 裁图矩形上，
看图片上方 / 下方各有哪些文字行，得到原卷位置；再对比 part.text 里
Markdown 图的「段位置」（图在文字块前 / 两段之间 / 后）是否一致：
  - figure 在文字块前 (content top)     <=> 原卷图上无文字、图下有文字
  - figure 在文字块之间 (content split) <=> 原卷图上、图下都有文字
  - figure 在文字块后 (content bottom)  <=> 原卷图上有文字、图下无文字/仅答题空
  - ok               : content 顺序与原卷一致
  - content-order-mismatch : 不一致，需人工看原卷/改 part.text 顺序
  - manual           : OCR 对不上 / 图无 viewBox / 图外链位图 -> 人工看图
不再有 figureFirst / stemFigure / figureFrom 不得写入；--apply 已移除。

用法：
  python3 figure_order_audit.py 0580_s26_12 0580_s26_13 ...
  python3 figure_order_audit.py --all-s26
产物：tmp/qa-<SUBJ>/figure-order/<pid>.json（OCR 读 tmp/qa-<SUBJ>/ocr，可用 QA_OCR_DIR 覆盖）
"""
import glob
import json
import os
import re
import shutil
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
PAPER_DIR = os.path.join(ROOT, 'modules/igclass/server/data/papers')
OVERLAY_DIR = os.path.join(ROOT, 'modules/igclass/papers')


def qa_dir(pid, kind):
    """按试卷学科分目录：tmp/qa-<SUBJ>/<kind>（0580 与历史 tmp/qa-0580 相同）。"""
    subj = str(pid or '').split('_')[0] or '0580'
    return os.path.join(ROOT, 'tmp', f'qa-{subj}', kind)


def ocr_dir(pid=None):
    return os.environ.get('QA_OCR_DIR') or qa_dir(pid, 'ocr')



def load_overlay(pid):
    hits = glob.glob(os.path.join(OVERLAY_DIR, '**', f'{pid}.answers.json'), recursive=True)
    if not hits:
        return None
    return json.load(open(hits[0], encoding='utf8'))


def part_rects(overlay, q, label):
    if not overlay:
        return []
    for p in overlay.get('parts', []):
        if str(p.get('q')) == str(q) and p.get('label') == label:
            return (p.get('qp') or {}).get('rects') or []
    return []


def parse_viewbox(svg):
    m = re.search(r'viewBox="([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)"', svg or '')
    if not m:
        return None
    x, y, w, h = map(float, m.groups())
    return x, y, x + w, y + h


def overlap(a0, a1, b0, b1):
    return max(a0, b0) < min(a1, b1)


def drawing_mode(sp):
    d = sp.get('drawing')
    return d.get('mode') if isinstance(d, dict) else None


def is_interactive(sp):
    mode = drawing_mode(sp)
    if mode in ('grid', 'dial', 'venn'):
        return True
    return bool(sp.get('grid') or sp.get('dial') or sp.get('venn') or sp.get('slots') or sp.get('transform'))


def is_hotspot(sp):
    return bool(sp.get('hotspot')) or drawing_mode(sp) == 'hotspot'


def resolve_svg_text(fig):
    """内联 SVG 直接用；<img src="/igclass-assets/papers/..."> 读外链 SVG 文件的 viewBox。"""
    if not fig or 'viewBox' in fig:
        return fig or ''
    m = re.search(r'src="([^"]+)"', fig)
    if not m:
        return fig
    src = m.group(1)
    rel = src.replace('/igclass-assets/', '').lstrip('/')
    fp = os.path.join(ROOT, 'modules/igclass/public', rel)
    if not os.path.isfile(fp) or not fp.lower().endswith(('.svg', '.svgz')):
        return ''
    try:
        return open(fp, encoding='utf8', errors='ignore').read(4000)
    except OSError:
        return ''


CONTENT_IMG_RE = re.compile(r'<svg\b|<img\b|!\[[^\]\n]*\]\([^)\s]+', re.S)


def content_blocks(text):
    return [b for b in re.split(r'\n\s*\n', text or '') if b.strip()]


def block_has_img(b):
    return bool(CONTENT_IMG_RE.search(b or ''))


def extract_content_images(text):
    """返回 content 每张图的 {block, svg, src}；block 是按空行切块的序号。"""
    out = []
    for i, b in enumerate(content_blocks(text)):
        if not block_has_img(b):
            continue
        for m in re.finditer(r'<svg\b.*?</svg>', b, re.S):
            out.append({'block': i, 'svg': m.group(0), 'src': 'inline-svg'})
        for m in re.finditer(r'<img\b[^>]*src="([^"]+)"', b):
            out.append({'block': i, 'svg': _load_img_svg(m.group(1)), 'src': 'img'})
        for m in re.finditer(r'!\[[^\]\n]*\]\(([^)\s]+)', b):
            out.append({'block': i, 'svg': _load_img_svg(m.group(1)), 'src': 'md-img'})
    return out


def _load_img_svg(src):
    if not src or '://' in src:
        return ''
    rel = src.replace('/igclass-assets/', '').lstrip('/')
    fp = os.path.join(ROOT, 'modules/igclass/public', rel)
    if not os.path.isfile(fp) or not fp.lower().endswith(('.svg', '.svgz')):
        return ''
    try:
        return open(fp, encoding='utf8', errors='ignore').read(4000)
    except OSError:
        return ''


def _viewbox_of(svg_text):
    m = re.search(r'viewBox="([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)"', svg_text or '')
    if not m:
        return None
    x, y, w, h = map(float, m.groups())
    # PDF 裁图的 viewBox 是原页 pt 坐标（页面 612x792 内）；(0,0,420,408) 这类
    # 自绘坐标/组件示例图无法与 OCR 坐标对照 → 视为不可定位，交人工看图。
    if not (0 < w < 900 and 0 < h < 1000 and x + w <= 700 and y + h <= 900 and (x > 0 or y > 0)):
        return None
    return x, y, x + w, y + h


def norm_words(t):
    """OCR/JSON 文本归一化：只取长度 >=3 的字母数字词（去掉 LaTeX 命令）。"""
    t = re.sub(r'\\[a-zA-Z]+', ' ', t)
    t = t.lower()
    return {w for w in re.findall(r'[a-z0-9]{3,}', t) if not w.isdigit()}


def fmt_value(n):
    """0=默认底部; 1='split'; N>=2=N（前 N 段在图上方）。"""
    if n == 0:
        return None
    return 'split' if n == 1 else n



def part_bounds(overlay, page, anchor_y):
    """用 overlay 各小问 anchor（≈ 分值/答题线位置）切出本小问的纵向区间。"""
    ys = sorted(p['anchor']['y'] for p in (overlay or {}).get('parts', [])
                if p.get('page') == page and isinstance(p.get('anchor'), dict) and p['anchor'].get('y') is not None)
    lo = 0.0
    for y in ys:
        if y < anchor_y - 4 and y > lo:
            lo = y + 10
    return lo, anchor_y + 18


def audit_part(q, p, ocr_pages, overlay):
    """Return verdict dict or None when the part is out of scope."""
    sp = p.get('answerSpec') or {}
    if not isinstance(sp, dict) or is_interactive(sp):
        return None
    if sp.get('construction'):
        return None
    text = p.get('text') or ''
    imgs = extract_content_images(text)
    if not imgs:
        return None
    label = p.get('label', '')
    qn = str(q.get('number'))
    res = {'q': qn, 'label': label, 'bbox': None,
           'page': None, 'verdict': 'manual', 'why': '', 'above': '', 'below': ''}
    fig = None
    for im in imgs:
        bb = _viewbox_of(im['svg'])
        if bb:
            fig = im
            break
    if not fig:
        res['why'] = 'content 里的图无法用 viewBox 定位（外链位图/远程 URL）→ 人工看图'
        return res
    box = _viewbox_of(fig['svg'])
    img_block = fig['block']
    x0, y0, x1, y1 = box
    res['bbox'] = [round(v, 1) for v in box]
    rects = part_rects(overlay, qn, label)
    if not rects:
        res['why'] = 'overlay 无该小问 QP 裁图矩形'
        return res
    hit = None
    for r in rects:
        if overlap(x0, x1, r['x0'], r['x1']) and overlap(y0, y1, r['y0'], r['y1']):
            hit = r
            break
    if not hit:
        res['why'] = '图片 bbox 不在 QP 裁图矩形内（坐标体系差异或图跨页）'
        return res
    page = hit['page']
    res['page'] = page
    pg = next((x for x in ocr_pages if x['page'] == page), None)
    if not pg:
        res['why'] = 'OCR 无该页'
        return res

    def noise(l):
        t = l['t'].strip()
        if re.fullmatch(r'\d{1,2}', t) or re.fullmatch(r'\[\d+\]', t):
            return True
        if len(t) <= 3:
            return True
        lab = re.sub(r'[\(\)\.\s]', '', t)
        if re.fullmatch(r'(?:\d{1,2}|[a-h]|[ivxlcdm]{1,4}){1,5}', lab, re.I):
            return True
        if l['y'] < 55 or l['y'] > 720:
            return True
        if re.search(r'Cambridge|University|Turn over|DFD|0000800|Pte', t, re.I):
            return True
        return False

    anchor = None
    for op in (overlay or {}).get('parts', []):
        if str(op.get('q')) == qn and op.get('label') == label and isinstance(op.get('anchor'), dict):
            anchor = op['anchor'].get('y')
            break
    lo_y, hi_y = (0.0, 792.0)
    if anchor is not None:
        lo_y, hi_y = part_bounds(overlay, page, anchor)
    lines = [l for l in pg['lines']
             if not noise(l)
             and lo_y <= l['y'] <= hi_y
             and overlap(l['x'], l['x'] + l['w'], hit['x0'] - 4, hit['x1'] + 4)
             and overlap(l['y'], l['y'] + l['h'], hit['y0'] - 2, hit['y1'] + 2)]
    # 图内标注（文字落在图片 y 区间且 x 与图片相交，或短标注）
    outside = []
    for l in lines:
        in_y = not (l['y'] + l['h'] <= y0 + 2 or l['y'] >= y1 - 2)
        in_x = overlap(l['x'], l['x'] + l['w'], x0 - 2, x1 + 2)
        if in_y and in_x:
            continue  # 图内文字
        if in_y and (re.search(r'NOT\s*TO\s*SCALE', l['t'], re.I) or len(l['t'].strip()) <= 24):
            continue  # 图旁短标注
        outside.append(l)
    above = sorted([l for l in outside if l['y'] + l['h'] <= y0 + 2], key=lambda l: l['y'])
    below = sorted([l for l in outside if l['y'] >= y1 - 2], key=lambda l: l['y'])
    res['above'] = above[-1]['t'][:70] if above else ''
    res['below'] = below[0]['t'][:70] if below else ''

    blocks = content_blocks(text)
    bw = [norm_words(b) for b in blocks]

    def match_block(line, blocks_words):
        """把一条 OCR 行分配给词重合度最高的段落；行内词覆盖率 >=0.6 才认。"""
        lw = norm_words(line['t'])
        if not lw:
            return None
        best_i, best_score = None, 0.0
        for i, bw_ in enumerate(blocks_words):
            if not bw_:
                continue
            ov = len(bw_ & lw)
            if not ov:
                continue
            score = ov / len(lw)
            if score > best_score:
                best_i, best_score = i, score
        return best_i if best_score >= 0.6 else None

    above_idx = sorted({i for l in above for i in [match_block(l, bw)] if i is not None})
    below_idx = sorted({i for l in below for i in [match_block(l, bw)] if i is not None})
    # 同段既在上又在下时以上方为准
    below_idx = [i for i in below_idx if i not in above_idx]
    res['above_idx'] = above_idx
    res['below_idx'] = below_idx
    has_below_block = bool(below_idx)
    wordy = [i for i, bw_ in enumerate(bw) if bw_]
    matched = set(above_idx) | set(below_idx)
    unmatched = [i for i in wordy if i not in matched]
    suspicious = []
    for l in lines:
        lw = norm_words(l['t'])
        if not lw or len(lw) < 3:
            continue
        if match_block(l, bw) is None:
            continue
        in_y = not (l['y'] + l['h'] <= y0 + 2 or l['y'] >= y1 - 2)
        in_x = overlap(l['x'], l['x'] + l['w'], x0 - 2, x1 + 2)
        if in_y and in_x:
            suspicious.append(l['t'][:40])
    res['confident'] = (not unmatched) and (not suspicious)
    res['unmatched'] = unmatched
    res['suspicious'] = suspicious[:2]

    # 原卷位置：图上/图下是否有文字
    pdf_above = bool(above_idx)
    pdf_below = bool(below_idx)
    res['pdf_above'] = pdf_above
    res['pdf_below'] = pdf_below
    # content 位置：图块之前/之后是否有文字块
    cb = any((not block_has_img(b)) and norm_words(b) for b in blocks[:img_block])
    ca = any((not block_has_img(b)) and norm_words(b) for b in blocks[img_block + 1:])
    res['content_before'] = cb
    res['content_after'] = ca
    actual = 'top' if (not cb and ca) else 'after' if (cb and not ca) else 'split' if (cb and ca) else 'figure-only'
    res['actual'] = actual

    if not pdf_above and not pdf_below:
        res['verdict'] = 'manual'
        res['why'] = 'OCR 未能匹配到本题文字（公式/OCR 失败）→ 人工看图'
        return res
    if not pdf_above and pdf_below:
        want = 'top'
    elif pdf_above and not pdf_below:
        want = 'after'
    else:
        want = 'split'
    res['want'] = want
    same = actual == want or (actual == 'figure-only' and want == 'top')
    if same:
        res['verdict'] = 'ok'
        res['why'] = f'content 图位置 {actual} 与原卷 {want} 一致'
    else:
        res['verdict'] = 'content-order-mismatch'
        res['why'] = f'content 图位置 {actual} 与原卷 {want} 不一致'
    return res


def audit_paper(pid):
    f = os.path.join(PAPER_DIR, f'{pid}.json')
    d = json.load(open(f, encoding='utf8'))
    ocr = json.load(open(os.path.join(ocr_dir(pid), f'{pid}.json'), encoding='utf8'))
    overlay = load_overlay(pid)
    rows = []
    for q in d.get('questions', []):
        for p in q.get('parts', []):
            r = audit_part(q, p, ocr['pages'], overlay)
            if r:
                rows.append(r)
    return d, rows


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all-s26' in sys.argv:
        args = sorted(os.path.basename(x)[:-5] for x in glob.glob(os.path.join(PAPER_DIR, '0580_s26_*.json')))
    summary = {}
    for pid in args:
        try:
            d, rows = audit_paper(pid)
        except Exception as e:  # noqa: BLE001
            print(f'{pid}: ERROR {e}')
            continue
        out_dir = qa_dir(pid, 'figure-order')
        os.makedirs(out_dir, exist_ok=True)
        json.dump(rows, open(os.path.join(out_dir, f'{pid}.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print(f'== {pid}: {len(rows)} 个 content 带图小问')
        for r in rows:
            conf = '' if r.get('verdict') == 'manual' else (' [conf]' if r.get('confident') else ' [low-conf]')
            print(f"  Q{r['q']}{r['label']} p{r['page']} {r['verdict']:22s} | 上:{r['above'][:34]:34s} | 下:{r['below'][:34]:34s} | {r['why']}{conf}")
        summary[pid] = {
            'total': len(rows),
            'mismatch': sum(1 for r in rows if r['verdict'] == 'content-order-mismatch'),
            'manual': sum(1 for r in rows if r['verdict'] == 'manual'),
        }
    print('SUMMARY', json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    main()
