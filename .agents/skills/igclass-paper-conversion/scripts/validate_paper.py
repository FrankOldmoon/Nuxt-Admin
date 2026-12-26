#!/usr/bin/env python3
r"""体检一份（或多份）试卷 JSON：结构、判分空位、图形、知识点编码。

    python3 validate_paper.py <paper.json|dir|glob> [...]

检查项：
- 题号连续、每小问有 marks 与 officialAnswer；
- `text` 里的 `___` 数 == `answerSpec.blanks`/`kind` 数，kind 取值合法，
  regex 能编译且没有误写成 LaTeX（`\d` 在 JS 正则里是数字类，会永远匹配不上）；
- `figure`/`answerFigure` 是单行内联 SVG 且不过大（超过 200 KB 通常是
  tiling pattern，应改用 figureSpec）；
- `syllabusCodes` 都存在于知识库编码表里（从 `server/utils/igcse0580.ts` 读取）。
"""
import glob
import json
import os
import re
import sys

KINDS = {'regex', 'formula', 'set', 'exact', 'numeric', 'keywords', 'ai'}
STRUCTURED_KEYS = {
    'select', 'choice', 'multipleChoice', 'matching', 'transform', 'grid', 'venn',
    'hotspot', 'numberline', 'dial', 'slots', 'computing', 'codeTask', 'binarySum',
    'transmission', 'sketch', 'chemistry', 'construction', 'diagram', 'editor',
    'response', 'rubric',
}
TOPICS = {'Number', 'Algebra', 'Graphs', 'Geometry', 'Mensuration', 'Trigonometry',
          'Vectors and Transformations', 'Statistics', 'Probability', 'Functions'}
TOPICS |= {'Coordinate Geometry', 'Coordinate geometry', 'Transformations and vectors',
           'Ratio, Proportion and Rates of Change'}
LATEX_IN_REGEX = re.compile(r'\\(?:d?frac|sqrt|times|div|begin|mathrm|circ|pi)')
FIGURE_LIMIT = 200 * 1024

def find_module_dir():
    """从当前目录向上寻找 doc-igclass 的 modules/igclass；也可用 IGCLASS_MODULE_DIR 指定。"""
    env = os.environ.get('IGCLASS_MODULE_DIR')
    if env:
        return env
    cur = os.path.abspath(os.getcwd())
    while True:
        cand = os.path.join(cur, 'modules', 'igclass')
        if os.path.isfile(os.path.join(cand, 'server', 'utils', 'paperImport.ts')):
            return cand
        parent = os.path.dirname(cur)
        if parent == cur:
            return os.path.join(os.getcwd(), 'modules', 'igclass')
        cur = parent


def load_codes():
    path = os.path.join(find_module_dir(), 'server/utils/igcse0580.ts')
    if not os.path.isfile(path):
        return set()
    src = open(path).read()
    return set(re.findall(r"code: '((?:C|E)[0-9]+\.[0-9]+)'", src))


def check(path, codes):
    data = json.load(open(path))
    is_0580 = str(data.get('id') or '').startswith('0580')
    problems = []
    total = 0
    crops = specs = answers = 0
    for q in data['questions']:
        if is_0580 and q['topic'] not in TOPICS:
            problems.append(f"Q{q['number']} topic={q['topic']!r}")
        for p in q['parts']:
            tag = f"Q{q['number']}{p['label']}"
            total += p.get('marks') or 0
            spec = p.get('answerSpec') or {}
            blanks, kinds = spec.get('blanks') or [], spec.get('kind') or []
            structured = any(key in spec for key in STRUCTURED_KEYS)
            if not structured:
                text = p.get('text') or ''
                n_blank = len(re.findall(r'_{2,}', text))
                if n_blank != len(blanks):
                    problems.append(f'{tag} blanks {n_blank} vs {len(blanks)}')
                if kinds and len(kinds) != len(blanks):
                    problems.append(f'{tag} kind {len(kinds)} vs blanks {len(blanks)}')
            for i, b in enumerate(blanks):
                k = kinds[i] if i < len(kinds) else 'regex'
                if k not in KINDS:
                    problems.append(f'{tag} unknown kind {k!r}')
                if k == 'regex':
                    if LATEX_IN_REGEX.search(b):
                        problems.append(f'{tag} LaTeX in regex: {b[:50]}')
                    try:
                        re.compile(b)
                    except re.error as exc:
                        problems.append(f'{tag} bad regex {b[:40]}: {exc}')
            if not p.get('officialAnswer'):
                problems.append(f'{tag} missing officialAnswer')
            if not p.get('marks'):
                problems.append(f'{tag} missing marks')
            if not p.get('syllabusCodes'):
                problems.append(f'{tag} no syllabusCodes')
            for code in (p.get('syllabusCodes') or []):
                if not is_0580 or not codes:
                    break
                if code not in codes:
                    problems.append(f'{tag} unknown code {code}')
            for field in ('figure', 'stemFigure', 'answerFigure'):
                svg = p.get(field)
                if not svg:
                    continue
                if field == 'figure':
                    crops += 1
                if field == 'answerFigure':
                    answers += 1
                if not (svg.lstrip().startswith('<svg') or svg.lstrip().startswith('<img')
                        or svg.lstrip().startswith('![')):
                    problems.append(f'{tag} {field} not svg/img')
                if '\n' in svg:
                    problems.append(f'{tag} {field} has newlines')
                if len(svg) > FIGURE_LIMIT:
                    problems.append(f'{tag} {field} {len(svg) // 1024} KB')
            if p.get('figureSpec'):
                specs += 1
            if p.get('answerFigureSpec'):
                answers += 1
    numbers = [int(q['number']) for q in data['questions']]
    if numbers != list(range(1, len(numbers) + 1)):
        problems.append(f'question numbers {numbers}')
    parts = sum(len(q['parts']) for q in data['questions'])
    print(f'{os.path.basename(path):22s} Q{len(data["questions"]):3d} parts{parts:3d} marks{total:4d} '
          f'crops{crops:3d} specs{specs:3d} ansFig{answers:3d} | {len(problems)} problems')
    for pr in problems:
        print('    !', pr)
    return problems


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    codes = load_codes()
    targets = []
    for arg in sys.argv[1:]:
        if os.path.isdir(arg):
            targets += sorted(glob.glob(os.path.join(arg, '*.json')))
        else:
            targets += sorted(glob.glob(arg)) or [arg]
    bad = sum(len(check(t, codes)) for t in targets)
    print('total problems', bad)
    sys.exit(1 if bad else 0)


main()
