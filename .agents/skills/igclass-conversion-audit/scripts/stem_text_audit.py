#!/usr/bin/env python3
"""Check whether shared stem text was left inside part (a) / whether a standalone
question's stem diagram is dropped by the importer (OCR cached lines vs JSON).

For each paper in modules/igclass/server/data/papers:
  * composite questions: lines printed ABOVE the printed "(a)" marker (within the
    question's QP rect) are collected from tmp/qa-<SUBJ>/ocr/<pid>.json; every
    leading paragraph of part(a).text is matched against those lines. A match
    that is not already in question.stem is flagged `stem-in-a`.

Usage: python3 stem_text_audit.py 0580_w25_12 [...] | --all-2025
Exit code 1 when any candidate is found.
"""
import glob, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
PAPER_DIR = os.path.join(ROOT, 'modules/igclass/server/data/papers')
OVERLAY_DIR = os.path.join(ROOT, 'modules/igclass/papers')


def qa_dir(pid, kind):
    """按试卷学科分目录：tmp/qa-<SUBJ>/<kind>（0580 与历史 tmp/qa-0580 相同）。"""
    subj = str(pid or '').split('_')[0] or '0580'
    return os.path.join(ROOT, 'tmp', f'qa-{subj}', kind)


def ocr_dir(pid=None):
    return os.environ.get('QA_OCR_DIR') or qa_dir(pid, 'ocr')

STOP = set('the a an and or of to in on for is are be as at by with from that this it its has have not no so if then than each more most such can may will would should could into out up down over under about which who whom whose what when where why how all any both either neither one two three four five six seven eight nine ten'.split())
VERBS = re.compile(r'^(Find the value of|Work out|Solve|Simplify|Factorise|Expand|Write down|Calculate|Find|Evaluate|Express|Give)\b')


def load_overlay(pid):
    hits = glob.glob(os.path.join(OVERLAY_DIR, '**', f'{pid}.answers.json'), recursive=True)
    return json.load(open(hits[0], encoding='utf8')) if hits else None


def qrects(overlay, q):
    out = []
    for p in overlay.get('parts', []):
        if str(p.get('q')) == str(q):
            for r in (p.get('qp') or {}).get('rects') or []:
                k = (r['page'], round(r['x0'], 1), round(r['y0'], 1), round(r['x1'], 1), round(r['y1'], 1))
                if all((x['page'], round(x['x0'], 1), round(x['y0'], 1), round(x['x1'], 1), round(x['y1'], 1)) != k for x in out):
                    out.append(r)
    return out


def content(t):
    t = re.sub(r'\\[a-zA-Z]+', ' ', t or '').replace('$', ' ').replace('**', ' ')
    return [w for w in re.findall(r'[a-zA-Z0-9]+', t.lower()) if len(w) >= 3 and w not in STOP and not w.isdigit()]


def lines_in(oc, rects):
    out = []
    for r in rects:
        pg = next((x for x in oc['pages'] if x['page'] == r['page']), None)
        if not pg:
            continue
        for l in pg['lines']:
            if l['y'] + l['h'] >= r['y0'] - 2 and l['y'] <= r['y1'] + 2 and l['x'] + l['w'] >= r['x0'] - 2 and l['x'] <= r['x1'] + 2:
                k = (round(l['x'], 1), round(l['y'], 1), l['t'])
                if all((round(x['x'], 1), round(x['y'], 1), x['t']) != k for x in out):
                    out.append(l)
    return out


def scan(pid):
    pj = json.load(open(os.path.join(PAPER_DIR, pid + '.json'), encoding='utf8'))
    ocr_p = os.path.join(ocr_dir(pid), pid + '.json')
    oc = json.load(open(ocr_p, encoding='utf8')) if os.path.exists(ocr_p) else None
    ov = load_overlay(pid)
    flags = []
    for q in pj.get('questions', []):
        qn = str(q['number'])
        parts = q.get('parts') or []
        if len(parts) < 2:
            continue
        if not oc or not ov:
            continue
        a = parts[0]
        paras = [x.strip() for x in re.split(r'\n\s*\n', a.get('text') or '') if x.strip()]
        ls = lines_in(oc, qrects(ov, qn))
        if paras and ls:
            amarks = [l for l in ls if re.match(r'^\s*[\(\[\{]a[\)\]\}]', l['t'])]
            if amarks:
                ya = min(l['y'] for l in amarks)
                above = []
                for l in ls:
                    if l['y'] + l['h'] > ya + 1 or l['y'] < 55:
                        continue
                    t = l['t'].strip()
                    if re.fullmatch(r'[\(\[]?\d+[\)\]]?', t) or re.fullmatch(r'\[\d+\]', t):
                        continue
                    t2 = re.sub(r'^' + re.escape(qn) + r'\b[\s.)]*', '', t)
                    if t2.strip():
                        above.append(t2)
                if above:
                    ocr_words = set()
                    for t in above:
                        ocr_words |= set(content(t))
                    stem = (q.get('stem') or '').strip()
                    stem_words = set(content(stem))
                    for para in paras[:-1] if len(paras) > 1 else []:
                        if para.lstrip().startswith('|'):
                            continue
                        pw = set(content(para))
                        if len(pw) < 2:
                            continue
                        cov = len(pw & ocr_words) / len(pw)
                        if cov >= 0.7:
                            if not (stem and len(pw & stem_words) / len(pw) >= 0.6):
                                flags.append({'q': qn, 'kind': 'stem-in-a', 'detail': para[:120], 'cov': round(cov, 2)})
                            break
                        break
    return flags


if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['--all-2025']:
        pids = sorted(os.path.basename(f)[:-5] for f in glob.glob(os.path.join(PAPER_DIR, '0580_*25_*.json')))
    else:
        pids = args
    found = {}
    for pid in pids:
        f = scan(pid)
        if f:
            found[pid] = f
    print(json.dumps(found, ensure_ascii=False, indent=1))
    sys.exit(1 if found else 0)
