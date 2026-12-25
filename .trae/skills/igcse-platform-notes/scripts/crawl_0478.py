#!/usr/bin/env python3
"""Crawl public IGCSE 0478 Computer Science study materials from researched platforms,
organise them into per-chapter folders, one JSON per platform per chapter."""
import ssl, urllib.request, json, os, re, time, hashlib, sys
from bs4 import BeautifulSoup
import fitz

ROOT = '/Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass'
OUT = os.path.join(ROOT, 'modules/igclass/papers/igcse_0478/notes')
CACHE = '/private/tmp/cs-materials/cache'
os.makedirs(CACHE, exist_ok=True)

UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
CTX = ssl.create_default_context(); CTX.check_hostname = False; CTX.verify_mode = ssl.CERT_NONE
FETCHED_AT = '2026-12-25'

CHAPTERS = [
    ('1.1', 'Number Systems', 'number-systems'),
    ('1.2', 'Text, Sound and Images', 'text-sound-and-images'),
    ('1.3', 'Data Storage and Compression', 'data-storage-and-compression'),
    ('2.1', 'Types and Methods of Data Transmission', 'data-transmission'),
    ('2.2', 'Methods of Error Detection', 'error-detection'),
    ('2.3', 'Encryption', 'encryption'),
    ('3.1', 'Computer Architecture', 'computer-architecture'),
    ('3.2', 'Input and Output Devices', 'input-and-output-devices'),
    ('3.3', 'Data Storage', 'data-storage'),
    ('3.4', 'Network Hardware', 'network-hardware'),
    ('4.1', 'Types of Software and Interrupts', 'software-and-interrupts'),
    ('4.2', 'Types of Programming Language, Translators and IDEs', 'programming-languages-and-ides'),
    ('5.1', 'The Internet and the World Wide Web', 'internet-and-www'),
    ('5.2', 'Digital Currency', 'digital-currency'),
    ('5.3', 'Cyber Security', 'cyber-security'),
    ('6.1', 'Automated Systems', 'automated-systems'),
    ('6.2', 'Robotics', 'robotics'),
    ('6.3', 'Artificial Intelligence', 'artificial-intelligence'),
    ('7.1', 'The Program Development Life Cycle', 'program-development-life-cycle'),
    ('7.2', 'Computer Systems, Sub-systems and Decomposition', 'sub-systems-and-decomposition'),
    ('7.3', 'Explaining the Purpose of an Algorithm', 'explaining-algorithms'),
    ('7.4', 'Standard Methods of Solution', 'standard-methods-of-solution'),
    ('7.5', 'Validation and Verification', 'validation-and-verification'),
    ('7.6', 'Test Data', 'test-data'),
    ('7.7', 'Trace Tables and Dry Runs', 'trace-tables-and-dry-runs'),
    ('7.8', 'Identifying Errors in Algorithms', 'identifying-errors'),
    ('7.9', 'Writing and Amending Algorithms', 'writing-and-amending-algorithms'),
    ('8.1', 'Programming Concepts', 'programming-concepts'),
    ('8.2', 'Arrays', 'arrays'),
    ('8.3', 'File Handling', 'file-handling'),
    ('9.1', 'Database', 'database'),
    ('10.1', 'Logic Gate Symbols', 'logic-gate-symbols'),
    ('10.2', 'Logic Gates', 'logic-gates'),
    ('10.3', 'Logic Circuits', 'logic-circuits'),
    ('11.1', 'General Style (Pseudocode)', 'pseudocode-general-style'),
    ('11.2', 'Variables, Constants and Data Types (Pseudocode)', 'variables-constants-and-data-types'),
    ('11.3', 'Arrays (Pseudocode)', 'pseudocode-arrays'),
    ('11.4', 'Common Operations (Pseudocode)', 'common-operations'),
    ('11.5', 'Selection (Pseudocode)', 'selection'),
    ('11.6', 'Iteration (Pseudocode)', 'iteration'),
    ('11.7', 'Procedures and Functions (Pseudocode)', 'procedures-and-functions'),
    ('11.8', 'File Handling (Pseudocode)', 'pseudocode-file-handling'),
]
CH = {c[0]: {'code': c[0], 'title': c[1], 'slug': c[2], 'folder': f'{c[0]}-{c[2]}'} for c in CHAPTERS}


def fetch_bytes(url, timeout=45, retries=2):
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
    """Flatten an HTML subtree into ordered blocks: heading / paragraph / list_item / table / quote."""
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
                    return  # stop at practice section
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
                    cells = [c for idx, c in enumerate(cells) if c or any(x for x in cells[idx:])]
                    if any(cells):
                        rows.append([c for c in cells if c != '' or True])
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


# ------------------------------------------------------------------ SME
SME_BASE = 'https://www.savemyexams.com'
SME_MAP = {
    'number-systems': '1.1', 'text-sound-and-images': '1.2', 'data-storage-and-compression': '1.3',
    'types-and-methods-of-data-transmission': '2.1', 'methods-of-error-detection': '2.2', 'encryption': '2.3',
    'computer-architecture': '3.1', 'input-and-output-devices': '3.2', 'data-storage': '3.3', 'network-hardware': '3.4',
    'types-of-software-and-interrupts': '4.1', 'types-of-programming-language-translators-and-ides': '4.2',
    'the-internet-and-the-world-wide-web': '5.1', 'digital-currency': '5.2', 'cyber-security': '5.3',
    'automated-systems': '6.1', 'robotics': '6.2', 'artificial-intelligence': '6.3',
    'development-life-cycle': '7.1', 'computer-sub-systems': '7.2', 'algorithms': '7.3',
    'standard-methods-of-a-solution': '7.4', 'validation-and-verification': '7.5',
    'identifying-errors': '7.8', 'programming-concepts': '8.1', 'arrays': '8.2', 'file-handling': '8.3',
    'databases': '9.1', 'sql': '9.1', 'boolean-logic': '10.3',
}
SME_PAGE_OVERRIDE = {
    'explaining-algorithms': '7.3', 'designing-algorithms': '7.3',
    'validation-and-verification': '7.5', 'suitable-test-data': '7.6', 'trace-tables': '7.7',
    'identifying-errors': '7.8', 'writing-and-amending-algorithms': '7.9',
    'logic-gates': '10.2', 'truth-tables': '10.3', 'logic-expressions': '10.3', 'logic-circuits': '10.3',
}


def crawl_sme():
    html = fetch_text('https://www.savemyexams.com/igcse/computer-science/cie/23/revision-notes/')
    soup = BeautifulSoup(html, 'html.parser')
    urls = sorted({a['href'].split('?')[0] for a in soup.find_all('a', href=True)
                   if '/igcse/computer-science/cie/23/revision-notes/' in a['href']})
    items_by_ch = {c[0]: [] for c in CHAPTERS}
    for u in urls:
        parts = [p for p in u.split('/revision-notes/')[-1].split('/') if p]
        if len(parts) < 3:
            continue
        if parts[0].startswith('11-exam-technique'):
            continue
        sub, page = parts[1], parts[2]
        code = SME_PAGE_OVERRIDE.get(page) or SME_MAP.get(sub)
        if not code or code not in CH:
            continue
        full = SME_BASE + u if u.startswith('/') else u
        try:
            ph = fetch_text(full, timeout=50)
        except Exception as e:
            print('SME FAIL', u, e)
            continue
        psoup = BeautifulSoup(ph, 'html.parser')
        root = None
        for d in psoup.find_all('div'):
            if 'revision-note-content' in ' '.join(d.get('class') or []):
                root = d
                break
        if root is None:
            root = psoup.find('main')
        title_el = psoup.find('h1')
        title = clean(title_el.get_text(' ', strip=True)) if title_el else page
        blocks = extract_blocks(root) if root else []
        # strip author/reviewer bios at end
        cut = len(blocks)
        for i, b in enumerate(blocks):
            if b.get('type') == 'heading' and re.match(r'^Author\b', b.get('text', '')):
                cut = i
                break
        blocks = blocks[:cut]
        items_by_ch[code].append({'title': title, 'url': full, 'blocks': blocks})
        print('SME', code, title[:60], len(blocks))
    for c in CHAPTERS:
        code = c[0]
        items = items_by_ch[code]
        note = ''
        if code in ('7.3', '10.1'):
            note = 'Approximate mapping: SME groups this content under slightly different subtopic headings.'
        if code.startswith('11.'):
            note = 'SME has no pseudocode-appendix revision notes; see exam-technique programming guidance pages.'
        write_chapter_json(code, 'savemyexams', {
            'platform_name': 'Save My Exams',
            'available': bool(items),
            'access': 'public_notes (exam questions & flashcards require subscription)',
            'material_type': 'revision_notes',
            'source_urls': [it['url'] for it in items],
            'items': items,
            'notes': note or ('Free revision notes; exam questions and flashcards are part of the paid subscription.' if items else 'No matching revision notes found for this chapter.'),
        })


# --------------------------------------------------------------- Seneca
SEN_MAP = {
    'binary-numbers': '1.1', 'negative-binary-numbers': '1.1', 'hexadecimal': '1.1', 'using-hexadecimal': '1.1',
    'converting-binary-and-hexadecimal': '1.1', 'converting-denary-and-hexadecimal': '1.1', 'binary-in-computer-systems': '1.1',
    'capacity': '1.3', 'calculating-capacity-requirements': '1.3', 'data-compression': '1.3', 'run-length-encoding': '1.3', 'file-formats': '1.3',
    'packet-switching': '2.1', 'data-transmission': '2.1', 'universal-serial-bus-usb': '2.1',
    'parity-check': '2.2', 'checksum-and-echo-checks': '2.2', 'encryption': '2.3',
    'elements-of-computer-systems': '3.1', 'types-of-computer-system': '3.1', 'von-neumann-architecture': '3.1',
    'the-fetch-decode-execute-cycle': '3.1', 'factors-affecting-cpu-performance': '3.1', 'computational-logic': '3.1',
    'input-devices': '3.2', '2d-and-3d-scanners': '3.2', 'code-readers': '3.2',
    'solid-state-storage': '3.3', 'magnetic-storage': '3.3', 'examples-of-magnetic-storage': '3.3',
    'optical-storage': '3.3', 'examples-of-optical-storage': '3.3', 'types-of-optical-disk': '3.3', 'storage-requirements': '3.3',
    'translation-compilers': '4.2', 'translation-interpreters': '4.2', 'translation-assemblers': '4.2',
    'high-level-languages': '4.2', 'low-level-languages': '4.2', 'network-hardware': '3.4',
    'operating-systems': '4.1', 'interrupts': '4.1',
    'the-internet': '5.1', 'uniform-resource-locators-urls': '5.1', 'dns': '5.1', 'html': '5.1', 'cookies': '5.1', 'web-hosting': '5.1',
    'digital-currency': '5.2',
    'automated-systems': '6.1', 'robotics': '6.2', 'artificial-intelligence': '6.3',
    'computational-thinking-abstraction': '7.2', 'computational-thinking-decomposition': '7.2', 'computational-thinking-algorithmic-thinking': '7.2',
    'pseudocode': '7.3', 'flow-diagrams': '7.3',
    'interpreting-correcting-and-completing-algorithm': '7.8', 'correcting-algorithms': '7.9', 'completing-algorithms': '7.9',
    'testing': '7.6', 'types-of-testing': '7.6', 'test-plans': '7.6',
    'validation-and-sanitation': '7.5', 'authentication-and-contingencies': '7.5',
    'programming-fundamentals-variables-and-constants': '8.1', 'programming-fundamentals-comments': '8.1',
    'programming-fundamentals-input-and-output': '8.1', 'data-types': '8.1', 'casting': '8.1',
    'controlling-program-flow-sequence': '8.1', 'controlling-program-flow-selection': '8.1', 'controlling-program-flow-iteration': '8.1',
    'modularity-subroutines': '8.1', 'modularity-scope': '8.1', 'arrays': '8.2',
    'structuring-data-records': '9.1', 'structuring-data-databases': '9.1', 'sql': '9.1',
    'binary-systems': '10.2', 'logic-circuits': '10.3', 'truth-tables': '10.3', 'evaluating-expressions': '10.3', 'boolean-operators': '10.3',
}
SEN_CYBER_PREFIX = '1-6-'


def sen_code(url):
    slug = url.rstrip('/').split('/')[-1]
    m = re.match(r'(\d+)-(\d+)-(\d+)-(.*)', slug)
    if not m:
        return None
    page = m.group(4)
    if page.endswith('sensors') or page.endswith('sensor'):
        return '3.2'
    if slug.startswith(SEN_CYBER_PREFIX):
        return '5.3'
    if page == 'end-of-topic-test-logic':
        return None
    return SEN_MAP.get(page)


def crawl_seneca():
    html = fetch_text('https://senecalearning.com/en-gb/revision-notes/igcse/computer-science/cambridge-international', timeout=50)
    soup = BeautifulSoup(html, 'html.parser')
    urls = []
    for a in soup.find_all('a', href=True):
        h = a['href'].split('?')[0]
        if '/revision-notes/igcse/computer-science/cambridge-international/' in h:
            if h.startswith('/'):
                h = 'https://senecalearning.com' + h
            if h not in urls:
                urls.append(h)
    print('Seneca urls', len(urls))
    items_by_ch = {c[0]: [] for c in CHAPTERS}
    for u in urls:
        code = sen_code(u)
        if not code:
            continue
        try:
            ph = fetch_text(u, timeout=50)
        except Exception as e:
            print('SENECA FAIL', u, e)
            continue
        psoup = BeautifulSoup(ph, 'html.parser')
        main = psoup.find('main') or psoup.find('article')
        h1 = psoup.find('h1')
        title = clean(h1.get_text(' ', strip=True)) if h1 else u.rstrip('/').split('/')[-1]
        blocks = extract_blocks(main, drop_tests_heading=True) if main else []
        # drop leading stray text blocks that are just page chrome
        if blocks and blocks[0]['type'] == 'text':
            blocks = blocks[1:]
        items_by_ch[code].append({'title': title, 'url': u, 'blocks': blocks})
        print('SEN', code, title[:60], len(blocks))
    for c in CHAPTERS:
        code = c[0]
        items = items_by_ch[code]
        note = ''
        if code in ('1.1', '3.1', '3.2', '4.2', '7.3', '7.4', '7.5', '7.6', '7.8', '7.9', '8.1', '10.2', '10.3'):
            note = 'Seneca uses its own coarse numbering; mapping to this 0478 chapter is approximate. Notes also omit some 0478 1.1–10 subtopics.'
        write_chapter_json(code, 'seneca', {
            'platform_name': 'Seneca',
            'available': bool(items),
            'access': 'public_notes (interactive Test yourself requires free Seneca account)',
            'material_type': 'revision_notes',
            'source_urls': [it['url'] for it in items],
            'items': items,
            'notes': note or ('Short bullet-point notes with diagrams; free interactive practice linked from each note.' if items else 'No matching Seneca note found for this 0478 chapter.'),
        })


# ------------------------------------------------------------------ PMT
PMT_TOPICS = [
    (1, '1-Data-Representation'), (2, '2-Data-Transmission'), (3, '3-Hardware'), (4, '4-Software'),
    (5, '5-The-Internet-and-Its-Uses'), (6, '6-Automated-and-Emerging-Technologies'),
    (7, '7-Algorithm-Design-and-Problem-Solving'), (8, '8-Programming'), (9, '9-Databases'), (10, '10-Boolean'),
]


def pdf_text(bytes_data):
    doc = fitz.open(stream=bytes_data, filetype='pdf')
    return '\n'.join(page.get_text() for page in doc)


def split_numbered_sections(text):
    pat = re.compile(r'(?m)^(\d{1,2}\.\d{1,2})\s+([^\n]{2,80})$')
    matches = list(pat.finditer(text))
    out = {}
    for i, m in enumerate(matches):
        code = m.group(1)
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        out[code] = clean(text[start:end])
    return out


PMT_NAMED_SPLIT = {
    7: [('7.1', 'Program development life cycle'), ('7.2', 'System decomposition'),
        ('7.3', 'Methods to design and construct a solution to a problem'), ('7.4', 'Standard methods of solution'),
        ('7.5', 'Validation'), ('7.6', 'Test data'), ('7.7', 'Trace Tables and Dry-Runs'),
        ('7.8', 'Identifying and correcting errors')],
    9: [('9.1', 'Database terminology')],
    10: [('10.2', 'Logic gates'), ('10.3', 'Truth tables')],
}


def split_named_sections(text, topic_num):
    markers = PMT_NAMED_SPLIT.get(topic_num, [])
    found = []
    for code, marker in markers:
        m = re.search(r'(?m)^' + re.escape(marker) + r'\s*$', text)
        if m:
            found.append((m.start(), m.end(), code))
    found.sort()
    out = {}
    for i, (st, en, code) in enumerate(found):
        end = found[i + 1][0] if i + 1 < len(found) else len(text)
        body = clean(text[en:end])
        if body:
            out[code] = body
    return out


def crawl_pmt():
    items_by_ch = {c[0]: [] for c in CHAPTERS}
    notes_by_ch = {c[0]: [] for c in CHAPTERS}
    for num, folder in PMT_TOPICS:
        for kind, fname in [('Summary Notes', 'Summary%20Notes.pdf'), ('Definitions', 'Definitions.pdf')]:
            url = f'https://pmt.physicsandmathstutor.com/download/Computer-Science/GCSE/Notes/CAIE/{folder}/{fname}'
            try:
                print('PMT fetching', folder, kind, flush=True)
                data = fetch_bytes(url, timeout=45, retries=1)
                text = pdf_text(data)
            except Exception as e:
                print('PMT FAIL', folder, kind, e)
                continue
            secs = split_numbered_sections(text)
            secs = {k: v for k, v in secs.items() if k.startswith(f'{num}.')}
            if not secs and kind == 'Summary Notes':
                secs = split_named_sections(text, num)
            if not secs and kind == 'Definitions':
                # topic-level glossary: attach to every chapter of this topic
                for code in CH:
                    if code.startswith(f'{num}.'):
                        items_by_ch[code].append({
                            'title': f'PMT CAIE IGCSE CS Definitions (Topic {num}, topic-level)',
                            'url': url,
                            'blocks': [{'type': 'text', 'text': clean(text)}],
                        })
                        notes_by_ch[code].append(folder)
                print('PMT', folder, kind, 'chars', len(text), 'topic-level definitions attached to topic chapters')
                continue
            if not secs and kind == 'Summary Notes':
                for code in CH:
                    if code.startswith(f'{num}.'):
                        items_by_ch[code].append({
                            'title': f'PMT CAIE IGCSE CS Summary Notes (Topic {num}, whole topic)',
                            'url': url,
                            'blocks': [{'type': 'text', 'text': clean(text)}],
                        })
                        notes_by_ch[code].append(folder)
                print('PMT', folder, kind, 'chars', len(text), 'no section markers; whole topic attached to topic chapters')
                continue
            print('PMT', folder, kind, 'chars', len(text), 'sections', sorted(secs.keys()))
            for code, body in secs.items():
                if code in CH and body and len(body) > 40:
                    items_by_ch[code].append({
                        'title': f'PMT CAIE IGCSE CS {kind} — {code}',
                        'url': url,
                        'blocks': [{'type': 'text', 'text': body}],
                    })
                    notes_by_ch[code].append(folder)
    for c in CHAPTERS:
        code = c[0]
        items = items_by_ch[code]
        extra = ''
        if code == '1.1':
            extra = ' Topic-level PDFs for Topic 1: Summary Notes, Definitions, plus Number Systems QP & MS (2015–2024). QP: https://pmt.physicsandmathstutor.com/download/Computer-Science/GCSE/Topic-Qs/CAIE/1-Data-Representation/Number%20Systems%20QP.pdf ; MS: .../Number%20Systems%20MS.pdf'
        write_chapter_json(code, 'pmt', {
            'platform_name': 'Physics & Maths Tutor (PMT)',
            'available': bool(items),
            'access': 'free_pdf',
            'material_type': 'revision_notes_pdf',
            'source_urls': sorted({it['url'] for it in items}),
            'items': items,
            'notes': ('Free CAIE IGCSE Computer Science PDF notes (Summary Notes & Definitions) from PMT; PDFs are topic-level and split into sections here.' + extra) if items else 'No PMT notes section matched this chapter (PMT notes are organised by 10 topics; some subtopics may be merged or missing).',
        })


# ---------------------------------------------------------------- ZNotes
Z_MAP = {
    '1.1': '1.1', '1.2': '1.3', '1.3': '1.1', '1.4': '1.1', '1.5': '2.2', '1.6': '1.2', '1.7': '1.3',
    '2.1': '2.1', '2.2': '2.1', '2.3': '2.1', '2.4': '2.1', '2.5': '2.3', '2.6': '5.1',
    '3.1': '10.2', '3.2': '3.1', '3.3': '3.2', '3.4': '3.2', '3.5': '3.3', '3.6': '4.2',
    '4.1': '5.3', '4.2': '5.3', '4.3': '2.3', '4.4': '5.3', '4.5': '4.1', '5.1': '4.1',
}
ZNOTES_URL = 'https://ab8ff295-1303-4379-aa43-674127d770d3.filesusr.com/ugd/d8073e_70674fcd12f0496c83b3ccabdef69664.pdf'


def crawl_znotes():
    text = pdf_text(fetch_bytes(ZNOTES_URL, timeout=90, retries=2))
    pat = re.compile(r'(?m)^([1-5]\.\d+)\s+([^\n]{2,80})$')
    matches = list(pat.finditer(text))
    items_by_ch = {c[0]: [] for c in CHAPTERS}
    for i, m in enumerate(matches):
        zcode = m.group(1)
        code = Z_MAP.get(zcode)
        if not code:
            continue
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        body = clean(text[start:end])
        title = clean(m.group(0))
        if len(body) < 30:
            continue
        items_by_ch[code].append({
            'title': f'ZNotes {title}',
            'url': ZNOTES_URL,
            'blocks': [{'type': 'text', 'text': body}],
        })
    for c in CHAPTERS:
        code = c[0]
        items = items_by_ch[code]
        write_chapter_json(code, 'znotes', {
            'platform_name': 'ZNotes',
            'available': bool(items),
            'access': 'free_pdf',
            'material_type': 'summarized_notes_pdf',
            'source_urls': [ZNOTES_URL] if items else [],
            'items': items,
            'notes': 'ZNotes 0478 summarized notes PDF is based on the 2017–19 syllabus (missing newer 0478 1.1 content such as binary addition/overflow, logical shifts and two\'s complement). ZNotes numbering differs from the 2026–2028 syllabus; sections are mapped approximately.' if items else 'ZNotes (2017–19 syllabus) has no section matching this 0478 chapter.',
        })


# ------------------------------------------------------------- SnapRevise
SNAP_MAP = {
    'overview-of-number-systems': '1.1', 'converting-denary-and-binary': '1.1', 'converting-denary-and-hexadecimal': '1.1',
    'converting-binary-and-hexadecimal': '1.1', 'binary-addition': '1.1',
    'characters': '1.2', 'images': '1.2', 'sound': '1.2',
    'compression': '1.3', 'units-of-data-storage': '1.3',
    'types-of-storage': '3.3', 'magnetic-storage': '3.3', 'optical-storage': '3.3', 'primary-storage': '3.3', 'secondary-storage': '3.3',
    'purpose-and-components-of-the-cpu': '3.1', 'von-neumann-architecture': '3.1', 'the-fetch-execute-cycle': '3.1',
    'factors-affecting-cpu-performance': '3.1', 'embedded-systems': '3.1',
    'network-hardware-lans': '3.4', 'transmission-media': '3.4', 'ip-and-mac-addressing': '3.4',
    'modes-of-connection': '2.1', 'protocols': '2.1', 'lan-and-wan': '2.1', 'overview-of-networks': '2.1',
    'the-internet-and-the-world-wide-web': '5.1', 'accessing-the-internet': '5.1', 'the-cloud': '5.1',
    'functions-of-operating-systems': '4.1', 'system-software': '4.1', 'utility-system-software': '4.1',
    'high-vs-low-level-programming-languages': '4.2', 'integrated-development-environment-ide': '4.2', 'translators': '4.2',
    'forms-of-attack': '5.3', 'identifying-vulnerabilities': '5.3', 'preventing-vulnerabilities': '5.3',
    'automated-systems': '6.1', 'functions-of-automated-systems': '6.1', 'types-of-computer-system': '6.1',
    'expert-systems-rule-based-ai': '6.3', 'key-features-of-ai': '6.3', 'machine-learning-learning-based-ai': '6.3',
    'structure-diagrams': '7.1', 'flow-diagrams': '7.3', 'pseudocode': '7.3', 'nesting-in-algorithms': '7.4',
    'searching-algorithms': '7.4', 'sorting-algorithms': '7.4', 'key-terms-for-algorithms': '7.4',
    'defensive-design': '7.5', 'maintainability': '7.5',
    'purpose-of-testing': '7.6', 'types-of-test-data': '7.6', 'types-of-testing-and-test-plans': '7.6', 'types-of-errors': '7.8',
    'amending-algorithms': '7.9', 'refining-algorithms': '7.9', 'trace-tables': '7.7',
    'arrays-lists': '8.2', 'file-handling': '8.3', 'random-number-generation-rng': '8.1', 'records': '9.1',
    'string-manipulation': '8.1', 'structured-query-language-sql': '9.1', 'subprograms': '8.1',
    'standard-data-types': '8.1', 'casting-type-conversion': '8.1', 'arithmetic-operators': '8.1',
    'boolean-operators': '8.1', 'comparison-operators': '8.1', 'key-terms-in-programming': '8.1',
    'logic-gates-and-symbols': '10.2', 'combining-operators': '10.3',
    'basic-structure-of-python': '8.1', 'key-features-of-python': '8.1',
}


def crawl_snaprevise():
    idx = fetch_text('https://snaprevise.co.uk/summary-sheets/gcse-computer-science?board=pearson-igcse', timeout=60)
    soup = BeautifulSoup(idx, 'html.parser')
    raw_links = [a['href'].split('?')[0] for a in soup.find_all('a', href=True)
                 if '/summary-sheets/gcse-computer-science/' in a['href']]
    links = sorted({'/summary-sheets/gcse-computer-science/' + h.split('/summary-sheets/gcse-computer-science/')[1] for h in raw_links})
    print('SnapRevise links', len(links))
    items_by_ch = {c[0]: [] for c in CHAPTERS}
    seen = set()
    for l in links:
        slug = l.rstrip('/').split('/')[-1]
        code = SNAP_MAP.get(slug)
        if not code or (l in seen):
            continue
        seen.add(l)
        url = (l if l.startswith('http') else 'https://snaprevise.co.uk' + l) + '?board=pearson-igcse'
        try:
            ph = fetch_text(url, timeout=40)
        except Exception as e:
            print('SNAP FAIL', slug, e)
            continue
        psoup = BeautifulSoup(ph, 'html.parser')
        mains = psoup.find_all('main')
        main = mains[1] if len(mains) > 1 else (mains[0] if mains else None)
        h1 = psoup.find('h1')
        title = clean(h1.get_text(' ', strip=True)) if h1 else slug
        blocks = []
        if main:
            root = psoup.new_tag('div')
            for ch in list(main.children):
                root.append(ch.extract() if hasattr(ch, 'extract') else ch)
            blocks = extract_blocks(root)
            blocks = [b for b in blocks if not (b['type'] == 'paragraph' and re.search(r'Sign up to unlock|Cancel anytime', b.get('text', '')))]
            blocks = [b for b in blocks if not (b['type'] == 'heading' and 'Unlock' in b.get('text', ''))]
        items_by_ch[code].append({'title': title, 'url': url, 'blocks': blocks})
        print('SNAP', code, title[:55], len(blocks))
    for c in CHAPTERS:
        code = c[0]
        items = items_by_ch[code]
        write_chapter_json(code, 'snaprevise', {
            'platform_name': 'SnapRevise',
            'available': bool(items),
            'access': 'free_excerpt (full topic summaries/videos/flashcards require subscription)',
            'material_type': 'topic_summary_sheet',
            'source_urls': [it['url'] for it in items],
            'items': items,
            'notes': 'SnapRevise Computer Science summary sheets use the Pearson IGCSE board selector (GCSE/IGCSE Computer Science); public pages show the summary excerpt, full content requires subscription. SnapRevise video lessons do not include Computer Science.' if items else 'No SnapRevise summary sheet matched this chapter.',
        })


# --------------------------------------------------------------- stubs
def write_stubs():
    stubs = {
        'cognito': {
            'platform_name': 'Cognito',
            'available': False,
            'access': 'free_past_papers_only_for_cie_0478',
            'material_type': 'past_papers',
            'source_urls': ['https://cognito.org/specifications/gcse/computer-science/cie', 'https://cognito.org/courses/gcse/computer-science/cie'],
            'items': [],
            'notes': 'Cognito has no CIE 0478 lesson notes; it provides 110 CIE 0478 past papers + mark schemes and a specification page. Computer Science lessons/notes exist only for OCR/AQA GCSE (e.g. 2.4 Binary Numbers, 2.5 Binary Arithmetic, 2.6 Hexadecimal Numbers).',
        },
        'kognity': {
            'platform_name': 'Kognity',
            'available': False,
            'access': 'school_subscription (no public chapter sample)',
            'material_type': 'interactive_textbook',
            'source_urls': ['https://kognity.com/our-subjects/igcse/computer-science/'],
            'items': [],
            'notes': 'Kognity for Cambridge IGCSE Computer Science is endorsed for 0478/0984/2210 (FE 2023): videos, H5P applets, animations, 700+ auto-corrected questions, assignments & analytics, Trinket programming. Public sample/1.1 content requires a demo/school login.',
        },
        'drfrost': {
            'platform_name': 'Dr Frost Learning',
            'available': False,
            'access': 'not_offered',
            'material_type': 'none',
            'source_urls': ['https://www.drfrost.org/pricing'],
            'items': [],
            'notes': 'Dr Frost is a maths-focused platform; no IGCSE 0478 Computer Science course or materials were found.',
        },
        'uplearn': {
            'platform_name': 'Up Learn',
            'available': False,
            'access': 'not_offered',
            'material_type': 'none',
            'source_urls': ['https://uplearn.co.uk/a-level'],
            'items': [],
            'notes': 'Up Learn offers A-Level/GCSE maths and science subjects (Maths, Physics, Chemistry, Biology, Economics, Psychology); no Computer Science course.',
        },
        'tutorchase': {
            'platform_name': 'TutorChase',
            'available': False,
            'access': 'paid_tutoring',
            'material_type': 'tutoring_service',
            'source_urls': ['https://www.tutorchase.com/igcse/computer-science'],
            'items': [],
            'notes': 'TutorChase offers 1:1 online IGCSE Computer Science tutoring (£30–70/hour) including its IGCSE Resources Platform; no public per-chapter notes.',
        },
    }
    for code in CH:
        for platform, payload in stubs.items():
            p = dict(payload)
            if platform == 'tutorchase' and code == '1.1':
                pass
            write_chapter_json(code, platform, p)


def write_index():
    idx = {'fetched_at': FETCHED_AT, 'doc': 'IGCSE 0478 Computer Science (2026–2028)', 'output_dir': OUT,
           'platforms': ['savemyexams', 'pmt', 'seneca', 'snaprevise', 'znotes', 'cognito', 'kognity', 'drfrost', 'uplearn', 'tutorchase'],
           'chapters': []}
    for c in CHAPTERS:
        code = c[0]
        folder = os.path.join(OUT, CH[code]['folder'])
        cov = {}
        for pf in idx['platforms']:
            p = os.path.join(folder, f'{pf}.json')
            if os.path.exists(p):
                d = json.load(open(p, encoding='utf-8'))
                cov[pf] = {'available': d.get('available', False), 'items': len(d.get('items', []))}
            else:
                cov[pf] = None
        idx['chapters'].append({'code': code, 'title': CH[code]['title'], 'folder': CH[code]['folder'], 'coverage': cov})
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(idx, f, ensure_ascii=False, indent=2)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:] if len(sys.argv) > 1 else None
    if not only or 'sme' in only:
        crawl_sme()
    if not only or 'seneca' in only:
        crawl_seneca()
    if not only or 'pmt' in only:
        crawl_pmt()
    if not only or 'znotes' in only:
        crawl_znotes()
    if not only or 'snaprevise' in only:
        crawl_snaprevise()
    if not only or 'stubs' in only:
        write_stubs()
    write_index()
    print('DONE', OUT)
