#!/usr/bin/env python3
"""裁切 / 勘查页面 SVG。

裁切（输出单行内联 SVG 到 stdout）：
    python3 crop_figure.py <page.svg> <x0> <y0> <x1> <y1> [prefix] [--knockout COLOR]

勘查（列出矩形内元素的包围盒与文字，用来定裁切矩形）：
    python3 crop_figure.py --list <page.svg> <x0> <y0> <x1> <y1>

参数为 PDF 点坐标（页面 SVG 的 viewBox 坐标系，y 向下）。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import svgcrop  # noqa: E402


def list_elements(page_svg, rect):
    pg = svgcrop.Page(page_svg)
    rows = []

    def walk(el):
        tag = el.tag.replace(svgcrop.NS, '')
        bb = pg.element_bbox(el)
        if bb and svgcrop.hits(bb, rect) and tag in ('use', 'path'):
            rows.append((bb[1], bb[3], bb[0], bb[2], tag, el.get('data-text') or ''))
        for child in el:
            walk(child)

    for el in pg.body:
        walk(el)
    rows.sort()
    for y0, y1, x0, x1, tag, text in rows:
        print(f'y {y0:7.1f} {y1:7.1f}  x {x0:7.1f} {x1:7.1f}  {tag:4s} {text!r}')


def main(argv):
    if len(argv) >= 7 and argv[1] == '--list':
        list_elements(argv[2], tuple(float(v) for v in argv[3:7]))
        return
    if len(argv) < 6:
        sys.exit(__doc__)
    page_svg = argv[1]
    rect = tuple(float(v) for v in argv[2:6])
    rest = argv[6:]
    prefix = ''
    knockout = '#fff'
    i = 0
    while i < len(rest):
        if rest[i] == '--knockout':
            knockout = rest[i + 1]
            i += 2
            continue
        prefix = rest[i]
        i += 1
    sys.stdout.write(svgcrop.extract(page_svg, rect, prefix=prefix, knockout=knockout))


if __name__ == '__main__':
    main(sys.argv)
