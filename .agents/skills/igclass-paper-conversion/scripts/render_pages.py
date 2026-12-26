#!/usr/bin/env python3
"""把 PDF 的每一页转成整页 SVG（临时产物，用完即删）。

    python3 render_pages.py <paper>.pdf <out_dir> [--dpi-scale 1]

输出 page-01.svg … page-NN.svg，根 viewBox 即 A4 点坐标（595.2756 x 841.8898），
页内坐标与 PDF 点坐标一致，因此裁切图形只需改 viewBox。
"""
import os
import sys

import fitz  # PyMuPDF


def render(pdf_path, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    doc = fitz.open(pdf_path)
    for i, page in enumerate(doc, start=1):
        # text_as_path=True 把文字也转成轮廓路径，保证任何环境显示一致。
        svg = page.get_svg_image(text_as_path=True)
        with open(os.path.join(out_dir, f'page-{i:02d}.svg'), 'w') as fh:
            fh.write(svg)
    print(f'{len(doc)} pages -> {out_dir}')
    return len(doc)


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    render(sys.argv[1], sys.argv[2])
