#!/usr/bin/env python3
"""Build QP crop rectangles for every question and write them to answers.json.

For each `<paperId>.answers.json` next to the source QP PDF:
1. Locate question-number tokens on the QP pages:
   - readable papers: digit words in the left question-number column
   - obfuscated papers: question-number spans at x0 ~ 72.4
2. Derive per-question crop rectangles covering each question's QP area
   (including continuation pages), parameterised by the actual page size.
3. Validate every anchor against the generated rectangles before touching the
   file. Papers that cannot be detected or validated are skipped untouched.
4. Write `part.qp = { rects: [...] }` on every part of the corresponding
   question, preserving all other fields. Each rect is
   `{page,x0,y0,x1,y1,w,h}` with 1-based page and full QP page dimensions.
5. Back up the original answers.json under the per-subject directory
   `tmp/qa-<subject>/backup-answers-qp-batch-20261229/` before the first
   write (an existing backup is never overwritten).

Usage (from repo root):
  python3 .agents/skills/igclass-paper-overlay/scripts/build_qp_regions.py \
    --papers 0580_m26_42
  python3 .agents/skills/igclass-paper-overlay/scripts/build_qp_regions.py \
    --subjects igcse-0580
"""
import argparse
import collections
import glob
import json
import math
import os
import re
import shutil
import sys

import pymupdf as fitz

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
PAPERS_ROOT = os.path.join(ROOT, 'modules', 'igclass', 'papers')
BACKUP_SUFFIX = 'backup-answers-qp-batch-20261229'

MONTH_TO_SESSION = {
    'march': 'm',
    'june': 's',
    'november': 'w',
}

# Question-number / content-band limits as fractions of page height.
Y_LO_FRAC = 0.07
Y_HI_FRAC = 0.93
# Question-number scanning starts slightly higher (m24_22 Q19 sits at 0.069H).
TOKEN_Y_LO_FRAC = 0.068

FOOT_RE = re.compile(
    r'©|UCLES|Turn over|Local Examinations|0580/\d{2}|'
    r'University of Cambridge|Cambridge Assessment',
    re.I,
)


def text_readable_ratio(text):
    good = sum(
        1 for ch in text
        if 32 <= ord(ch) < 127 or ch in '©’‘“”–—'
    )
    return good / max(1, len(text))


def is_footer_text_span(span, H, include_hidden=True):
    """True for footer text (main footer, copyright paragraph, margin marks).

    Handles readable patterns (FOOT_RE), old/new multi-line copyright
    acknowledgement blocks, and obfuscated-font footer marks (e.g. '[Turn over'
    / '© UCLES' rendered as garbled glyphs). Content-line spans that dip a
    little below 0.93H are not mistaken for footer.
    """
    text = span['text']
    x0, y0, x1 = span['x0'], span['y0'], span['x1']
    size = span.get('size', 0)
    if size <= 5.0:
        # Tiny hidden security glyph column at the bottom of the page.
        if not include_hidden:
            return False
        return y0 > 0.92 * H
    if size <= 7.2 and y0 > 0.78 * H and x0 < 80 and x1 > 100:
        return True
    if y0 > 0.92 * H:
        width = x1 - x0
        if x0 < 340 and x1 < 360 and size <= 8.5:
            return True
        if x0 > 450 and 30 < width < 75:
            return True
    if (y0 > 0.78 * H and FOOT_RE.search(text)
            and text_readable_ratio(text) >= 0.8):
        return True
    return False


def subject_dir_name(subject):
    # Accept both `igcse-0580` and `igcse_0580`.
    return subject.replace('-', '_')


def parse_paper_pdf_file_name(file_name):
    """Mirror modules/igclass/server/utils/paperPdf.ts parsePaperPdfFileName.

    Returns (paper_id, kind) or None. Supports:
      0580_s24_42_QP.pdf            code_session_component_kind
      9231_s22_qp_13.pdf            code_session_kind_component
      970963_2022_June2022_qp.pdf   code+component, year, month+year, kind
    """
    base = os.path.splitext(os.path.basename(file_name))[0]
    m = re.fullmatch(r'(\d{4})_([msw])(\d{2})_(\d{2})_(qp|ms)', base, re.I)
    if m:
        return (f'{m.group(1)}_{m.group(2).lower()}{m.group(3)}_{m.group(4)}',
                m.group(5).lower())
    m = re.fullmatch(r'(\d{4})_([msw])(\d{2})_(qp|ms)_(\d{2})', base, re.I)
    if m:
        return (f'{m.group(1)}_{m.group(2).lower()}{m.group(3)}_{m.group(5)}',
                m.group(4).lower())
    m = re.fullmatch(
        r'(\d{6})_(\d{4})_([a-z]+)(\d{4})_(qp|ms)', base, re.I)
    if m:
        session = MONTH_TO_SESSION.get(m.group(3).lower())
        if not session:
            return None
        # Filename year / month-year must agree with the year digits
        # (`045511_2022_June2022_qp` -> 0455_s22_11).
        if m.group(2) != m.group(4) or m.group(4)[2:] != m.group(2)[2:]:
            return None
        code_comp = m.group(1)
        return (f'{code_comp[:4]}_{session}{m.group(2)[2:]}_{code_comp[4:]}',
                m.group(5).lower())
    return None


def find_qp_pdf(directory, paper_id):
    for f in sorted(glob.glob(os.path.join(directory, '*.pdf'))):
        parsed = parse_paper_pdf_file_name(f)
        if paper_id.startswith('9709_s24_'):
            from alevel_sources import verified_source
            parsed = verified_source(f, parsed)
        if parsed and parsed[0].lower() == paper_id.lower() and parsed[1] == 'qp':
            return f
    return None


def cluster_columns(words, tol=1.2):
    """Cluster (x0, page, y0, word) tuples by x0 within +-tol."""
    ordered = sorted(words, key=lambda w: w[0])
    clusters = []
    for item in ordered:
        if clusters and abs(item[0] - clusters[-1][0][0]) <= tol:
            clusters[-1].append(item)
        else:
            clusters.append([item])
    clusters.sort(key=len, reverse=True)
    return clusters


# Only ordinary spacing characters here: control glyphs (\x0b, \x1c, ...)
# inside obfuscated text must not make a long garbled span look like a number.
READABLE_Q_RE = re.compile(r'^(?:Question[ \t]+)?(\d{1,2})(?=[ \t\r\n]|\(|$)')
BOLD_RE = re.compile(r'bold', re.I)


def greedy_question_sequence(cands, n):
    """Pick the earliest 1..n subsequence from sorted span candidates.

    Returns (status, tokens) where status is 'full', 'special' or None.
    'special' means only 1..m (2 <= m < n) was found.
    """
    ordered = sorted(cands, key=lambda c: (c['page'], c['y0'], c['x0']))
    seq = []
    expect = 1
    for c in ordered:
        if c['label'] == expect:
            seq.append(c)
            expect += 1
            if expect > n:
                break
    tokens = [
        {'page': c['page'], 'y0': c['y0'], 'x0': c['x0'],
         'label': c['label']}
        for c in seq
    ]
    if len(tokens) == n:
        return 'full', tokens
    if 2 <= len(tokens) < n:
        return 'special', tokens
    return None, None


def collect_readable_tokens_legacy(doc, n, H):
    """Old x-column readable detector, kept as a fallback."""
    y_lo = TOKEN_Y_LO_FRAC * H
    y_hi = Y_HI_FRAC * H
    words = []
    for pno, pg in enumerate(doc):
        page_no = pno + 1
        if page_no < 2:
            continue
        for w in pg.get_text('words'):
            x0, y0, x1, y1, txt = w[0], w[1], w[2], w[3], w[4]
            t = (txt or '').strip()
            if (re.fullmatch(r'\d{1,2}', t)
                    and 40 <= x0 <= 80
                    and y_lo <= y0 <= y_hi
                    and (y1 - y0) < 22):
                words.append((x0, page_no, y0, t))

    clusters = cluster_columns(words)
    diag = max((len(c) for c in clusters), default=0)

    def to_tokens(cluster):
        ordered = sorted(cluster, key=lambda c: (c[1], c[2]))
        return [{'page': p, 'y0': y, 'label': label}
                for _x, p, y, label in ordered]

    # Prefer an exact full 1..n column over a special-m column.
    for cl in clusters:
        labels = [int(c[3]) for c in sorted(cl, key=lambda c: (c[1], c[2]))]
        if labels == list(range(1, n + 1)):
            return 'full', to_tokens(cl), diag
    for cl in clusters:
        labels = [int(c[3]) for c in sorted(cl, key=lambda c: (c[1], c[2]))]
        if len(labels) >= 2 and labels == list(range(1, len(labels) + 1)) and len(labels) != n:
            return 'special', to_tokens(cl), diag
    return None, None, diag


def collect_readable_tokens(doc, n, H):
    """Detect question-number spans on readable papers.

    Candidates are span-level (x0 40..110) so indented question numbers and
    "Question 8" prefixes are found. Bold candidates are preferred (real
    question numbers are bold); if bold candidates cannot produce a full
    1..n sequence we fall back to all candidates. A greedy 1..n subsequence
    skips stray digits / duplicate blocks (e.g. traditional+simplified pages).
    """
    y_lo = TOKEN_Y_LO_FRAC * H
    y_hi = Y_HI_FRAC * H
    cands = []
    for pno, pg in enumerate(doc):
        page_no = pno + 1
        if page_no < 2:
            continue
        d = pg.get_text('dict')
        for block in d.get('blocks', []):
            if block.get('type') != 0:
                continue
            for line in block.get('lines', []):
                for span in line.get('spans', []):
                    x0, y0, x1, y1 = span['bbox']
                    txt = (span.get('text') or '').strip()
                    if not txt or not (40 <= x0 <= 110):
                        continue
                    if not (y_lo <= y0 <= y_hi) or (y1 - y0) >= 22:
                        continue
                    m = READABLE_Q_RE.match(txt)
                    if not m:
                        continue
                    font = span.get('font') or ''
                    cands.append({
                        'page': page_no, 'y0': y0, 'x0': x0,
                        'label': int(m.group(1)),
                        'bold': bool(BOLD_RE.search(font)),
                    })

    def find_full(cand_list):
        """Full 1..n from an x-aligned column first, then from all spans."""
        if not cand_list:
            return None
        ordered_x = sorted(cand_list, key=lambda c: c['x0'])
        clusters = []
        for c in ordered_x:
            if clusters and c['x0'] - clusters[-1][-1]['x0'] <= 12.0:
                clusters[-1].append(c)
            else:
                clusters.append([c])
        clusters.sort(key=lambda cl: (-len(cl),
                                      min(c['x0'] for c in cl)))
        for cl in clusters:
            st, tok = greedy_question_sequence(cl, n)
            if st == 'full':
                return tok
        st, tok = greedy_question_sequence(cand_list, n)
        if st == 'full':
            return tok
        return None

    bold_cands = [c for c in cands if c['bold']]
    diag = len(bold_cands) if bold_cands else len(cands)
    if bold_cands:
        tok = find_full(bold_cands)
        if tok:
            return 'full', tok, diag
        tok = find_full(cands)
        if tok:
            return 'full', tok, diag
        st_b, tok_b = greedy_question_sequence(bold_cands, n)
        st_a, tok_a = greedy_question_sequence(cands, n)
        # Prefer bold for special-m, but allow all candidates to recover
        # non-bold question numbers when they extend the sequence.
        if st_a == 'special' and (st_b != 'special'
                                  or len(tok_a) > len(tok_b)):
            return st_a, tok_a, diag
        if st_b == 'special':
            return st_b, tok_b, diag
    else:
        tok = find_full(cands)
        if tok:
            return 'full', tok, diag
        st_a, tok_a = greedy_question_sequence(cands, n)
        if st_a:
            return st_a, tok_a, diag

    # Sequence method failed: keep old x-column detector as fallback.
    return collect_readable_tokens_legacy(doc, n, H)


def collect_obf_tokens_legacy(doc, min_page, n, H):
    """Original 0580 obfuscated-token detector (kept byte-for-byte in spirit)."""
    y_lo = TOKEN_Y_LO_FRAC * H
    y_hi = Y_HI_FRAC * H
    spans = []
    for pno, pg in enumerate(doc):
        page_no = pno + 1
        if page_no < min_page:
            continue
        d = pg.get_text('dict')
        for block in d.get('blocks', []):
            if block.get('type') != 0:
                continue
            for line in block.get('lines', []):
                for span in line.get('spans', []):
                    x0, y0, x1, y1 = span['bbox']
                    text = (span.get('text') or '').strip()
                    if (70 <= x0 <= 74
                            and 4.5 <= (x1 - x0) <= 14
                            and y_lo <= y0 <= y_hi
                            and text):
                        spans.append({'page': page_no, 'y0': y0, 'label': ''})
    spans.sort(key=lambda s: (s['page'], s['y0']))
    return spans


def is_blank_or_copyright_page(pg, H):
    """True for BLANK PAGE / sole copyright-acknowledgement pages."""
    page_text = pg.get_text() or ''
    if 'BLANK PAGE' in page_text.upper():
        return True
    if 'Permission to reproduce' in page_text:
        # Skip only when there is no substantial question text in the upper
        # content area; a real question page may carry the phrase in a footer.
        lower = 0.70 * H
        for block in pg.get_text('dict').get('blocks', []):
            if block.get('type') != 0:
                continue
            for line in block.get('lines', []):
                for span in line.get('spans', []):
                    x0, y0, x1, y1 = span['bbox']
                    if 0.05 * H <= y0 < lower:
                        t = (span.get('text') or '').strip()
                        if len(t) >= 20 and text_readable_ratio(t) >= 0.8:
                            return False
        return True
    return False


def looks_like_plain_ascii_word(text, font):
    """Readable ASCII words (e.g. 'To', a table title) are not obf tokens.

    Real obfuscated question numbers sometimes decode to ASCII-looking letters
    under the deliberately scrambled 'AllAndNone' font (e.g. 'oy'); keep those.
    """
    if not re.fullmatch(r'[A-Za-z][A-Za-z ]*', text):
        return False
    if 'allandnone' in (font or '').lower():
        return False
    return True


def collect_obf_tokens(doc, n, H, width_max=14, scan_start=1):
    """Detect obfuscated question-number spans from scan_start onwards."""
    y_lo = TOKEN_Y_LO_FRAC * H
    y_hi = 0.90 * H
    spans = []
    for pno, pg in enumerate(doc):
        page_no = pno + 1
        if page_no < scan_start:
            continue
        if is_blank_or_copyright_page(pg, H):
            continue
        d = pg.get_text('dict')
        for block in d.get('blocks', []):
            if block.get('type') != 0:
                continue
            for line in block.get('lines', []):
                for span in line.get('spans', []):
                    x0, y0, x1, y1 = span['bbox']
                    # Keep control glyphs (e.g. \x1c digit glyphs) intact;
                    # str.strip() would erase them and drop the token.
                    text = (span.get('text') or '').strip(' \t\r\n')
                    if not text:
                        continue
                    if not (70 <= x0 <= 74.5):
                        continue
                    if not (4.5 <= (x1 - x0) <= width_max):
                        continue
                    if not (y_lo <= y0 <= y_hi):
                        continue
                    if looks_like_plain_ascii_word(text, span.get('font')):
                        continue
                    spans.append({'page': page_no, 'y0': y0,
                                  'label': '', 'text': text})

    if len(spans) >= 3:
        # Obfuscated fonts with a trailing space glyph (\x05/\x01) produce
        # multi-char tokens sharing one final glyph. Drop stray single-glyph
        # marks (e.g. 0478 line markers, 0625 \x7f/\x85 artefacts).
        multi = [s for s in spans if len(s['text']) >= 2]
        if len(multi) >= 3:
            suffix_counts = collections.Counter(s['text'][-1] for s in multi)
            top_suffix, top_n = suffix_counts.most_common(1)[0]
            # Only control-char trailing space glyphs (\x05/\x01/...);
            # ordinary letters (e.g. 0606's ')y') are part of the digit map.
            if top_n >= 0.85 * len(multi) and ord(top_suffix) < 32:
                kept_multi = [s for s in multi
                              if s['text'][-1] == top_suffix]
                first_chars = {s['text'][0] for s in kept_multi}
                spans = kept_multi + [
                    s for s in spans
                    if len(s['text']) == 1 and s['text'] in first_chars
                ]
    spans.sort(key=lambda s: (s['page'], s['y0']))
    return spans


def collect_page_data(pg, W, H):
    """Collect raw page spans, drawings and images (x/size filtered only)."""
    spans = []
    d = pg.get_text('dict')
    for block in d.get('blocks', []):
        if block.get('type') != 0:
            continue
        for line in block.get('lines', []):
            for span in line.get('spans', []):
                x0, y0, x1, y1 = span['bbox']
                text = (span.get('text') or '').strip()
                if not text:
                    continue
                if x1 <= 44:
                    continue
                spans.append({
                    'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1,
                    'text': text, 'size': span.get('size', 0),
                })

    drawings = []
    for drawing in pg.get_drawings():
        r = drawing['rect']
        x0, y0, x1, y1 = r.x0, r.y0, r.x1, r.y1
        if x0 < 44 or x1 > W - 40 or r.width > 0.7 * W or r.height > 0.7 * H:
            continue
        drawings.append((x0, y0, x1, y1))

    images = []
    all_images = []
    for image in pg.get_image_info():
        x0, y0, x1, y1 = image['bbox']
        all_images.append((x0, y0, x1, y1))
        if x0 < 44 or x1 > W - 40:
            continue
        images.append((x0, y0, x1, y1))

    return {'spans': spans, 'drawings': drawings, 'images': images,
            'all_images': all_images}


def page_elements(pdata):
    """All x/size-filtered elements on a page as (x0, y0, x1, y1) tuples."""
    els = [
        (s['x0'], s['y0'], s['x1'], s['y1'])
        for s in pdata['spans']
    ]
    els.extend(pdata['drawings'])
    els.extend(pdata['images'])
    return els


def page_content_items(pdata, H):
    """Collect content-block bboxes (x0, y0, x1, y1) on one QP page."""
    y_lo = Y_LO_FRAC * H
    y_hi = Y_HI_FRAC * H
    items = []

    for s in pdata['spans']:
        if not (y_lo <= s['y0'] <= y_hi):
            continue
        # Footer text (copyright, paper code, "Turn over", local examinations,
        # copyright acknowledgement paragraphs) is excluded from content even
        # when it sits above 0.93H on older A4 or in obfuscated glyphs.
        if is_footer_text_span(s, H):
            continue
        items.append((s['x0'], s['y0'], s['x1'], s['y1']))

    for x0, y0, x1, y1 in pdata['drawings']:
        if y0 < y_lo - 2 or y1 > y_hi + 4:
            continue
        items.append((x0, y0, x1, y1))

    for x0, y0, x1, y1 in pdata['images']:
        if y0 < y_lo or y1 > y_hi:
            continue
        items.append((x0, y0, x1, y1))

    return items


def page_obstacles(pdata, H):
    """All page elements with footer classification: (x0, y0, x1, y1, foot)."""
    obs = []
    for s in pdata['spans']:
        obs.append((s['x0'], s['y0'], s['x1'], s['y1'],
                    is_footer_text_span(s, H)))
    for x0, y0, x1, y1 in pdata['drawings']:
        obs.append((x0, y0, x1, y1, y0 > Y_HI_FRAC * H))
    for x0, y0, x1, y1 in pdata['images']:
        obs.append((x0, y0, x1, y1, y0 > Y_HI_FRAC * H))
    return obs


def build_rect(page_no, y0, y1, pages, rx0, rx1):
    meta = pages[page_no - 1]
    return {
        'page': page_no,
        'x0': rx0,
        'y0': round(y0, 1),
        'x1': rx1,
        'y1': round(y1, 1),
        'w': meta['w'],
        'h': meta['h'],
    }


def top_expansion_items(items, sy):
    """Blocks just above a question-number token (numerators/superscripts).

    The wider range `y1 > sy - 2` includes A4 fraction numerators whose y0 sits
    slightly below 0.07H, while page headers (y1 <= 56.1) are naturally
    excluded. Blocks that only end just above the token (a previous question's
    last answer line) still fail `y1 > sy - 2`.
    """
    return [
        it for it in items
        if sy - 16 <= it[1] < sy and it[3] > sy - 2
    ]


def compute_qp_rects(tokens, total_pages, pages, page_items, page_elements,
                     page_obstacles, rx0, rx1, anchor_min=None,
                     footer_caps=None, anchor_ys=None, scan_pages=None):
    anchor_min = anchor_min or {}
    footer_caps = footer_caps or {}
    anchor_ys = anchor_ys or {}
    scan_pages = scan_pages or set()

    def expansion_for(tok, q):
        els = page_elements.get(tok['page'], [])
        above = top_expansion_items(els, tok['y0'])
        prev_ys = anchor_ys.get((q - 1, tok['page']), [])
        if prev_ys:
            above = [it for it in above
                     if all(abs(it[1] - ay) > 2.0 for ay in prev_ys)]
        return above
    def token_top(tok, q):
        above = expansion_for(tok, q)
        top = min([tok['y0']] + [it[1] for it in above])
        return max(0, top - 2)

    def last_item_y0(items, content_bottom):
        near = [it[1] for it in items if it[3] >= content_bottom - 2]
        return max(near) if near else max(it[1] for it in items)

    def expand_short_height(y0, y1, limit, content_last_y0, obstacles,
                            footer_cap, page_h):
        """Expand a <24pt rect toward y0+24 within safe page bounds."""
        if y1 - y0 >= 24:
            return y1
        cap = min(limit, page_h)
        if footer_cap is not None:
            cap = min(cap, footer_cap)
        below = [it[1] for it in obstacles
                 if it[1] > content_last_y0 + 2]
        if below:
            cap = min(cap, min(below) - 3)
        target = y0 + 24
        if y1 < target:
            y1 = max(y1, min(target, cap))
        return y1

    def bottom_bound(limit, content_bottom, content_last_y0, obstacles,
                     footer_cap, min_y1, ctx):
        y1 = min(limit, content_bottom + 6)
        below = [(it[1], it[4]) for it in obstacles
                 if it[1] > content_last_y0 + 2]
        if below:
            next_below_y0, is_footer = min(
                below, key=lambda t: (t[0], 0 if t[1] else 1))
            y1 = min(y1, next_below_y0 - 3)
            if y1 < content_bottom - 1:
                print(f'[warn] {ctx}: y1={y1:.1f} < content_bottom-1='
                      f'{content_bottom - 1:.1f} '
                      f'(next_below_y0={next_below_y0:.1f}); adjusting')
                if is_footer:
                    floor = min_y1 if min_y1 is not None else content_bottom - 3.0
                    y1 = max(y1, floor)
                else:
                    y1 = max(content_bottom, next_below_y0 - 1)
                y1 = min(limit, y1)
        if min_y1 is not None and y1 < min_y1:
            y1 = min(limit, max(y1, min_y1))
        if footer_cap is not None:
            y1 = min(y1, footer_cap)
        return y1

    rects_by_q = {}
    for i, sp in enumerate(tokens):
        q = i + 1
        page_no = sp['page']
        start_y = sp['y0']
        nxt = tokens[i + 1] if i + 1 < len(tokens) else None

        # --- starting page: expand upwards to include numerators/superscripts
        # belonging to this question's first equation.
        start_els = page_elements.get(page_no, [])
        start_obs = page_obstacles.get(page_no, [])
        start_items = page_items.get(page_no, [])
        above = expansion_for(sp, q)
        top = min([start_y] + [it[1] for it in above])
        y0 = max(0, top - 2)

        # --- starting page: crop bottom tightly to actual content, bounded by
        # the next question's actual top (taking its own top expansion into
        # account so adjacent rectangles never overlap). Exclude blocks that
        # belong to the next question's own top expansion.
        page_h = pages[page_no - 1]['h']
        if nxt and nxt['page'] == page_no:
            limit = max(0, token_top(nxt, q + 1) - 2)
            next_above = set(expansion_for(nxt, q + 1))
        else:
            limit = page_h
            next_above = set()
        content_items = [
            it for it in start_items
            if it[1] >= top and it[1] <= limit and it not in next_above
        ]
        if content_items:
            content_bottom = max(it[3] for it in content_items)
            content_last_y0 = last_item_y0(content_items, content_bottom)
        else:
            content_bottom = start_y + 30
            content_last_y0 = start_y
        y1 = bottom_bound(limit, content_bottom, content_last_y0, start_obs,
                          footer_caps.get(page_no),
                          anchor_min.get((q, page_no)),
                          f'Q{q} p{page_no} main')
        y1 = expand_short_height(y0, y1, limit, content_last_y0, start_obs,
                                 footer_caps.get(page_no), page_h)
        start_rect = build_rect(page_no, y0, y1, pages, rx0, rx1)
        if start_rect['y1'] - start_rect['y0'] < 8:
            raise ValueError(
                f'Q{q} main rect on page {start_rect["page"]} is too small: '
                f'{start_rect["y0"]}-{start_rect["y1"]}'
            )
        rects = [start_rect]

        # --- continuation pages: tight content band up to the next question.
        if nxt:
            if nxt['page'] > page_no:
                cont_pages = list(range(page_no + 1, nxt['page'] + 1))
            else:
                cont_pages = []
        else:
            cont_pages = list(range(page_no + 1, total_pages + 1))

        for pp in cont_pages:
            pp_items = page_items.get(pp, [])
            pp_els = page_elements.get(pp, [])
            pp_obs = page_obstacles.get(pp, [])
            pp_h = pages[pp - 1]['h']
            if nxt and pp == nxt['page']:
                lim = max(0, token_top(nxt, q + 1) - 2)
                next_above = set(expansion_for(nxt, q + 1))
            else:
                lim = pp_h
                next_above = set()
            band = [
                it for it in pp_items
                if it[1] < lim and it not in next_above
            ]
            if not band:
                if pp in scan_pages:
                    # Full-page scanned image (no text layer): keep the page
                    # as a continuation band clipped to the content area.
                    y_lo = Y_LO_FRAC * pp_h
                    y_hi = Y_HI_FRAC * pp_h
                    by0 = y_lo
                    by1 = min(lim, y_hi)
                    rect = build_rect(pp, by0, by1, pages, rx0, rx1)
                    if rect['y1'] - rect['y0'] >= 8:
                        rects.append(rect)
                continue
            by0 = max(0, min(it[1] for it in band) - 2)
            content_bottom = max(it[3] for it in band)
            content_last_y0 = last_item_y0(band, content_bottom)
            by1 = bottom_bound(lim, content_bottom, content_last_y0, pp_obs,
                               footer_caps.get(pp),
                               anchor_min.get((q, pp)),
                               f'Q{q} p{pp} cont')
            by1 = expand_short_height(by0, by1, lim, content_last_y0, pp_obs,
                                      footer_caps.get(pp), pp_h)
            rect = build_rect(pp, by0, by1, pages, rx0, rx1)
            # Drop sliver continuation rects.
            if rect['y1'] - rect['y0'] >= 8:
                rects.append(rect)

        rects.sort(key=lambda r: r['page'])
        rects_by_q[q] = rects
    return rects_by_q


def check_rect_bounds(rect, pages):
    page = rect['page']
    if page < 1 or page > len(pages):
        return f'invalid rect page {page}'
    w = pages[page - 1]['w']
    h = pages[page - 1]['h']
    if not (0 <= rect['x0'] < rect['x1'] <= w):
        return f'Q rect x out of page on p{page}: {rect["x0"]}-{rect["x1"]}'
    if not (0 <= rect['y0'] < rect['y1'] <= h):
        return f'Q rect y out of page on p{page}: {rect["y0"]}-{rect["y1"]}'
    if rect['y1'] - rect['y0'] < 8:
        return f'Q rect height <8 on p{page}: {rect["y0"]}-{rect["y1"]}'
    return None


def validate_regular(parts, rects_by_q, n, pages):
    if len(rects_by_q) != n:
        return f'region count {len(rects_by_q)} != {n}'
    for q in range(1, n + 1):
        rs = rects_by_q.get(q)
        if not rs:
            return f'Q{q} has no rects'
        for r in rs:
            err = check_rect_bounds(r, pages)
            if err:
                return f'Q{q} {err}'

    # Every non-fallback part anchor must fall in the rect on its own page
    # with tolerance. Fallback/float anchors are synthetic (often placed on
    # the cover page) and are not valid geometry constraints; such parts just
    # receive the rects computed for their question.
    for part in parts:
        q = part.get('q')
        if q not in rects_by_q:
            return f'part Q{q} has no rects'
        anchor = part.get('anchor') or {}
        if part.get('fallback') or anchor.get('kind') == 'float':
            continue
        page = part.get('page')
        ay = anchor.get('y', 0)
        ah = anchor.get('h', 0)
        cand = [r for r in rects_by_q[q] if r['page'] == page]
        if not cand:
            return f'part Q{q} page {page} missing rect'
        ax = anchor.get('x', 0)
        if not any(
            ay >= r['y0'] - 1
            and ay <= r['y1']
            and ay + ah <= r['y1'] + 8 + 1e-6
            and r['x0'] <= ax <= r['x1']
            for r in cand
        ):
            return (f'part Q{q} anchor {ay:.1f}-{ay + ah:.1f} not in rects '
                    f'p{page} ' + str([(r['y0'], r['y1']) for r in cand]))

    # Same-page rects must not overlap across questions.
    by_page = collections.defaultdict(list)
    for q, rs in rects_by_q.items():
        for r in rs:
            by_page[r['page']].append((r['y0'], r['y1'], q))
    for page, rs in by_page.items():
        rs.sort()
        for a, b in zip(rs, rs[1:]):
            if b[0] < a[1] - 0.1:
                return (f'p{page} overlap Q{a[2]}({a[0]}-{a[1]}) '
                        f'Q{b[2]}({b[0]}-{b[1]})')
    return None


def assign_special(parts, rects_by_q, m, pages):
    """Special mode: m printed questions, parts assigned by anchor containment."""
    by_rect = []
    for q in range(1, m + 1):
        rs = rects_by_q.get(q)
        if not rs:
            return None, f'printed Q{q} has no rects'
        for r in rs:
            err = check_rect_bounds(r, pages)
            if err:
                return None, f'printed Q{q} {err}'
            by_rect.append((r, rs))

    assigned = {}
    for part in parts:
        anchor = part.get('anchor') or {}
        center = anchor.get('y', 0) + anchor.get('h', 0) / 2
        page = part.get('page')
        matches = [
            (r, rs) for r, rs in by_rect
            if r['page'] == page and r['y0'] <= center <= r['y1']
        ]
        if len(matches) != 1:
            return None, (f'special part Q{part.get("q")} p{page} anchor '
                          f'{center:.1f} matches {len(matches)} printed regions')
        # Assign the full rect list of the printed question containing the anchor.
        assigned[part.get('q')] = matches[0][1]

    # Distinct logical questions must not be assigned overlapping rects on the
    # same page (this happens when a duplicate printed block is matched twice).
    by_page = collections.defaultdict(list)
    for q, rs in assigned.items():
        for r in rs:
            by_page[r['page']].append((r['y0'], r['y1'], q))
    for page, entries in by_page.items():
        ordered = sorted(entries)
        for a, b in zip(ordered, ordered[1:]):
            if b[2] != a[2] and b[0] < a[1] - 0.1:
                return None, (f'special p{page} overlap Q{a[2]}'
                              f'({a[0]}-{a[1]}) Q{b[2]}({b[0]}-{b[1]})')
    return assigned, None


def validate_footers(assign_qp, page_data, pages):
    """No rect may cover any footer span (FOOT_RE or y0 > 0.93H)."""
    for q in sorted(assign_qp):
        for r in assign_qp[q]:
            p = r['page']
            h = pages[p - 1]['h']
            for s in page_data.get(p, {}).get('spans', []):
                text = s['text']
                if not text or s['x1'] <= 44:
                    continue
                if not is_footer_text_span(s, h, include_hidden=False):
                    continue
                if r['y1'] + 1 > s['y0'] + 1e-6:
                    return (f'Q{q} p{p} rect y1={r["y1"]} covers footer '
                            f'{text!r} y0={s["y0"]:.1f} '
                            f'(need y1+1 <= y0)')
    return None


def backup_dir_for(json_path):
    """Per-subject backup dir, e.g. igcse_0580 -> tmp/qa-0580/<suffix>."""
    rel = os.path.relpath(json_path, PAPERS_ROOT)
    subj_dir = rel.split(os.sep)[0]
    if subj_dir.startswith('alevel_'):
        return os.path.join(ROOT, 'tmp', 'qa-' + subj_dir.replace('_', '-'), BACKUP_SUFFIX.replace('1229', '1230'))
    slug = subj_dir[len('igcse_'):] if subj_dir.startswith('igcse_') \
        else subj_dir.split('_')[-1]
    return os.path.join(ROOT, 'tmp', f'qa-{slug}', BACKUP_SUFFIX)


def backup_file(json_path):
    backup_dir = backup_dir_for(json_path)
    os.makedirs(backup_dir, exist_ok=True)
    backup_path = os.path.join(backup_dir, os.path.basename(json_path))
    if not os.path.exists(backup_path):
        try:
            shutil.copy2(json_path, backup_path)
        except PermissionError:
            # Some sandboxed hosts block shutil.copy while allowing normal
            # file reads/writes; fall back to a plain byte copy.
            with open(json_path, 'rb') as src, open(backup_path, 'wb') as dst:
                dst.write(src.read())
        print(f'[backup] {backup_path}')


def build_paper(json_path):
    """Process one paper. Returns (ok, paper_id, message). Never writes on failure."""
    paper_id = os.path.basename(json_path)[:-len('.answers.json')]
    directory = os.path.dirname(json_path)
    qp_pdf = find_qp_pdf(directory, paper_id)
    if not qp_pdf:
        return False, paper_id, 'QP PDF not found'

    with open(json_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    parts = data.get('parts') or []
    pages = data.get('pages') or []
    if not parts or not pages:
        return False, paper_id, 'empty parts or pages'

    qs = sorted({p['q'] for p in parts})
    n = len(qs)

    doc = fitz.open(qp_pdf)
    W, H = pages[0]['w'], pages[0]['h']
    min_part_page = min((p['page'] for p in parts), default=1)

    # A: readable question-number spans.
    kind, tokens, readable_diag = collect_readable_tokens(doc, n, H)
    obf_diag = 0
    if kind is None:
        # B: obfuscated question-number spans. Try width/scan-start combos;
        # prefer the original (width=14, min(part_pages)) first so already
        # working readable/obf papers keep their exact token set.
        starts = []
        for s in (min_part_page, 2):
            if s not in starts:
                starts.append(s)
        combo_counts = []
        obf_diag = 0
        chosen = None
        if paper_id.lower().startswith('0580_'):
            # Keep the original 0580 detector behaviour exactly: legacy
            # filters, width 14 and scan from min(part_pages).
            spans = collect_obf_tokens_legacy(doc, min_part_page, n, H)
            obf_diag = len(spans)
            if len(spans) == n:
                chosen = (14, min_part_page, spans)
        else:
            combos = [(w, s) for w in (14, 15.5) for s in starts]
            for width_max, scan_start in combos:
                spans = collect_obf_tokens(
                    doc, n, H, width_max=width_max,
                    scan_start=scan_start)
                combo_counts.append((width_max, scan_start, len(spans)))
                if len(combo_counts) == 1:
                    obf_diag = len(spans)
                if len(spans) == n:
                    chosen = (width_max, scan_start, spans)
                    break
        if chosen:
            kind = 'obf'
            tokens = chosen[2]
            obf_diag = len(tokens)
        else:
            # Never guess when the count differs (including n+-1~2).
            detail = ','.join(
                f'{w}/{st}:{c}' for w, st, c in combo_counts)
            extra = f', combos={detail}' if detail else ''
            return (False, paper_id,
                    f'question tokens not detected '
                    f'(readable={readable_diag}, obf={obf_diag}{extra})')

    if kind in ('full', 'obf') and qs != list(range(1, n + 1)):
        return (False, paper_id,
                f'questions are not 1..N: {qs}')

    # Collect page elements and content items for question pages (skip cover 1).
    page_data = {
        pno + 1: collect_page_data(pg, W, H)
        for pno, pg in enumerate(doc)
        if pno + 1 >= 2
    }
    page_items = {
        p: page_content_items(pd, H) for p, pd in page_data.items()
    }
    page_els = {p: page_elements(pd) for p, pd in page_data.items()}
    page_obs = {p: page_obstacles(pd, H) for p, pd in page_data.items()}
    footer_caps = {}
    for p, pd in page_data.items():
        foot_ys = [s['y0'] for s in pd['spans']
                   if is_footer_text_span(s, H, include_hidden=False)]
        if foot_ys:
            footer_caps[p] = math.floor((min(foot_ys) - 1.0) * 10 + 1e-9) / 10
    anchor_min = {}
    anchor_ys = {}
    if kind in ('full', 'obf'):
        for part in parts:
            anchor = part.get('anchor') or {}
            if part.get('fallback') or anchor.get('kind') == 'float':
                continue
            end = anchor.get('y', 0) + anchor.get('h', 0)
            key = (part.get('q'), part.get('page'))
            need = math.ceil((end - 3.0) * 10 - 1e-7) / 10
            if need > anchor_min.get(key, -1e9):
                anchor_min[key] = need
            anchor_ys.setdefault(key, []).append(anchor.get('y', 0))
    all_items = [it for its in page_items.values() for it in its]
    if not all_items:
        return False, paper_id, 'no content items detected'
    rx0 = max(0, math.floor(min(it[0] for it in all_items)) - 8)
    rx1 = min(W, math.ceil(max(it[2] for it in all_items)) + 8)
    scan_pages = set()
    for p, pd in page_data.items():
        if pd['spans'] or pd['drawings']:
            continue
        if any((x1 - x0) * (y1 - y0) > 0.8 * W * H
               for x0, y0, x1, y1 in pd.get('all_images', [])):
            scan_pages.add(p)

    try:
        rects_by_q = compute_qp_rects(
            tokens, doc.page_count, pages, page_items, page_els, page_obs,
            rx0, rx1, anchor_min=anchor_min, footer_caps=footer_caps,
            anchor_ys=anchor_ys, scan_pages=scan_pages)
    except ValueError as exc:
        return False, paper_id, str(exc)

    if kind in ('full', 'obf'):
        err = validate_regular(parts, rects_by_q, n, pages)
        if err:
            return False, paper_id, err
        assign_qp = {part['q']: rects_by_q[part['q']] for part in parts}
        mode_note = f'{kind}'
    else:
        # Special printed-region mode. Accept only readable style or when
        # anchor validation succeeds (handled by assign_special below).
        m = len(tokens)
        assigned, err = assign_special(parts, rects_by_q, m, pages)
        if err:
            return False, paper_id, err
        assign_qp = assigned
        mode_note = f'special-m={m}'

    footer_err = validate_footers(assign_qp, page_data, pages)
    if footer_err:
        return False, paper_id, footer_err

    # All validation passed: now write.
    backup_file(json_path)
    for part in parts:
        q = part.get('q')
        if q in assign_qp:
            part['qp'] = {'rects': assign_qp[q]}
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)

    return True, paper_id, (f'{mode_note}, n={n}, x={rx0}..{rx1}, '
                            f'rects=' + sum(len(v) for v in assign_qp.values()).__str__())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--subjects', default='igcse-0580',
                    help='comma list: igcse-0580, igcse-0620 or all-igcse')
    ap.add_argument('--papers', default='', help='comma list of paper ids, e.g. 0580_s26_11')
    args = ap.parse_args()

    paths = []
    if args.papers:
        for pid in [s.strip() for s in args.papers.split(',') if s.strip()]:
            found = glob.glob(
                os.path.join(PAPERS_ROOT, '*', '**', f'{pid}.answers.json'),
                recursive=True)
            paths.extend(found)
    else:
        subs = [s.strip() for s in args.subjects.split(',') if s.strip()]
        dirs = []
        for sub in subs:
            if sub == 'all-igcse':
                dirs.extend(sorted(
                    d for d in glob.glob(os.path.join(PAPERS_ROOT, 'igcse_*'))
                    if os.path.isdir(d)))
            else:
                dirs.append(os.path.join(PAPERS_ROOT, subject_dir_name(sub)))
        for d in dirs:
            paths.extend(glob.glob(
                os.path.join(d, '**', '*.answers.json'), recursive=True))

    paths = sorted(set(paths))
    if not paths:
        print('[error] no answers.json matched', file=sys.stderr)
        sys.exit(1)
    print(f'processing {len(paths)} papers')

    def subject_of(path):
        rel = os.path.relpath(path, PAPERS_ROOT)
        return rel.split(os.sep)[0].replace('igcse_', '')

    stats = collections.defaultdict(
        lambda: {'papers': 0, 'processed': 0, 'skipped': 0, 'reasons': collections.Counter()})
    ok_count = 0
    skipped = []
    for jp in paths:
        subj = subject_of(jp)
        stats[subj]['papers'] += 1
        try:
            ok, pid, message = build_paper(jp)
        except Exception as exc:  # keep batch running; failed paper is untouched
            ok, pid, message = False, os.path.basename(jp)[:-len('.answers.json')], f'exception: {exc}'
        if ok:
            ok_count += 1
            stats[subj]['processed'] += 1
            print(f'[ok] {pid}: {message}')
        else:
            stats[subj]['skipped'] += 1
            reason = message.split(' (', 1)[0]
            if reason.startswith('part Q') and 'anchor' in reason:
                reason = 'anchor not in rect'
            elif reason.startswith('Q') and 'is too small' in reason:
                reason = 'main rect too small'
            elif reason.startswith('p') and 'overlap' in reason:
                reason = 'same-page overlap'
            elif reason.startswith('Q') and 'covers footer' in reason:
                reason = 'footer overlap'
            elif reason.startswith('Q rect ') or reason.startswith('Q rect'):
                reason = 'rect bounds/height'
            stats[subj]['reasons'][reason] += 1
            skipped.append((pid, message))

    print(f'processed {ok_count} papers, skipped {len(skipped)} papers')
    print('per-subject summary:')
    for subj in sorted(stats):
        st = stats[subj]
        reasons = ', '.join(f'{k}={v}' for k, v in st['reasons'].most_common())
        print(f"  {subj}: papers={st['papers']} processed={st['processed']} "
              f"skipped={st['skipped']}" + (f' [{reasons}]' if reasons else ''))
    for pid, message in skipped:
        print(f'[skip] {pid}: {message}')
    sys.exit(0)


if __name__ == '__main__':
    main()
