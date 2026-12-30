#!/usr/bin/env python3
"""图文顺序自动判定（不消耗图片 token）。

原理：OCR 缓存的每一行文本带 pt 坐标（页顶为原点），内联 SVG 图片的
viewBox 也是同一套 pt 坐标系。把 viewBox 叠到该小问的 QP 裁图矩形上，
看图片上方 / 下方各有哪些文字行，即可判定 figureFirst：
  - top    : 图上无文字、图下有文字            -> figureFirst = true
  - split  : 图上、图下都有文字                  -> figureFirst = 'split'
  - bottom : 图上有文字、图下无文字（末段是答题空）-> figureFirst = 'split'
  - manual : OCR 对不上 / 单段内联答题空 / 图旁双栏 -> 需人工看图
用法：
  python3 figure_order_audit.py 0580_s26_12 0580_s26_13 ...
  python3 figure_order_audit.py --all-s26
  python3 figure_order_audit.py 0580_s26_12 --apply   # 写回 JSON（先备份）
产物：tmp/qa-0580/figure-order/<pid>.json
"""
import glob
import json
import os
import re
import shutil
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
PAPER_DIR = os.path.join(ROOT, 'modules/igclass/server/data/papers')
OCR_DIR = os.path.join(ROOT, 'tmp/qa-0580/ocr')
OVERLAY_DIR = os.path.join(ROOT, 'modules/igclass/papers')
OUT_DIR = os.path.join(ROOT, 'tmp/qa-0580/figure-order')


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


def is_interactive(sp):
    return bool(sp.get('grid') or sp.get('dial') or sp.get('venn') or sp.get('slots') or sp.get('transform'))


def is_hotspot(sp):
    return bool(sp.get('hotspot'))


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
    if os.path.isfile(fp):
        try:
            return open(fp, encoding='utf8').read(4000)
        except OSError:
            return ''
    return ''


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
    fig = p.get('figure')
    if not fig:
        return None  # parent stemFigure is handled at question level
    label = p.get('label', '')
    qn = str(q.get('number'))
    res = {'q': qn, 'label': label, 'current': sp.get('figureFirst'), 'bbox': None,
           'page': None, 'verdict': 'manual', 'lead': None, 'why': '', 'above': '', 'below': ''}
    box = parse_viewbox(resolve_svg_text(fig))
    if not box:
        res['why'] = 'figure 非内联 viewBox（<img>/外链/无 viewBox），需人工看图'
        return res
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

    blocks = [b for b in re.split(r'\n\s*\n', p.get('text', '')) if b.strip()]

    bw_list = [norm_words(b) for b in blocks]

    def match_block(line, blocks_words):
        """把一条 OCR 行分配给词重合度最高的段落；重合占比 >=0.5 才认。"""
        lw = norm_words(line['t'])
        if not lw:
            return None
        best_i, best_score = None, 0.0
        for i, bw in enumerate(blocks_words):
            if not bw:
                continue
            ov = len(bw & lw)
            if not ov:
                continue
            score = ov / min(len(bw), len(lw))
            if score > best_score:
                best_i, best_score = i, score
        return best_i if best_score >= 0.5 else None

    above_idx = sorted({i for l in above for i in [match_block(l, bw_list)] if i is not None})
    below_idx = sorted({i for l in below for i in [match_block(l, bw_list)] if i is not None})
    lead = 0
    i = 0
    while i in above_idx:
        lead += 1
        i += 1
    res['lead'] = lead
    res['above_idx'] = above_idx
    res['below_idx'] = below_idx
    has_below_block = bool(below_idx)

    def blank_only(b):
        return '___' in b and len(re.sub(r'[_\s$\^]|cm|cm\$\^2\$', '', b).strip()) <= 16

    if lead == 0 and has_below_block:
        res['verdict'] = 'top'
        res['why'] = '图在本题全部文字之前（图上无本题文字、图下有）'
    elif lead >= 1 and has_below_block:
        res['verdict'] = 'split'
        res['why'] = f'图在第 {lead} 段之后、后续段之前' if lead == 1 else f'图在前 {lead} 段之后（需 split{lead}）'
    elif lead >= 1 and not has_below_block:
        tail = blocks[lead:]
        if tail and all(blank_only(b) for b in tail):
            res['verdict'] = 'split'
            res['why'] = '图在文字之后、答题空之前（末段仅答题空）'
        else:
            res['verdict'] = 'manual'
            res['why'] = '图上方有前导文字，但图下没有匹配到本题后续段（OCR 或排版待人工看）'
    elif lead == 0 and not has_below_block:
        # 术语匹配全失败：退回几何判断，全部标 manual 提醒看图
        if above or below:
            res['verdict'] = 'manual'
            res['why'] = '本题文字未能按词匹配到 OCR 行（公式/OCR 乱码），需人工看图'
        else:
            res['verdict'] = 'manual'
            res['why'] = '图上下都无 OCR 文字'
    return res


def audit_paper(pid):
    f = os.path.join(PAPER_DIR, f'{pid}.json')
    d = json.load(open(f, encoding='utf8'))
    ocr = json.load(open(os.path.join(OCR_DIR, f'{pid}.json'), encoding='utf8'))
    overlay = load_overlay(pid)
    rows = []
    for q in d.get('questions', []):
        figcount = {}
        for p in q.get('parts', []):
            if p.get('figure'):
                figcount[p['figure']] = figcount.get(p['figure'], 0) + 1
        for p in q.get('parts', []):
            r = audit_part(q, p, ocr['pages'], overlay)
            if r:
                if figcount.get(p.get('figure')) and figcount[p['figure']] > 1:
                    r['dupFigure'] = figcount[p['figure']]
                    r['verdict'] = 'manual'
                    r['why'] = f"同一图片在本卷 {r['q']} 的 {figcount[p['figure']]} 个小问重复出现，疑似应上提 stemFigure，先修结构"
                rows.append(r)
    return d, rows


def want_value(r):
    if r['verdict'] == 'top':
        return True
    if r['verdict'] == 'split':
        lead = r.get('lead') or 1
        return 'split' if lead <= 1 else lead
    return None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    apply = '--apply' in sys.argv
    if '--all-s26' in sys.argv:
        args = sorted(os.path.basename(x)[:-5] for x in glob.glob(os.path.join(PAPER_DIR, '0580_s26_*.json')))
    os.makedirs(OUT_DIR, exist_ok=True)
    summary = {}
    for pid in args:
        try:
            d, rows = audit_paper(pid)
        except Exception as e:  # noqa: BLE001
            print(f'{pid}: ERROR {e}')
            continue
        json.dump(rows, open(os.path.join(OUT_DIR, f'{pid}.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print(f'== {pid}: {len(rows)} 个带图小问')
        changed = 0
        for r in rows:
            cur = r['current']
            want = want_value(r)
            mark = ''
            if want is not None and cur != want:
                mark = f'  <-- 现={cur!r} 应改为 {want!r}'
            print(f"  Q{r['q']}{r['label']} p{r['page']} {r['verdict']:6s} cur={cur!r:7} | 上:{r['above'][:34]:34s} | 下:{r['below'][:34]:34s} | {r['why']}{mark}")
        if apply:
            f = os.path.join(PAPER_DIR, f'{pid}.json')
            backup = os.path.join(ROOT, 'tmp/qa-0580', f"backup-papers-{pid}-figorder.json")
            if not os.path.exists(backup):
                shutil.copy(f, backup)
            want_map = {(r['q'], r['label']): want_value(r) for r in rows}
            for q in d.get('questions', []):
                for p in q.get('parts', []):
                    key = (str(q.get('number')), p.get('label', ''))
                    if key in want_map and want_map[key] is not None:
                        sp = p.get('answerSpec')
                        if isinstance(sp, dict) and sp.get('figureFirst') != want_map[key]:
                            sp['figureFirst'] = want_map[key]
                            changed += 1
            if changed:
                json.dump(d, open(f, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
                open(f, 'a', encoding='utf8').write('\n')
            print(f'  applied: {changed} 处 figureFirst 变更 (backup: tmp/qa-0580/backup-papers-{pid}-figorder.json)')
        summary[pid] = {
            'total': len(rows),
            'change': sum(1 for r in rows if want_value(r) is not None and r['current'] != want_value(r)),
            'manual': sum(1 for r in rows if r['verdict'] == 'manual'),
        }
    print('SUMMARY', json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    main()
