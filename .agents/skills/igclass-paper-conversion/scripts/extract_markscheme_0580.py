#!/usr/bin/env python3
"""Extract the detailed mark scheme (Answer / Marks / Partial Marks / Guidance)
from IGCSE 0580 MS PDFs and write it into the paper JSON `markscheme` field.

Two extraction paths:
- Readable text pages: geometric table parser (rotated word coords + drawn table
  borders, so it also works on the landscape `rotation=90` 2026 booklets).
- Image pages / garbled-font pages (2025 booklets): vision LLM (deepseek-flash)
  transcribes the page table into JSON rows; cached per page under
  `tmp/0580-markscheme/pages/`.

Usage:
  python3 .agents/skills/igclass-paper-conversion/scripts/extract_markscheme_0580.py \
      --papers 0580_s26_11 [--write] [--force-vision] [--report reports/...]
"""
import argparse
import base64
import collections
import concurrent.futures
import glob
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

import pymupdf as fitz

ROOT = '.'
PAPERS_DIR = 'modules/igclass/papers/igcse_0580'
DATA_DIR = 'modules/igclass/server/data/papers'
CACHE_DIR = 'tmp/0580-markscheme/pages'
REPORT_DEFAULT = 'reports/0580-markscheme-extraction.json'

# ---------------------------------------------------------------- env / llm


def load_env():
    env = {}
    try:
        for line in open('.env'):
            m = re.match(r'^([A-Z0-9_]+)=(.*)$', line.strip())
            if m:
                env[m.group(1)] = m.group(2).strip()
    except FileNotFoundError:
        pass
    return env


ENV = load_env()
LLM_KEY = ENV.get('LLM_API_KEY', '')
LLM_BASE = (ENV.get('LLM_BASE_URL') or 'https://tokenhub.tencentmaas.com/plan/v3').rstrip('/')
LLM_MODEL = ENV.get('LLM_MODEL') or 'deepseek/deepseek-flash'


def vision_prompt(pid, page_no, expected_labels):
    labels = ', '.join(expected_labels[:80]) if expected_labels else '(read printed labels)'
    return f'''This is page {page_no} of the Cambridge IGCSE 0580 mark scheme {pid}.
Transcribe the mark-scheme table on this page into JSON.

Return ONLY valid JSON: {{"rows":[{{"question":"1(a)","answer":"...","marks":"1","partial":"...","guidance":"..."}}]}}
- One object per printed table row, in page order.
- `question` is the printed Question cell (e.g. "6(a)", "12(d)"); if that cell is blank (continuation of the previous question such as an A1 mark row), use "".
- Copy the Answer / Marks / Partial Marks / Guidance cells faithfully; keep line breaks inside a cell as \\n.
- Write fractions inline as numerator/denominator (e.g. 3/20), vectors like (1, -4) or as "(1\\n-4)" if stacked; keep mathematical symbols as printed (×, ÷, −, ±, ≤, ≥, π, √, °).
- Expected question labels on this page (for reference only, do not invent rows): {labels}
- Do NOT add commentary, do NOT translate, do NOT invent content. If the page has no mark-scheme Question/Answer table, return {{"rows":[]}}.'''


def call_llm_vision(png_bytes, prompt, timeout=180):
    b64 = base64.b64encode(png_bytes).decode()
    body = json.dumps({
        'model': LLM_MODEL,
        'messages': [{
            'role': 'user',
            'content': [
                {'type': 'text', 'text': prompt},
                {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + b64}},
            ],
        }],
        'temperature': 0.1,
        'max_tokens': 4096,
        'thinking': {'type': 'disabled'},
    }).encode()
    req = urllib.request.Request(
        LLM_BASE + '/chat/completions', data=body,
        headers={'content-type': 'application/json', 'authorization': 'Bearer ' + LLM_KEY},
    )
    for attempt in range(3):
        try:
            resp = json.load(urllib.request.urlopen(req, timeout=timeout))
            text = resp['choices'][0]['message']['content'].strip()
            text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text)
            data = json.loads(text)
            rows = data.get('rows', [])
            out = []
            for r in rows:
                out.append({
                    'question': str(r.get('question', '') or '').strip(),
                    'answer': str(r.get('answer', '') or '').strip(),
                    'marks': str(r.get('marks', '') or '').strip(),
                    'partial': str(r.get('partial', '') or '').strip(),
                    'guidance': str(r.get('guidance', '') or '').strip(),
                    'source': 'vision',
                })
            return out
        except Exception as exc:  # retry transient gateway errors
            if attempt == 2:
                raise RuntimeError(f'vision OCR failed: {exc}')
            time.sleep(2 + attempt * 2)


# ---------------------------------------------------------------- text cleanup

GLYPH_FIXES = {
    '\uf0b4': '×', '\uf0d6': '×', '\uf0b1': '−', '\uf02d': '−', '\uf0e6': '(',
    '\uf0f6': ')', '\uf0e7': '(', '\uf0f7': ')', '\uf0e8': '(', '\uf0f8': ')',
    '\uf0e9': '[', '\uf0f9': ']', '\uf0eb': ']', '\uf0fb': ']', '\uf0ea': '[', '\uf0fa': '[',
    '\uf0b8': '÷', '\uf0b0': '°', '\uf0a3': '£', '\uf0a5': '¥', '\uf0b7': '·',
    '\uf0ab': '≤', '\uf0b3': '≥', '\uf0b9': '≠', '\uf02b': '+', '\uf03d': '=',
    '\uf020': ' ', '\uf0a2': '′', '\uf0a6': '∫', '\uf0d7': '·', '\uf05b': '[',
    '\uf05d': ']', '\uf028': '(', '\uf029': ')', '\uf053': 'Σ', '\uf070': 'π',
    '\uf0d0': '[', '\uf0d1': ']', '\uf0c7': '∈', '\uf0e5': 'Σ', '\uf075': '→',
    '\uf072': '→', '¶': "'", 'µ': "'", 'ௗ': ' ', '\u00a0': ' ',
}


def clean_text(s):
    if not s:
        return ''
    s = str(s)
    for k, v in GLYPH_FIXES.items():
        s = s.replace(k, v)
    # remove remaining private-use / control chars
    s = ''.join(ch for ch in s if ord(ch) >= 32 or ch in '\n\t')
    s = s.replace('\r', '')
    # ± in Cambridge MS PDFs is the en-dash/minus glyph except after Tolerance
    s = re.sub(r'(Tolerance\s*)\u00b1', '\x01PLUSMINUS\x01', s)
    s = s.replace('\u00b1', '−').replace('\x01PLUSMINUS\x01', '±')
    s = re.sub(r'[ \t]+\n', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    s = re.sub(r'[ \t]{2,}', ' ', s)
    return s.strip()


# ---------------------------------------------------------------- geometry helpers


def cluster(vals, tol=2.0):
    vals = sorted(vals)
    out, cur = [], []
    for v in vals:
        if cur and v - cur[-1] > tol:
            out.append(sum(cur) / len(cur))
            cur = []
        cur.append(v)
    if cur:
        out.append(sum(cur) / len(cur))
    return out


def rot_words(pg):
    m = pg.rotation_matrix
    out = []
    for w in pg.get_text('words'):
        r = fitz.Rect(w[:4]) * m
        out.append({'x0': r.x0, 'y0': r.y0, 'x1': r.x1, 'y1': r.y1, 't': w[4]})
    return out


def page_borders(pg):
    """Vertical / horizontal border segments of the page in rotated coords."""
    m = pg.rotation_matrix
    vs, hs = [], []
    for dr in pg.get_drawings():
        for it in dr['items']:
            segs = []
            if it[0] == 'l':
                segs = [(it[1], it[2])]
            elif it[0] == 're':
                r = it[1]
                segs = [
                    (fitz.Point(r.x0, r.y0), fitz.Point(r.x1, r.y0)),
                    (fitz.Point(r.x0, r.y1), fitz.Point(r.x1, r.y1)),
                    (fitz.Point(r.x0, r.y0), fitz.Point(r.x0, r.y1)),
                    (fitz.Point(r.x1, r.y0), fitz.Point(r.x1, r.y1)),
                ]
            for p1, p2 in segs:
                p1 = fitz.Point(p1) * m
                p2 = fitz.Point(p2) * m
                if abs(p1.x - p2.x) < 1.2 and abs(p1.y - p2.y) > 20:
                    vs.append({'x': (p1.x + p2.x) / 2, 'y0': min(p1.y, p2.y), 'y1': max(p1.y, p2.y)})
                elif abs(p1.y - p2.y) < 1.2 and abs(p1.x - p2.x) > 20:
                    hs.append({'y': (p1.y + p2.y) / 2, 'x0': min(p1.x, p2.x), 'x1': max(p1.x, p2.x)})
    return vs, hs


def group_lines(ws, tol=2.4):
    lines = []
    for w in sorted(ws, key=lambda w: ((w['y0'] + w['y1']) / 2, w['x0'])):
        cy = (w['y0'] + w['y1']) / 2
        if lines and abs(cy - lines[-1]['cy']) <= tol:
            lines[-1]['ws'].append(w)
            lines[-1]['cy'] = sum((x['y0'] + x['y1']) / 2 for x in lines[-1]['ws']) / len(lines[-1]['ws'])
        else:
            lines.append({'cy': cy, 'ws': [w]})
    for line in lines:
        line['ws'].sort(key=lambda x: x['x0'])
        line['text'] = ' '.join(x['t'] for x in line['ws'])
        line['x0'] = min(x['x0'] for x in line['ws'])
        line['x1'] = max(x['x1'] for x in line['ws'])
        line['y0'] = min(x['y0'] for x in line['ws'])
        line['y1'] = max(x['y1'] for x in line['ws'])
    return lines


PUNCT_TIGHT_LEFT = re.compile(r'\s+([,.;:)\]}%])')
PUNCT_TIGHT_RIGHT = re.compile(r'([(\[{])\s+')


def _join_words(ws):
    txt = ' '.join(w['t'] for w in sorted(ws, key=lambda w: w['x0']))
    txt = PUNCT_TIGHT_LEFT.sub(r'\1', txt)
    txt = PUNCT_TIGHT_RIGHT.sub(r'\1', txt)
    return txt.strip()


def cell_text_from_words(ws):
    """Reconstruct a table cell from words, folding stacked fractions a/b."""
    ws = [dict(w) for w in ws]
    changed = True
    while changed and len(ws) >= 2:
        changed = False
        for i in range(len(ws)):
            for j in range(len(ws)):
                if i == j:
                    continue
                a, b = ws[i], ws[j]
                # a is above b
                if b['y0'] < a['y1'] - 2.5:
                    continue
                gap = b['y0'] - a['y1']
                if gap > 9:
                    continue
                # both short, single tokens, x-centered
                if any(' ' in w['t'] for w in (a, b)):
                    continue
                if len(a['t']) > 8 or len(b['t']) > 8:
                    continue
                ca, cb = (a['x0'] + a['x1']) / 2, (b['x0'] + b['x1']) / 2
                if abs(ca - cb) > 4.0:
                    continue
                # avoid merging two ordinary stacked lines of text (both wide)
                if (a['x1'] - a['x0']) > 34 or (b['x1'] - b['x0']) > 34:
                    continue
                merged = {
                    'x0': min(a['x0'], b['x0']), 'x1': max(a['x1'], b['x1']),
                    'y0': a['y0'], 'y1': b['y1'],
                    't': f"{a['t'].strip()}/{b['t'].strip()}",
                }
                ws = [w for idx, w in enumerate(ws) if idx not in (i, j)] + [merged]
                changed = True
                break
            if changed:
                break
    if not ws:
        return ''
    ws.sort(key=lambda w: ((w['y0'] + w['y1']) / 2, w['x0']))
    lines = []
    for w in ws:
        cy = (w['y0'] + w['y1']) / 2
        if lines and abs(cy - lines[-1]['cy']) <= 3.2:
            lines[-1]['ws'].append(w)
        else:
            lines.append({'cy': cy, 'ws': [w]})
    return '\n'.join(_join_words(l['ws']) for l in lines if l['ws'])


def lines_to_text(lines):
    return cell_text_from_words([w for l in lines for w in l['ws']])


def find_header_rows(words):
    """Find table header lines containing Question + Answer (and Marks)."""
    lines = group_lines(words, tol=5)
    headers = []
    for ln in lines:
        toks = [w['t'].lower().strip('.,:') for w in ln['ws']]
        if 'question' in toks and 'answer' in toks:
            headers.append(ln)
    return headers


def parse_text_table_page(pg):
    """Parse mark-scheme tables on one readable text page into rows."""
    words = rot_words(pg)
    if not words:
        return []
    vs, hs = page_borders(pg)
    headers = find_header_rows(words)
    rows_out = []
    if not headers:
        return rows_out
    for hi, hdr in enumerate(headers):
        hy = hdr['cy']
        next_hy = headers[hi + 1]['cy'] if hi + 1 < len(headers) else 1e9
        # vertical borders crossing the header line (cells are drawn as per-row
        # rects, so one cell-height segment per column border is enough)
        vx = cluster([v['x'] for v in vs if v['y0'] - 2 <= hy <= v['y1'] + 2 and v['y1'] - v['y0'] > 6], 3.0)
        if len(vx) < 3:
            continue
        # horizontal borders spanning the table width between header and next header
        x0, x1 = vx[0], vx[-1]
        width = x1 - x0
        y_candidates = sorted({round(h['y'], 1) for h in hs if hy - 40 <= h['y'] < min(next_hy - 12, 1e9)})
        y_clusters = []
        for y in y_candidates:
            if y_clusters and y - y_clusters[-1][-1] <= 2.6:
                y_clusters[-1].append(y)
            else:
                y_clusters.append([y])
        hys = []
        for grp in y_clusters:
            ymid = sum(grp) / len(grp)
            segs = [h for h in hs if abs(h['y'] - ymid) <= 2.6 and h['x1'] > x0 and h['x0'] < x1]
            # union coverage of the table width
            clipped = sorted((max(h['x0'], x0), min(h['x1'], x1)) for h in segs)
            cov, cur_end = 0.0, None
            for a, b in clipped:
                if cur_end is None or a > cur_end:
                    cov += b - a
                    cur_end = b
                elif b > cur_end:
                    cov += b - cur_end
                    cur_end = b
            if cov >= 0.6 * width:
                hys.append(ymid)
        # header row bounds: border above header (or header y - 14) to first border below header text
        above = [y for y in hys if y < hy - 2]
        below = [y for y in hys if y > hy + 2]
        top = max(above) if above else hy - 14
        if not below:
            continue
        # row bands between consecutive borders from the one nearest below header text
        first_row_top = below[0]
        band_edges = [first_row_top] + below[1:]
        if len(band_edges) < 2:
            continue
        # column labels from header words
        labels = []
        cur_text, cur_x0, cur_x1 = None, None, None
        for w in sorted(hdr['ws'], key=lambda w: w['x0']):
            t = w['t'].lower()
            if cur_text is None:
                cur_text, cur_x0, cur_x1 = t, w['x0'], w['x1']
            elif w['x0'] - cur_x1 < 14:
                cur_text += ' ' + t
                cur_x1 = w['x1']
            else:
                labels.append((cur_text, (cur_x0 + cur_x1) / 2, w and w['x0']))
                cur_text, cur_x0, cur_x1 = t, w['x0'], w['x1']
        if cur_text is not None:
            labels.append((cur_text, (cur_x0 + cur_x1) / 2, None))
        col_names = [None] * (len(vx) - 1)
        for text, cx, _ in labels:
            if 'question' in text:
                name = 'question'
            elif 'answer' in text:
                name = 'answer'
            elif 'partial' in text:
                name = 'partial'
            elif 'guidance' in text:
                name = 'guidance'
            elif 'mark' in text:
                name = 'marks'
            else:
                name = None
            if not name:
                continue
            ci = None
            for i in range(len(vx) - 1):
                if vx[i] - 2 <= cx <= vx[i + 1] + 2:
                    ci = i
                    break
            if ci is not None and col_names[ci] is None:
                col_names[ci] = name
        # fallback positional names for unknown headers
        known_order = [c for c in col_names if c]
        defaults = ['question', 'answer', 'marks', 'partial', 'guidance']
        if not known_order:
            col_names = defaults[:len(vx) - 1]
        else:
            # fill gaps
            for i, c in enumerate(col_names):
                if c is None:
                    for d in defaults:
                        if d not in col_names:
                            col_names[i] = d
                            break
        if 'question' not in col_names or 'marks' not in col_names:
            continue
        # collect row cells
        for bi in range(len(band_edges) - 1):
            y0, y1 = band_edges[bi], band_edges[bi + 1]
            if y1 - y0 < 4:
                continue
            cells = [collections.defaultdict(list) for _ in range(len(vx) - 1)]
            for w in words:
                cyw = (w['y0'] + w['y1']) / 2
                if not (y0 - 0.5 <= cyw <= y1 + 0.5):
                    continue
                cxw = (w['x0'] + w['x1']) / 2
                ci = None
                for i in range(len(vx) - 1):
                    if vx[i] - 1 <= cxw <= vx[i + 1] + 1:
                        ci = i
                        break
                if ci is None:
                    continue
                cells[ci]['ws'].append(w)
            rec = {c: '' for c in ('question', 'answer', 'marks', 'partial', 'guidance')}
            for ci, name in enumerate(col_names):
                if not name:
                    continue
                ws = cells[ci]['ws']
                if not ws:
                    continue
                rec[name] = cell_text_from_words(ws)
            if not any(rec.values()):
                continue
            rec['source'] = 'text'
            rows_out.append(rec)
    return rows_out


# ---------------------------------------------------------------- readability / page classification


COMMON_RE = re.compile(r'\b(for|or|Accept|Allow|Answer|Marks|Question|Guidance|Partial|correct|final|answer|B1|M1|A1|their|score|award|work|seen|ignore|Do not)\b')


def page_is_readable_table(txt, rotation=0):
    if len(txt.strip()) < 80:
        return False
    if rotation:
        return False
    ctrl = sum(1 for c in txt if ord(c) < 32 and c not in '\n\r\t')
    # Indic / unrelated scripts indicate broken glyph mappings on some 2025 PDFs
    if any(0x0900 <= ord(c) <= 0x0DFF for c in txt):
        return False
    hits = len(COMMON_RE.findall(txt))
    return ctrl <= 5 and hits >= 3


def _page_has_table_header(pg):
    txt = pg.get_text()
    if len(txt.strip()) < 20:
        return False
    try:
        words = rot_words(pg)
    except Exception:
        return False
    return any({'question', 'answer'} <= {w['t'].lower().strip('.,:') for w in ln['ws']}
               for ln in group_lines(words, tol=5))


def find_notes_page(doc):
    """Index of the last front-matter page before the mark-scheme table starts.

    Matches 'mark scheme notes' / 'types of mark' / 'abbreviations' intro pages,
    but never a page that already contains a Question/Answer table header
    (2022 booklets put an abbreviations table on the page right before the marks).
    Returns -1 when no such front-matter page exists so page 1 is scanned too.
    """
    best = -1
    for i, pg in enumerate(doc):
        t = pg.get_text()
        if len(t) < 80:
            continue
        if _page_has_table_header(pg):
            continue
        tl = t.lower()
        if 'mark scheme notes' in tl or 'types of mark' in tl or 'abbreviations' in tl:
            best = i
    if best >= 0:
        return best
    # no front-matter keywords: stop just before the first table page
    for i, pg in enumerate(doc):
        if _page_has_table_header(pg):
            return i - 1
    return -1


# ---------------------------------------------------------------- label mapping


def canon_label(raw):
    """Normalize a MS question label to `N(a)(i)` form."""
    s = re.sub(r'\s+', '', str(raw or '')).replace('（', '(').replace('）', ')')
    if not s:
        return ''
    m = re.match(r'^(\d+)(.*)$', s)
    if not m:
        return s.lower()
    num, rest = m.group(1), m.group(2)
    if not rest:
        return num
    if rest.startswith('('):
        return num + rest.lower()
    # "12b" / "7b" style
    m2 = re.match(r'^([a-z])(?=\(|$)', rest.lower())
    if m2:
        return num + '(' + m2.group(1) + ')' + rest[1:].lower()
    return num + rest.lower()


def part_canon(question_number, label):
    tokens = re.findall(r'\(([^)]+)\)', str(label or ''))
    return canon_label(str(question_number) + ''.join(f'({t})' for t in tokens))


# ---------------------------------------------------------------- markscheme formatting


def format_markscheme(rec):
    parts = []
    if rec.get('answer'):
        parts.append('**Answer:** ' + rec['answer'].strip())
    if rec.get('marks'):
        parts.append('**Marks:** ' + rec['marks'].strip())
    if rec.get('partial'):
        parts.append('**Partial Marks:**\n' + rec['partial'].strip())
    if rec.get('guidance'):
        parts.append('**Guidance:**\n' + rec['guidance'].strip())
    return '\n\n'.join(parts).strip()


def merge_records(recs):
    """Merge rows sharing the same canonical label."""
    merged = None
    for r in recs:
        r = {k: clean_text(v) if isinstance(v, str) else v for k, v in r.items()}
        if merged is None:
            merged = dict(r)
            continue
        for k in ('answer', 'marks', 'partial', 'guidance'):
            a, b = merged.get(k, ''), r.get(k, '')
            if b and b != a:
                merged[k] = (a + '\n' + b).strip() if a else b
    return merged


# ---------------------------------------------------------------- per-paper extraction


def extract_paper(pid, force_vision=False, use_vision=True):
    data = json.load(open(f'{DATA_DIR}/{pid}.json'))
    # JSON parts by canonical label
    part_keys = []
    by_q = {}
    for q in data['questions']:
        qn = str(q.get('number', ''))
        for p in q.get('parts', []):
            key = part_canon(qn, p.get('label', ''))
            part_keys.append((key, qn, p))
            by_q.setdefault(qn, []).append(key)
    expected_keys = {k for k, _, _ in part_keys}

    pdfs = glob.glob(f'{PAPERS_DIR}/*/*/{pid}_MS.pdf')
    if not pdfs:
        return {'pid': pid, 'error': 'MS PDF not found'}
    pdf = pdfs[0]
    doc = fitz.open(pdf)
    notes_page = find_notes_page(doc)
    expected_labels = [k for k, _, _ in part_keys]

    raw_rows = []
    page_stats = []
    for pno in range(1, len(doc)):
        pg = doc[pno]
        txt = pg.get_text()
        has_images = bool(pg.get_images(full=True))
        if has_images and len(txt.strip()) < 200:
            # scanned / rendered page: notes images yield rows=[] under vision,
            # table scans yield rows — let the model decide instead of skipping.
            is_table_page = True
        elif pno <= notes_page:
            is_table_page = False
        else:
            words = rot_words(pg)
            header_lines = [ln for ln in group_lines(words, tol=5) if {'question', 'answer'} <= {w['t'].lower().strip('.,:') for w in ln['ws']}] if words else []
            # Some 2025 PDFs have broken header glyphs: fall back to the drawn
            # table grid (many cell-border rectangles) plus a text layer.
            is_table_page = bool(header_lines) or (len(txt.strip()) >= 80 and len(pg.get_drawings()) >= 30)
        if not is_table_page:
            continue
        if not use_vision:
            rows = parse_text_table_page(pg) if page_is_readable_table(txt, pg.rotation) else []
            page_stats.append({'page': pno + 1, 'mode': 'text', 'rows': len(rows)})
        else:
            rows = ocr_page(pg, pid, pno, expected_labels, force_vision)
            page_stats.append({'page': pno + 1, 'mode': 'vision', 'rows': len(rows)})
        raw_rows.extend(rows)

    # merge rows by canonical question label (continuation rows: question == '')
    merged_by_label = {}
    last_key = None
    warnings = []
    for r in raw_rows:
        qraw = (r.get('question') or '').strip()
        if not qraw:
            if last_key:
                merged_by_label[last_key].append(r)
            continue
        # some rows print multiple labels? split on '/' or ',' if it yields valid labels
        key = canon_label(qraw)
        if not key:
            continue
        last_key = key
        merged_by_label.setdefault(key, []).append(r)

    # map to JSON parts
    out = {}  # json key -> record
    used_ms = set()
    # exact matches
    for key, recs in merged_by_label.items():
        if key in expected_keys:
            out[key] = merge_records(recs)
            used_ms.add(key)
    # bare number rows -> single-part questions / label-less JSON parts
    for key, recs in merged_by_label.items():
        if key in used_ms or not key.isdigit():
            continue
        qparts = by_q.get(key, [])
        if len(qparts) == 1:
            out[qparts[0]] = merge_records(recs)
            used_ms.add(key)
        elif len(qparts) > 1:
            # MS prints the whole question on one row (rare): attach to first part + warn
            out.setdefault(qparts[0], merge_records(recs))
            used_ms.add(key)
            warnings.append(f'bare MS label {key} covers {len(qparts)} JSON parts')
    # MS label with tokens but JSON part has no label / different
    for key, recs in merged_by_label.items():
        if key in used_ms:
            continue
        m = re.match(r'^(\d+)(\(.+\))$', key)
        if not m:
            continue
        qn = m.group(1)
        qparts = by_q.get(qn, [])
        # JSON single part with empty label like '2' while MS has '2(a)'
        if len(qparts) == 1 and not re.search(r'\(', qparts[0][len(qn):]):
            out[qparts[0]] = merge_records(recs)
            used_ms.add(key)

    # OCR letter misreads (e.g. printed 17(c) read as 17(e)): remap when the
    # canonical label differs from exactly one still-unmatched expected key in
    # a single character.
    for key in list(merged_by_label.keys()):
        if key in used_ms or key in expected_keys:
            continue
        cands = [k for k in expected_keys
                 if k not in out and len(k) == len(key)
                 and sum(a != b for a, b in zip(k, key)) == 1]
        if len(cands) == 1:
            out[cands[0]] = merge_records(merged_by_label[key])
            used_ms.add(key)
            warnings.append(f'remapped MS label {key} -> {cands[0]}')

    missing = [k for k in expected_keys if k not in out or not out[k]]
    extra = sorted({k for k in merged_by_label if k not in expected_keys and not k.isdigit() and k not in used_ms})

    # build markscheme per part
    schemes = {}
    for key, qn, p in part_keys:
        rec = out.get(key)
        if rec:
            ms = format_markscheme(rec)
            if ms:
                schemes[key] = ms

    # write into JSON parts
    written = 0
    for key, qn, p in part_keys:
        if key in schemes:
            p['markscheme'] = schemes[key]
            written += 1
        elif 'markscheme' in p and not schemes.get(key):
            # keep previous markscheme if extraction failed? mark stale
            pass

    return {
        'pid': pid,
        'pdf': pdf,
        'notesPage': notes_page + 1,
        'pages': page_stats,
        'jsonParts': len(part_keys),
        'matchedParts': written,
        'missing': missing,
        'extra': extra,
        'warnings': warnings,
        'schemes': schemes,
        'rows': raw_rows,
        'data': data,
    }


def ocr_page(pg, pid, pno, expected_labels, force=False):
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache_path = f'{CACHE_DIR}/{pid}_p{pno + 1}.json'
    if not force and os.path.exists(cache_path):
        try:
            cached = json.load(open(cache_path))
            if isinstance(cached, list):
                return cached
        except Exception:
            pass
    pix = pg.get_pixmap(dpi=170)
    png = pix.tobytes('png')
    rows = call_llm_vision(png, vision_prompt(pid, pno + 1, expected_labels))
    json.dump(rows, open(cache_path, 'w'), ensure_ascii=False, indent=1)
    return rows


def process_one(pid, args):
    res = extract_paper(pid, force_vision=args.force_vision, use_vision=not args.no_vision)
    if 'error' in res:
        return pid, res
    if args.write and res['matchedParts']:
        with open(f'{DATA_DIR}/{pid}.json', 'w', encoding='utf-8') as f:
            # Match the converter's on-disk style (indent=1) so diffs only show
            # the added markscheme fields.
            json.dump(res['data'], f, ensure_ascii=False, indent=1)
            f.write('\n')
    return pid, res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--papers', default='', help='comma separated paper ids; empty = all 0580')
    ap.add_argument('--write', action='store_true')
    ap.add_argument('--force-vision', action='store_true', help='ignore page OCR cache')
    ap.add_argument('--no-vision', action='store_true')
    ap.add_argument('--workers', type=int, default=6)
    ap.add_argument('--report', default=REPORT_DEFAULT)
    args = ap.parse_args()

    if args.papers:
        pids = [p.strip() for p in args.papers.split(',') if p.strip()]
    else:
        pids = sorted(os.path.basename(f)[:-5] for f in glob.glob(f'{DATA_DIR}/0580_*.json'))
    os.makedirs(os.path.dirname(args.report) or '.', exist_ok=True)
    summary = []
    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(process_one, pid, args): pid for pid in pids}
        for fut in concurrent.futures.as_completed(futs):
            pid, res = fut.result()
            if 'error' in res:
                print(f'[ERR] {pid}: {res["error"]}', flush=True)
                summary.append({'pid': pid, 'error': res['error']})
                continue
            vision_pages = sum(1 for p in res['pages'] if p['mode'].startswith('vision'))
            print(f"{pid}: {res['matchedParts']}/{res['jsonParts']} parts, missing={len(res['missing'])}, extra={len(res['extra'])}, visionPages={vision_pages}", flush=True)
            summary.append({
                'pid': pid, 'pdf': res['pdf'], 'notesPage': res['notesPage'],
                'pages': res['pages'], 'jsonParts': res['jsonParts'],
                'matchedParts': res['matchedParts'], 'missing': res['missing'],
                'extra': res['extra'], 'warnings': res['warnings'],
                'errors': [],
            })
            for miss in res['missing']:
                q = res['data']['questions']
                # keep detail simple
    total_parts = sum(s.get('jsonParts', 0) for s in summary)
    total_matched = sum(s.get('matchedParts', 0) for s in summary)
    report = {'papers': summary, 'totalParts': total_parts, 'matchedParts': total_matched, 'elapsedSec': round(time.time() - t0, 1)}
    json.dump(report, open(args.report, 'w'), ensure_ascii=False, indent=1)
    print(f'TOTAL {total_matched}/{total_parts} parts in {len(summary)} papers ({report["elapsedSec"]}s) -> {args.report}')


if __name__ == '__main__':
    main()
