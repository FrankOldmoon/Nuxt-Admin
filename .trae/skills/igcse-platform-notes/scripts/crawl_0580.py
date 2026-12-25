#!/usr/bin/env python3
"""Crawl public IGCSE 0580 Mathematics study materials from researched platforms into
per-chapter folders (one JSON per platform per chapter)."""
import ssl, urllib.request, json, os, re, time, hashlib
from bs4 import BeautifulSoup
import fitz

ROOT = '/Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass'
OUT = os.path.join(ROOT, 'modules/igclass/papers/igcse_0580/notes')
CACHE = '/private/tmp/cs-materials/cache_math'
os.makedirs(CACHE, exist_ok=True)
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
FETCHED_AT = '2026-12-25'

_CH_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'math-chapters.json')
if not os.path.exists(_CH_PATH):
    _CH_PATH = '/private/tmp/cs-materials/math-chapters.json'
CHAPTERS = json.load(open(_CH_PATH, encoding='utf-8'))
CH = {c['code']: c for c in CHAPTERS}


def fetch_bytes(url, timeout=50, retries=2):
    key = hashlib.sha1(url.encode()).hexdigest()
    path = os.path.join(CACHE, key)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return open(path, 'rb').read()
    last = None
    for i in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-GB,en;q=0.9'})
            data = urllib.request.urlopen(req, timeout=timeout, context=CTX).read()
            open(path, 'wb').write(data)
            time.sleep(0.25)
            return data
        except Exception as e:
            last = e
            time.sleep(1.5 * (i + 1))
    raise last


def fetch_text(url, **kw):
    return fetch_bytes(url, **kw).decode('utf-8', 'ignore')


def clean(s):
    return re.sub(r'\s+', ' ', s or '').strip()


def extract_blocks(el, drop_tests_heading=False):
    blocks = []
    SKIP = {'script', 'style', 'svg', 'button', 'nav', 'footer', 'aside', 'form', 'noscript', 'img'}

    def walk(node):
        for ch in getattr(node, 'children', []):
            if getattr(ch, 'name', None) is None:
                continue
            if ch.name in SKIP:
                continue
            nm = ch.name
            if nm in ('h1', 'h2', 'h3', 'h4', 'h5'):
                t = clean(ch.get_text(' ', strip=True))
                if not t:
                    continue
                if drop_tests_heading and re.match(r'^(test yourself|practice questions)', t, re.I):
                    return
                blocks.append({'type': 'heading', 'level': nm, 'text': t})
            elif nm == 'p':
                t = clean(ch.get_text(' ', strip=True))
                if t:
                    blocks.append({'type': 'paragraph', 'text': t})
            elif nm == 'li':
                own = []
                for c in ch.children:
                    if getattr(c, 'name', None) in ('ul', 'ol'):
                        continue
                    own.append(c.get_text(' ', strip=True) if hasattr(c, 'get_text') else str(c))
                t = clean(' '.join(x for x in own if x))
                if t:
                    blocks.append({'type': 'list_item', 'text': t})
            elif nm == 'table':
                rows = []
                for tr in ch.find_all('tr'):
                    cells = [clean(c.get_text(' ', strip=True)) for c in tr.find_all(['th', 'td'])]
                    if any(cells):
                        rows.append(cells)
                if rows:
                    blocks.append({'type': 'table', 'rows': rows})
            elif nm == 'blockquote':
                t = clean(ch.get_text(' ', strip=True))
                if t:
                    blocks.append({'type': 'quote', 'text': t})
            elif nm in ('ul', 'ol', 'div', 'section', 'article', 'span', 'strong', 'em', 'a', 'sup', 'sub', 'figure', 'details', 'summary', 'mark'):
                walk(ch)
            else:
                t = clean(ch.get_text(' ', strip=True))
                if t and len(t) < 1200:
                    blocks.append({'type': 'text', 'text': t})

    walk(el)
    return blocks


def write_chapter_json(code, platform, payload):
    folder = os.path.join(OUT, CH[code]['folder'])
    os.makedirs(folder, exist_ok=True)
    data = {
        'platform': platform,
        'chapter_code': code,
        'chapter_title': CH[code]['title'],
        'chapter_folder': CH[code]['folder'],
        'fetched_at': FETCHED_AT,
    }
    data.update(payload)
    with open(os.path.join(folder, f'{platform}.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ---------------------------------------------------- Save My Exams (CIE 0580 Extended)
SME_BASE = 'https://www.savemyexams.com'
SME_SUB_DEFAULT = {
    ('number', 'fractions-toolkit'): 'C1.4',
    ('number', 'working-with-fdp'): 'C1.4',
    ('number', 'prime-factors-hcf-and-lcm'): 'C1.1',
    ('number', 'set-notation-and-venn-diagrams'): 'C1.2',
    ('number', 'percentages-toolkit'): 'C1.13',
    ('number', 'simple-and-compound-interest-growth-and-decay'): 'E1.17',
    ('number', 'surds'): 'E1.18',
    ('number', 'compound-measures'): 'C1.12',
    ('number', 'working-with-ratios'): 'C1.11',
    ('number', 'using-a-calculator'): 'C1.14',
    ('algebra-and-sequences', 'algebra-toolkit'): 'C2.1',
    ('algebra-and-sequences', 'algebraic-fractions'): 'E2.3',
    ('algebra-and-sequences', 'algebraic-roots-and-indices'): 'C2.4',
    ('algebra-and-sequences', 'expanding-and-factorising-brackets'): 'C2.2',
    ('algebra-and-sequences', 'rearranging-formula'): 'C2.2',
    ('algebra-and-sequences', 'forming-and-solving-equations'): 'C2.5',
    ('algebra-and-sequences', 'functions'): 'E2.13',
    ('algebra-and-sequences', 'proportion'): 'E2.8',
    ('algebra-and-sequences', 'quadratic-equations'): 'C2.5',
    ('algebra-and-sequences', 'sequences'): 'C2.7',
    ('algebra-and-sequences', 'simultaneous-equations'): 'C2.5',
    ('coordinate-geometry-and-graphs', 'differentiation'): 'E2.12',
    ('coordinate-geometry-and-graphs', 'quadratic-graphs'): 'C2.11',
    ('coordinate-geometry-and-graphs', 'real-life-graphs'): 'C2.9',
    ('coordinate-geometry-and-graphs', 'solving-and-graphing-inequalities'): 'C2.6',
    ('geometry', 'angles-in-polygons-and-parallel-lines'): 'C4.6',
    ('geometry', 'geometry-toolkit'): 'C4.1',
    ('lengths-areas-and-volumes', 'circles-arcs-and-sectors'): 'C5.3',
    ('lengths-areas-and-volumes', 'volume-and-surface-area'): 'C5.4',
    ('probability', 'conditional-probability'): 'E8.4',
    ('probability', 'probability-diagrams'): 'C8.3',
    ('pythagoras-and-trigonometry', '3d-pythagoras-and-trigonometry'): 'E6.6',
    ('pythagoras-and-trigonometry', 'sine-cosine-rule-and-area-of-triangles'): 'E6.5',
    ('pythagoras-and-trigonometry', 'trigonometric-graphs-and-equations'): 'E6.4',
    ('statistics', 'cumulative-frequency'): 'E9.6',
    ('statistics', 'histograms'): 'E9.7',
    ('statistics', 'scatter-graphs-and-correlation'): 'C9.5',
    ('vectors-and-transformations', 'transformations'): 'C7.1',
}
SME_PAGE = {
    ('number', 'number-toolkit'): {'types-of-number': 'C1.1', 'irrational-numbers': 'C1.1', 'mathematical-symbols': 'C1.5',
                                     'addition-and-subtraction': 'C1.6', 'multiplication-and-division': 'C1.6', 'negative-numbers': 'C1.6',
                                     'operations-with-decimals': 'C1.6', 'order-of-operations-bidmasbodmas': 'C1.6'},
    ('number', 'powers-roots-and-standard-form'): {'powers-and-roots': 'C1.3', 'laws-of-indices': 'C1.7',
                                                   'converting-to-and-from-standard-form': 'C1.8', 'operations-with-standard-form': 'C1.8'},
    ('number', 'rounding-estimation-and-bounds'): {'rounding-and-estimation': 'C1.9', 'upper-and-lower-bounds': 'C1.10'},
    ('number', 'time-currency-and-conversions'): {'time': 'C1.15', 'exchange-rates': 'C1.16', 'money-calculations': 'C1.16'},
    ('algebra-and-sequences', 'linear-equations-and-inequalities'): {'solving-linear-equations': 'C2.5', 'solving-linear-inequalities': 'C2.6'},
    ('coordinate-geometry-and-graphs', 'coordinate-geometry'): {'coordinate-geometry': 'C3.1', 'coordinates': 'C3.1',
                                                                  'gradient-of-a-line': 'C3.3', 'length-of-a-line': 'E3.4'},
    ('coordinate-geometry-and-graphs', 'further-graphs-and-tangents'): {'drawing-graphs-from-tables': 'C3.2', 'types-of-graphs': 'C2.10',
                                                                        'solving-equations-from-graphs': 'C2.10', 'finding-gradients-of-tangents': 'E2.12'},
    ('coordinate-geometry-and-graphs', 'linear-graphs'): {'drawing-straight-line-graphs': 'C3.2', 'parallel-lines': 'C3.6',
                                                           'perpendicular-lines': 'E3.7', 'straight-lines-y-equals-mx-plus-c': 'C3.5'},
    ('geometry', 'bearings-constructions-and-scale-drawings'): {'bearings': 'C4.3', 'constructing-a-triangle': 'C4.2', 'scale': 'C4.3'},
    ('geometry', 'circle-theorems'): {'angle-in-a-semicircle': 'E4.7', 'angles-at-centre-and-circumference': 'E4.7',
                                      'cyclic-quadrilaterals': 'E4.7', 'chords-and-tangents': 'E4.8', 'segment-theorems': 'E4.8',
                                      'the-alternate-segment-theorem': 'E4.8'},
    ('geometry', 'geometry-toolkit'): {'2d-shapes': 'C4.1', '3d-shapes': 'C4.1', 'lines-of-symmetry': 'C4.5',
                                       'planes-of-symmetry': 'C4.5', 'rotational-symmetry': 'C4.5',
                                       'squared-and-cubic-units': 'C5.1', 'unit-conversions': 'C5.1'},
    ('lengths-areas-and-volumes', 'area-and-perimeter'): {'area': 'C5.2', 'perimeter': 'C5.2',
                                                           'problem-solving-with-areas': 'C5.2', 'adding-and-subtracting-areas': 'C5.5'},
    ('lengths-areas-and-volumes', 'congruence-and-similarity'): {'congruence': 'C4.4', 'similarity': 'C4.4',
                                                                 'similar-shapes': 'C4.4', 'similar-areas-and-volumes': 'C5.4'},
    ('probability', 'basic-probability'): {'basic-probability': 'C8.1', 'possibility-sample-space-diagrams': 'C8.1',
                                           'relative-and-expected-frequency': 'C8.2'},
    ('pythagoras-and-trigonometry', 'right-angled-triangles'): {'pythagoras-theorem': 'C6.1', 'sohcahtoa': 'E6.2',
                                                                 'elevation-and-depression': 'E6.2', 'exact-trig-values': 'E6.3'},
    ('statistics', 'averages-and-range'): {'discrete-and-continuous-data': 'C9.1', 'mean-median-and-mode': 'C9.3',
                                           'averages-from-tables': 'C9.3', 'averages-from-grouped-data': 'C9.3',
                                           'calculations-with-the-mean': 'C9.3', 'range-and-interquartile-range': 'C9.3',
                                           'comparing-distributions': 'E9.3'},
    ('statistics', 'statistical-diagrams'): {'bar-charts-and-pictograms': 'C9.4', 'pie-charts': 'C9.4', 'stem-and-leaf-diagrams': 'C9.4',
                                             'comparing-statistical-diagrams': 'C9.2', 'working-with-statistical-diagrams': 'C9.2'},
    ('vectors-and-transformations', 'vectors'): {'introduction-to-vectors': 'E7.2', 'representing-vectors-as-diagrams': 'E7.2',
                                                 'magnitude-of-a-vector': 'E7.3', 'finding-vector-paths': 'E7.4',
                                                 'position-and-displacement-vectors': 'E7.4', 'problem-solving-with-vectors': 'E7.4'},
}


def sme_math_code(sub, page):
    if (sub, page) in SME_PAGE:
        return SME_PAGE[(sub, page)].get(page)
    if (sub, page) in SME_PAGE and page not in SME_PAGE[(sub, page)]:
        return None
    default = SME_SUB_DEFAULT.get((sub, page)) if False else SME_SUB_DEFAULT.get((sub, page))
    # SME_SUB_DEFAULT is keyed by (topic, subtopic)
    return None


def sme_code(topic, sub, page):
    override = SME_PAGE.get((topic, sub))
    if override:
        return override.get(page)
    return SME_SUB_DEFAULT.get((topic, sub))


def crawl_sme():
    html = fetch_text('https://www.savemyexams.com/igcse/maths/cie/25/extended/revision-notes/', timeout=60)
    soup = BeautifulSoup(html, 'html.parser')
    links = sorted({a['href'].split('?')[0] for a in soup.find_all('a', href=True)
                    if '/igcse/maths/cie/25/extended/revision-notes/' in a['href']})
    items_by_ch = {c['code']: [] for c in CHAPTERS}
    seen = set()
    unmapped = []
    for l in links:
        parts = [p for p in l.split('/revision-notes/')[-1].split('/') if p]
        if len(parts) < 3:
            continue
        topic, sub, page = parts[0], parts[1], parts[2]
        code = sme_code(topic, sub, page)
        if not code or code not in CH:
            unmapped.append((topic, sub, page))
            continue
        full = l if l.startswith('http') else SME_BASE + l
        if full in seen:
            continue
        seen.add(full)
        try:
            ph = fetch_text(full, timeout=55)
        except Exception as e:
            print('SME FAIL', page, e, flush=True)
            continue
        psoup = BeautifulSoup(ph, 'html.parser')
        root = None
        for d in psoup.find_all('div'):
            if 'revision-note-content' in ' '.join(d.get('class') or []):
                root = d
                break
        if root is None:
            root = psoup.find('main')
        h1 = psoup.find('h1')
        title = clean(h1.get_text(' ', strip=True)) if h1 else page
        blocks = extract_blocks(root) if root else []
        cut = len(blocks)
        for i, b in enumerate(blocks):
            if b.get('type') == 'heading' and re.match(r'^Author\b', b.get('text', '')):
                cut = i
                break
        blocks = blocks[:cut]
        items_by_ch[code].append({'title': title, 'url': full, 'blocks': blocks})
        print('SME', code, title[:58], len(blocks), flush=True)
    print('SME unmapped pages:', len(unmapped), sorted(set(unmapped))[:30], flush=True)
    for c in CHAPTERS:
        code = c['code']
        items = items_by_ch[code]
        note = 'Free CIE IGCSE Maths (0580/0980) Extended revision notes from Save My Exams; mapped from SME subtopics to 0580 syllabus codes (approximate where SME combines/splits topics). Exam questions, flashcards and PDF downloads require subscription.' if items else 'No matching Save My Exams note mapped to this 0580 chapter.'
        write_chapter_json(code, 'savemyexams', {
            'platform_name': 'Save My Exams',
            'available': bool(items),
            'access': 'public_notes (exam questions & flashcards require subscription)',
            'exam_board': 'CIE IGCSE Mathematics 0580/0980 (Extended, 2025)',
            'material_type': 'revision_notes',
            'source_urls': [it['url'] for it in items],
            'items': items,
            'notes': note,
        })


# ---------------------------------------------------- ZNotes 0580 Extended PDF
ZNOTES_MATH_URL = 'https://notes.papacambridge.com/directories/CAIE/CAIE-notes/upload/cie-igcse-maths-0580-v3-znotes.pdf'
Z_MAP = {
    '1.1': 'C1.1', '1.2': 'C1.2', '1.3': 'C1.7', '1.4': 'C1.11', '1.5': 'C1.13', '1.6': 'C1.12',
    '2.1': 'C2.2', '2.2': 'C2.2', '2.3': 'C2.11', '2.4': 'C2.11', '2.5': 'C2.11', '2.6': 'E2.12',
    '2.7': 'C2.5', '2.8': 'C2.6', '2.10': 'C2.7', '2.11': 'C2.9', '2.12': 'C2.9', '2.13': 'E2.13',
    '3.1': 'C4.4', '3.2': 'C4.4', '3.3': 'C4.1', '3.4': 'C4.1', '3.5': 'C4.2', '3.6': 'C4.5', '3.7': 'C4.6', '3.8': 'C4.7',
    '4.1': 'C5.2', '4.2': 'C5.4', '4.3': 'C5.1',
    '5.1': 'C3.2', '5.2': 'C2.11',
    '6.1': 'C4.3', '6.2': 'C6.1', '6.3': 'E6.2', '6.4': 'E6.4', '6.5': 'E6.5',
    '7.1': 'E7.2', '7.2': 'C7.1',
    '8.1': 'C8.3', '8.2': 'E8.4',
    '9.1': 'E9.7', '9.2': 'C9.3', '9.3': 'E9.6', '9.4': 'E9.3', '9.5': 'C9.4', '9.6': 'C9.4', '9.7': 'C9.4', '9.8': 'C9.5',
}


def crawl_znotes_math():
    data = fetch_bytes(ZNOTES_MATH_URL, timeout=90, retries=2)
    doc = fitz.open(stream=data, filetype='pdf')
    text = '\n'.join(p.get_text() for p in doc)
    pat = re.compile(r'(?m)^([1-9]\.\d+)\s+([^\n]{2,70})$')
    matches = list(pat.finditer(text))
    items_by_ch = {c['code']: [] for c in CHAPTERS}
    for i, m in enumerate(matches):
        zcode = m.group(1)
        code = Z_MAP.get(zcode)
        if not code or code not in CH:
            continue
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        body = clean(text[start:end])
        if len(body) < 30:
            continue
        items_by_ch[code].append({
            'title': f'ZNotes {clean(m.group(0))}',
            'url': ZNOTES_MATH_URL,
            'blocks': [{'type': 'text', 'text': body}],
        })
    for c in CHAPTERS:
        code = c['code']
        items = items_by_ch[code]
        write_chapter_json(code, 'znotes', {
            'platform_name': 'ZNotes',
            'available': bool(items),
            'access': 'free_pdf',
            'exam_board': 'CIE IGCSE Mathematics 0580 (Extended; ZNotes 2020–22 syllabus summary, older edition)',
            'material_type': 'summarized_notes_pdf',
            'source_urls': [ZNOTES_MATH_URL] if items else [],
            'items': items,
            'notes': 'ZNotes 0580 Extended summarized notes PDF (chapter numbering differs from 0580 syllabus codes; sections mapped approximately, and some 0580 chapters are missing from the summary).' if items else 'No ZNotes section mapped to this 0580 chapter.',
        })


# ------------------------------------------- Seneca (Edexcel IGCSE Higher — related board)
SEN_RULES = [
    (r'^integers$|^definitions-and-terms$|^hcf-and-lcm$|^prime-numbers$|^reciprocals$', 'C1.1'),
    (r'^ordering-numbers$', 'C1.5'),
    (r'^the-four-rules-of-operations$|^hierarchy-of-operations$', 'C1.6'),
    (r'^standard-form(-2)?$', 'C1.8'),
    (r'^fractions$|^using-fractions$|^conversion$|^decimals(-2)?$|^comparing-and-converting-decimals$|recurring-decimals', 'C1.4'),
    (r'^square-numbers$', 'C1.3'),
    (r'^index-notation$|index-notation', 'C1.7'),
    (r'^advanced-indices$', 'C2.4'),
    (r'^surds$', 'E1.18'),
    (r'^sets$', 'C1.2'),
    (r'^percentages$|^percentage-change$|^percentages-in-finance$', 'C1.13'),
    (r'^compound-interest$', 'E1.17'),
    (r'^manipulating-ratios$', 'C1.11'),
    (r'^proportion$|^graphs-and-proportion$', 'E2.8'),
    (r'^rounding-and-significant-figures$|^estimation$', 'C1.9'),
    (r'upper-and-lower-bounds|limits-of-accuracy', 'C1.10'),
    (r'^algebra-basics$|^power-rules-and-collecting-terms$', 'C2.1'),
    (r'^expanding-brackets(-2)?$|^factorising-quadratics$|^rearranging-formulae$|^simple-formulae$|^proofs$|algebraic-proof', 'C2.2'),
    (r'^algebraic-fractions$', 'E2.3'),
    (r'^solving-linear-equations$|^simultaneous-linear-equations$|^solving-quadratics(-2)?$|simultaneous-equations|simulateous-quadratic|solving-equations', 'C2.5'),
    (r'inequalit', 'C2.6'),
    (r'^sequence-rules$|^finding-terms$|sequences', 'C2.7'),
    (r'^functions$|^composite-and-inverse$|end-of-topic-test-functions', 'E2.13'),
    (r'^sequence', 'C2.7'),
    (r'^plotting-graphs$|^straight-line-graphs$', 'C3.2'),
    (r'^properties-of-graphs$|^graphs-of-common-functions$|^transformations-of-graphs$', 'C2.10'),
    (r'^quadratic-graphs$|^graphs-of-polynomials$', 'C2.11'),
    (r'^practical-graphs$', 'C2.9'),
    (r'derivatives-of-functions|maxima-and-minima', 'E2.12'),
    (r'^angles-and-lines$|^angle-rules$|^angles-in-triangles$|^exam-style-questions-angles$|^polygons$', 'C4.6'),
    (r'^quadrilaterals$', 'C4.1'),
    (r'^congruence$|^scale-factor$', 'C4.4'),
    (r'enlargement|reflection', 'C7.1'),
    (r'^symmetry$|symmetry', 'C4.5'),
    (r'^measurements$|^standard-units$', 'C5.1'),
    (r'^time$', 'C1.15'),
    (r'^bearings$', 'C4.3'),
    (r'^speed$', 'C1.12'),
    (r'circle', 'C4.7'),
    (r'^pythagoras-theorem$', 'C6.1'),
    (r'^trigonometry$', 'E6.2'),
    (r'obtuse-angles|triangle-formulae|trigonometry-and-area', 'E6.5'),
    (r'^perimeter-of-2d-shapes$|^area-of-2d-shapes$', 'C5.2'),
    (r'^area-and-circumference-of-circle$', 'C5.3'),
    (r'^3d-shapes$|^surface-area$|^volume$|^exam-style-questions-volume$', 'C5.4'),
    (r'^vectors(-2)?$|vectors', 'E7.2'),
    (r'^transformations$|^rotations$|^translations-and-reflections$|^enlargements$|^effects-of-transformations$', 'C7.1'),
    (r'^basic-statistics$|^frequency-table$', 'C9.1'),
    (r'pictograms-bar-charts-and-pie-charts', 'C9.4'),
    (r'^histograms$', 'E9.7'),
    (r'cumulative-frequency', 'E9.6'),
    (r'^probability$|^theoretical-probability$|probability', 'C8.1'),
    (r'experimental-probability', 'C8.2'),
    (r'conditional-probability', 'E8.4'),
]


def sen_math_code(slug):
    if slug.startswith('end-of-topic') or slug.startswith('exam-style') or slug.startswith('end-of-topic-test'):
        return None
    for pat, code in SEN_RULES:
        if re.search(pat, slug):
            return code
    return None


def crawl_seneca_math():
    html = fetch_text('https://senecalearning.com/en-gb/revision-notes/igcse/maths/edexcel-igcse/higher', timeout=60)
    soup = BeautifulSoup(html, 'html.parser')
    urls = []
    for a in soup.find_all('a', href=True):
        h = a['href'].split('?')[0]
        if '/revision-notes/igcse/maths/edexcel-igcse/higher/' in h:
            if h.startswith('/'):
                h = 'https://senecalearning.com' + h
            if h not in urls:
                urls.append(h)
    print('Seneca math urls', len(urls), flush=True)
    items_by_ch = {c['code']: [] for c in CHAPTERS}
    unmapped = []
    for u in urls:
        slug = u.rstrip('/').split('/')[-1]
        m = re.match(r'\d+-\d+-\d+-(.*)', slug)
        page = m.group(1) if m else slug
        code = sen_math_code(page)
        if not code or code not in CH:
            unmapped.append(page)
            continue
        try:
            ph = fetch_text(u, timeout=55)
        except Exception as e:
            print('SEN-M FAIL', page, e, flush=True)
            continue
        psoup = BeautifulSoup(ph, 'html.parser')
        main = psoup.find('main') or psoup.find('article')
        h1 = psoup.find('h1')
        title = clean(h1.get_text(' ', strip=True)) if h1 else page
        blocks = extract_blocks(main, drop_tests_heading=True) if main else []
        if blocks and blocks[0]['type'] == 'text':
            blocks = blocks[1:]
        items_by_ch[code].append({'title': title, 'url': u, 'blocks': blocks})
        print('SEN-M', code, title[:55], len(blocks), flush=True)
    print('SEN-M unmapped:', len(unmapped), sorted(set(unmapped))[:30], flush=True)
    for c in CHAPTERS:
        code = c['code']
        items = items_by_ch[code]
        write_chapter_json(code, 'seneca', {
            'platform_name': 'Seneca',
            'available': bool(items),
            'access': 'public_notes (interactive Test yourself requires free Seneca account)',
            'exam_board': 'Edexcel IGCSE Mathematics (Higher) — related board, NOT CIE 0580',
            'material_type': 'revision_notes',
            'source_urls': [it['url'] for it in items],
            'items': items,
            'notes': 'Seneca does not offer CIE 0580 maths notes; these are Edexcel IGCSE Higher notes mapped approximately to the closest 0580 chapter.' if items else 'No Seneca Edexcel IGCSE Higher note mapped to this 0580 chapter.',
        })


# -------------------------------------------------------- stubs / catalogue
STUBS = {
    'cognito': {
        'platform_name': 'Cognito',
        'available': False,
        'access': 'free_lesson_catalogue_cie_0580 (lesson pages are JS-rendered; account may be needed for full practice)',
        'exam_board': 'CIE IGCSE Mathematics 0580 (Core/Extended catalogues)',
        'material_type': 'video_lessons_revision_notes_quizzes',
        'source_urls': ['https://cognito.org/courses/gcse/maths/cie/foundation/lessons'],
        'items': [],
        'notes': 'Cognito has a CIE 0580 lesson catalogue (videos, revision notes, quizzes, flashcards, exam questions, past papers) with its own subtopic numbering (e.g. 1.1 Rational & Irrational Numbers, 1.7 Sets, 1.8 Venn Diagrams). Lesson pages are client-rendered (JS) and not extracted into offline text here; open the course URL to browse.',
    },
    'pmt': {
        'platform_name': 'Physics & Maths Tutor (PMT)',
        'available': False,
        'access': 'free_pdf_but_not_cie_0580_notes',
        'exam_board': 'Edexcel IGCSE / GCSE (not CIE 0580 notes)',
        'material_type': 'worksheets_notes_questions_by_topic',
        'source_urls': ['https://www.physicsandmathstutor.com/maths-revision/igcse/'],
        'items': [],
        'notes': 'PMT maths revision notes/worksheets/questions by topic are Edexcel IGCSE & GCSE (AQA/Edexcel/OCR), not CIE 0580 specific; CIE 0580 past papers are available on PMT past-papers pages. Not mapped chapter-by-chapter.',
    },
    'kognity': {
        'platform_name': 'Kognity',
        'available': False,
        'access': 'school_subscription (no public chapter sample)',
        'exam_board': 'Cambridge IGCSE Mathematics 0580/0980 (FE2025 endorsed)',
        'material_type': 'interactive_textbook',
        'source_urls': ['https://kognity.com/our-subjects/igcse/mathematics/'],
        'items': [],
        'notes': 'Kognity for Cambridge IGCSE Mathematics (0580/0980, FE2025) includes interactive textbook content, videos, GeoGebra applets, animations, 2000+ auto-corrected questions, assignments, analytics and reading assistance; public sample requires demo/school account.',
    },
    'snaprevise': {
        'platform_name': 'SnapRevise',
        'available': False,
        'access': 'subscription',
        'exam_board': 'GCSE / Pearson IGCSE (not CIE 0580 specific)',
        'material_type': 'summary_sheets_videos',
        'source_urls': ['https://snaprevise.co.uk/gcse/maths'],
        'items': [],
        'notes': 'SnapRevise lists GCSE Maths video lessons (435 AQA videos) but no CIE 0580 maths summary-sheet index was reachable (gcse-maths summary-sheets URL returned 404). Not extracted for 0580.',
    },
    'drfrost': {
        'platform_name': 'Dr Frost Learning',
        'available': False,
        'access': 'free_core_or_school_subscription',
        'exam_board': 'UK GCSE / A-Level maths skills (not CIE 0580 specific)',
        'material_type': 'skills_question_bank',
        'source_urls': ['https://www.drfrost.org/pricing'],
        'items': [],
        'notes': 'Dr Frost is a maths question-bank/skills platform (Key Skills, worksheets, class tracking) aligned to UK GCSE/A-Level rather than CIE 0580; not extracted per 0580 chapter.',
    },
    'uplearn': {
        'platform_name': 'Up Learn',
        'available': False,
        'access': 'not_offered',
        'material_type': 'none',
        'source_urls': ['https://uplearn.co.uk/a-level'],
        'items': [],
        'notes': 'Up Learn offers A-Level/GCSE maths and science courses (A-Level Maths only for maths), not IGCSE 0580.',
    },
    'tutorchase': {
        'platform_name': 'TutorChase',
        'available': False,
        'access': 'paid_tutoring',
        'material_type': 'tutoring_service',
        'source_urls': ['https://www.tutorchase.com/igcse/maths'],
        'items': [],
        'notes': 'TutorChase offers 1:1 online IGCSE Maths tutoring; no public per-chapter 0580 notes.',
    },
}


def write_stubs():
    for code in CH:
        for platform, payload in STUBS.items():
            write_chapter_json(code, platform, payload)


def write_index():
    idx = {'fetched_at': FETCHED_AT, 'subject': 'IGCSE 0580 Mathematics', 'doc': 'doc 44 · IGCSE 0580 · Mathematics',
           'output_dir': OUT,
           'platforms': ['savemyexams', 'znotes', 'seneca', 'cognito', 'pmt', 'kognity', 'snaprevise', 'drfrost', 'uplearn', 'tutorchase'],
           'chapters': []}
    for c in CHAPTERS:
        folder = os.path.join(OUT, c['folder'])
        cov = {}
        for pf in idx['platforms']:
            p = os.path.join(folder, f'{pf}.json')
            if os.path.exists(p):
                d = json.load(open(p, encoding='utf-8'))
                cov[pf] = {'available': d.get('available', False), 'items': len(d.get('items', []))}
            else:
                cov[pf] = None
        idx['chapters'].append({'code': c['code'], 'title': c['title'], 'folder': c['folder'], 'coverage': cov})
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(idx, f, ensure_ascii=False, indent=2)


if __name__ == '__main__':
    import sys
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:] if len(sys.argv) > 1 else None
    if not only or 'sme' in only:
        crawl_sme()
    if not only or 'znotes' in only:
        crawl_znotes_math()
    if not only or 'seneca' in only:
        crawl_seneca_math()
    if not only or 'stubs' in only:
        write_stubs()
    write_index()
    print('DONE', OUT, flush=True)
