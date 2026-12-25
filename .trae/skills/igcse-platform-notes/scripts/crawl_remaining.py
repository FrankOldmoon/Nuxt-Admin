#!/usr/bin/env python3
"""Crawl public study materials for the remaining IGCSE / A-Level subjects of the
igclass platform (everything except IGCSE 0478 Computer Science and 0580 Mathematics)
from researched overseas platforms into modules/igclass/papers/<subject>/notes/."""
import ssl, urllib.request, urllib.parse, json, os, re, time, hashlib, sys, collections
from bs4 import BeautifulSoup
import fitz

ROOT = '/Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass'
OUT_BASE = os.path.join(ROOT, 'modules/igclass/papers')
CACHE = '/private/tmp/cs-materials/cache_all'
os.makedirs(CACHE, exist_ok=True)

UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
FETCHED_AT = '2026-12-25'

PLATFORMS = ['savemyexams', 'pmt', 'seneca', 'snaprevise', 'znotes', 'cognito', 'kognity', 'drfrost', 'uplearn', 'tutorchase']

CHAPTERS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'remaining-chapters.json')
if not os.path.exists(CHAPTERS_FILE):
    CHAPTERS_FILE = '/private/tmp/cs-materials/chapters_remaining.json'
ALL_SUBJECTS = {s['key']: s for s in json.load(open(CHAPTERS_FILE, encoding='utf-8'))}
for s in ALL_SUBJECTS.values():
    s['CH'] = {c['code']: c for c in s['chapters']}

SUBJECT_NAMES = {k: v['title'] for k, v in ALL_SUBJECTS.items()}


def out_dir(subject):
    return os.path.join(OUT_BASE, subject, 'notes')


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
            if len(data) > 0:
                open(path, 'wb').write(data)
            time.sleep(0.2)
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


def write_chapter_json(subject, code, platform, payload):
    sub = ALL_SUBJECTS[subject]
    ch = sub['CH'][code]
    folder = os.path.join(out_dir(subject), ch['folder'])
    os.makedirs(folder, exist_ok=True)
    data = {
        'platform': platform,
        'chapter_code': code,
        'chapter_title': ch['title'],
        'chapter_folder': ch['folder'],
        'fetched_at': FETCHED_AT,
    }
    data.update(payload)
    with open(os.path.join(folder, f'{platform}.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def write_index(subject):
    sub = ALL_SUBJECTS[subject]
    out = out_dir(subject)
    os.makedirs(out, exist_ok=True)
    idx = {'fetched_at': FETCHED_AT, 'subject': sub['title'], 'doc': sub['title'],
           'output_dir': out, 'platforms': PLATFORMS, 'chapters': []}
    for c in sub['chapters']:
        folder = os.path.join(out, c['folder'])
        cov = {}
        for pf in PLATFORMS:
            p = os.path.join(folder, f'{pf}.json')
            if os.path.exists(p):
                d = json.load(open(p, encoding='utf-8'))
                cov[pf] = {'available': d.get('available', False), 'items': len(d.get('items', []))}
            else:
                cov[pf] = None
        idx['chapters'].append({'code': c['code'], 'title': c['title'], 'folder': c['folder'], 'coverage': cov})
    with open(os.path.join(out, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(idx, f, ensure_ascii=False, indent=2)


# ------------------------------------------------------------------ title similarity
STOP = {'and', 'the', 'of', 'in', 'to', 'a', 'an', 'for', 'with', 'on', 'by', 'from', 'its', 'their', 'other', 'new', 'more'}


def tokens(s):
    words = re.findall(r'[a-z0-9]+', (s or '').lower())
    return [w for w in words if w not in STOP and len(w) > 1]


def title_score(a, b):
    ta, tb = set(tokens(a)), set(tokens(b))
    if not ta or not tb:
        return 0.0
    inter = len(ta & tb)
    return inter / (len(ta) ** 0.5 * len(tb) ** 0.5)


def best_chapter(subject, text, candidates=None, min_score=0.34):
    sub = ALL_SUBJECTS[subject]
    codes = candidates or list(sub['CH'].keys())
    best, best_s = None, 0.0
    for code in codes:
        s = title_score(text, sub['CH'][code]['title'])
        if s > best_s:
            best, best_s = code, s
    return (best, best_s) if best_s >= min_score else (None, best_s)


# ------------------------------------------------------------------ Save My Exams
SME_BASE = 'https://www.savemyexams.com'
SME_CFG = {
    'igcse_0455': {'root': '/igcse/economics/cie/20/revision-notes/', 'mode': 'num2',
                   'board': 'CIE IGCSE Economics 0455 (SME 2020–2022 syllabus edition)'},
    'igcse_0460': {'root': '/igcse/geography/cie/20/revision-notes/', 'mode': 'num2',
                   'board': 'CIE IGCSE Geography 0460 (SME 2020–2022 syllabus edition)'},
    'igcse_0606': {'root': '/igcse/further-maths/cie/additional-maths/25/revision-notes/', 'mode': 'map0606',
                   'board': 'CIE IGCSE Additional Mathematics 0606 (SME 2025 syllabus edition)'},
    'igcse_0610': {'root': '/igcse/biology/cie/23/revision-notes/', 'mode': 'num2',
                   'board': 'CIE IGCSE Biology 0610 (SME 2023–2025 syllabus edition)'},
    'igcse_0620': {'root': '/igcse/chemistry/cie/23/revision-notes/', 'mode': 'num2',
                   'board': 'CIE IGCSE Chemistry 0620 (SME 2023–2025 syllabus edition)'},
    'igcse_0625': {'root': '/igcse/physics/cie/23/revision-notes/', 'mode': 'num2',
                   'board': 'CIE IGCSE Physics 0625 (SME 2023–2025 syllabus edition)'},
    'alevel_9700': {'root': '/a-level/biology/cie/25/revision-notes/', 'mode': 'num1',
                    'board': 'CIE A-Level Biology 9700 (SME 2025–2027 syllabus edition)'},
    'alevel_9701': {'root': '/a-level/chemistry/cie/25/revision-notes/', 'mode': 'num1',
                    'board': 'CIE A-Level Chemistry 9701 (SME 2025–2027 syllabus edition)'},
    'alevel_9702': {'root': '/a-level/physics/cie/25/revision-notes/', 'mode': 'num1',
                    'board': 'CIE A-Level Physics 9702 (SME 2025–2027 syllabus edition)'},
    'alevel_9708': {'root': '/a-level/economics/cie/23/revision-notes/', 'mode': 'map9708',
                    'board': 'CIE A-Level Economics 9708 (SME 2023 syllabus edition)'},
    'alevel_9709': {'root': None, 'mode': 'map9709',
                    'roots': ['/a-level/maths/cie/20/%s/revision-notes/' % c for c in
                              ['pure-1', 'pure-3', 'mechanics', 'probability-and-statistics-1', 'probability-and-statistics-2']],
                    'board': 'CIE A-Level Mathematics 9709 (SME 2020 syllabus edition)'},
    'alevel_9618': {'root': '/a-level/computer-science/cie/19/revision-notes/', 'mode': 'map9618',
                    'board': 'CIE A-Level Computer Science 9618 (SME notes based on the older 9608/9618 syllabus)'},
}


def sme_map_0606(topic, sub, page):
    t, s = topic.lower(), sub.lower()
    if t.startswith('algebra'):
        if 'quadratic' in s:
            return '2'
        if 'factors' in s:
            return '3'
        if 'simultaneous' in s:
            return '5'
        if 'logarithmic' in s or 'exponential' in s:
            return '6'
        if 'equations' in s or 'inequalities' in s:
            return '4'
        if s == 'functions':
            return '1'
    if t.startswith('coordinate'):
        return '8' if 'circle' in s else '7'
    if t.startswith('sequences'):
        return '11' if 'permutations' in s else '12'
    if t.startswith('trigonometry'):
        return '9' if 'circular-measure' in s else '10'
    if t.startswith('vectors'):
        return '13'
    if t.startswith('calculus'):
        return '14'
    return None


def sme_map_9708(topic, sub, page):
    t = (topic + '/' + sub + '/' + page).lower()
    s, tp = sub.lower(), topic.lower()
    if tp.startswith('basic-economic'):
        return 'E1'
    if tp.startswith('the-price-system'):
        if 'elasticit' in s:
            return 'E3'
        if 'costs-revenue' in s or 'growth-and-survival' in s:
            return 'E5'
        if 'market-structures' in s or 'objectives' in s:
            return 'E6'
        if 'efficiency' in s or 'externalities' in s:
            return 'E7'
        if 'utility' in s or 'indifference' in s:
            return 'E4'
        if 'market-equilibrium' in s or 'demand-and-supply' in s or 'consumer-and-producer-surplus' in s:
            return 'E2'
        return 'E2'
    if tp.startswith('government-microeconomic'):
        if 'income-and-wealth' in s or 'equity-and-redistribution' in s or 'labour-market' in s:
            return 'E9'
        return 'E8'
    if tp.startswith('the-macroeconomy'):
        if 'national-income' in s or 'circular-flow' in s:
            return 'E10'
        if 'aggregate-demand' in s:
            return 'E11'
        if 'economic-growth' in s:
            return 'E12'
        if 'unemployment' in s or 'price-stability' in s or 'employment' in s:
            return 'E13'
        if 'money-and-banking' in s:
            return 'E14'
        return 'E11'
    if tp.startswith('government-macroeconomic'):
        if 'fiscal' in s:
            return 'E15'
        if 'monetary' in s:
            return 'E16'
        if 'supply-side' in s:
            return 'E17'
        return 'E18'
    if tp.startswith('international-economic'):
        if 'protectionism' in s or 'international-trade' in s:
            return 'E19'
        if 'exchange-rate' in s or 'balance-of-payments' in s or 'current-account' in s:
            return 'E20'
        return 'E21'
    return None


def sme_map_9709(component, topic, sub, page):
    t, s = topic.lower(), sub.lower()
    if component == 'pure-1':
        if t.startswith('algebra'):
            if 'quadratic' in s or 'inequalit' in s or 'simultaneous' in s:
                return '1.1'
            return '1.2'
        if t.startswith('coordinate'):
            return '1.3'
        if t.startswith('trigonometry'):
            return '1.4' if 'circular-measure' in s else '1.5'
        if t.startswith('series'):
            return '1.6'
        if t.startswith('differentiation'):
            return '1.7'
        if t.startswith('integration'):
            return '1.8'
    elif component == 'pure-3':
        if t.startswith('algebra'):
            return '3.1'
        if t.startswith('logarithms'):
            return '3.2'
        if t.startswith('trigonometry'):
            return '3.3'
        if t.startswith('differentiation'):
            return '3.4'
        if t.startswith('integration'):
            return '3.8' if 'differential-equations' in s else '3.5'
        if t.startswith('numerical'):
            return '3.6'
        if t.startswith('vectors'):
            return '3.7'
        if t.startswith('complex'):
            return '3.9'
    elif component == 'mechanics':
        if t.startswith('energy'):
            return '4.5'
        if t.startswith('forces'):
            return '4.4' if 'newton' in s else '4.1'
        if t.startswith('kinematics'):
            return '4.2'
        if t.startswith('momentum'):
            return '4.3'
        return None
    elif component == 'probability-and-statistics-1':
        if t.startswith('data-presentation'):
            return '5.1'
        if t.startswith('probability'):
            return '5.2' if 'permutations' in s else '5.3'
        if t.startswith('statistical-distributions'):
            return '5.5' if 'normal' in s else '5.4'
    elif component == 'probability-and-statistics-2':
        if t.startswith('statistical-sampling'):
            return '6.4'
        if t.startswith('hypothesis'):
            return '6.5'
        if t.startswith('statistical-distributions'):
            if 'poisson' in s:
                return '6.1'
            if 'linear-combinations' in s:
                return '6.2'
            return '6.3'
    return None


def sme_map_9618(topic, sub, page):
    t, s, p = topic.lower(), sub.lower(), page.lower()
    if t.startswith('1-information'):
        if 'compression' in s:
            return '1.3'
        if 'multimedia' in s:
            return '1.2'
        return '1.1'
    if t.startswith('2-communication'):
        return '2.2' if 'internet' in (s + p) else '2.1'
    if t.startswith('3-hardware'):
        return '3.2' if 'logic' in s else '3.1'
    if t.startswith('4-processor'):
        if 'assembl' in s:
            return '4.2'
        if 'bit-manipulation' in s:
            return '4.3'
        return '4.1'
    if t.startswith('5-system-software'):
        return '5.2' if 'language-translators' in s else '5.1'
    if t.startswith('6-security'):
        return '6.2' if 'integrity' in s else '6.1'
    if t.startswith('7-ethics'):
        if 'copyright' in (s + p) or 'ownership' in s and 'copyright' in p:
            return '7.2'
        if 'ai' in s.split('-') or 'artificial' in (s + p):
            return '7.3'
        return '7.1'
    if t.startswith('8-databases'):
        if 'ddl' in s or 'dml' in s or 'definition-language' in s:
            return '8.3'
        if 'management-systems' in s or 'dbms' in s:
            return '8.2'
        return '8.1'
    if t.startswith('9-algorithm'):
        return '9.1' if 'computational' in s else '9.2'
    if t.startswith('10-data-types'):
        if 'abstract' in s or 'adt' in s:
            return '10.4'
        if 'array' in s:
            return '10.2'
        if 'files' in s:
            return '10.3'
        return '10.1'
    if t.startswith('11-programming'):
        if 'construct' in s:
            return '13.2'
        if 'structured' in s:
            return '13.3'
        return '13.1'
    if t.startswith('12-software'):
        if 'design' in s:
            return '11.2'
        if 'testing' in s or 'maintenance' in s:
            return '11.3'
        return '11.1'
    if t.startswith('13-data-representation'):
        if 'user-defined' in s:
            return '12.1'
        if 'file-organisation' in s:
            return '12.2'
        return '12.3'
    if t.startswith('14-communication'):
        if 'circuit' in s or 'packet' in s:
            return '14.2'
        return '14.1'
    if t.startswith('15-hardware'):
        if 'boolean' in s:
            return '15.2'
        if 'virtual-machine' in s:
            return '16.2'
        return '15.1'
    if t.startswith('16-system'):
        if 'translation' in s:
            return '16.3'
        return '16.1'
    if t.startswith('17-security'):
        if 'encryption' in s:
            return '17.1'
        if 'quantum' in (s + p):
            return '17.2'
        if 'digital-certificate' in s:
            return '17.4'
        return '17.3'
    if t.startswith('18-artificial'):
        return '18.1' if 'shortest' in p else '18.2'
    if t.startswith('19-computational'):
        return '19.3' if 'recursion' in s else '19.2'
    if t.startswith('20-further'):
        if 'object-oriented' in (s + p):
            return '21.10'
        if 'file-processing' in s:
            return '20.2'
        return '20.1'
    return None


def sme_page_title(slug):
    return slug.replace('-', ' ')


def crawl_sme_subject(subject):
    sub = ALL_SUBJECTS[subject]
    cfg = SME_CFG[subject]
    CH = sub['CH']
    sme_xml = '/private/tmp/cs-materials/sme-%s-sitemap.xml' % ('igcse' if subject.startswith('igcse_') else 'a-level')
    if not os.path.exists(sme_xml):
        lvl = 'igcse' if subject.startswith('igcse_') else 'a-level'
        open(sme_xml, 'w').write(fetch_text(f'https://www.savemyexams.com/{lvl}/sitemap.xml', timeout=60))
    urls = re.findall(r'<loc>(.*?)</loc>', open(sme_xml, encoding='utf-8').read())
    roots = cfg.get('roots') or [SME_BASE + cfg['root']]
    full_urls = []
    for root in roots:
        pref = root if root.startswith('http') else SME_BASE + root
        matched = [u.split('?')[0] for u in urls if u.startswith(pref) and '/revision-notes/' in u]
        # pages only: exclude the bare revision-notes index
        matched = [u for u in matched if u.rstrip('/') != pref.rstrip('/')]
        full_urls.extend(matched)
    full_urls = sorted(set(full_urls))
    items_by_ch = {c['code']: [] for c in sub['chapters']}
    unmapped = []
    for url in full_urls:
        try:
            if cfg['mode'] == 'map9709':
                comp = url.split('/a-level/maths/cie/20/')[1].split('/revision-notes/')[0]
                tail = [p for p in url.split('/revision-notes/')[1].split('/') if p]
                topic, subslug, page = tail[0], tail[1] if len(tail) > 1 else '', tail[2] if len(tail) > 2 else ''
                code = sme_map_9709(comp, topic, subslug, page)
            else:
                tail = [p for p in url.split('/revision-notes/')[1].split('/') if p]
                if len(tail) < 3:
                    unmapped.append(url)
                    continue
                topic, subslug, page = tail[0], tail[1], tail[2]
                if cfg['mode'] == 'num2':
                    m = re.match(r'(\d+)-(\d+)', subslug)
                    code = f'{m.group(1)}.{m.group(2)}' if m else None
                elif cfg['mode'] == 'num1':
                    m = re.match(r'(\d+)', topic)
                    code = m.group(1) if m else None
                elif cfg['mode'] == 'title':
                    code, _ = best_chapter(subject, sme_page_title(subslug))
                elif cfg['mode'] == 'map0606':
                    code = sme_map_0606(topic, subslug, page)
                elif cfg['mode'] == 'map9708':
                    code = sme_map_9708(topic, subslug, page)
                elif cfg['mode'] == 'map9618':
                    code = sme_map_9618(topic, subslug, page)
                else:
                    code = None
            if (not code) or (code not in CH):
                # fuzzy fallback across all chapters
                fcode, fscore = best_chapter(subject, sme_page_title(topic) + ' ' + sme_page_title(subslug) + ' ' + sme_page_title(page))
                if fcode:
                    code = fcode
                else:
                    unmapped.append(url)
                    continue
        except Exception as e:
            unmapped.append(url)
            continue
        try:
            html = fetch_text(url, timeout=55)
        except Exception as e:
            print('SME FAIL', subject, url.split('/revision-notes/')[-1][:70], e, flush=True)
            continue
        soup = BeautifulSoup(html, 'html.parser')
        root_el = None
        for d in soup.find_all('div'):
            if 'revision-note-content' in ' '.join(d.get('class') or []):
                root_el = d
                break
        if root_el is None:
            root_el = soup.find('main')
        h1 = soup.find('h1')
        title = clean(h1.get_text(' ', strip=True)) if h1 else clean(sme_page_title(page))
        # refine mapping for merged subtopics using the actual page title
        if cfg['mode'] in ('num2',):
            topic_prefix = code.split('.')[0] if '.' in code else code
            cands = [c for c in CH if c.split('.')[0] == topic_prefix]
            if len(cands) > 1:
                clean_title = re.sub(r'\s*\(Cambridge.*$', '', title)
                bcode, bscore = best_chapter(subject, clean_title, candidates=cands, min_score=0.5)
                if bcode and bcode != code:
                    own_score = title_score(clean_title, CH[code]['title'])
                    if bscore > own_score + 0.12:
                        code = bcode
        blocks = extract_blocks(root_el) if root_el else []
        cut = len(blocks)
        for i, b in enumerate(blocks):
            if b.get('type') == 'heading' and re.match(r'^Author\b', b.get('text', '')):
                cut = i
                break
        blocks = blocks[:cut]
        if not blocks:
            unmapped.append(url)
            continue
        items_by_ch[code].append({'title': title, 'url': url, 'blocks': blocks})
        print('SME', subject, code, title[:55], len(blocks), flush=True)
    print('SME', subject, 'pages', len(full_urls), 'unmapped', len(unmapped), sorted(unmapped)[:8], flush=True)
    for c in sub['chapters']:
        code = c['code']
        items = items_by_ch[code]
        notes = (f'Free CIE revision notes from Save My Exams ({cfg["board"]}); subtopics are mapped approximately to the platform syllabus chapters where the editions differ. Exam questions, flashcards and PDF downloads require subscription.'
                 if items else f'No Save My Exams note mapped to this chapter ({cfg["board"]}).')
        write_chapter_json(subject, code, 'savemyexams', {
            'platform_name': 'Save My Exams',
            'available': bool(items),
            'access': 'public_notes (exam questions & flashcards require subscription)',
            'exam_board': cfg['board'],
            'material_type': 'revision_notes',
            'source_urls': [it['url'] for it in items],
            'items': items,
            'notes': notes,
        })


def run_sme(subjects):
    for subject in subjects:
        if subject in SME_CFG:
            crawl_sme_subject(subject)


# ------------------------------------------------------------------ ZNotes
ZNOTES_UPLOAD = 'https://notes.papacambridge.com/directories/CAIE/CAIE-notes/upload/'
ZNOTES_PDFS = {
    'igcse_0610': [('theory', 'cie-igcse-biology-0610-theory-v2-znotes.pdf')],
    'igcse_0620': [('theory', 'cie-igcse-chemistry-0620-theory-v2-znotes.pdf')],
    'igcse_0625': [('theory', 'cie-igcse-physics-0625-theory-v4-znotes.pdf')],
    'igcse_0455': [('theory', 'cie-igcse-economics-0455-theory-v3-znotes.pdf')],
    'igcse_0460': [('theory', 'cie-igcse-geography-0460-theory-v2-znotes.pdf')],
    'alevel_9700': [('as', 'cie-as-biology-9700-theory-v2-znotes.pdf'), ('a2', 'cie-a2-biology-9700-theory-v1-znotes.pdf')],
    'alevel_9701': [('as', 'cie-as-chemistry-9701-theory-v2-znotes.pdf'), ('a2', 'cie-a2-chemistry-9701-theory-v2 -znotes.pdf')],
    'alevel_9702': [('as', 'cie-as-physics-9702-theory-v1-znotes.pdf'), ('a2', 'cie-a2-physics-9702-theory-v2-znotes.pdf')],
    'alevel_9708': [('as', 'cie-as-economics-9708-v1-znotes.pdf'), ('a2', 'cie-a2-economics-9708-v1-znotes.pdf')],
    'alevel_9709': [('pure1', 'cie-as-maths-9709-pure1-v1-znotes.pdf'), ('pure3', 'cie-a2-maths-9709-pure3-v2-znotes.pdf'),
                    ('mechanics1', 'cie-as-maths-9709-mechanics1-v2-znotes.pdf'), ('mechanics2', 'cie-a2-maths-9709-mechanics2-v2-znotes.pdf'),
                    ('statistics1', 'cie-as-maths-9709-statistics1-v2-znotes.pdf'), ('statistics2', 'cie-a2-maths-9709-statistics2-v2-znotes.pdf')],
}

# ZNotes topic number -> platform syllabus topic number (IGCSE subtopic-coded subjects)
ZN_TOPIC_MAP = {
    'igcse_0610': {i: i for i in range(1, 22)},
    'igcse_0620': {1: 1, 2: 12, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8, 10: 9, 11: 10, 14: 11},
    'igcse_0625': {1: 1, 2: 2, 3: 3, 4: 4, 5: 5},
    'igcse_0455': {i: i for i in range(1, 7)},
    'igcse_0460': {1: 1, 2: 2, 3: 3},
}

# A-Level ZNotes chapter number -> DB chapter code (per PDF key)
ZN_ALEVEL_MAP = {
    ('alevel_9700', 'as'): {1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: '11'},
    ('alevel_9700', 'a2'): {1: '18', 2: '18', 3: '18', 4: '12', 5: '13', 6: '16', 7: '17', 8: '14', 9: '15', 10: '19'},
    ('alevel_9701', 'as'): {1: '2', 2: '1', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: '11',
                             12: '12', 13: '13', 14: '14', 15: '15', 16: '16', 17: '17', 18: '18', 19: '22'},
    ('alevel_9701', 'a2'): {1: '23', 2: '24', 3: '25', 4: '26', 5: '28', 6: '30', 7: '31', 8: '32', 9: '33', 10: '33',
                             11: '34', 12: '35', 13: '23', 14: '37', 15: '36'},
    ('alevel_9702', 'as'): {1: '1', 2: '1', 3: '2', 4: '3', 5: '4', 6: '5', 7: '6', 8: '7', 9: '8',
                             10: '9', 11: '9', 12: '10', 13: '11'},
    ('alevel_9702', 'a2'): {1: '12', 2: '13', 3: '15', 4: '14', 5: '14', 6: '17', 7: '18', 8: '19', 9: '20',
                             10: '20', 11: '21', 12: '22', 13: '23', 17: '24'},
    ('alevel_9708', 'as'): {1: 'E1', 2: 'E2', 3: 'E8', 4: 'E10', 5: 'E15'},
    ('alevel_9708', 'a2'): {1: 'E7', 2: 'E4', 3: 'E8', 4: 'E11', 5: 'E16', 6: 'E19', 7: 'E21'},
}


def zn_clean_title(s):
    return clean(s).replace('\u2019', "'").replace('\u2018', "'")


def zn_chapter_blocks(text):
    """Split a ZNotes PDF text into [(chapter_no, chapter_title, body_text)]."""
    matches = []
    for m in re.finditer(r'(?m)^\s*(\d{1,2})\.\s+([A-Z][^\n]{2,95})$', text):
        title = zn_clean_title(m.group(2))
        letters = [c for c in title if c.isalpha()]
        if len(letters) < 3:
            continue
        upper = sum(1 for c in letters if c.isupper()) / len(letters)
        if upper < 0.75:
            continue
        matches.append((m.start(), m.end(), int(m.group(1)), title))
    # drop duplicate chapter numbers (TOC-like repeats / sub-headings later in the PDF)
    seen, kept = set(), []
    for st, en, num, title in matches:
        if num in seen:
            continue
        seen.add(num)
        kept.append((st, en, num, title))
    kept.sort()
    out = []
    for i, (st, en, num, title) in enumerate(kept):
        end = kept[i + 1][0] if i + 1 < len(kept) else len(text)
        out.append((num, title, text[en:end]))
    return out


def zn_subsections(text, chapter_no):
    pat = re.compile(r'(?m)^\s*(\d{1,2})\.(\d{1,2})\s+([^\n]{2,90})$')
    found = []
    for m in pat.finditer(text):
        if int(m.group(1)) != chapter_no:
            continue
        title = zn_clean_title(m.group(3))
        letters = sum(1 for c in title if c.isalpha())
        if letters < 3 or letters / max(1, len(title)) < 0.55:
            continue
        found.append((m.start(), m.end(), f'{m.group(1)}.{m.group(2)}', title))
    out = []
    for i, (st, en, code, title) in enumerate(found):
        end = found[i + 1][0] if i + 1 < len(found) else len(text)
        out.append((code, title, text[en:end]))
    return out


def zn_econ_code(title):
    t = title.lower()
    def has(*words):
        return any(w in t for w in words)
    if has('microeconomic problems', 'taxes, subsidies', 'price control', 'nationalisation', 'privatization',
           'government failure', 'policies to achieve', 'efficient resource allocation', 'externalities',
           'social costs', 'cost-benefit'):
        return 'E8' if not has('efficient resource allocation', 'externalities', 'social costs', 'cost-benefit') else 'E7'
    if has('equity', 'income and wealth', 'labour market'):
        return 'E9'
    if has('fiscal'):
        return 'E15'
    if has('monetary policy') or has('supply-side policy') or has('supply side policy'):
        # generic "macroeconomic policies" chapter
        if t.strip().startswith('macroeconomic policies') or has('macroeconomic policy', 'inter-connectedness', 'effectiveness of policy', 'macro policy aims'):
            return 'E18'
        return 'E15'
    if has('macroeconomic policy', 'inter-connectedness', 'effectiveness of policy', 'macro policy aims', 'macroeconomic policies'):
        return 'E18'
    if has('protectionism', 'international trade', 'comparative advantage', 'specialisation', 'specialization'):
        return 'E19'
    if has('balance of payments', 'exchange rate', 'terms of trade'):
        return 'E20'
    if has('globalisation', 'globalization', 'developing economies', 'international development'):
        return 'E21'
    if has('unemployment', 'inflation', 'price stability', 'employment'):
        return 'E13'
    if has('economic growth', 'development', 'sustainability', 'classification of countries'):
        return 'E12'
    if has('aggregate demand', 'aggregate supply', 'interaction of market'):
        return 'E11'
    if has('national income', 'circular flow'):
        return 'E10'
    if has('money supply', 'demand for money', 'interest rate', 'banking', 'keynesian', 'monetarist'):
        return 'E14'
    if has('elasticit'):
        return 'E3'
    if has('utility', 'indifference', 'behavioral economics', 'behavioural economics'):
        return 'E4'
    if has('types of cost', 'costs, revenue', 'growth and survival', 'economies of scale', 'short-run', 'long-run'):
        return 'E6' if has('growth and survival') else 'E5'
    if has('market structures', 'objectives', 'business structures', 'oligopol', 'game theory'):
        return 'E6'
    if has('demand and supply', 'demand & supply', 'consumer and producer surplus', 'consumer & producer surplus'):
        return 'E2'
    if has('scarcity', 'factors of production', 'opportunity cost', 'production possibility', 'ppc', 'resource allocation',
           'economic system', 'money', 'classification of goods', 'classification of products', 'positive and normative',
           'division of labour', 'economic simplifications'):
        return 'E1'
    return None


def zn_maths_code(pdf_key, chapter_title, sub_title=''):
    t = (chapter_title + ' ' + sub_title).lower()
    def has(*w):
        return any(x in t for x in w)
    if pdf_key == 'pure1':
        if has('quadratic'): return '1.1'
        if has('functions'): return '1.2'
        if has('coordinate'): return '1.3'
        if has('circular measure'): return '1.4'
        if has('trigonometry'): return '1.5'
        if has('series'): return '1.6'
        if has('differentiation'): return '1.7'
        if has('integration'): return '1.8'
    if pdf_key == 'pure3':
        if has('algebra'): return '3.1'
        if has('logarithm'): return '3.2'
        if has('trigonometry'): return '3.3'
        if has('differential equations'): return '3.8'
        if has('differentiation'): return '3.4'
        if has('integration'): return '3.5'
        if has('numerically'): return '3.6'
        if has('vectors'): return '3.7'
        if has('complex'): return '3.9'
    if pdf_key == 'mechanics1':
        if has('velocity and acceleration', 'vertical motion', 'general motion'): return '4.2'
        if has('force and motion', 'connected particles'): return '4.4'
        if has('resolving forces', 'friction'): return '4.1'
        if has('work, energy and power', 'work energy and power'): return '4.5'
    if pdf_key == 'mechanics2':
        if has('projectile', 'linear motion under a variable'): return '4.2'
        if has('equilibrium of a rigid body', 'circular'): return '4.1'
        if has('hooke'): return '4.5'
    if pdf_key in ('statistics1', 'statistics2'):
        if pdf_key == 'statistics2':
            if has('poisson'): return '6.1'
            if has('linear combinations'): return '6.2'
            if has('continuous random'): return '6.3'
            if has('sampling'): return '6.4'
            if has('hypothesis'): return '6.5'
            return None
        if has('representation of data', 'measure of location', 'measures of location', 'measure of spread', 'measures of spread'): return '5.1'
        if has('permutation'): return '5.2'
        if has('binomial', 'discrete random', 'probability distribution'): return '5.4'
        if has('normal'): return '5.5'
        if has('probability'): return '5.3'
    return None


def crawl_znotes_subject(subject):
    sub = ALL_SUBJECTS[subject]
    CH = sub['CH']
    pdfs = ZNOTES_PDFS.get(subject) or []
    # accumulators: code -> list of blocks
    acc = collections.defaultdict(list)
    urls_used = []
    for key, fname in pdfs:
        url = ZNOTES_UPLOAD + urllib.parse.quote(fname)
        try:
            data = fetch_bytes(url, timeout=90, retries=2)
            doc = fitz.open(stream=data, filetype='pdf')
            text = '\n'.join(p.get_text() for p in doc)
        except Exception as e:
            print('ZNOTES FAIL', subject, fname, e, flush=True)
            continue
        urls_used.append(url)
        if subject == 'alevel_9709' and key == 'statistics1':
            # this PDF's chapter headings 3-9 were flattened into images; split by numbered subsection groups instead
            grp_map = {1: '5.1', 2: '5.1', 3: '5.1', 4: '5.3', 5: '5.2', 8: '5.4', 9: '5.5'}
            found = []
            for m in re.finditer(r'(?m)^\s*(\d{1,2})\.(\d{1,2})\s+([^\n]{2,90})$', text):
                t = zn_clean_title(m.group(3))
                if sum(c.isalpha() for c in t) >= 4 and sum(c.isalpha() for c in t) / max(1, len(t)) > 0.5:
                    found.append((m.start(), int(m.group(1)), t))
            group_first = {}
            for st, n, t in found:
                group_first.setdefault(n, (st, t))
            ordered = sorted((st, n, t) for n, (st, t) in group_first.items())
            for idx, (st, n, t) in enumerate(ordered):
                target = grp_map.get(n)
                if not target or target not in CH:
                    continue
                end = ordered[idx + 1][0] if idx + 1 < len(ordered) else len(text)
                body = clean(text[st:end])
                if len(body) < 25:
                    continue
                acc[target].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes Statistics — {n}. {t}'})
                acc[target].append({'type': 'text', 'text': body})
            print('ZNOTES', subject, key, 'special groups', [n for _, n, _ in ordered], flush=True)
            continue
        chapters = zn_chapter_blocks(text)
        print('ZNOTES', subject, key, 'pdf chars', len(text), 'chapters', [c[0] for c in chapters], flush=True)
        if subject in ZN_TOPIC_MAP:
            for num, ctitle, body in chapters:
                topic = ZN_TOPIC_MAP[subject].get(num)
                if not topic:
                    continue
                cands = [c for c in CH if c.split('.')[0] == str(topic)]
                if not cands:
                    continue
                subs = zn_subsections(body, num)
                if subs:
                    intro = clean(body[:body.find(subs[0][2]) if subs[0][2] in body else 0])
                    for code, stitle, sbody in subs:
                        sclean = clean(sbody)
                        if len(sclean) < 25:
                            continue
                        target, score = best_chapter(subject, stitle, candidates=cands, min_score=0.2)
                        if not target:
                            target = cands[0]
                        acc[target].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes {ctitle} — {stitle}'})
                        acc[target].append({'type': 'text', 'text': sclean})
                    if intro and len(intro) > 40:
                        acc[cands[0]].insert(0, {'type': 'text', 'text': intro})
                else:
                    cb = clean(body)
                    if len(cb) > 25:
                        acc[cands[0]].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes {num}. {ctitle}'})
                        acc[cands[0]].append({'type': 'text', 'text': cb})
        elif subject == 'alevel_9708':
            mapping = ZN_ALEVEL_MAP[(subject, key)]
            for num, ctitle, body in chapters:
                default = mapping.get(num)
                subs = zn_subsections(body, num)
                if subs:
                    intro_end = body.find(subs[0][2]) if subs[0][2] in body else 0
                    intro = clean(body[:intro_end])
                    if intro and len(intro) > 40 and default and default in CH:
                        acc[default].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes {ctitle}'})
                        acc[default].append({'type': 'text', 'text': intro})
                    for code, stitle, sbody in subs:
                        sclean = clean(sbody)
                        if len(sclean) < 25:
                            continue
                        target = zn_econ_code(stitle) or default
                        if not target or target not in CH:
                            continue
                        acc[target].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes {ctitle} — {stitle}'})
                        acc[target].append({'type': 'text', 'text': sclean})
                else:
                    cb = clean(body)
                    if len(cb) > 25 and default in CH:
                        acc[default].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes {ctitle}'})
                        acc[default].append({'type': 'text', 'text': cb})
        elif subject == 'alevel_9709':
            for num, ctitle, body in chapters:
                target = zn_maths_code(key, ctitle)
                if not target or target not in CH:
                    continue
                cb = clean(body)
                if len(cb) < 25:
                    continue
                acc[target].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes {ctitle} ({key})'})
                acc[target].append({'type': 'text', 'text': cb})
        else:
            mapping = ZN_ALEVEL_MAP.get((subject, key), {})
            for num, ctitle, body in chapters:
                target = mapping.get(num)
                if not target or target not in CH:
                    continue
                cb = clean(body)
                if len(cb) < 25:
                    continue
                acc[target].append({'type': 'heading', 'level': 'h3', 'text': f'ZNotes {ctitle}'})
                acc[target].append({'type': 'text', 'text': cb})
    exam_board = {
        'igcse_0610': 'CIE IGCSE Biology 0610 (ZNotes v2 summarized notes, older syllabus numbering)',
        'igcse_0620': 'CIE IGCSE Chemistry 0620 (ZNotes v2 summarized notes)',
        'igcse_0625': 'CIE IGCSE Physics 0625 (ZNotes v4 summarized notes)',
        'igcse_0455': 'CIE IGCSE Economics 0455 (ZNotes v3 summarized notes)',
        'igcse_0460': 'CIE IGCSE Geography 0460 (ZNotes v2 summarized notes)',
        'alevel_9700': 'CIE A-Level Biology 9700 (ZNotes AS + A2 summarized notes)',
        'alevel_9701': 'CIE A-Level Chemistry 9701 (ZNotes AS + A2 summarized notes)',
        'alevel_9702': 'CIE A-Level Physics 9702 (ZNotes AS + A2 summarized notes)',
        'alevel_9708': 'CIE A-Level Economics 9708 (ZNotes AS + A2 summarized notes)',
        'alevel_9709': 'CIE A-Level Mathematics 9709 (ZNotes Pure 1/3, Mechanics, Statistics summarized notes)',
    }[subject]
    for c in sub['chapters']:
        code = c['code']
        blocks = acc.get(code, [])
        items = []
        if blocks:
            items.append({'title': f'ZNotes {sub["title"]} — {c["title"]}', 'url': urls_used[0] if urls_used else '', 'blocks': blocks})
        item_urls = []
        if items and subject == 'alevel_9709':
            # pick the most relevant PDF url for the chapter
            group = code.split('.')[0]
            keymap = {'1': 'pure1', '3': 'pure3', '4': 'mechanics1', '5': 'statistics1', '6': 'statistics2'}
            k = keymap.get(group)
            for key, fname in pdfs:
                if key == k or (group == '4' and key.startswith('mechanics')) or (group == '5' and key.startswith('statistics')):
                    item_urls.append(ZNOTES_UPLOAD + urllib.parse.quote(fname))
            if item_urls:
                items[0]['url'] = item_urls[0]
        if not item_urls:
            item_urls = urls_used
        write_chapter_json(subject, code, 'znotes', {
            'platform_name': 'ZNotes',
            'available': bool(items),
            'access': 'free_pdf',
            'exam_board': exam_board,
            'material_type': 'summarized_notes_pdf',
            'source_urls': sorted(set(item_urls)) if items else [],
            'items': items,
            'notes': ('Free ZNotes summarized notes PDF from PapaCambridge; ZNotes chapter numbering/titles differ from the platform syllabus, so sections are mapped approximately to the closest platform chapter.' if items
                      else 'No ZNotes section mapped to this chapter (the ZNotes PDF edition may omit or merge this topic).'),
        })


def run_znotes(subjects):
    for subject in subjects:
        if subject in ZNOTES_PDFS:
            crawl_znotes_subject(subject)


# ------------------------------------------------------------------ PMT
PMT = 'https://www.physicsandmathstutor.com'
PMT_CFG = {
    'igcse_0610': {'board': 'CAIE IGCSE Biology 0610', 'follow_prefix': '/biology-revision/igcse-cie/',
                   'pages': ['/biology-revision/igcse-cie/']},
    'igcse_0620': {'board': 'CAIE IGCSE Chemistry 0620', 'follow_prefix': '/chemistry-revision/igcse-cie/',
                   'pages': ['/chemistry-revision/igcse-cie/']},
    'igcse_0625': {'board': 'CAIE IGCSE Physics 0625', 'follow_prefix': '/physics-revision/igcse-cie/',
                   'pages': ['/physics-revision/igcse-cie/']},
    'alevel_9700': {'board': 'CIE A-Level Biology 9700', 'follow_prefix': '/biology-revision/a-level-cie/',
                    'pages': ['/biology-revision/a-level-cie/']},
    'alevel_9701': {'board': 'CIE A-Level Chemistry 9701', 'follow_prefix': '/chemistry-revision/a-level-caie/',
                    'pages': ['/chemistry-revision/a-level-caie/']},
    'alevel_9708': {'board': 'CIE A-Level Economics 9708', 'follow_prefix': None,
                    'pages': ['/economics-revision/a-level-cie/paper-1-2/', '/economics-revision/a-level-cie/paper-3-4/']},
    'alevel_9696': {'board': 'CIE A-Level Geography 9696', 'follow_prefix': '/geography-revision/a-level-caie/',
                    'pages': ['/geography-revision/a-level-caie/']},
}


def pmt_text(data):
    doc = fitz.open(stream=data, filetype='pdf')
    return '\n'.join(page.get_text() for page in doc)


def pmt_split_sections(text):
    pat = re.compile(r'(?m)^(\d{1,2}\.\d{1,2})\s+([^\n]{2,85})$')
    matches = []
    for m in pat.finditer(text):
        t = clean(m.group(2))
        if sum(c.isalpha() for c in t) >= 4:
            matches.append(m)
    out = {}
    for i, m in enumerate(matches):
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        out[m.group(1)] = clean(text[start:end])
    return out


def pmt_9708_code(path):
    p = path.lower()
    p12 = 'papers-1-2' in p
    if 'basic-economic' in p:
        return 'E1' if p12 else 'E7'
    if 'price-system' in p:
        if p12:
            return 'E3' if 'elasticit' in p else 'E2'
        if 'utility' in p or 'indifference' in p:
            return 'E4'
        if 'types of cost' in p or 'short-run' in p or 'long-run' in p:
            return 'E5'
        if 'growth and survival' in p or 'market structures' in p or 'differing objectives' in p:
            return 'E6'
        return 'E4'
    if 'government-microeconomic' in p:
        if p12:
            return 'E8'
        if 'equity' in p or 'labour market' in p:
            return 'E9'
        return 'E8'
    if 'macroeconomy' in p and 'government-macro' not in p:
        if p12:
            if 'aggregate demand' in p:
                return 'E11'
            if 'inflation' in p:
                return 'E13'
            if 'balance of payments' in p or 'exchange rates' in p or 'terms of trade' in p:
                return 'E20'
            if 'comparative advantage' in p or 'protectionism' in p:
                return 'E19'
            if 'contextual' in p:
                return 'E22'
            return 'E11'
        if 'economic growth' in p:
            return 'E12'
        if 'national income' in p:
            return 'E10'
        if 'classification of countries' in p:
            return 'E21'
        if 'employment' in p or 'unemployment' in p:
            return 'E13'
        if 'circular flow' in p:
            return 'E10'
        if 'money supply' in p or 'demand for money' in p or 'keynesian' in p:
            return 'E14'
        if 'policies towards developing' in p:
            return 'E21'
        if 'contextual' in p:
            return 'E22'
        return 'E11'
    if 'government-macro' in p:
        if 'contextual' in p:
            return 'E22'
        if p12:
            if 'types of policy' in p:
                return 'E15'
            if 'balance of payments' in p:
                return 'E20'
            if 'inflation and deflation' in p:
                return 'E13'
            return 'E15'
        if 'aims' in p or 'inter-connectedness' in p or 'interconnectedness' in p or 'effectiveness' in p:
            return 'E18'
        return 'E18'
    return None


def pmt_topic_code_from_path(subject, url):
    """Return (kind, value): ('code', '4.1') or ('topic', '4')."""
    u = urllib.parse.unquote(url)
    if subject == 'alevel_9708':
        c = pmt_9708_code(u)
        return ('code', c) if c else (None, None)
    # direct subtopic code in filename like '7.1 The characteristic properties...pdf'
    fname = u.rsplit('/', 1)[-1]
    m = re.match(r'\s*(\d{1,2}\.\d{1,2})\b', fname)
    if m and m.group(1) in ALL_SUBJECTS[subject]['CH']:
        return ('code', m.group(1))
    # topic-level: folder like /Notes/CIE-IGCSE/4-Biological-Molecules/ or filename '18. ...'
    CH = ALL_SUBJECTS[subject]['CH']
    m2 = re.search(r'/Notes/CI[AE]E?-?IGCSE/(\d{1,2})-', u)
    if not m2:
        m2 = re.search(r'/Notes/CI[EA]E?/(?:\d{1,2}-[^/]+/)*?(\d{1,2})[- ]', u)
    if not m2:
        m2 = re.match(r'\s*(\d{1,2})\.\s', fname)
    if not m2:
        m2 = re.search(r'Topic\s+(\d{1,2})\b', fname)
    if m2:
        n = str(int(m2.group(1)))
        if n in CH:
            return ('code', n)
        return ('topic', n)
    # any explicit N. in the path (A-Level chemistry folder '37. Analytical Techniques.pdf')
    m3 = re.search(r'/(\d{1,2})\.\s', u)
    if m3:
        n = str(int(m3.group(1)))
        if n in CH:
            return ('code', n)
    return (None, None)


def crawl_pmt_subject(subject):
    sub = ALL_SUBJECTS[subject]
    CH = sub['CH']
    cfg = PMT_CFG[subject]
    pages, seen_pages = [], set()

    def add_page(path):
        if path in seen_pages:
            return
        seen_pages.add(path)
        pages.append(PMT + path)

    for p in cfg['pages']:
        add_page(p)
    pdf_urls = []
    i = 0
    while i < len(pages):
        page_url = pages[i]
        i += 1
        try:
            html = fetch_text(page_url, timeout=45)
        except Exception as e:
            print('PMT PAGE FAIL', subject, page_url, e, flush=True)
            continue
        soup = BeautifulSoup(html, 'html.parser')
        if cfg.get('follow_prefix') and page_url.rstrip('/') == (PMT + cfg['follow_prefix']).rstrip('/'):
            for a in soup.find_all('a', href=True):
                h = a['href'].split('?')[0]
                if cfg['follow_prefix'] in h and h.rstrip('/') != cfg['follow_prefix'].rstrip('/'):
                    path = h[h.find(cfg['follow_prefix']):]
                    if 'practical' not in path and '#a' not in h:
                        add_page(path)
        for a in soup.find_all('a', href=True):
            h = a['href'].split('?')[0]
            if not h.lower().endswith('.pdf'):
                continue
            if '/Notes/' not in urllib.parse.unquote(h) and '/Notes/' not in h:
                continue
            if 'Topic-Qs' in h:
                continue
            full = h if h.startswith('http') else PMT + h
            full = urllib.parse.quote(full, safe=':/?&=#%,+;@()')
            if full not in pdf_urls:
                pdf_urls.append(full)
    print('PMT', subject, 'pages', len(pages), 'pdfs', len(pdf_urls), flush=True)
    items_by_ch = collections.defaultdict(list)
    for url in pdf_urls:
        kind, val = pmt_topic_code_from_path(subject, url)
        if not kind:
            continue
        fname = urllib.parse.unquote(url.rsplit('/', 1)[-1])
        try:
            data = fetch_bytes(url, timeout=70, retries=1)
            text = pmt_text(data)
        except Exception as e:
            print('PMT FAIL', subject, fname[:60], e, flush=True)
            continue
        body = clean(text)
        if len(body) < 60:
            continue
        if kind == 'code':
            code = val
            if code not in CH:
                continue
            items_by_ch[code].append({
                'title': f'PMT {cfg["board"]} — {fname}',
                'url': url,
                'blocks': [{'type': 'text', 'text': body}],
            })
            print('PMT', subject, code, fname[:55], len(body), flush=True)
        else:
            cands = [c for c in CH if c.split('.')[0] == str(val)]
            if not cands:
                continue
            secs = pmt_split_sections(text)
            used = False
            for code, sec_body in secs.items():
                if code in CH and code in cands and len(sec_body) > 40:
                    items_by_ch[code].append({
                        'title': f'PMT {cfg["board"]} — {fname} ({code})',
                        'url': url,
                        'blocks': [{'type': 'text', 'text': sec_body}],
                    })
                    used = True
                    print('PMT', subject, code, 'split', fname[:55], len(sec_body), flush=True)
            if not used:
                # whole-topic PDF: attach to every chapter of that topic (as 0478 script did)
                for code in cands:
                    items_by_ch[code].append({
                        'title': f'PMT {cfg["board"]} — {fname} (whole topic {val})',
                        'url': url,
                        'blocks': [{'type': 'text', 'text': body}],
                    })
                print('PMT', subject, 'topic', val, '->', cands, fname[:55], len(body), flush=True)
    for c in sub['chapters']:
        code = c['code']
        items = items_by_ch.get(code, [])
        write_chapter_json(subject, code, 'pmt', {
            'platform_name': 'Physics & Maths Tutor (PMT)',
            'available': bool(items),
            'access': 'free_pdf',
            'exam_board': cfg['board'],
            'material_type': 'revision_notes_pdf',
            'source_urls': sorted({it['url'] for it in items}),
            'items': items,
            'notes': ('Free CAIE PDF notes from PMT (Summary Notes / Definitions / Detailed notes); some PDFs are topic-level and attached whole to each subchapter of that topic.' if items
                      else 'No PMT CIE notes PDF mapped to this chapter (PMT coverage for this subject/syllabus is partial).'),
        })


def run_pmt(subjects):
    for subject in subjects:
        if subject in PMT_CFG:
            crawl_pmt_subject(subject)


# ------------------------------------------------------------------ Seneca
SEN_BASE = 'https://senecalearning.com'
SEN_CFG = {
    'igcse_0610': {'roots': ['/en-gb/revision-notes/igcse/biology/cambridge-international/foundation'],
                   'board': 'Cambridge International IGCSE Biology 0610 (Seneca Foundation tier pages)'},
    'igcse_0620': {'roots': ['/en-gb/revision-notes/igcse/chemistry/cambridge-international/foundation'],
                   'board': 'Cambridge International IGCSE Chemistry 0620 (Seneca Foundation tier pages)'},
    'igcse_0625': {'roots': ['/en-gb/revision-notes/igcse/physics/cambridge-international/foundation'],
                   'board': 'Cambridge International IGCSE Physics 0625 (Seneca Foundation tier pages)'},
    'igcse_0455': {'roots': ['/en-gb/revision-notes/igcse/economics/edexcel-igcse'],
                   'board': 'Edexcel IGCSE Economics — related board, NOT CIE 0455'},
}


def sen_0455_code(slug):
    t = slug.replace('-', ' ')
    def has(*w):
        return any(x in t for x in w)
    if has('factors of production'): return '1.2'
    if has('opportunity cost'): return '1.3'
    if has('production possibility', 'ppc'): return '1.4'
    if has('scarcity', 'economic problem'): return '1.1'
    if has('microeconomics and macroeconomics', 'micro and macro', 'micro vs macro', 'difference between micro'): return '2.1'
    if has('price elasticity of demand', ' ped'):
        return '2.7'
    if has('price elasticity of supply', ' pes'):
        return '2.8'
    if has('equilibrium', 'price determination', 'demand and supply', 'interaction of demand'): return '2.5'
    if has('price change', 'changes in price'): return '2.6'
    if has('elasticit'): return '2.7'
    if has('demand'): return '2.3'
    if has('supply') and not has('money supply'):
        return '2.4'
    if has('market economic system', 'free market', 'market system'): return '2.9'
    if has('market failure'): return '2.10'
    if has('mixed econom'): return '2.11'
    if has('role of markets', 'role of the market', 'allocation of resources'): return '2.2'
    if has('money and banking', 'banking', 'functions of money', 'role of money'): return '3.1'
    if has('trade union'): return '3.4'
    if has('household', 'consumer spending', 'spending and saving'): return '3.2'
    if has('workers', 'wage', 'labour market', 'labor market', 'occupational mobility'): return '3.3'
    if has('firms and production', 'production and productivity', 'productivity'): return '3.6'
    if has('costs', 'revenue', 'objectives of firms', 'profit'): return '3.7'
    if has('market structure', 'competitive', 'monopoly', 'oligopoly', 'perfect competition'): return '3.8'
    if has('firms'): return '3.5'
    if has('role of government', 'government as producer', 'government as employer'): return '4.1'
    if has('macroeconomic aims', 'aims of government', 'government macroeconomic'): return '4.2'
    if has('fiscal'): return '4.3'
    if has('monetary'): return '4.4'
    if has('supply side', 'supply-side'): return '4.5'
    if has('economic growth', 'growth of the economy'): return '4.6'
    if has('unemployment', 'employment'): return '4.7'
    if has('inflation', 'deflation'): return '4.8'
    if has('living standard', 'living standards'): return '5.1'
    if has('poverty'): return '5.2'
    if has('population'): return '5.3'
    if has('differences in economic development', 'economic development'): return '5.4'
    if has('specialisation', 'specialization'): return '6.1'
    if has('exchange rate'): return '6.3'
    if has('current account', 'balance of payments'): return '6.4'
    if has('globalisation', 'globalization', 'free trade', 'protectionism', 'international trade', 'trade'): return '6.2'
    return None


def crawl_seneca_subject(subject):
    sub = ALL_SUBJECTS[subject]
    CH = sub['CH']
    cfg = SEN_CFG[subject]
    urls, seen_keys = [], set()
    for root in cfg['roots']:
        pref = root.rstrip('/')
        try:
            html = fetch_text(SEN_BASE + pref, timeout=55)
        except Exception as e:
            print('SEN ROOT FAIL', subject, pref, e, flush=True)
            continue
        soup = BeautifulSoup(html, 'html.parser')
        for a in soup.find_all('a', href=True):
            h = a['href'].split('?')[0].split('#')[0]
            if not h.startswith(pref + '/'):
                continue
            slug = h.rstrip('/').split('/')[-1]
            if not slug or slug in ('foundation', 'higher'):
                continue
            key = re.sub(r'^\d+-\d+-\d+-', '', slug)
            if key in seen_keys:
                continue
            seen_keys.add(key)
            urls.append((SEN_BASE + h, slug))
    print('SEN', subject, 'pages', len(urls), flush=True)
    items_by_ch = collections.defaultdict(list)
    for url, slug in urls:
        if slug.startswith('end-of-topic') or 'diagnostic-misconceptions' in slug:
            continue
        code = None
        if subject == 'igcse_0455':
            code = sen_0455_code(slug) or best_chapter(subject, slug.replace('-', ' '), min_score=0.3)[0]
        else:
            m = re.match(r'^(\d+)-(\d+)-(\d+)-(.+)$', slug)
            if m and f'{m.group(1)}.{m.group(2)}' in CH:
                top = f'{m.group(1)}.{m.group(2)}'
                if m.group(3) == '1':
                    code = top
                else:
                    cands = [c for c in CH if c.split('.')[0] == m.group(1)]
                    b, sc = best_chapter(subject, m.group(4).replace('-', ' '), candidates=cands, min_score=0.25)
                    code = b or top
            else:
                code, sc = best_chapter(subject, slug.replace('-', ' '), min_score=0.3)
        if not code or code not in CH:
            continue
        try:
            ph = fetch_text(url, timeout=50)
        except Exception as e:
            print('SEN FAIL', subject, slug[:60], e, flush=True)
            continue
        psoup = BeautifulSoup(ph, 'html.parser')
        main = psoup.find('main') or psoup.find('article')
        h1 = psoup.find('h1')
        title = clean(h1.get_text(' ', strip=True)) if h1 else slug.replace('-', ' ')
        blocks = extract_blocks(main, drop_tests_heading=True) if main else []
        if blocks and blocks[0]['type'] in ('text', 'paragraph'):
            blocks = blocks[1:]
        if not blocks:
            continue
        items_by_ch[code].append({'title': title, 'url': url, 'blocks': blocks})
        if len(items_by_ch[code]) % 25 == 0:
            print('SEN', subject, code, len(items_by_ch[code]), flush=True)
    for c in sub['chapters']:
        code = c['code']
        items = items_by_ch.get(code, [])
        if subject == 'igcse_0455':
            note = ('Seneca does not offer CIE 0455 Economics notes; these are Edexcel IGCSE Economics notes (related board) mapped approximately to the closest 0455 chapter. Test yourself requires a free Seneca account.'
                    if items else 'No Seneca Edexcel IGCSE Economics note mapped to this 0455 chapter (related board, not CIE).')
        else:
            note = ('Public Cambridge International IGCSE revision notes from Seneca (Foundation + Higher tiers), mapped to platform chapters by Seneca numbering/title (approximate where the editions differ). Test yourself requires a free Seneca account.'
                    if items else 'No Seneca Cambridge International note mapped to this chapter (Seneca numbering/coverage differs from the platform syllabus).')
        write_chapter_json(subject, code, 'seneca', {
            'platform_name': 'Seneca',
            'available': bool(items),
            'access': 'public_notes (interactive Test yourself requires free Seneca account)',
            'exam_board': cfg['board'],
            'material_type': 'revision_notes',
            'source_urls': [it['url'] for it in items],
            'items': items,
            'notes': note,
        })
        if len(items):
            print('SEN', subject, code, len(items), flush=True)


def run_seneca(subjects):
    for subject in subjects:
        if subject in SEN_CFG:
            crawl_seneca_subject(subject)


# ------------------------------------------------------------------ placeholders (filled below)
def write_stubs(subject):
    sub = ALL_SUBJECTS[subject]
    STUB_MAP = STUB_CFG.get(subject, {})
    for c in sub['chapters']:
        code = c['code']
        for pf in ['snaprevise', 'cognito', 'kognity', 'drfrost', 'uplearn', 'tutorchase']:
            if os.path.exists(os.path.join(out_dir(subject), c['folder'], f'{pf}.json')):
                continue
            payload = STUB_MAP.get(pf) or DEFAULT_STUBS[pf]
            write_chapter_json(subject, code, pf, payload)
    # platform-specific stubs for platforms with no content in this subject
    for pf, payload in STUB_MAP.items():
        if pf in ('snaprevise', 'cognito', 'kognity', 'drfrost', 'uplearn', 'tutorchase'):
            continue
        for c in sub['chapters']:
            if os.path.exists(os.path.join(out_dir(subject), c['folder'], f'{pf}.json')):
                continue
            write_chapter_json(subject, c['code'], pf, payload)


DEFAULT_STUBS = {
    'cognito': {'platform_name': 'Cognito', 'available': False, 'access': 'not_covered_or_js_rendered',
                'material_type': 'video_lessons_revision_notes_quizzes', 'source_urls': ['https://cognito.org/'],
                'items': [], 'notes': 'Cognito does not expose public, server-rendered per-chapter notes for this CIE subject; lessons and practice require the site/account.'},
    'kognity': {'platform_name': 'Kognity', 'available': False, 'access': 'school_subscription (no public chapter sample)',
                'material_type': 'interactive_textbook', 'source_urls': ['https://kognity.com/our-subjects/'],
                'items': [], 'notes': 'Kognity interactive textbook content requires a school demo/account; only marketing pages are public.'},
    'drfrost': {'platform_name': 'Dr Frost Learning', 'available': False, 'access': 'free_core_or_school_subscription',
                'material_type': 'skills_question_bank', 'source_urls': ['https://www.drfrost.org/'],
                'items': [], 'notes': 'Dr Frost is a UK GCSE/A-Level maths skills question bank, not CIE chapter notes.'},
    'uplearn': {'platform_name': 'Up Learn', 'available': False, 'access': 'subscription',
                'material_type': 'online_course', 'source_urls': ['https://uplearn.co.uk/'],
                'items': [], 'notes': 'Up Learn offers paid UK A-Level/GCSE courses; no public CIE chapter notes.'},
    'tutorchase': {'platform_name': 'TutorChase', 'available': False, 'access': 'paid_tutoring',
                   'material_type': 'tutoring_service', 'source_urls': ['https://www.tutorchase.com/'],
                   'items': [], 'notes': 'TutorChase is a 1:1 online tutoring service; no public per-chapter notes.'},
    'snaprevise': {'platform_name': 'SnapRevise', 'available': False, 'access': 'subscription',
                   'material_type': 'summary_sheets_videos', 'source_urls': ['https://snaprevise.co.uk/'],
                   'items': [], 'notes': 'SnapRevise summary sheets/videos for this subject are behind a subscription or not offered for CIE; not extracted.'},
}

STUB_CFG = {}


def _pmt_stub(note, urls=None):
    return {'platform_name': 'Physics & Maths Tutor (PMT)', 'available': False, 'access': 'not_offered_for_cie_subject',
            'material_type': 'past_papers_only_or_other_boards', 'source_urls': urls or ['https://www.physicsandmathstutor.com/'],
            'items': [], 'notes': note}


def _znotes_stub(note):
    return {'platform_name': 'ZNotes', 'available': False, 'access': 'no_public_pdf_for_subject',
            'material_type': 'summarized_notes_pdf', 'source_urls': ['https://znotes.org/'], 'items': [], 'notes': note}


def _seneca_stub(note):
    return {'platform_name': 'Seneca', 'available': False, 'access': 'not_offered_for_cie_subject',
            'material_type': 'revision_notes', 'source_urls': ['https://senecalearning.com/en-gb/revision-notes/'], 'items': [], 'notes': note}


_PMT_NOTES = {
    'igcse_0455': 'PMT Economics revision notes cover A-Level boards (AQE/Edexcel/OCR) and CIE A-Level 9708 only; no CIE IGCSE 0455 notes are published.',
    'igcse_0460': 'PMT Geography revision notes cover A-Level boards and a partial CIE A-Level 9696 set only; no CIE IGCSE 0460 notes are published.',
    'igcse_0509': 'PMT does not publish Chinese First Language (0509) notes.',
    'igcse_0510': 'PMT does not publish CIE IGCSE ESL (0510) notes.',
    'igcse_0606': 'PMT maths revision notes are AQA/Edexcel/OCR GCSE/A-Level (and Edexcel IGCSE) only, not CIE 0606 Additional Mathematics.',
    'alevel_9231': 'PMT Further Mathematics notes are Edexcel/OCR/AQA A-Level only, not CIE 9231 Further Mathematics.',
    'alevel_9618': 'PMT Computer Science revision notes cover CAIE IGCSE 0478 and AQA/OCR A-Level, not CIE A-Level 9618.',
    'alevel_9702': 'PMT has a CIE A-Level Physics topic-questions/past-papers section but no public revision-notes PDFs for 9702.',
    'alevel_9709': 'PMT A-Level Maths revision notes are UK board (AQA/Edexcel/OCR) only, not CIE 9709.',
    'alevel_9868': 'PMT does not publish Chinese Language & Literature (9868) notes.',
}
_ZNOTES_NOTES = {
    'igcse_0509': 'ZNotes/PapaCambridge does not list a Chinese First Language (0509) summarized notes PDF.',
    'igcse_0510': 'ZNotes/PapaCambridge does not list an ESL (0510) theory summarized notes PDF.',
    'igcse_0606': 'ZNotes/PapaCambridge does not list an Additional Mathematics (0606) summarized notes PDF (ZNotes covers 0580 Mathematics).',
    'alevel_9231': 'ZNotes/PapaCambridge does not list a Further Mathematics (9231) summarized notes PDF.',
    'alevel_9618': 'ZNotes/PapaCambridge does not list a CAIE A-Level Computer Science (9618) summarized notes PDF.',
    'alevel_9696': 'ZNotes/PapaCambridge does not list a CAIE A-Level Geography (9696) summarized notes PDF.',
    'alevel_9868': 'ZNotes/PapaCambridge does not list a Chinese Language & Literature (9868) summarized notes PDF.',
}
_SENECA_NOTES_AL = 'Seneca A-Level revision notes follow UK boards (AQA/Edexcel/OCR) and do not offer CIE A-Level notes for this subject; not extracted.'
_SENECA_NOTES_OTHER = 'Seneca does not offer Cambridge International IGCSE notes for this subject.'
_SENECA_NOTES = {
    'igcse_0460': 'Seneca Cambridge International IGCSE Geography notes follow the 2027 10-topic syllabus (rivers, coasts, hazards, populations, urbanisation, development, economic world, food, energy), which does not map cleanly to the platform 0460 three-theme chapters; not mapped to avoid misleading chapter mapping.',
    'igcse_0509': _SENECA_NOTES_OTHER, 'igcse_0510': _SENECA_NOTES_OTHER, 'igcse_0606': _SENECA_NOTES_OTHER, 'igcse_9868': _SENECA_NOTES_OTHER,
    'alevel_9231': _SENECA_NOTES_AL, 'alevel_9618': _SENECA_NOTES_AL, 'alevel_9696': _SENECA_NOTES_AL, 'alevel_9700': _SENECA_NOTES_AL,
    'alevel_9701': _SENECA_NOTES_AL, 'alevel_9702': _SENECA_NOTES_AL, 'alevel_9708': _SENECA_NOTES_AL, 'alevel_9709': _SENECA_NOTES_AL,
}
def _sme_stub(note):
    return {'platform_name': 'Save My Exams', 'available': False, 'access': 'not_offered_for_subject',
            'material_type': 'revision_notes', 'source_urls': ['https://www.savemyexams.com/igcse/'],
            'items': [], 'notes': note}


_SME_NOTES = {
    'igcse_0509': 'Save My Exams lists CIE IGCSE Chinese First Language 0509 past papers only; no revision notes are published.',
    'igcse_0510': 'Save My Exams lists CIE IGCSE English as a Second Language past papers only; its English revision notes cover 0500 First Language English, not 0510 ESL.',
    'alevel_9231': 'Save My Exams CIE A-Level Maths revision notes cover 9709 only; no Further Mathematics 9231 revision notes are published.',
    'alevel_9696': 'Save My Exams lists CIE A-Level Geography 9696 past papers only; no revision notes are published.',
    'alevel_9868': 'Save My Exams lists CIE A-Level Chinese past papers only; no revision notes for 9868 are published.',
}
for _s in ALL_SUBJECTS:
    cfg = {}
    if _s not in SME_CFG:
        cfg['savemyexams'] = _sme_stub(_SME_NOTES.get(_s, 'Save My Exams does not publish revision notes for this subject.'))
    if _s not in PMT_CFG:
        cfg['pmt'] = _pmt_stub(_PMT_NOTES.get(_s, 'No PMT CIE notes for this subject.'))
    if _s not in ZNOTES_PDFS:
        cfg['znotes'] = _znotes_stub(_ZNOTES_NOTES.get(_s, 'No ZNotes PDF for this subject.'))
    if _s not in SEN_CFG:
        cfg['seneca'] = _seneca_stub(_SENECA_NOTES.get(_s, _SENECA_NOTES_OTHER))
    STUB_CFG[_s] = cfg


# ------------------------------------------------------------------ main
def main():
    args = sys.argv[1:]
    if not args:
        args = ['sme', 'znotes', 'pmt', 'seneca', 'stubs', 'index']
    only = args[0]
    subjects = args[1:] if len(args) > 1 else list(ALL_SUBJECTS.keys())
    for subject in subjects:
        os.makedirs(out_dir(subject), exist_ok=True)
    if only == 'sme':
        run_sme(subjects)
    elif only == 'znotes':
        run_znotes(subjects)
    elif only == 'pmt':
        run_pmt(subjects)
    elif only == 'seneca':
        run_seneca(subjects)
    elif only == 'stubs':
        for s in subjects:
            write_stubs(s)
    elif only == 'index':
        for s in subjects:
            write_index(s)
        return
    if only != 'index':
        for s in subjects:
            if os.path.isdir(out_dir(s)):
                write_index(s)
    print('DONE', only, subjects, flush=True)


if __name__ == '__main__':
    main()
