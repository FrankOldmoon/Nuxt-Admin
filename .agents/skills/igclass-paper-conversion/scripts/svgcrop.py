#!/usr/bin/env python3
"""从页面级 SVG 中裁出矢量图形片段。

思路：页面 SVG 的根坐标就是 PDF 的页面坐标（点）。给定一个裁切矩形，
只保留与之相交的元素，并把根 viewBox 换成该矩形，即得到原卷同一段矢量图，
文字仍是原字形轮廓，灰色底纹也原样保留。
"""
import re
import sys
from xml.etree import ElementTree as ET

NS = '{http://www.w3.org/2000/svg}'
XLINK = '{http://www.w3.org/1999/xlink}href'
# PDF 字形路径含 `.6489868` 这类前置小数点写法，正则必须覆盖，
# 否则包围盒会算成 1e9 量级、元素被误删。
NUM = re.compile(r'-?(?:\d+\.\d+|\.\d+|\d+)(?:[eE][-+]?\d+)?')


def numbers(text):
    return [float(v) for v in NUM.findall(text or '')]


_CMD = re.compile(r'[MmLlHhVvCcSsQqTtAaZz]')


def path_bbox(d):
    """Rough bbox of a path (control points included, so a touch generous).

    Parses SVG path commands instead of pairing raw numbers: commands like
    `V-363` (vertical line) or `H18` carry one coordinate, and pairing numbers
    blindly mis-assigns them to x/y — which dropped vertical axes/lines from
    cropped figures (e.g. 0606_w25_23 Q2 y-axis lost its bbox).
    """
    d = d or ''
    if not d.strip():
        return None
    tokens = []
    for m in re.finditer(r'[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.\d+|\.\d+|\d+)(?:[eE][-+]?\d+)?', d):
        tokens.append(m.group(0))
    xs, ys = [], []
    cur = [0.0, 0.0]
    start = [0.0, 0.0]
    i = 0
    cmd = None
    n = len(tokens)
    def is_cmd(t):
        return len(t) == 1 and t.isalpha()
    while i < n:
        t = tokens[i]
        if is_cmd(t):
            cmd = t
            i += 1
            if cmd in 'Zz':
                cur = list(start)
                continue
        elif cmd is None:
            break
        if cmd in 'Zz':
            continue
        up = cmd.upper()
        rel = cmd.islower()
        if up == 'M':
            x, y = float(tokens[i]), float(tokens[i + 1]); i += 2
            if rel: x += cur[0]; y += cur[1]
            cur = [x, y]; start = [x, y]; xs.append(x); ys.append(y)
            cmd = 'l' if rel else 'L'
        elif up == 'L':
            x, y = float(tokens[i]), float(tokens[i + 1]); i += 2
            if rel: x += cur[0]; y += cur[1]
            cur = [x, y]; xs.append(x); ys.append(y)
        elif up == 'H':
            x = float(tokens[i]); i += 1
            if rel: x += cur[0]
            cur[0] = x; xs.append(x); ys.append(cur[1])
        elif up == 'V':
            y = float(tokens[i]); i += 1
            if rel: y += cur[1]
            cur[1] = y; xs.append(cur[0]); ys.append(y)
        elif up in ('C', 'S', 'Q', 'T'):
            # control points + endpoint (all included, generous)
            cnt = 3 if up in ('S', 'Q', 'T') else 3
            # C: 3 pairs; S/Q/T: 2 pairs
            if up == 'C': pairs = 3
            else: pairs = 2
            for _ in range(pairs):
                x, y = float(tokens[i]), float(tokens[i + 1]); i += 2
                if rel: x += cur[0]; y += cur[1]
                xs.append(x); ys.append(y)
            cur = [x, y]
        elif up == 'A':
            # rx ry rot large sweep x y
            for k in range(5):
                v = float(tokens[i]); i += 1
            x, y = float(tokens[i]), float(tokens[i + 1]); i += 2
            if rel: x += cur[0]; y += cur[1]
            cur = [x, y]; xs.append(x); ys.append(y)
        else:
            i += 1
    if not xs or not ys:
        return None
    return (min(xs), min(ys), max(xs), max(ys))


def mat_bbox(bb, tr):
    if bb is None or not tr:
        return bb
    a, b, c, d, e, f = tr
    x0, y0, x1, y1 = bb
    pts = [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
    out = [(a * x + c * y + e, b * x + d * y + f) for x, y in pts]
    xs = [p[0] for p in out]
    ys = [p[1] for p in out]
    return (min(xs), min(ys), max(xs), max(ys))


def parse_matrix(text):
    if not text:
        return None
    m = re.match(r'matrix\(([^)]+)\)', text)
    if not m:
        return None
    return [float(v) for v in m.group(1).split(',')]


def union(a, b):
    if a is None:
        return b
    if b is None:
        return a
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))


def hits(bb, rect, pad=0.5):
    if bb is None:
        return False
    x0, y0, x1, y1 = rect
    return not (bb[2] < x0 - pad or bb[0] > x1 + pad or bb[3] < y0 - pad or bb[1] > y1 + pad)


class Page:
    def __init__(self, path):
        self.tree = ET.parse(path)
        self.root = self.tree.getroot()
        defs = self.root.find(NS + 'defs')
        self.defs = {}
        for el in (defs if defs is not None else []):
            for sub in el.iter():
                if sub.get('id'):
                    self.defs[sub.get('id')] = sub
        self.body = list(self.root)

    def element_bbox(self, el, depth=0):
        tag = el.tag.replace(NS, '')
        tr = parse_matrix(el.get('transform'))
        if tag == 'use':
            ref = el.get(XLINK) or ''
            gid = ref.lstrip('#')
            target = self.defs.get(gid)
            bb = None
            if target is not None:
                bb = path_bbox(target.get('d'))
            return mat_bbox(bb, tr)
        if tag == 'path':
            return mat_bbox(path_bbox(el.get('d')), tr)
        if tag in ('g', 'a') and depth < 6:
            bb = None
            for child in el:
                bb = union(bb, self.element_bbox(child, depth + 1))
            return mat_bbox(bb, tr)
        if tag == 'image':
            return mat_bbox((0, 0, float(el.get('width') or 0), float(el.get('height') or 0)), tr)
        if tag == 'rect':
            return mat_bbox((float(el.get('x') or 0), float(el.get('y') or 0),
                             float(el.get('x') or 0) + float(el.get('width') or 0),
                             float(el.get('y') or 0) + float(el.get('height') or 0)), tr)
        return None

    def crop(self, rect):
        """Return (svg_body_string, used_ids) for the elements inside `rect`."""
        kept = []
        ids = set()

        def walk(el, parent_hit):
            tag = el.tag.replace(NS, '')
            bb = self.element_bbox(el)
            inside = hits(bb, rect)
            if tag == 'g':
                kids = [c for c in el if hits(self.element_bbox(c), rect)]
                clip = el.get('clip-path') or ''
                if not kids:
                    return
                if clip:
                    ids.add(re.search(r'url\(#([^)]+)\)', clip).group(1))
                kept.append(('open', el, clip))
                for c in kids:
                    walk(c, inside)
                kept.append(('close', None, None))
                return
            if not inside:
                return
            kept.append(('el', el, None))
            ref = el.get(XLINK)
            if ref:
                ids.add(ref.lstrip('#'))
            clip = el.get('clip-path') or ''
            if clip:
                ids.add(re.search(r'url\(#([^)]+)\)', clip).group(1))

        for el in self.body:
            if el.tag == NS + 'defs':
                continue
            walk(el, False)

        out = []
        for kind, el, clip in kept:
            if kind == 'open':
                out.append(f'<g clip-path="{clip}">' if clip else '<g>')
            elif kind == 'close':
                out.append('</g>')
            else:
                out.append(ET.tostring(el, encoding='unicode').replace('ns0:', ''))

        return ''.join(out), ids

    def defs_xml(self, ids):
        want = set(ids)
        changed = True
        while changed:  # clip paths may reference further defs
            changed = False
            for i in list(want):
                el = self.defs.get(i)
                if el is None:
                    continue
                for sub in el.iter():
                    for ref in re.findall(r'url\(#([^)]+)\)', sub.get('clip-path') or ''):
                        if ref not in want:
                            want.add(ref)
                            changed = True
        parts = []
        for i in sorted(want):
            el = self.defs.get(i)
            if el is not None:
                parts.append(ET.tostring(el, encoding='unicode').replace('ns0:', ''))
        return ''.join(parts)


def _round_nums(text, places=3):
    """Trim float noise: 0.001 pt is far below anything visible."""
    def fix(m):
        v = float(m.group(0))
        s = f'{v:.{places}f}'.rstrip('0').rstrip('.')
        return s if s not in ('', '-0') else '0'
    return re.sub(r'-?\d+\.\d+', fix, text)


def _translation(transform):
    """`(tx, ty)` of a transform attribute, plus its linear part."""
    if not transform:
        return (0.0, 0.0), (1.0, 0.0, 0.0, 1.0)
    m = re.search(r'matrix\(([^)]*)\)', transform)
    if m:
        v = [float(x) for x in m.group(1).split(',')]
        return (v[4], v[5]), (v[0], v[1], v[2], v[3])
    m = re.search(r'translate\(([^)]*)\)', transform)
    if m:
        v = [float(x) for x in m.group(1).split(',')]
        return (v[0], v[1] if len(v) > 1 else 0.0), (1.0, 0.0, 0.0, 1.0)
    return (0.0, 0.0), (1.0, 0.0, 0.0, 1.0)


def factor_repeats(body, defs, prefix, min_count=3, dedup_tol=0.1):
    """Dedupe overprinted strokes, then collect identical shapes into `<defs>`.

    A blank answer grid is printed as a tiling pattern. PyMuPDF expands the tile
    once per pattern step, and for these papers it also emits ~8 copies within
    0.02 pt of each other, so the same tick is drawn on top of itself: the figure
    turns dark and one grid costs ~2 MB. Dropping near-identical copies restores
    the printed weight, and factoring the remaining repeats into `<defs>` keeps
    the drawing identical at a fraction of the size.
    """
    seen = {}
    groups = {}

    def attrs_key(attrs):
        pairs = [(k, v) for k, v in re.findall(r'([a-zA-Z:-]+)="([^"]*)"', attrs)
                 if k not in ('transform', 'id')]
        return tuple(sorted(pairs))

    def use_repl(m):
        attrs = m.group(1)
        tr = re.search(r'transform="([^"]*)"', attrs)
        key = attrs_key(attrs)
        (tx, ty), lin = _translation(tr.group(1) if tr else '')
        # Same shape, same orientation, position within `dedup_tol`: one draw.
        marks = seen.setdefault((key, lin), [])
        if any(abs(tx - px) <= dedup_tol and abs(ty - py) <= dedup_tol for px, py in marks):
            return ''
        marks.append((tx, ty))
        entry = groups.setdefault(key, {'count': 0, 'id': None})
        entry['count'] += 1
        if entry['id'] is None:
            entry['id'] = f'{prefix}rep_{len(groups)}'
        fmt = f' transform="{tr.group(1)}"' if tr else ''
        return f'<use href="#{entry["id"]}"{fmt}/>'

    body = re.sub(r'<path\b([^>]*?)/>', use_repl, body)
    extra = []
    rare = {}
    for key, entry in groups.items():
        attrs = ' '.join(f'{k}="{v}"' for k, v in key)
        if entry['count'] >= min_count:
            extra.append(f'<path id="{entry["id"]}" {attrs}/>')
        else:
            rare[entry['id']] = attrs
    if rare:
        # Rare shapes keep their inline copy so no `<use>` dangles without a def.
        def inline(m):
            eid = m.group(1)
            if eid not in rare:
                return m.group(0)
            tr = m.group(2) or ''
            return f'<path{tr} {rare[eid]}/>'
        body = re.sub(r'<use href="#([^"]+)"( transform="[^"]*")?/>', inline, body)
    return body, defs + ''.join(extra)


def extract(page_svg, rect, pad=0.0, prefix='', knockout='#fff', factor=True):
    x0, y0, x1, y1 = rect
    x0 -= pad
    y0 -= pad
    x1 += pad
    y1 += pad
    pg = Page(page_svg)
    body, ids = pg.crop((x0, y0, x1, y1))
    defs = pg.defs_xml(ids)
    # The paper prints in near-black; `currentColor` keeps it readable in dark mode.
    body = body.replace('#231f20', 'currentColor').replace('#231F20', 'currentColor')
    body = body.replace('#000000', 'currentColor')
    # Papers use white patches to knock out lines behind dots/answers. Matching the
    # panel colour keeps them invisible instead of showing white blocks.
    body = body.replace('#ffffff', knockout).replace('#FFFFFF', knockout)
    if prefix:
        # Several figures share glyph / clip ids; a per-figure prefix keeps `<use>`
        # resolving to its own shapes instead of the first match on the page.
        body = re.sub(r'id="([^"]+)"', lambda m: f'id="{prefix}{m.group(1)}"', body)
        body = re.sub(r'url\(#([^)]+)\)', lambda m: f'url(#{prefix}{m.group(1)})', body)
        body = re.sub(r'href="#([^"]+)"', lambda m: f'href="#{prefix}{m.group(1)}"', body)
        defs = re.sub(r'id="([^"]+)"', lambda m: f'id="{prefix}{m.group(1)}"', defs)
        defs = re.sub(r'url\(#([^)]+)\)', lambda m: f'url(#{prefix}{m.group(1)})', defs)
    if factor:
        body, defs = factor_repeats(body, defs, prefix)
    body = _round_nums(body)
    defs = _round_nums(defs)
    w = x1 - x0
    h = y1 - y0
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
           f'viewBox="{x0:.2f} {y0:.2f} {w:.2f} {h:.2f}" width="100%" role="img" '
           f'style="max-width:{round(w * 1.6)}px;height:auto;display:block;margin:0 auto">'
           f'<defs>{defs}</defs>{body}</svg>')
    # ElementTree numbers namespace prefixes per fragment (ns0:, ns1: …). Inline SVG
    # is parsed as HTML, where unknown prefixed attributes are dropped, so flatten
    # them into plain `href` / drop the redundant xmlns declarations.
    svg = re.sub(r'\sxmlns:ns\d+="[^"]*"', '', svg)
    svg = re.sub(r'\bns\d+:', '', svg)
    # Markdown renders the figure inline; whitespace between tags would become
    # `<br>`, and `<br>` inside inline SVG makes the HTML parser leave SVG context,
    # dropping every following element. Keep the markup on one line.
    svg = re.sub(r'>\s+<', '><', svg).replace('\n', ' ')
    return svg


if __name__ == '__main__':
    print(len(extract(sys.argv[1], tuple(float(v) for v in sys.argv[2:6]))))
