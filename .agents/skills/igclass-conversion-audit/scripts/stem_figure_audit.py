#!/usr/bin/env python3
"""题干级图文顺序审核（content 图文混排版，2026-12-30）。

展示图已直接写进 question.stem 的 Markdown（<svg> / <img> / ![alt](url)），
`stemFigure` / `stemFigureFirst` 字段已删除。本脚本改为只读核对：
  - 从 stem content 中解析出图（内联 SVG / 外链 <img> / Markdown 图）及其
    在 stem 里的「段位置」——图在第 N 段之前/之间/之后；
  - 用 OCR 行坐标 + overlay 裁图矩形判断原卷上证图是在题干文字上方还是下方；
  - 对比两者：content 里图位于文字之前/之后是否与原卷一致，不一致标
    `content-order-mismatch`；OCR 对不上标 `manual` 待人工看图。
不再提供 --apply（已无 figureFirst 字段可写）。

用法：
  python3 stem_figure_audit.py --all-s26
  python3 stem_figure_audit.py 0580_s26_21 0580_m26_22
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



def resolve_svg_text(fig):
    if not fig or not isinstance(fig, str):
        return ''
    if 'viewBox' in fig:
        return fig
    m = re.search(r'src="([^"]+)"', fig)
    if not m:
        return ''
    rel = m.group(1).replace('/igclass-assets/', '').lstrip('/')
    fp = os.path.join(ROOT, 'modules/igclass/public', rel)
    if not os.path.isfile(fp) or not fp.lower().endswith(('.svg', '.svgz')):
        return ''
    try:
        return open(fp, encoding='utf8', errors='ignore').read(4000)
    except OSError:
        return ''


def bbox_of(fig):
    m = re.search(r'viewBox="([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)"', resolve_svg_text(fig))
    if not m:
        return None
    x, y, w, h = map(float, m.groups())
    return x, y, x + w, y + h


def load_overlay(pid):
    hits = glob.glob(os.path.join(OVERLAY_DIR, '**', f'{pid}.answers.json'), recursive=True)
    return json.load(open(hits[0], encoding='utf8')) if hits else None


CONTENT_IMG_RE = re.compile(r'<svg\b|<img\b|!\[[^\]\n]*\]\([^)\s]+', re.S)


def content_blocks(text):
    """按空行切段（content 的 Markdown 块）。"""
    return [b for b in re.split(r'\n\s*\n', text or '') if b.strip()]


def block_has_img(b):
    return bool(CONTENT_IMG_RE.search(b or ''))


def extract_content_images(text):
    """返回 content 中每张图的 {index: 段号, svg: 内联或外链读回的内容, src: 来源}。
    段号取自按空行切块后的序号（0 起）。"""
    out = []
    blocks = content_blocks(text)
    for i, b in enumerate(blocks):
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
    """外链 SVG 读文件取 viewBox；非 svg（png/jpg）或远程返回空（无法定位 → manual）。"""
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
    # 去掉图片标记（inline <svg>...</svg> / <img ...> / ![alt](url)）再取词
    t = re.sub(r'<svg\b.*?</svg>', ' ', t or '', flags=re.S)
    t = re.sub(r'<img\b[^>]*>', ' ', t)
    t = re.sub(r'!\[[^\]\n]*\]\([^)\s]+(?:\s+"[^"]*")?\)', ' ', t)
    t = re.sub(r'\\[a-zA-Z]+', ' ', t).lower()
    return {w for w in re.findall(r'[a-z0-9]{3,}', t) if not w.isdigit()}


def overlap(a0, a1, b0, b1):
    return max(a0, b0) < min(a1, b1)


def audit_stem(q, ocr_pages, overlay):
    stem = str(q.get('stem') or '')
    imgs = extract_content_images(stem)
    if not imgs:
        return None
    qn = str(q['number'])
    res = {'q': qn, 'page': None, 'bbox': None, 'blocks': None,
           'verdict': 'manual', 'why': '', 'above': '', 'below': ''}
    # 取 stem 中第一张可定位的图像
    fig = None
    for im in imgs:
        bb = _viewbox_of(im['svg'])
        if bb:
            fig = im; res['blocks'] = [i['block'] for i in imgs]; res['src'] = im['src']
            break
    if not fig:
        res['blocks'] = [i['block'] for i in imgs]
        res['why'] = 'stem 中的图无法用 viewBox 定位（外链位图/远程 URL）→ 人工看图'
        return res
    bb = _viewbox_of(fig['svg'])
    x0, y0, x1, y1 = bb
    res['bbox'] = [round(v, 1) for v in bb]
    hit = None
    for p in (overlay or {}).get('parts', []):
        if str(p.get('q')) != qn:
            continue
        for r in (p.get('qp') or {}).get('rects', []):
            if overlap(x0, x1, r['x0'], r['x1']) and overlap(y0, y1, r['y0'], r['y1']):
                hit = r
                break
        if hit:
            break
    if not hit:
        res['why'] = 'overlay 无包含该图的裁图矩形'
        return res
    page = hit['page']
    res['page'] = page
    pg = next((p for p in ocr_pages if p['page'] == page), None)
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

    lines = [l for l in pg['lines']
             if not noise(l)
             and overlap(l['x'], l['x'] + l['w'], hit['x0'] - 4, hit['x1'] + 4)
             and overlap(l['y'], l['y'] + l['h'], hit['y0'] - 2, hit['y1'] + 2)]
    above, below = [], []
    for l in lines:
        in_y = not (l['y'] + l['h'] <= y0 + 2 or l['y'] >= y1 - 2)
        in_x = overlap(l['x'], l['x'] + l['w'], x0 - 2, x1 + 2)
        if in_y and in_x:
            continue  # 图内文字
        if in_y and (re.search(r'NOT\s*TO\s*SCALE', l['t'], re.I) or len(l['t'].strip()) <= 24):
            continue
        if l['y'] + l['h'] <= y0 + 2:
            above.append(l)
        elif l['y'] >= y1 - 2:
            below.append(l)
    above.sort(key=lambda l: l['y'])
    below.sort(key=lambda l: l['y'])
    res['above'] = above[-1]['t'][:60] if above else ''
    res['below'] = below[0]['t'][:60] if below else ''
    blocks = content_blocks(stem)
    # content 里图的段位：图在这个块里 → 图在 blocks[0..img_block-1] 这些文字块之后
    img_block = fig['block']
    content_has_text_before = any((not block_has_img(b)) and norm_words(b) for b in blocks[:img_block])
    content_has_text_after = any((not block_has_img(b)) and norm_words(b) for b in blocks[img_block + 1:])
    res['content_before'] = content_has_text_before
    res['content_after'] = content_has_text_after
    if not any(norm_words(b) for b in blocks):
        res['verdict'] = 'figure-only'
        res['why'] = 'stem 无文字，只有图 → 直接显示在子题前'
        return res
    bw = [norm_words(b) for b in blocks]

    def match_block(line):
        lw = norm_words(line['t'])
        if not lw:
            return None
        best_i, best_score = None, 0.0
        for i, b in enumerate(bw):
            if not b:
                continue
            ov = len(b & lw)
            if not ov:
                continue
            # 行内词被该段覆盖的比例（content 的块通常是一整段文字，Jaccard 分母过大
            # 会系统性偏低；用行覆盖占比，>=0.6 视为该行属于此段）
            score = ov / len(lw)
            if score > best_score:
                best_i, best_score = i, score
        return best_i if best_score >= 0.6 else None

    above_idx = sorted({i for l in above for i in [match_block(l)] if i is not None})
    below_idx = sorted({i for l in below for i in [match_block(l)] if i is not None})
    wordy = [i for i, b in enumerate(bw) if b]
    suspicious = []
    for l in lines:
        lw = norm_words(l['t'])
        if len(lw) < 3 or match_block(l) is None:
            continue
        in_y = not (l['y'] + l['h'] <= y0 + 2 or l['y'] >= y1 - 2)
        in_x = overlap(l['x'], l['x'] + l['w'], x0 - 2, x1 + 2)
        if in_y and in_x:
            suspicious.append(l['t'][:40])
    # 子题文字常复用 stem 的词（如 trapezium/grid），同段既在上又在下时以「上方」为准
    below_idx = [i for i in below_idx if i not in above_idx]
    if not above_idx and not below_idx:
        res['verdict'] = 'manual'
        res['why'] = '题干文字没有匹配到图上方/下方的 OCR 行（疑似题干文字不在原卷此处，需人工看图/OCR 失败）'
        return res
    # 原卷位置：图上有文字(above_idx) / 图下有文字(below_idx)
    pdf_has_text_above = bool(above_idx)
    pdf_has_text_below = bool(below_idx)
    res['pdf_above'] = pdf_has_text_above
    res['pdf_below'] = pdf_has_text_below
    # content 位置：图块之前/之后有文字块
    if pdf_has_text_above and not pdf_has_text_below:
        want = 'after'   # 文字在图上 → content 里图应在文字之后
    elif pdf_has_text_below and not pdf_has_text_above:
        want = 'top'     # 图在文字上 → content 里图应在文字之前
    elif pdf_has_text_above and pdf_has_text_below:
        want = 'split'
    else:
        res['verdict'] = 'manual'
        res['why'] = 'OCR 判定不确定'
        return res
    res['want'] = want
    # 实际 content 顺序
    actual = 'top' if (not content_has_text_before and content_has_text_after) else \
             'after' if (content_has_text_before and not content_has_text_after) else \
             'split' if (content_has_text_before and content_has_text_after) else 'figure-only'
    res['actual'] = actual
    # figure-only 等价于 top（图前面没有任何文字块）
    same = actual == want or (actual == 'figure-only' and want == 'top')
    if same:
        res['verdict'] = 'ok'
        res['why'] = f'content 图位置与原卷一致（{actual}{" ≈ top" if actual == "figure-only" else ""}）'
    else:
        res['verdict'] = 'content-order-mismatch'
        res['why'] = f'content 图位置 {actual} 与原卷 {want} 不一致'
    matched = set(above_idx) | set(below_idx)
    res['unmatched'] = [i for i in wordy if i not in matched]
    res['suspicious'] = suspicious[:2]
    res['confident'] = (not res['unmatched']) and (not suspicious)
    return res


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all-s26' in sys.argv:
        args = sorted(os.path.basename(x)[:-5] for x in glob.glob(os.path.join(PAPER_DIR, '0580_s26_*.json')))
    summary = {}
    for pid in args:
        try:
            f = os.path.join(PAPER_DIR, f'{pid}.json')
            d = json.load(open(f, encoding='utf8'))
            ocr_p = os.path.join(ocr_dir(pid), f'{pid}.json')
            if not os.path.exists(ocr_p):
                raise FileNotFoundError(f'OCR cache missing: {ocr_p} (run: python3 scripts/pdf_ocr.py {pid})')
            ocr = json.load(open(ocr_p, encoding='utf8'))
        except Exception as e:  # noqa: BLE001
            print(f'{pid}: ERROR {e}')
            continue
        overlay = load_overlay(pid)
        rows = []
        for q in d.get('questions', []):
            r = audit_stem(q, ocr['pages'], overlay)
            if r:
                rows.append(r)
        out_dir = qa_dir(pid, 'stem-figure-order')
        os.makedirs(out_dir, exist_ok=True)
        json.dump(rows, open(os.path.join(out_dir, f'{pid}.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print(f'== {pid}: {len(rows)} 个 stem 含 content 图')
        for r in rows:
            print(f"  Q{r['q']} p{r['page']} {r['verdict']:14s} | 上:{r['above'][:30]:30s} | 下:{r['below'][:30]:30s} | {r['why']}")
        summary[pid] = {'total': len(rows), 'manual': sum(1 for r in rows if r['verdict'] == 'manual')}
    print('SUMMARY', json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    main()
