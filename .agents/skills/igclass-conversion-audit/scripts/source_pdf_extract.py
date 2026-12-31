#!/usr/bin/env python3
"""从原始 QP/MS PDF 直接读取每题图文（取代截图：不需要浏览器、不生成图片）。

流程（2026-12-31，v6）：
  - 用 overlay `<pid>.answers.json` 的 `part.qp.rects` / `part.ms.rects` 定位每题的 QP 与 MS 区域；
  - QP PDF 文本层是混淆字形，统一走 macOS Vision OCR 缓存（`tmp/qa-<SUBJ>/ocr/<pid>.json`，
    缺页自动补 OCR）；MS PDF 若有可读文本层直接用（否则也走 OCR 缓存 `<pid>-ms.json`）；
  - QP 图形：直接从 PDF 矢量层/位图统计该区域内 drawing 路径与图片数并给出墨迹 bbox，
    同时从 OCR 文本检测是否含 `NOT TO SCALE`；
  - 输出每题结构化 JSON：`tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（version: v6-pdf-source），
    并在 stdout 打印人类可读的 QP / MS 文本（等同于“只看原卷那一列”，省掉截图）。

用法：
  python3 source_pdf_extract.py <pid> [q1,q2,...|all] [--out-dir DIR] [--no-ocr]
环境变量：QA_OCR_DIR 覆盖 OCR 缓存目录（默认 tmp/qa-<SUBJ>/ocr）。
退出码：有任何 flag（缺 rect / 缺 QP 或 MS 文本）时 1，否则 0。
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../../../..'))
PAPER_DIR = os.path.join(ROOT, 'modules/igclass/server/data/papers')
PDF_ROOT = os.path.join(ROOT, 'modules/igclass/papers')
OVERLAY_ROOT = PDF_ROOT


def tokens_of(name):
    return [t for t in re.split(r'[^a-z0-9]+', os.path.basename(name).lower()) if t]


def find_pdf(pid, kind):
    """kind: 'qp' | 'ms' — 在 modules/igclass/papers 下按文件名 token 匹配（兼容 0580_w25_11_QP.pdf / 0606_m26_qp_22.pdf）。"""
    need = [t.lower() for t in pid.split('_') if t]
    best = None
    for f in glob.glob(os.path.join(PDF_ROOT, '**', '*.pdf'), recursive=True):
        tk = tokens_of(f)
        if all(any(n == x or x.startswith(n) for x in tk) for n in need):
            if kind in tk:
                # 排除 MS/ QP 互串
                other = 'ms' if kind == 'qp' else 'qp'
                if other in tk:
                    continue
                if best is None or len(f) < len(best):
                    best = f
    return best


def find_overlay(pid):
    hits = glob.glob(os.path.join(OVERLAY_ROOT, '**', f'{pid}.answers.json'), recursive=True)
    return hits[0] if hits else None


def qa_dir(pid, kind):
    subj = str(pid).split('_')[0] or '0580'
    return os.path.join(ROOT, 'tmp', f'qa-{subj}', kind)


def ensure_ocr(pid, pdf, out_dir, pages, force=False):
    """保证 OCR 缓存存在（调 pdf_ocr.py 只补缺页）。返回 loaded json 或 None。"""
    cache = os.path.join(out_dir, f'{pid}.json')
    if force or not os.path.exists(cache):
        cmd = [sys.executable, os.path.join(HERE, 'pdf_ocr.py'), pid, '--pdf', pdf, '--out-dir', out_dir]
        if pages:
            cmd += ['--pages', ','.join(str(p) for p in sorted(pages))]
        subprocess.run(cmd, check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    elif pages:
        try:
            have = {p['page'] for p in json.load(open(cache, encoding='utf8')).get('pages', [])}
        except Exception:
            have = set()
        missing = [p for p in pages if p not in have]
        if missing:
            subprocess.run([sys.executable, os.path.join(HERE, 'pdf_ocr.py'), pid, '--pdf', pdf,
                            '--out-dir', out_dir, '--pages', ','.join(str(p) for p in sorted(missing)),
                            '--force'], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if not os.path.exists(cache):
        return None
    try:
        return json.load(open(cache, encoding='utf8'))
    except Exception:
        return None


def dedupe_rects(rects):
    seen, out = set(), []
    for r in rects or []:
        k = (r.get('page'), round(r.get('x0', 0)), round(r.get('y0', 0)), round(r.get('x1', 0)), round(r.get('y1', 0)))
        if k in seen:
            continue
        seen.add(k)
        out.append(r)
    return out


def lines_in_rects(ocr, rects):
    """取页面 OCR 行（中心落在 rect 内，扩 2pt）；同一行被多个 rect 命中时只保留一次。"""
    if not ocr:
        return []
    by_page = {p['page']: p['lines'] for p in ocr.get('pages', [])}
    out = []
    seen = set()
    for r in dedupe_rects(rects):
        pg = r.get('page')
        x0, y0, x1, y1 = r.get('x0', 0), r.get('y0', 0), r.get('x1', 1e9), r.get('y1', 1e9)
        for ln in by_page.get(pg, []):
            cx = ln['x'] + ln['w'] / 2.0
            cy = ln['y'] + ln['h'] / 2.0
            if x0 - 2 <= cx <= x1 + 2 and y0 - 2 <= cy <= y1 + 2:
                key = (pg, round(ln['x'], 1), round(ln['y'], 1), ln['t'])
                if key in seen:
                    continue
                seen.add(key)
                out.append({'page': pg, 't': ln['t'], 'x': ln['x'], 'y': ln['y'], 'w': ln['w'], 'h': ln['h']})
    out.sort(key=lambda l: (l['page'], round(l['y'], 1), l['x']))
    return out


def lines_from_textlayer(doc, rects):
    """MS PDF 有可读文本层时直接取 words（保留坐标）。"""
    out = []
    seen = set()
    for r in dedupe_rects(rects):
        pg = r.get('page')
        if not pg or pg > len(doc):
            continue
        page = doc[pg - 1]
        x0, y0, x1, y1 = r.get('x0', 0), r.get('y0', 0), r.get('x1', 1e9), r.get('y1', 1e9)
        for w in page.get_text('words'):
            wx0, wy0, wx1, wy1, t = w[0], w[1], w[2], w[3], w[4]
            cx, cy = (wx0 + wx1) / 2, (wy0 + wy1) / 2
            if x0 - 2 <= cx <= x1 + 2 and y0 - 2 <= cy <= y1 + 2:
                key = (pg, round(wx0, 1), round(wy0, 1), t)
                if key in seen:
                    continue
                seen.add(key)
                out.append({'page': pg, 't': t, 'x': round(wx0, 1), 'y': round(wy0, 1), 'w': round(wx1 - wx0, 1), 'h': round(wy1 - wy0, 1)})
    return out


def group_lines(lines, gap=3.5):
    """把同一视觉行的 words/OCR 行合并成一行文本（按 y 聚类、x 排序）。"""
    rows = []
    for ln in sorted(lines, key=lambda l: (l['page'], l['y'], l['x'])):
        placed = False
        for row in reversed(rows[-4:]):
            if row['page'] == ln['page'] and abs(row['y'] - ln['y']) <= max(gap, ln['h'] * 0.45):
                row['items'].append(ln)
                row['y'] = min(row['y'], ln['y'])
                placed = True
                break
        if not placed:
            rows.append({'page': ln['page'], 'y': ln['y'], 'items': [ln]})
    out = []
    for row in sorted(rows, key=lambda r: (r['page'], r['y'])):
        txt = ' '.join(i['t'] for i in sorted(row['items'], key=lambda i: i['x']))
        out.append({'page': row['page'], 't': re.sub(r'\s+', ' ', txt).strip()})
    return [r for r in out if r['t']]


def qp_figures(doc, rects):
    """QP 区域内的图形证据：矢量 drawing 数、位图数、墨迹 bbox（pt）。"""
    res = {'vector_paths': 0, 'raster_images': 0, 'ink_bbox': None, 'pages': []}
    for r in dedupe_rects(rects):
        pg = r.get('page')
        if not pg or pg > len(doc):
            continue
        page = doc[pg - 1]
        x0, y0, x1, y1 = r.get('x0', 0), r.get('y0', 0), r.get('x1', 1e9), r.get('y1', 1e9)
        nvec = 0
        bx0 = by0 = 1e9
        bx1 = by1 = -1e9
        for dr in page.get_drawings():
            rr = dr['rect']
            # 文字字形轮廓（text_as_path）尺寸很小（~3–12pt），几何图线/填充大得多；
            # 用尺寸阈值把字形从“图形”统计里剔除，并用中心点归属题目区域。
            if rr.width < 16 and rr.height < 16:
                continue
            if rr.width > 500 and rr.height > 700:
                continue
            cx, cy = (rr.x0 + rr.x1) / 2.0, (rr.y0 + rr.y1) / 2.0
            if not (x0 - 2 <= cx <= x1 + 2 and y0 - 2 <= cy <= y1 + 2):
                continue
            nvec += 1
            bx0, by0 = min(bx0, rr.x0), min(by0, rr.y0)
            bx1, by1 = max(bx1, rr.x1), max(by1, rr.y1)
        nimgs = 0
        try:
            for info in page.get_image_info():
                b = info.get('bbox') or (0, 0, 0, 0)
                if not (b[2] < x0 or b[0] > x1 or b[3] < y0 or b[1] > y1):
                    nimgs += 1
        except Exception:
            pass
        res['vector_paths'] += nvec
        res['raster_images'] += nimgs
        res['pages'].append({'page': pg, 'vector_paths': nvec, 'raster_images': nimgs})
        if nvec and (bx0, by0, bx1, by1) != (1e9, 1e9, -1e9, -1e9):
            res['ink_bbox'] = [round(bx0, 1), round(by0, 1), round(bx1, 1), round(by1, 1)]
    res['has_figure'] = res['vector_paths'] >= 1 or res['raster_images'] > 0
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pid')
    ap.add_argument('qs', nargs='?', default='all')
    ap.add_argument('--out-dir', default=None)
    ap.add_argument('--no-ocr', action='store_true', help='不自动触发 OCR（只用已有缓存/文本层）')
    args = ap.parse_args()
    pid = args.pid
    paper = json.load(open(os.path.join(PAPER_DIR, f'{pid}.json'), encoding='utf8'))
    if args.qs in ('all', '', None):
        qlist = [str(q['number']) for q in paper['questions']]
    else:
        qlist = [x.strip() for x in args.qs.split(',') if x.strip()]
    overlay = json.load(open(find_overlay(pid), encoding='utf8')) if find_overlay(pid) else {'parts': []}
    parts_by_q = {}
    for p in overlay.get('parts', []):
        parts_by_q.setdefault(str(p.get('q')), []).append(p)

    qp_pdf = find_pdf(pid, 'qp')
    ms_pdf = find_pdf(pid, 'ms')
    qp_doc = pymupdf.open(qp_pdf) if qp_pdf else None
    ms_doc = pymupdf.open(ms_pdf) if ms_pdf else None
    ocr_dir = os.environ.get('QA_OCR_DIR') or qa_dir(pid, 'ocr')
    out_dir = args.out_dir or qa_dir(pid, 'pdf-source')
    os.makedirs(out_dir, exist_ok=True)

    qp_ocr = ms_ocr = None
    if not args.no_ocr and qp_pdf:
        need_pages = {r['page'] for qn in qlist for p in parts_by_q.get(qn, []) for r in (p.get('qp') or {}).get('rects', [])}
        qp_ocr = ensure_ocr(pid, qp_pdf, ocr_dir, need_pages)
    elif os.path.exists(os.path.join(ocr_dir, f'{pid}.json')):
        qp_ocr = json.load(open(os.path.join(ocr_dir, f'{pid}.json'), encoding='utf8'))

    # MS：优先文本层（MS PDF 通常是文字版），无文本层/空文本的页回退 OCR
    ms_text_ok = False
    if ms_doc:
        total = sum(len(pg.get_text().strip()) for pg in ms_doc)
        ms_text_ok = total > 200
    if not args.no_ocr and ms_pdf and not ms_text_ok:
        need_pages = {r['page'] for qn in qlist for p in parts_by_q.get(qn, []) for r in (p.get('ms') or {}).get('rects', [])}
        ms_ocr = ensure_ocr(f'{pid}-ms', ms_pdf, ocr_dir, need_pages)

    any_flag = False
    for qn in qlist:
        parts = parts_by_q.get(qn, [])
        qp_rects = [r for p in parts for r in (p.get('qp') or {}).get('rects', [])]
        ms_rects = [r for p in parts for r in (p.get('ms') or {}).get('rects', [])]
        flags = []
        qp_lines = lines_in_rects(qp_ocr, qp_rects) if qp_rects else []
        if not qp_rects:
            flags.append('no-qp-rect')
        elif not qp_lines:
            flags.append('no-qp-text')
        # MS 文本
        ms_lines = []
        if ms_rects:
            if ms_text_ok:
                ms_lines = lines_from_textlayer(ms_doc, ms_rects)
            if not ms_lines and ms_ocr:
                ms_lines = lines_in_rects(ms_ocr, ms_rects)
        else:
            flags.append('no-ms-rect')
        ms_rows = group_lines(ms_lines) if ms_lines else []
        if ms_rects and not ms_rows:
            flags.append('no-ms-text')
        qp_rows = group_lines(qp_lines) if qp_lines else []
        # The OCR layer can drop a whole formula while retaining the instruction.
        if pid[:4] in ('0580', '0606', '9709', '9231'):
            raw = ' '.join(row['t'] for row in qp_rows)
            if re.search(r'(?i)\b(?:work out|simplify|factorise|expand)\s*[.:]\s*(?:write|give|\[|$)', raw):
                flags.append('missing-expression-risk')
            if re.search(r'(?i)(?:10\s*[-−]\s*(?![0-9])|\bwrite\s+(?:-|as\b)|[=÷×]\s*\[)', raw):
                flags.append('incomplete-operand-risk')
            if re.search(r'(?i)\b(?:fraction|simplest form|standard form|factorise|simplify|nth term)\b', raw):
                flags.append('check-math-layout')
        figs = qp_figures(qp_doc, qp_rects) if (qp_doc and qp_rects) else {'has_figure': False, 'vector_paths': 0, 'raster_images': 0, 'ink_bbox': None, 'pages': []}
        nts = bool(re.search(r'NOT\s*TO\s*SCALE', ' '.join(r['t'] for r in qp_rows), re.I))
        rec = {
            'pid': pid, 'q': qn, 'version': 'v6-pdf-source',
            'qp_pdf': os.path.relpath(qp_pdf, ROOT) if qp_pdf else None,
            'ms_pdf': os.path.relpath(ms_pdf, ROOT) if ms_pdf else None,
            'qp_rects': qp_rects, 'ms_rects': ms_rects,
            'qp_text': qp_rows, 'ms_text': ms_rows,
            'figures': figs, 'not_to_scale': nts, 'flags': flags,
        }
        json.dump(rec, open(os.path.join(out_dir, f'{pid}-q{qn}.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        if flags:
            any_flag = True
        print(f"\n=== {pid} Q{qn}  flags={flags or '[]'}")
        print(' QP:')
        for r in qp_rows:
            print(f"   p{r['page']}: {r['t']}")
        if figs.get('has_figure'):
            print(f"   [figure] vector_paths={figs['vector_paths']} raster={figs['raster_images']} ink_bbox={figs['ink_bbox']} NOT_TO_SCALE={'yes' if nts else 'no'}")
        elif nts:
            print('   [NOT TO SCALE 文本]（无矢量图统计）')
        print(' MS:')
        for r in ms_rows:
            print(f"   p{r['page']}: {r['t']}")
    print('\nflags_total', 'ANY' if any_flag else 0)
    return 1 if any_flag else 0


if __name__ == '__main__':
    sys.exit(main())
