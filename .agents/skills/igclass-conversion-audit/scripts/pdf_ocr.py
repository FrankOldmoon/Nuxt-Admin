#!/usr/bin/env python3
"""OCR a paper PDF (QP) page by page with the macOS Vision framework.

The IGCSE QP PDFs ship with obfuscated text layers (custom glyph encoding), so
`page.get_text()` returns mojibake. Rendering the page and running Vision OCR
on the bitmap gives readable text with bounding boxes, which the render check
uses to compare the original paper against the digitised questions.

Usage (run from the repo root):
  python3 .workbuddy/skills/igclass-conversion-audit/scripts/pdf_ocr.py <paperId> [--pdf path] [--dpi 150] [--force]

Output: <out>/<paperId>.json
  { pid, pdf, pageCount, pages: [ { page, w, h, lines: [ { t, x, y, w, h } ] } ] }
  where x/y/w/h are in PDF points (origin top-left, page size w x h).
"""
import argparse
import glob
import json
import os
import subprocess
import sys
import tempfile

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
OCR_JS = os.path.join(HERE, 'ocr_page.js')


def find_pdf(pid, root='modules/igclass/papers', pdf=None):
    if pdf:
        return pdf
    hits = glob.glob(os.path.join(root, '**', f'{pid}_QP.pdf'), recursive=True)
    if not hits:
        hits = glob.glob(os.path.join(root, '**', f'{pid}_*.pdf'), recursive=True)
    if not hits:
        return None
    return sorted(hits, key=len)[0]


def ocr_png(png):
    out = subprocess.run(['osascript', '-l', 'JavaScript', OCR_JS, png],
                         capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(f'osascript failed: {out.stderr.strip()[:300]}')
    txt = out.stdout.strip()
    try:
        return json.loads(txt)
    except Exception as e:
        raise RuntimeError(f'OCR output is not JSON: {e}: {txt[:200]}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pid')
    ap.add_argument('--pdf', default=None)
    ap.add_argument('--dpi', type=int, default=int(os.environ.get('QA_OCR_DPI', '150')))
    ap.add_argument('--out-dir', default=None, help='default: tmp/qa-<SUBJ>/ocr（SUBJ 取 pid 前缀，0580 即 tmp/qa-0580/ocr）')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--pages', default=None, help='comma separated 1-based pages (default all)')
    args = ap.parse_args()
    if not args.out_dir:
        subj = str(args.pid).split('_')[0] or '0580'
        args.out_dir = os.path.join('tmp', f'qa-{subj}', 'ocr')

    out_path = os.path.join(args.out_dir, f'{args.pid}.json')
    if os.path.exists(out_path) and not args.force:
        print(f'skip (cached) {out_path}')
        return 0
    pdf = find_pdf(args.pid, pdf=args.pdf)
    if not pdf or not os.path.exists(pdf):
        print(f'PDF not found for {args.pid}', file=sys.stderr)
        return 2
    os.makedirs(args.out_dir, exist_ok=True)
    doc = pymupdf.open(pdf)
    only = set(int(x) for x in args.pages.split(',')) if args.pages else None
    pages = []
    with tempfile.TemporaryDirectory(prefix='qaocr-') as td:
        for i, page in enumerate(doc):
            n = i + 1
            if only and n not in only:
                continue
            W, H = page.rect.width, page.rect.height
            png = os.path.join(td, f'p{n:02d}.png')
            pix = page.get_pixmap(dpi=args.dpi)
            pix.save(png)
            raw = ocr_png(png)
            lines = []
            for it in raw:
                if 't' not in it:
                    continue
                t = it['t'].strip()
                if not t:
                    continue
                lines.append({
                    't': t,
                    # Vision: origin bottom-left, normalized -> PDF points top-left
                    'x': round(it['x'] * W, 1),
                    'y': round((1.0 - it['y'] - it['h']) * H, 1),
                    'w': round(it['w'] * W, 1),
                    'h': round(it['h'] * H, 1),
                })
            pages.append({'page': n, 'w': round(W, 1), 'h': round(H, 1), 'lines': lines})
            try:
                os.remove(png)
            except OSError:
                pass
    data = {'pid': args.pid, 'pdf': pdf, 'pageCount': len(doc), 'dpi': args.dpi, 'pages': pages}
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    print(f'ocr {args.pid}: {len(pages)} page(s), {sum(len(p["lines"]) for p in pages)} lines -> {out_path}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
