#!/usr/bin/env python3
"""Rewrite 0580 markscheme plain-text math into inline KaTeX ($...$).

Pipeline (compute only, no write):
  - extract flagged markscheme rows from modules/igclass/server/data/papers/0580_*.json
  - call project LLM gateway (deepseek-flash) to wrap math spans in $...$
  - validate each conversion strictly (words/codes/numbers/headings/lines preserved)
  - cache to tmp/0580-ms-katex/<sha1>.json

Usage (repo root):
  python3 .agents/skills/igclass-paper-conversion/scripts/markscheme_katex.py [--limit N] [--only 0580_s26_11] [--workers 8] [--revalidate]
"""
import argparse
import concurrent.futures
import glob
import hashlib
import json
import os
import re
import sys
import threading
import time
import unicodedata
import urllib.request
from collections import Counter

def _find_root():
    d = os.path.dirname(os.path.abspath(__file__))
    for _ in range(8):
        if os.path.isdir(os.path.join(d, 'modules')) and os.path.isdir(os.path.join(d, '.agents')):
            return d
        d = os.path.dirname(d)
    return os.getcwd()


ROOT = _find_root()
DATA_DIR = os.path.join(ROOT, 'modules/igclass/server/data/papers')
CACHE_DIR = os.path.join(ROOT, 'tmp/0580-ms-katex')
REPORT = os.path.join(ROOT, 'reports/0580-ms-katex-run.json')

FLAG = re.compile(r'[−₂₁₀ₙⁿ²³≠≤≥×÷√πθ°⁰¹⁴⁵⁶⁷⁸⁹^⩽⩾]|(?<![$\w])\d+(?:\.\d+)?\s*/\s*[-−]?\d+')
SUP = {'⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
       '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9'}

# words that may legitimately move inside $...$ (math tokens written in letters)
MATH_WORD_OK = {
    'their', 'cm', 'mm', 'km', 'kg', 'ml', 'min', 'sin', 'cos', 'tan', 'log', 'ln', 'mod', 'exp',
    'and', 'or', 'if', 'is', 'of', 'to', 'by', 'at', 'no', 'not', 'so', 'in', 'on', 'as', 'be', 'it',
    'text', 'frac', 'dfrac', 'sqrt', 'times', 'div', 'cdot', 'pi', 'theta', 'circ', 'geqslant', 'leqslant',
    'neq', 'approx', 'begin', 'end', 'pmatrix', 'left', 'right', 'quad', 'qquad', 'overline', 'degree',
    'metres', 'meters', 'litres', 'liters', 'hours', 'minutes', 'seconds', 'grams', 'kilograms', 'tonnes',
    'pounds', 'dollars', 'cents', 'per', 'hour', 'second', 'minute', 'kilometres', 'kilometers',
    'cm2', 'cm3', 'm2', 'm3', 'km2', 'km3', 'rr', 'xy', 'abc', 'pqr',
}

# real English 2-3 letter words that must never disappear from prose (so a removal
# of a short lowercase word not in this set is treated as an algebraic product like kn/kx)
STOP3 = set('''
am an as at be by do go he if in is it me my no of on or so to up us we ok oe
the and for are not but all any can had has her him his how its may new now old one our out own
per see six ten two use was way who why yes yet you add age ago air ask bad bag bar big box boy bus
car cut did die dog ear ate end eye few far fit fix fly fun get got gun hit hot ice ill key lay let
lie lot low man map men met mix net oil pay put ran red row run sad sat saw say set sit sum sun tax
tea tie too top try van war win wet via etc min max day avg cos sin tan log abs pie yds kmh mph
'''.split())


def load_env():
    env = {}
    for line in open(os.path.join(ROOT, '.env')):
        m = re.match(r'^([A-Z0-9_]+)=(.*)$', line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip()
    return env


ENV = load_env()
LLM_KEY = ENV.get('LLM_API_KEY', '')
LLM_BASE = (ENV.get('LLM_BASE_URL') or 'https://tokenhub.tencentmaas.com/plan/v3').rstrip('/')
LLM_MODEL = ENV.get('LLM_MODEL') or 'deepseek/deepseek-flash'


def scan_math(s):
    """Return (outside, spans): text outside $...$ (escaped \\$ kept as-is, spans replaced by space)
    and the list of math spans (content between delimiters)."""
    out, spans, buf = [], [], []
    i, n = 0, len(s)
    in_math = False
    while i < n:
        ch = s[i]
        if ch == '\\' and i + 1 < n:
            nxt = s[i + 1]
            if nxt == '$':
                if in_math:
                    buf.append('\\$')
                else:
                    out.append('\\$')
                i += 2
                continue
            if in_math:
                buf.append(ch + nxt)
            else:
                out.append(ch + nxt)
            i += 2
            continue
        if ch == '$':
            if i + 1 < n and s[i + 1] == '$':
                # display $$ toggle
                if in_math:
                    spans.append(''.join(buf)); buf = []; in_math = False
                else:
                    in_math = True
                i += 2
                out.append(' ')
                continue
            if in_math:
                spans.append(''.join(buf)); buf = []; in_math = False
            else:
                in_math = True
            out.append(' ')
            i += 1
            continue
        if in_math:
            buf.append(ch)
        else:
            out.append(ch)
        i += 1
    if in_math:
        spans.append(''.join(buf))
    return ''.join(out), spans


def strip_math(s):
    """Remove $...$ / $$...$$ spans (keeping everything else)."""
    return scan_math(s)[0]


def has_flag(s):
    return bool(FLAG.search(s))


INSTRUCTIONS = r'''You convert Cambridge IGCSE Mathematics (0580) mark-scheme text into Markdown with inline KaTeX math.

INPUT is one mark-scheme block (sections **Answer:**, **Marks:**, **Partial Marks:**, **Guidance:**).
OUTPUT the same block with every mathematical expression wrapped in single dollar signs $...$ (inline KaTeX).

Hard rules:
1. Do NOT change, add, remove or reorder ANY English words, mark codes (M1, A1, B1, B2, SC1, FT, oe, cao, soi, dep, isw, AG, implied, ...), numbers, or punctuation beyond what rule 2 requires. Do not rewrite, explain or paraphrase. Output ONLY the converted block (no code fences, no commentary).
2. Only insert $...$ around math expressions, and replace plain-text math notation with equivalent LaTeX INSIDE the $...$:
   − -> -     × -> \times     ÷ -> \div     ⩾ or ≥ -> \geqslant     ⩽ or ≤ -> \leqslant     ≠ -> \neq
   √(...) -> \sqrt{...}     π -> \pi     θ -> \theta     ° -> ^\circ     ² ³ ⁴ -> ^2 ^3 ^4     ⁿ -> ^n
   x^3 -> x^3 (braces for multi-char exponents: 2^(n − 1) -> 2^{n-1})     a/b -> \dfrac{a}{b}
   mixed numbers 2 1/8 -> 2\frac{1}{8}     coordinates (−2, 5) -> $(-2, 5)$     10^−3 -> 10^{-3}
   Keep the original brackets/precedence exactly as written. If a slash divides an unbracketed compound expression, keep the slash form inside $...$ (e.g. $... / 2 \times 2$); do not invent a fraction bar that changes the meaning.
3. Fractions: use \dfrac{a}{b} for simple fractions (3/4 -> \dfrac{3}{4}, x/360 -> \dfrac{x}{360}, 20/their AG -> \dfrac{20}{\text{their } AG}). Negative fraction −3/10 -> -\dfrac{3}{10}.
4. Do NOT wrap pure prose, mark codes, or bare positive numbers/ranges: "**Marks:** 2", "**Answer:** 3", "46 to 48", "final answer", "oe", "seen" stay plain. Words inside a formula go in \text{...} (their, cm, km/h, minutes, sin, cos, ...). Trig: sin 30° -> $\sin 30^\circ$.
5. Units: 120° -> $120^\circ$; 5 cm² -> $5\text{ cm}^2$; 5 cm³ -> $5\text{ cm}^3$; 30 km/h -> $30\text{ km/h}$.
6. Currency: a literal dollar sign MUST be escaped as \$ and is never a math delimiter: "\$2.23" stays "\$2.23". Existing $...$ spans in the input are already KaTeX: keep them unchanged.
7. Preserve line breaks EXACTLY: each input line becomes one output line; blank lines stay blank; headings stay on their own lines. A formula broken across two lines stays broken across two lines (wrap each line's part in its own $...$, e.g. line "or M1 for their 35 × 2.80 +" and next line "3/4 oe" -> "or M1 for $... \times$" / "$\dfrac{3}{4}$ oe").
   EXCEPTION — two-line column vectors: if a line ends with an unclosed "(" holding the top entry and the next line holds the bottom entry plus ")", e.g. lines "B1 for translation by (−3" / "k) or by (k" / "−4)", those are the column vectors (−3 over k) and (k over −4); produce ONE line: "B1 for translation by $\begin{pmatrix} -3 \\ k \end{pmatrix}$ or by $\begin{pmatrix} k \\ -4 \end{pmatrix}$". Similarly "**Answer:** (−13" + "14) oe" -> "**Answer:** $\begin{pmatrix} -13 \\ 14 \end{pmatrix}$ oe".
8. Never use \(...\), \[...\], $$ or display math. Only single-line $...$.
9. Mark codes (M1, A1, B1, B2, FT, SC1), keywords (oe, cao, soi, dep, isw, AG, implied) and English words stay OUTSIDE $...$.
10. Every $ must be closed on the same line; the number of unescaped $ on each line must be even.

Examples:

IN:
**Answer:** −1/3 a + 4/3 b oe final simplified answer

**Marks:** 4

**Partial Marks:**
B3 for correct unsimplified answer
or M1 for AK = 2/3 (−a + b) oe
OUT:
**Answer:** $-\dfrac{1}{3}a + \dfrac{4}{3}b$ oe final simplified answer

**Marks:** 4

**Partial Marks:**
B3 for correct unsimplified answer
or M1 for $AK = \dfrac{2}{3}(-a + b)$ oe

IN:
**Answer:** x ⩾ 11 final answer

**Marks:** 3

**Partial Marks:**
M1 for 8x − 12 ⩾ 43 + 3x or better
M1 for 2x − 3 ⩾ 43/4 + 3x/4
OUT:
**Answer:** $x \geqslant 11$ final answer

**Marks:** 3

**Partial Marks:**
M1 for $8x - 12 \geqslant 43 + 3x$ or better
M1 for $2x - 3 \geqslant \dfrac{43}{4} + \dfrac{3x}{4}$

IN:
**Answer:** 2 − 2x

**Marks:** 2

**Guidance:**
B1 for k − 2x or 2 − kx or 3 + 2 − 2x
M2 for x³ = π × 5² × 12 oe
OUT:
**Answer:** $2 - 2x$

**Marks:** 2

**Guidance:**
B1 for $k - 2x$ or $2 - kx$ or $3 + 2 - 2x$
M2 for $x^3 = \pi \times 5^2 \times 12$ oe

IN:
**Answer:** (−13
14) oe

**Marks:** 2

**Partial Marks:**
B1 for (−13
j) or (k
14)
OUT:
**Answer:** $\begin{pmatrix} -13 \\ 14 \end{pmatrix}$ oe

**Marks:** 2

**Partial Marks:**
B1 for $\begin{pmatrix} -13 \\ j \end{pmatrix}$ or $\begin{pmatrix} k \\ 14 \end{pmatrix}$

IN:
**Answer:** \$2.23 final answer

**Marks:** 3

**Partial Marks:**
M2 for 57 − 48.2/0.88 oe
or 5 × 72 + (their 14 − 5) × 58 oe
OUT:
**Answer:** \$2.23 final answer

**Marks:** 3

**Partial Marks:**
M2 for $57 - \dfrac{48.2}{0.88}$ oe
or $5 \times 72 + (\text{their } 14 - 5) \times 58$ oe

IN:
**Answer:** 25/8 or 7/4 or 2 1/8 − 3/4

**Marks:** B1
M1
A1

**Guidance:**
Accept 1/4 or 0.25 for M1; ignore \$ sign.
OUT:
**Answer:** $\dfrac{25}{8}$ or $\dfrac{7}{4}$ or $2\frac{1}{8} - \dfrac{3}{4}$

**Marks:** B1
M1
A1

**Guidance:**
Accept $\dfrac{1}{4}$ or 0.25 for M1; ignore \$ sign.
'''


def call_llm(prompt, timeout=120, temperature=0.0):
    body = json.dumps({
        'model': LLM_MODEL,
        'messages': [{'role': 'user', 'content': prompt}],
        'temperature': temperature,
        'max_tokens': 2500,
        'thinking': {'type': 'disabled'},
    }).encode()
    req = urllib.request.Request(LLM_BASE + '/chat/completions', data=body,
                                 headers={'content-type': 'application/json', 'authorization': 'Bearer ' + LLM_KEY})
    resp = json.load(urllib.request.urlopen(req, timeout=timeout))
    return (resp['choices'][0]['message']['content'] or '')


def normalize_conv(conv):
    s = (conv or '').strip()
    s = re.sub(r'^```[a-zA-Z]*\s*\n?', '', s)
    s = re.sub(r'\n?```\s*$', '', s)
    s = s.replace('\\r\\n', '\n').replace('\r\n', '\n').rstrip()
    s = re.sub(r'\\\[([\s\S]*?)\\\]', lambda m: '$' + m.group(1).strip() + '$', s)
    s = re.sub(r'\\\(([\s\S]*?)\\\)', lambda m: '$' + m.group(1).strip() + '$', s)
    # the model sometimes echoes the prompt's trailing "OUT:" marker
    s = re.sub(r'\n\s*OUT:\s*$', '', s).rstrip()
    s = fix_stray(s)
    return s


STRAY = {'\u2212': '$-$', '\u00d7': r'$\times$', '\u00f7': r'$\div$', '\u2a7d': r'$\leqslant$', '\u2a7e': r'$\geqslant$',
         '\u2264': r'$\leqslant$', '\u2265': r'$\geqslant$', '\u2260': r'$\neq$', '\u00b1': r'$\pm$'}


def fix_stray(s):
    """Wrap lone math operator glyphs left in prose (e.g. 'their (a)(ii) \u2212 their (a)(i)') as $...$."""
    if not any(ch in s for ch in STRAY):
        return s
    out, i, n = [], 0, len(s)
    in_math = False
    while i < n:
        ch = s[i]
        if ch == '\\' and i + 1 < n:
            out.append(s[i:i + 2]); i += 2; continue
        if ch == '$':
            in_math = not in_math; out.append(ch); i += 1; continue
        if not in_math and ch in STRAY:
            out.append(STRAY[ch])
        else:
            out.append(ch)
        i += 1
    return ''.join(out)


def words(s):
    return re.findall(r"[A-Za-z]{2,}(?:'[a-z]+)?", s)


def is_subseq(needle, hay):
    it = iter(hay)
    return all(w in it for w in needle)


SUP_UP = {'⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', 'ⁿ': 'n', '⁻': '-', '⁺': '+'}
SUP_DN = {'₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9'}
FRAC_CH = {'½': ' 1 2 ', '⅓': ' 1 3 ', '⅔': ' 2 3 ', '¼': ' 1 4 ', '¾': ' 3 4 ', '⅕': ' 1 5 ', '⅖': ' 2 5 ', '⅗': ' 3 5 ', '⅘': ' 4 5 ', '⅙': ' 1 6 ', '⅚': ' 5 6 ', '⅛': ' 1 8 ', '⅜': ' 3 8 ', '⅝': ' 5 8 ', '⅞': ' 7 8 '}
_SUP_RUN = re.compile('[' + ''.join(SUP_UP) + ']+')
_SUB_RUN = re.compile('[' + ''.join(SUP_DN) + ']+')


def nums(s):
    """Multiset of numeric literals, normalising unicode super/subscripts, fraction glyphs,
    combining dot accents, cube-root sign and spaced thousands so plain text and KaTeX forms compare equal."""
    s = _SUP_RUN.sub(lambda m: '^' + ''.join(SUP_UP[c] for c in m.group(0)) + '^ ', s)
    s = _SUB_RUN.sub(lambda m: '_' + ''.join(SUP_DN[c] for c in m.group(0)) + '_ ', s)
    for k, v in FRAC_CH.items():
        s = s.replace(k, v)
    s = s.replace('∛', ' cbrt^3^ ').replace('√', ' sqrt ')
    s = ''.join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r'\\d?dot\{(\d)\}', r'\1', s)  # \dot{8} -> 8
    s = re.sub(r'\\d(?:d)?ot\{', '', s)
    s = s.replace('\\,', ' ').replace('\\;', ' ').replace('\\ ', ' ').replace('\\!', ' ').replace('~', ' ')
    # '195 200' -> '195200' (thousands group on the same line only), but keep mixed numbers like '5 50/99'
    def _thousands(m):
        left = m.group(1)
        if left == '0' or left.endswith('.0'):
            return m.group(0)  # '0 155' is two separate values, not 0155
        return left + m.group(2)
    for _ in range(3):
        s = re.sub(r'(?<!\d)(\d+(?:\.\d+)?)[ \t\u00a0\u2009]+(\d{3})(?!\d)', _thousands, s)
    return Counter(re.findall(r'\d+(?:\.\d+)?', s))


def unbalanced_parens(s):
    d = 0
    for ch in s:
        if ch == '(':
            d += 1
        elif ch == ')':
            d -= 1
    return d


def validate(orig, conv):
    """Return list of error strings (empty == ok)."""
    errs = []
    if not conv or not conv.strip():
        return ['empty output']
    if '```' in conv:
        errs.append('code fence')
    if '\\(' in conv or '\\)' in conv or '\\[' in conv or '\\]' in conv:
        errs.append('bracket math delimiter')
    if '$$' in conv:
        errs.append('display math $$')
    if conv.count('\n') and '\n\n\n\n' in conv:
        errs.append('too many blank lines')
    # $ balance per line
    for ln in conv.split('\n'):
        if (ln.replace('\\$', '').count('$')) % 2 == 1:
            errs.append('odd $ on line: ' + ln[:80])
            break
    outside = strip_math(conv)
    if re.search(r'(?<!\\)\$', outside):
        errs.append('unmatched $ leftover')
    # no raw latex outside math
    m = re.search(r'\\[a-zA-Z]+', outside)
    if m:
        errs.append('raw latex outside math: ' + outside[max(0, m.start() - 15):m.start() + 25].replace('\n', ' '))
    # plain math must be gone
    if has_flag(outside):
        mm = FLAG.search(outside)
        errs.append('plain math remains: ' + outside[max(0, mm.start() - 25):mm.start() + 25].replace('\n', ' '))
    # bold headings preserved in order
    if re.findall(r'\*\*[^*\n]+\*\*', orig) != re.findall(r'\*\*[^*\n]+\*\*', conv):
        errs.append('bold headings changed')
    # mark codes with digits: exact multiset
    code_re = re.compile(r'\b(?:M|A|B|C|E|P|SC|FT)\d+\b')
    oc, cc = Counter(code_re.findall(orig)), Counter(code_re.findall(outside))
    if oc != cc:
        errs.append(f'mark codes differ: {dict(oc - cc)} lost / {dict(cc - oc)} added')
    # keywords kept outside math
    kw_re = re.compile(r'\b(oe|cao|soi|dep|isw|nwg|implied|seen|final|answer|accept|award|condone|ignore|correct|correctly)\b')
    _, spans = scan_math(conv)
    text_spans = ' '.join(m for sp in spans for m in re.findall(r'\\text\{([^{}]*)\}', sp))
    okw = Counter(w.lower() for w in kw_re.findall(orig))
    ckw = Counter(w.lower() for w in kw_re.findall(outside + ' ' + text_spans))
    lost_kw = okw - ckw
    # keywords added (e.g. 'oe' split out of '437.5oe') are fine
    if lost_kw:
        errs.append(f'keywords lost: {dict(lost_kw)}')
    # words outside math must be subsequence of orig words; removed words must be math-ish
    ow, cw = words(orig), words(outside)
    if not is_subseq(cw, ow):
        # find first divergence for message
        errs.append('word order/content changed (outside words not subsequence of orig)')
    else:
        rem = list((Counter(ow) - Counter(cw)).elements())
        # words that legitimately moved inside $...$ (e.g. \text{their acute angle})
        inner = set()
        for span in spans:
            inner.update(words(span.replace('\\text', ' ')))
        def covered(w):
            if w in inner:
                return True
            # w may be orig concatenation without space, e.g. 'theirk' = 'their' + 'k'
            tokens = sorted(inner, key=len, reverse=True)
            ok = [False] * (len(w) + 1)
            ok[0] = True
            for i in range(len(w)):
                if not ok[i]:
                    continue
                if w[i].isalpha():
                    ok[i + 1] = True  # single letter (variable)
                for t in tokens:
                    if w.startswith(t, i):
                        ok[i + len(t)] = True
            return ok[len(w)]
        bad = []
        for w in rem:
            lw = w.lower()
            if lw in MATH_WORD_OK:
                continue
            if w.isupper() and len(w) <= 3:
                continue  # segment / point labels like AG, OB, KC
            if re.match(r'^[a-zA-Z]$', w):
                continue
            if w.islower() and len(w) <= 3 and w not in STOP3:
                continue  # algebraic product such as kn, kx, ax
            if covered(w):
                continue
            bad.append(w)
        if bad:
            errs.append('words dropped (not math-ish): ' + ', '.join(sorted(set(bad))[:8]))
    # numbers must be identical multiset
    on, cn = nums(orig), nums(conv)
    if on != cn:
        errs.append(f'numbers differ: {dict(on - cn)} lost / {dict(cn - on)} added')
    # line structure
    ol = orig.split('\n')
    cl = conv.split('\n')
    special = any(unbalanced_parens(l) != 0 for l in ol)
    if not special:
        if len(ol) != len(cl):
            errs.append(f'line count {len(ol)} -> {len(cl)}')
        else:
            lead_re = re.compile(r'^\s*(\*\*[^*]+\*\*|M\d+|A\d+|B\d+|C\d+|E\d+|SC\d+|FT|OR|or\b|and\b)')
            for a, b in zip(ol, cl):
                la, lb = lead_re.match(a), lead_re.match(b)
                if (la.group(1) if la else None) != (lb.group(1) if lb else None):
                    errs.append(f'line lead differs: {a[:40]!r} -> {b[:40]!r}')
                    break
    else:
        if cl.count('') and len([x for x in cl if x.strip()]) > len([x for x in ol if x.strip()]):
            errs.append('special row grew more non-empty lines')
    # outside-math parentheses must balance
    if unbalanced_parens(outside) != 0:
        errs.append('unbalanced parens outside math')
    return errs


def convert_one(prompt, orig, temperature=0.0):
    out = call_llm(prompt, temperature=temperature)
    conv = normalize_conv(out)
    return conv, validate(orig, conv)


def cache_path(orig):
    return os.path.join(CACHE_DIR, hashlib.sha1(orig.encode()).hexdigest() + '.json')


def load_rows(only=None):
    rows = []
    for f in sorted(glob.glob(os.path.join(DATA_DIR, '0580_*.json'))):
        pid = os.path.basename(f)[:-5]
        if only and only not in pid:
            continue
        d = json.load(open(f))
        for q in d.get('questions', []):
            for pi, p in enumerate(q.get('parts', [])):
                ms = p.get('markscheme') or ''
                if not ms.strip():
                    continue
                if has_flag(strip_math(ms)):
                    rows.append({'pid': pid, 'q': q.get('number'), 'label': p.get('label'), 'pi': pi, 'orig': ms})
    return rows


print_lock = threading.Lock()


def work(row, verbose=False):
    orig = row['orig']
    cp = cache_path(orig)
    if os.path.exists(cp):
        try:
            c = json.load(open(cp))
            if c.get('conv') and not validate(orig, c['conv']):
                return dict(row, conv=c['conv'], status='ok', cached=True)
        except Exception:
            pass
    prompt = INSTRUCTIONS + '\n\nIN:\n' + orig + '\nOUT:'
    errs = []
    last_conv = None
    for attempt in range(3):
        try:
            conv, errs = convert_one(prompt if attempt == 0 else prompt + '\n\n(Your previous output had problems: ' + '; '.join(errs[:3]) + '. Fix them and output the converted block only.)', orig, temperature=0.0 if attempt == 0 else 0.2)
        except Exception as e:
            errs = [f'api error: {e}']
            time.sleep(1.5 + attempt * 2)
            continue
        last_conv = conv
        if not errs:
            os.makedirs(CACHE_DIR, exist_ok=True)
            json.dump({'pid': row['pid'], 'q': row['q'], 'label': row['label'], 'orig': orig, 'conv': conv},
                      open(cp, 'w'), ensure_ascii=False, indent=1)
            return dict(row, conv=conv, status='ok', cached=False)
        if verbose:
            with print_lock:
                print(f'  [retry {attempt+1}] {row["pid"]} Q{row["q"]} {row["label"]}: {errs[:2]}')
    return dict(row, conv=None, status='failed', errors=errs, last_conv=last_conv)


def revalidate():
    """Re-run the (updated) validator over cached conversions + last_conv of previous failures."""
    os.makedirs(CACHE_DIR, exist_ok=True)
    # 1) cached rows that no longer validate are dropped
    dropped = 0
    cache_by_orig = {}
    for f in glob.glob(os.path.join(CACHE_DIR, '*.json')):
        c = json.load(open(f))
        errs = validate(c['orig'], c['conv'])
        if errs:
            dropped += 1
            print('  INVALID', c['pid'], c['q'], c['label'], errs[:2])
        else:
            cache_by_orig[c['orig']] = c['conv']
    print('cache valid', len(cache_by_orig), 'dropped', dropped)
    # 2) previous failures: accept last_conv if it now passes
    rep = json.load(open(REPORT)) if os.path.exists(REPORT) else {'failures': []}
    still = []
    saved = 0
    for f in rep.get('failures', []):
        orig = f['orig']
        if orig in cache_by_orig:
            continue
        conv = normalize_conv(f.get('last_conv')) if f.get('last_conv') else None
        errs = validate(orig, conv) if conv else ['no conv']
        if not errs:
            cp = cache_path(orig)
            json.dump({'pid': f['pid'], 'q': f['q'], 'label': f['label'], 'orig': orig, 'conv': conv},
                      open(cp, 'w'), ensure_ascii=False, indent=1)
            cache_by_orig[orig] = conv
            saved += 1
        else:
            still.append({**f, 'errors': errs})
    print('accepted last_conv', saved, 'still failing', len(still))
    for f in still:
        print('  STILL', f['pid'], 'Q' + str(f['q']), f['label'], f['errors'][:2])
    # rewrite failures in report for the next retry round
    rep2 = {'rows': len(load_rows()), 'ok': 0, 'failed': len(still), 'failures': still}
    json.dump(rep2, open(REPORT, 'w'), ensure_ascii=False, indent=1)
    # write the set of origs that still need an LLM pass
    json.dump([{'pid': f['pid'], 'q': f['q'], 'label': f['label'], 'orig': f['orig']} for f in still],
              open(os.path.join(ROOT, 'tmp/qa-0580/ms_katex_remaining.json'), 'w'), ensure_ascii=False, indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--only', default='')
    ap.add_argument('--workers', type=int, default=8)
    ap.add_argument('--verbose', action='store_true')
    ap.add_argument('--revalidate', action='store_true')
    args = ap.parse_args()
    if args.revalidate:
        revalidate()
        return
    rows = load_rows(args.only or None)
    if args.limit:
        rows = rows[:args.limit]
    print(f'rows={len(rows)} workers={args.workers} model={LLM_MODEL}')
    t0 = time.time()
    res = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(work, r, args.verbose): r for r in rows}
        for i, fut in enumerate(concurrent.futures.as_completed(futs), 1):
            try:
                r = fut.result()
            except Exception as e:
                r = dict(futs[fut], status='failed', errors=[str(e)])
            res.append(r)
            if i % 100 == 0 or i == len(rows):
                ok = sum(1 for x in res if x['status'] == 'ok')
                print(f'  {i}/{len(rows)} ok={ok} failed={i-ok} ({time.time()-t0:.0f}s)')
    ok = [r for r in res if r['status'] == 'ok']
    bad = [r for r in res if r['status'] != 'ok']
    print(f'DONE ok={len(ok)} cached={sum(1 for r in ok if r.get("cached"))} failed={len(bad)} in {time.time()-t0:.0f}s')
    if bad:
        for r in bad[:15]:
            print(' FAIL', r['pid'], 'Q' + str(r['q']), r['label'], (r.get('errors') or [])[:2])
    os.makedirs(os.path.dirname(REPORT), exist_ok=True)
    json.dump({'rows': len(rows), 'ok': len(ok), 'failed': len(bad),
               'failures': [{'pid': r['pid'], 'q': r['q'], 'label': r['label'], 'errors': r.get('errors'), 'orig': r['orig'], 'last_conv': r.get('last_conv')} for r in bad]},
              open(REPORT, 'w'), ensure_ascii=False, indent=1)
    print('wrote', REPORT)


if __name__ == '__main__':
    main()
