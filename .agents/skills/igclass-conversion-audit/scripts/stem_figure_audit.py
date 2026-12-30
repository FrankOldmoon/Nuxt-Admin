#!/usr/bin/env python3
"""题干级图文顺序审核：检查 question.stemFigure 相对 question.stem 文字的位置。

默认渲染是「stem 文字 → stemFigure → 子题」（stemFigureFirst 未设）。
原卷常把图印在题干文字上方或题干两段之间，需要 `stemFigureFirst: true`（图在全部
题干文字之前）或 `'split'`（第一段 → 图 → 其余段）。本脚本零图片 token：
OCR 行坐标 + SVG viewBox + overlay 裁图矩形即可判定，并顺带标出
「JSON 里写了 stem 文字但原卷页面上匹配不到」的疑似伪造/错位题。

用法：
  python3 stem_figure_audit.py --all-s26
  python3 stem_figure_audit.py 0580_s26_21 0580_m26_22 [--apply]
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
OUT_DIR = os.path.join(ROOT, 'tmp/qa-0580/stem-figure-order')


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
    return open(fp, encoding='utf8').read(4000) if os.path.isfile(fp) else ''


def bbox_of(fig):
    m = re.search(r'viewBox="([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)"', resolve_svg_text(fig))
    if not m:
        return None
    x, y, w, h = map(float, m.groups())
    return x, y, x + w, y + h


def load_overlay(pid):
    hits = glob.glob(os.path.join(OVERLAY_DIR, '**', f'{pid}.answers.json'), recursive=True)
    return json.load(open(hits[0], encoding='utf8')) if hits else None


def norm_words(t):
    t = re.sub(r'\\[a-zA-Z]+', ' ', t).lower()
    return {w for w in re.findall(r'[a-z0-9]{3,}', t) if not w.isdigit()}


def overlap(a0, a1, b0, b1):
    return max(a0, b0) < min(a1, b1)


def audit_stem(q, ocr_pages, overlay):
    fig = q.get('stemFigure')
    if not fig:
        return None
    qn = str(q['number'])
    res = {'q': qn, 'current': q.get('stemFigureFirst'), 'page': None, 'bbox': None,
           'verdict': 'manual', 'want': None, 'why': '', 'above': '', 'below': ''}
    bb = bbox_of(fig)
    if not bb:
        res['why'] = 'stemFigure 非内联/外链 viewBox，需人工看图'
        return res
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
    stem = str(q.get('stem') or '').strip()
    if not stem:
        res['verdict'] = 'figure-only'
        res['why'] = '无 stem 文字，stemFigure 直接显示在子题前；无需 stemFigureFirst'
        return res
    blocks = [b for b in re.split(r'\n\s*\n', stem) if b.strip()]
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
            score = ov / min(len(b), len(lw))
            if score > best_score:
                best_i, best_score = i, score
        return best_i if best_score >= 0.5 else None

    above_idx = sorted({i for l in above for i in [match_block(l)] if i is not None})
    below_idx = sorted({i for l in below for i in [match_block(l)] if i is not None})
    # 子题文字常复用 stem 的词（如 trapezium/grid），同段既在上又在下时以「上方」为准
    below_idx = [i for i in below_idx if i not in above_idx]
    if not above_idx and not below_idx:
        res['verdict'] = 'manual'
        res['why'] = '题干文字没有匹配到图上方/下方的 OCR 行（疑似题干文字不在原卷此处，需人工看图/OCR 失败）'
        return res
    if above_idx and not below_idx:
        res['verdict'] = 'after'
        res['why'] = '题干文字全在图上方 → 默认渲染（文字→图）正确'
    elif below_idx and not above_idx:
        res['verdict'] = 'top'
        res['want'] = True
        res['why'] = '图在题干全部文字之前 → stemFigureFirst:true'
    else:
        res['verdict'] = 'split'
        res['want'] = 'split'
        res['why'] = f'图夹在题干段落之间（上:段{above_idx} 下:段{below_idx}）→ stemFigureFirst:"split"'
    return res


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    apply = '--apply' in sys.argv
    if '--all-s26' in sys.argv:
        args = sorted(os.path.basename(x)[:-5] for x in glob.glob(os.path.join(PAPER_DIR, '0580_s26_*.json')))
    os.makedirs(OUT_DIR, exist_ok=True)
    summary = {}
    for pid in args:
        f = os.path.join(PAPER_DIR, f'{pid}.json')
        d = json.load(open(f, encoding='utf8'))
        ocr = json.load(open(os.path.join(OCR_DIR, f'{pid}.json'), encoding='utf8'))
        overlay = load_overlay(pid)
        rows = []
        for q in d.get('questions', []):
            r = audit_stem(q, ocr['pages'], overlay)
            if r:
                rows.append(r)
        json.dump(rows, open(os.path.join(OUT_DIR, f'{pid}.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print(f'== {pid}: {len(rows)} 个 stemFigure')
        changed = 0
        for r in rows:
            cur = r['current']
            want = r['want']
            mark = ''
            if want is not None and cur != want:
                mark = f'  <-- 现={cur!r} 应改为 {want!r}'
            print(f"  Q{r['q']} p{r['page']} {r['verdict']:10s} cur={cur!r:7} | 上:{r['above'][:30]:30s} | 下:{r['below'][:30]:30s} | {r['why']}{mark}")
        if apply:
            backup = os.path.join(ROOT, 'tmp/qa-0580', f'backup-papers-{pid}-stemfig.json')
            if not os.path.exists(backup):
                shutil.copy(f, backup)
            want_map = {r['q']: r['want'] for r in rows if r['want'] is not None}
            for q in d.get('questions', []):
                qn = str(q['number'])
                if qn in want_map and q.get('stemFigureFirst') != want_map[qn]:
                    q['stemFigureFirst'] = want_map[qn]
                    changed += 1
            if changed:
                json.dump(d, open(f, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
                open(f, 'a', encoding='utf8').write('\n')
            print(f'  applied: {changed} 处 stemFigureFirst（备份 tmp/qa-0580/backup-papers-{pid}-stemfig.json）')
        summary[pid] = {'total': len(rows), 'manual': sum(1 for r in rows if r['verdict'] == 'manual')}
    print('SUMMARY', json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    main()
