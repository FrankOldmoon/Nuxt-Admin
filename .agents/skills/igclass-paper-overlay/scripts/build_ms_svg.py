#!/usr/bin/env python3
"""Build Mark Scheme page SVGs and per-part MS crop boxes for paper-check.

For each `<paperId>.answers.json` next to the source MS PDF:
1. Locate the MS PDF and extract answer-table rows with their full-width bboxes
   (merging split / continuation rows, including rows that continue on the next
   page into multiple crop rectangles).
2. Match overlay `parts` to MS rows (exact label -> single-part bare-number
   equivalence -> per-question ordered zip) and write `part.ms = { rects: [...] }`
   back into `<paperId>.answers.json`. Each rect carries `{page,x0,y0,x1,y1,w,h}`
   (`w`/`h` are full MS page dimensions for CSS cropping in the browser).
3. Render only the MS pages referenced by matched rects as gzipped SVG
   (`<paperId>_ms_svg/pNN.svg.gz`, real gzip with mtime=0, text_as_path=True).

Usage (from repo root):
  python3 .workbuddy/skills/igclass-paper-overlay/scripts/build_ms_svg.py \
    --papers 0580_s26_11
  python3 .workbuddy/skills/igclass-paper-overlay/scripts/build_ms_svg.py \
    --subjects igcse-0580
"""
import argparse
import collections
import glob
import gzip
import json
import os
import re

import pymupdf as fitz

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
PAPERS_ROOT = os.path.join(ROOT, 'modules', 'igclass', 'papers')
BACKUP_TAG = 'backup-answers-ms-batch-20261229'

MONTH_TO_SESSION = {
    'march': 'm',
    'june': 's',
    'november': 'w',
}

HEADER_ALIASES = {
    'question': 'question', 'answer': 'answer', 'marks': 'marks', 'mark': 'marks',
    'partial marks': 'partial', 'partial mark': 'partial', 'guidance': 'guidance',
}


def squash(s):
    return re.sub(r'\s+', ' ', (s or '').replace('\u00a0', ' ')).strip()


def norm_label(s):
    return (s or '').replace(' ', '').lower()


def norm_ms_q(q):
    q = re.sub(r'^\s*question\s*', '', q or '', flags=re.I)
    q = re.sub(r'\s+', '', q).strip('.')
    m = re.match(r'^(\d{1,2})(.*)$', q)
    if not m:
        return None
    return int(m.group(1)), norm_label(m.group(2))


def subject_dir_name(subject):
    # Accept both `igcse-0580` and `igcse_0580`.
    return subject.replace('-', '_')


def parse_paper_pdf_file_name(file_name):
    """Mirror modules/igclass/server/utils/paperPdf.ts parsePaperPdfFileName.

    Returns (paper_id, kind) or None. Supports:
      0580_s24_42_QP.pdf            code_session_component_kind
      9231_s22_qp_13.pdf            code_session_kind_component
      970963_2022_June2022_qp.pdf   code+component, year, month+year, kind
    Case-insensitive; third form validates that year/month-year agree.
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


def find_ms_pdf(directory, paper_id):
    for f in sorted(glob.glob(os.path.join(directory, '*.pdf'))):
        parsed = parse_paper_pdf_file_name(f)
        if paper_id.startswith('9709_s24_'):
            from alevel_sources import verified_source
            parsed = verified_source(f, parsed)
        if parsed and parsed[0].lower() == paper_id.lower() and parsed[1] == 'ms':
            return f
    return None


def subject_slug(json_path):
    rel = os.path.relpath(json_path, PAPERS_ROOT)
    top = rel.split(os.sep)[0]
    return top[len('igcse_'):] if top.startswith('igcse_') else top


def backup_json(json_path):
    subj = subject_slug(json_path)
    tag = 'backup-answers-ms-batch-20261230' if subj.startswith('alevel_') else BACKUP_TAG
    bdir = os.path.join(ROOT, 'tmp', 'qa-' + subj.replace('_', '-'), tag)
    os.makedirs(bdir, exist_ok=True)
    dst = os.path.join(bdir, os.path.basename(json_path))
    if not os.path.exists(dst):
        with open(json_path, 'rb') as src, open(dst, 'wb') as out:
            out.write(src.read())


def row_y_bounds(row):
    cells = [c for c in row.cells if c]
    if not cells:
        return None
    y0 = min(c[1] for c in cells)
    y1 = max(c[3] for c in cells)
    return y0, y1


def extract_ms_rows(doc):
    """Return ordered MS row records: {qkey, qraw, rects:[rect...], _last_rect, _last_page}."""
    out = []
    for pno, pg in enumerate(doc):
        page_no = pno + 1
        pw, ph = pg.rect.width, pg.rect.height
        try:
            tables = pg.find_tables().tables
        except Exception:
            tables = []
        last_on_page = None  # {rec, rect} — last active rect on this page
        for t in tables:
            extracted = t.extract()
            rows = t.rows
            if not extracted or not rows:
                continue
            hi = None
            hdr_txt = hdr_boxes = None
            for ri in range(len(rows)):
                txtrow = extracted[ri] if ri < len(extracted) else []
                names = [squash(x).lower() for x in txtrow]
                if any(x == 'question' or x.endswith('estion') for x in names) and any('nswer' in x for x in names):
                    hi, hdr_txt, hdr_boxes = ri, txtrow, rows[ri].cells
                    break
            if hi is None:
                continue
            fields = []
            for ci, txt in enumerate(hdr_txt):
                name = squash(txt).lower()
                key = HEADER_ALIASES.get(name)
                if not key:
                    if name.endswith('estion'):
                        key = 'question'
                    elif 'nswer' in name:
                        key = 'answer'
                box = hdr_boxes[ci] if ci < len(hdr_boxes) else None
                if key and box:
                    fields.append([key, box[0], box[2]])
            for i, f in enumerate(fields):
                f[2] = fields[i + 1][1] - 1 if i + 1 < len(fields) else t.bbox[2] + 2
            if not any(f[0] == 'question' for f in fields):
                continue

            def field_for_x(x):
                for k, x0, x1 in fields:
                    if x0 - 3 <= x <= x1:
                        return k
                return None

            for ri in range(hi + 1, len(rows)):
                txtrow = extracted[ri] if ri < len(extracted) else []
                boxes = rows[ri].cells
                yb = row_y_bounds(rows[ri])
                if not yb:
                    continue
                rec_cells = collections.defaultdict(list)
                for ci, txt in enumerate(txtrow):
                    if not txt or not txt.strip():
                        continue
                    box = boxes[ci] if ci < len(boxes) else None
                    if not box:
                        continue
                    cx = (box[0] + box[2]) / 2
                    fld = field_for_x(cx) or field_for_x(box[0] + 1)
                    if fld:
                        rec_cells[fld].append(txt.strip('\n'))
                qraw = squash('\n'.join(p for p in rec_cells['question'] if p))
                body_txt = squash(' '.join(
                    ' '.join(v) for k, v in rec_cells.items() if k != 'question'
                ))
                if qraw.lower() == 'question':
                    continue
                if not qraw and not body_txt:
                    # Empty shadow row produced by table border splitting: skip.
                    continue
                y0, y1 = yb
                rect = {
                    'page': page_no,
                    'x0': round(t.bbox[0], 1), 'y0': round(y0, 1),
                    'x1': round(t.bbox[2], 1), 'y1': round(y1, 1),
                    'w': round(pw, 1), 'h': round(ph, 1),
                }
                qkey = norm_ms_q(qraw)
                if qkey:
                    item = {'qkey': qkey, 'qraw': qraw, 'rects': [rect]}
                    out.append(item)
                    last_on_page = item
                else:
                    # Label-less row: continuation of the previous MS row (either
                    # on the same page or at the top of the next page).
                    target = last_on_page or (out[-1] if out else None)
                    if target is None:
                        continue
                    if last_on_page is not None and target['rects']:
                        last_rect = target['rects'][-1]
                        last_rect['y1'] = round(max(last_rect['y1'], y1), 1)
                        last_rect['y0'] = round(min(last_rect['y0'], y0), 1)
                    else:
                        target['rects'].append(rect)
                        last_on_page = target
    return out


def match_parts_to_ms(parts, ms_rows):
    """Assign each part index a matched MS row (or None)."""
    by_part = {}
    used_rows = set()
    parts_by_q = collections.defaultdict(list)
    rows_by_q = collections.defaultdict(list)
    for idx, p in enumerate(parts):
        parts_by_q[p['q']].append(idx)
    for ri, r in enumerate(ms_rows):
        if r['qkey']:
            rows_by_q[r['qkey'][0]].append(ri)

    # Pass 1: exact (question number, normalised label) in file order.
    for idx, p in enumerate(parts):
        want = (p['q'], norm_label(p.get('label', '')))
        for ri in rows_by_q.get(p['q'], []):
            if ri in used_rows:
                continue
            if ms_rows[ri]['qkey'] == want:
                by_part[idx] = ri
                used_rows.add(ri)
                break

    # Pass 2: bare-number MS row `8` <-> single part `8(a)` (or vice versa),
    # only when that question has exactly 1 part and 1 candidate MS row left.
    for qn, pidxs in parts_by_q.items():
        if len(pidxs) != 1 or pidxs[0] in by_part:
            continue
        idx = pidxs[0]
        plbl = norm_label(parts[idx].get('label', ''))
        candidates = [ri for ri in rows_by_q.get(qn, []) if ri not in used_rows]
        if len(candidates) != 1:
            continue
        mlbl = ms_rows[candidates[0]]['qkey'][1]
        if (plbl == '(a)' and mlbl == '') or (plbl == '' and mlbl == '(a)'):
            by_part[idx] = candidates[0]
            used_rows.add(candidates[0])

    # Pass 3: remaining parts and unused MS rows of the same question zip in order.
    for qn, pidxs in parts_by_q.items():
        rem_p = [i for i in pidxs if i not in by_part]
        if not rem_p:
            continue
        rem_r = [ri for ri in rows_by_q.get(qn, []) if ri not in used_rows]
        if rem_p and len(rem_p) == len(rem_r):
            for i, ri in zip(rem_p, rem_r):
                by_part[i] = ri
                used_rows.add(ri)

    return by_part


def build_paper(json_path, render_svg=True):
    paper_id = os.path.basename(json_path)[:-len('.answers.json')]
    directory = os.path.dirname(json_path)
    ms_pdf = find_ms_pdf(directory, paper_id)
    with open(json_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    parts = data.get('parts') or []
    if not ms_pdf:
        print(f'[skip] {paper_id}: MS PDF not found')
        return 0, 0, 0

    doc = fitz.open(ms_pdf)
    ms_rows = extract_ms_rows(doc)
    matched = match_parts_to_ms(parts, ms_rows)
    if not matched:
        print(f'[skip] {paper_id}: no MS rows matched ({len(parts)} parts)')
        return 0, len(parts), 0
    needed_pages = set()
    for idx, p in enumerate(parts):
        ri = matched.get(idx)
        if ri is None or not ms_rows[ri]['rects']:
            p.pop('ms', None)
            continue
        rects = ms_rows[ri]['rects']
        p['ms'] = {'rects': rects}
        for r in rects:
            needed_pages.add(r['page'])

    new_text = json.dumps(data, ensure_ascii=False, indent=1)
    old_text = new_text
    with open(json_path, 'r', encoding='utf-8') as f:
        old_text = f.read()
    if old_text.strip() != new_text.strip():
        backup_json(json_path)
        with open(json_path, 'w', encoding='utf-8') as f:
            f.write(new_text)

    svg_dir = os.path.join(directory, f'{paper_id}_ms_svg')
    written = 0
    if render_svg:
        os.makedirs(svg_dir, exist_ok=True)
        for pno in sorted(needed_pages):
            out_path = os.path.join(svg_dir, f'p{pno:02d}.svg.gz')
            if os.path.exists(out_path):
                continue
            svg = doc[pno - 1].get_svg_image(text_as_path=True)
            raw = gzip.compress(svg.encode('utf-8'), mtime=0)
            assert raw[:2] == b'\x1f\x8b', 'expected real gzip header'
            with open(out_path, 'wb') as f:
                f.write(raw)
            written += 1
        # Remove stale SVG pages no longer referenced.
        for old in glob.glob(os.path.join(svg_dir, 'p*.svg.gz')):
            m = re.search(r'p(\d+)\.svg\.gz$', old)
            if m and int(m.group(1)) not in needed_pages:
                os.remove(old)

    print(f'[ok] {paper_id}: matched {len(matched)}/{len(parts)} parts, MS pages {len(needed_pages)} (new SVG {written})')
    return len(matched), len(parts), written


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--subjects', default='igcse-0580', help='comma list: igcse-0580, igcse-0620 or all-igcse')
    ap.add_argument('--papers', default='', help='comma list of paper ids, e.g. 0580_s26_11')
    ap.add_argument('--no-svg', action='store_true', help='only update answers JSON ms rects')
    args = ap.parse_args()

    paths = []
    if args.papers:
        for pid in [s.strip() for s in args.papers.split(',') if s.strip()]:
            found = glob.glob(os.path.join(PAPERS_ROOT, '*', '*', '*', f'{pid}.answers.json'))
            paths.extend(found)
    else:
        subs = [s.strip() for s in args.subjects.split(',') if s.strip()]
        dirs = []
        for sub in subs:
            if sub == 'all-igcse':
                dirs.extend(glob.glob(os.path.join(PAPERS_ROOT, 'igcse_*')))
            else:
                dirs.append(os.path.join(PAPERS_ROOT, subject_dir_name(sub)))
        for d in dirs:
            paths.extend(glob.glob(os.path.join(d, '**', '*.answers.json'),
                                     recursive=True))

    paths = sorted(set(paths))
    print(f'processing {len(paths)} papers')
    tot_m = tot_p = tot_w = 0
    for jp in paths:
        m, p, w = build_paper(jp, render_svg=not args.no_svg)
        tot_m += m
        tot_p += p
        tot_w += w
    print(f'total matched {tot_m}/{tot_p}, new MS SVG pages {tot_w}')


if __name__ == '__main__':
    main()
