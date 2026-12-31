#!/usr/bin/env python3
"""Read-only inventory + defect scan for one igclass subject.

Usage (from repo root):
    python3 .agents/skills/igclass-conversion-audit/scripts/audit_subject.py --subject 0620

Writes to reports/ (or --out-dir):
    <subject>-inventory.json
    <subject>-issue-list.csv
    <subject>-ai-triage.csv

Never edits paper JSON. Run grading-audit/run.ts <subject> separately for the
browser component audit; this script only inspects the JSON files on disk.
"""
import argparse
import csv
import glob
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
PAPERS = REPO / "modules/igclass/server/data/papers"

# Deliberately conservative, high-signal extraction-defect patterns. A hit is a
# lead to verify against the source PDF; confirm glyph loss before reporting it
# as a defect. (Examples: rst=first, ve=five, conical ask=conical flask,
# uoride=fluoride, di erent=different, "200 C"=200 °C, "78 of clean"=78%.)
LIGATURE = re.compile(
    r"(?<![a-z])(?:rst|gures?|nally|ve)\b|\buorines?\b|\buorides?\b|\bltration\b|"
    r"\bltered\b|\blter\b|conical ask|\bammable\b|\buid\b|"
    r"\b(?:di|a|e|su|re|de|con)\s(?:erents?|erences?|ers?|ect|ects?|ectively|icult|icient|iciency|usion)\b",
    re.I,
)
DEGREE = re.compile(
    r"(?:at|to|of|above|below|than|temperature|point|from|around|about|between|heated)"
    r"\s*-?\s*\d{1,4}\s*C\b(?!\s*[\+→])",
    re.I,
)
PERCENT = re.compile(r"\b\d{1,3}\s+of\s+(?:clean|dry)")
DOTLEADER = re.compile(r"\.{8,}")
TRAILING_BLANK = re.compile(r"_{2,}\s*$")
RUBRIC = re.compile(
    r"\b(accept|allow|award|mark|marks|ecf|ignore|reject|ort|e\.g\.|alternative|credit|correct)\b",
    re.I,
)
NUMERIC_ONLY = {"1", "2", "3", "4"}

# Explanation (student-facing worked solution) checks. Every part is expected to
# carry a non-empty `explanation`; `explanationEn` is a retired field and any
# residual occurrence is reported. Self-correction patterns are deliberately
# narrow: benign uses like "multiply out each bracket carefully",
# "Checking the list: 97 is prime", "more precisely 70.16", "Alternatively, ..."
# or "Triangle B does not match these measurements" must not be flagged.
EXPLANATION_MIN_LEN = 8
EXPLANATION_MAX_LEN = 1100
EXPLANATION_CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\ufffd]")
SELF_CORRECTION = re.compile(
    # "No —" in an answer line (\u2018**Answer:** No — ...\u2019) is a legitimate verdict, not a
    # self-correction; only flag the dash form when it is NOT preceded by "Answer:".
    r"(?<!Answer: )\bNo \u2014|"
    r"\bwait\b|\brecheck(?:ing)?\b|\bsorry\b|\boops\b|\bhmm\b|\blet me\b|"
    r"\bcorrecting\b|\bcorrectly,|\bcorrect result\b|\binstead use\b|\binstead,\s|"
    r"\binstead the\b|\binstead keep\b|\bis not the answer\b|\bbut the mark scheme\b|"
    r"\bas stated in the mark scheme\b|\bis impossible;\s|\?\s*This equals\b|"
    r"\?\s*Checking\b|\bnot consistent\b|\bnot matching\b",
    re.I)
UNESCAPED_DOLLAR = re.compile(r"(?<!\\)\$")



# --- content 图文混排（2026-12-30 迁移）----------------------------------------
# 展示用印刷图现在直接写在 content Markdown 里（part.text / question.stem）：
#   块级:   \n\n<svg ...>...</svg>\n\n       单独一行 <img src="...svg">
#   内联:   文字 <svg ...>...</svg> 文字     文字 ![alt](url) 文字     文字 ![alt](url)
#   外链:   <img src="/igclass-assets/...svg">   ![alt](/igclass-assets/....svg)
# 交互答题画布仍保留 figure / figureSpec（drawing / fill slots / maths）。
CONTENT_IMG_RE = re.compile(
    r'<svg\b|<img\b|!\[[^\]\n]*\]\([^)\s]+', re.S)

def content_has_image(*texts):
    """True when any content string carries a display image (svg/img/markdown)."""
    for t in texts:
        if t and CONTENT_IMG_RE.search(t):
            return True
    return False

def content_image_kinds(*texts):
    """Count-ish classification for stats: inline-svg / img / md-img."""
    kinds = Counter()
    for t in texts or ():
        if not t:
            continue
        if '<svg' in t:
            kinds['inline-svg'] += 1
        if '<img' in t:
            kinds['img'] += 1
        if re.search(r'!\[[^\]\n]*\]\(', t):
            kinds['md-img'] += 1
    return kinds

def spec_type(sp):
    if not sp:
        return "missing"
    if "choice" in sp:
        return "choice"
    if sp.get("matching"):
        return "matching"
    if sp.get("select"):
        return "select"
    kinds = sp.get("kind") or []
    if "ai" in kinds:
        return "ai"
    chem = sp.get("chemistry")
    rule_chem = (sp.get("rubric") or {}).get("chemistry")
    for candidate in (chem, rule_chem):
        if isinstance(candidate, dict) and candidate.get("kind"):
            return "chemistry:" + str(candidate["kind"])
    if sp.get("blanks"):
        if "exact" in kinds:
            return "fill-exact"
        if len(kinds) > 1:
            return "fill-multi"
        if kinds and all(k == "regex" for k in kinds):
            return "fill-regex"
        return "fill-" + ("/".join(kinds) if kinds else "blank")
    drawing = sp.get("drawing")
    if isinstance(drawing, dict):
        return "drawing-" + str(drawing.get("mode") or "venn")
    for key in (
        "computing", "construction", "hotspot", "numeric", "formula",
        "diagram", "self", "category", "items", "order", "slots",
    ):
        if sp.get(key):
            return key
    return "other"


def triage_category(text):
    """Generic instruction-based lead only; subject classifiers are better."""
    t = (text or "").lower()
    if re.search(r"\b(dot.?and.?cross|draw|sketch|plot|shade|label|diagram)\b", t):
        return "draw/diagram"
    if re.search(r"\b(equation|balance)\b", t):
        return "equation"
    if re.search(r"\b(calculate|work out|determine the (?:value|mass|volume|number)|give your answer)\b", t):
        return "calculate"
    if re.search(r"\b(complete|fill|record)[^.\n]{0,60}table\b|\btable below\b", t):
        return "table"
    if re.search(r"\b(explain|describe|suggest|give a reason|justify|compare|evaluate|discuss)\b", t):
        return "explain/describe"
    if re.search(r"\b(pseudocode|program|write code|sql|flowchart|algorithm)\b", t):
        return "code/flowchart"
    if re.search(r"^(which|state which|choose|select)\b|from (?:the|this) list|use (?:the|this) list", t):
        return "list/select"
    return "other-short"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--subject", required=True, help="syllabus prefix, e.g. 0620, 0478, 9618")
    ap.add_argument("--out-dir", default=str(REPO / "reports"))
    args = ap.parse_args()
    subject = args.subject
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    files = sorted(glob.glob(str(PAPERS / f"{subject}_*.json")))
    if not files:
        raise SystemExit(f"no paper JSON matching {subject}_*.json under {PAPERS}")

    issue_rows, triage_rows = [], []
    issues = Counter()
    issue_papers = defaultdict(set)
    issue_parts = defaultdict(set)
    by_year = defaultdict(Counter)
    by_variant = defaultdict(Counter)
    spec_counts = Counter()
    spec_marks = Counter()
    cat_parts = Counter()
    cat_marks = Counter()
    short_clean = Counter()
    fig_fmt = Counter()
    stats = Counter()
    questions_total = 0

    for f in files:
        raw_text = Path(f).read_text()
        d = json.loads(raw_text)
        raw_has_explanation_en = "explanationEn" in raw_text
        pid = d["id"]
        y = str(d.get("year", ""))
        variant = str(d.get("paper", pid.rsplit("_", 1)[-1]))
        by_year[y]["papers"] += 1
        by_variant[variant]["papers"] += 1
        questions = d.get("questions", [])
        questions_total += len(questions)

        for q in questions:
            qnum = str(q.get("number", ""))
            labels = []
            parts_by_label = {str(pp.get("label", "")): pp for pp in q.get("parts", [])}
            if q.get("stem"):
                stats["questions_with_stem"] += 1
            if q.get("stemFigure"):
                stats["questions_with_stemFigure"] += 1
            for p in q.get("parts", []):
                label = p.get("label", "")
                labels.append(label)
                marks = p.get("marks", 0) or 0
                text = p.get("text") or ""
                oa = (p.get("officialAnswer") or "").strip()
                sp = p.get("answerSpec") or {}
                kind = spec_type(sp)
                if subject == "0606":
                    grid = (sp.get("drawing") or {}).get("grid") or {}
                    annotation = grid.get("annotations") or {}
                    problem = None
                    criteria = (sp.get("rubric") or {}).get("criteria", [])
                    if marks > 1 and len(sp.get("blanks", [])) == 1 and re.search(
                            r"\b(show that|prove that|justify|explain why)\b", text, re.I):
                        problem = "single-input-proof"
                    elif any(any(j < 0 or j >= i for j in rule.get("requires", []) +
                                 (rule.get("followThrough") or {}).get("inputs", []))
                             for i, rule in enumerate(criteria)):
                        problem = "invalid-step-dependency"
                    elif any(len(grid[field]) != len(grid.get("lines", []))
                             for field in ("rayDegrees", "rayThroughX") if field in grid):
                        problem = "invalid-ray-count"
                    elif re.search(r"\b(sketch (?:the|a)|by drawing a suitable|draw (?:the|a) (?:straight[- ]line )?graph)\b", text, re.I) and not grid:
                        problem = "drawing-as-fill"
                    elif grid.get("mode") == "curves" and not grid.get("matchCurveLabels"):
                        problem = "unmatched-curve-labels"
                    elif grid and re.search(r"intercepts?|meets? the (?:coordinate )?axes|any asymptotes", text, re.I) and not (annotation or (grid.get("example") or {}).get("sketchFeature")):
                        problem = "missing-graph-readings"
                    elif annotation:
                        rubric = annotation.get("marks") or {}
                        groups = rubric.get("groups", []) + rubric.get("independent", [])
                        n = len(annotation.get("values", []))
                        if (not n or n != len(annotation.get("labels", [])) or
                                rubric.get("shape", 0) + len(groups) != marks or
                                {i for group in groups for i in group} != set(range(n))):
                            problem = "invalid-graph-marks"
                    if problem:
                        issues[problem] += 1
                        issue_papers[problem].add(pid)
                        issue_parts[problem].add((pid, qnum, label))
                        issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                           "issue": problem, "detail": text[:120]})
                stats["parts"] += 1
                stats["marks"] += marks
                by_year[y]["parts"] += 1
                by_year[y]["marks"] += marks
                by_variant[variant]["parts"] += 1
                by_variant[variant]["marks"] += marks
                spec_counts[kind] += 1
                spec_marks[kind] += marks
                if kind == "choice":
                    by_year[y]["deterministic_parts"] += 1
                    by_year[y]["deterministic_marks"] += marks
                elif kind.startswith(("fill", "matching", "select", "computing", "construction", "hotspot", "numeric", "formula", "drawing")):
                    by_year[y]["deterministic_parts"] += 1
                    by_year[y]["deterministic_marks"] += marks

                fig = p.get("figure") or ""
                if fig:
                    ls = fig.lstrip()
                    if ls.startswith("<svg"):
                        fig_fmt["inline-svg"] += 1
                    elif ls.startswith("<div") and "<svg" in fig:
                        fig_fmt["div+svg"] += 1
                    elif ls.startswith("!["):
                        fig_fmt["md-img"] += 1
                    elif "<img" in fig[:300]:
                        fig_fmt["img"] += 1
                    else:
                        fig_fmt["other"] += 1
                # `figureFrom` shares the figure of an earlier part in the same question
                inherited = p.get("figureFrom")
                has_inherited_fig = bool(
                    inherited is not None and inherited in parts_by_label
                    and any(parts_by_label[inherited].get(k) for k in ("figure", "figureSpec"))
                )
                has_structured_fig = bool(
                    p.get("figureSpec") or p.get("answerFigure") or p.get("answerFigureSpec")
                    or q.get("stemFigure") or q.get("stemFigureSpec")
                )
                # content 图文混排（2026-12-30 迁移）：展示图写在 part.text / question.stem
                # 的 Markdown 里（<svg> / <img> / ![alt](url)）。此类显示图也算“有图”。
                has_content_img = content_has_image(
                    p.get("text"), q.get("stem"), p.get("previewStem"),
                    (p.get("figure") if isinstance(p.get("figure"), str) else ""),
                )
                if has_content_img and not fig:
                    for _k, _c in content_image_kinds(p.get("text"), q.get("stem"), p.get("previewStem")).items():
                        fig_fmt["content:" + _k] += _c
                # 共享图只在整题（stem 或某个兄弟小问）写一次：基于整题已有 content 图判定，
                # 其余小问（含 figureFrom 引用）视为有图，不再误报 needsDiagram-without-figure。
                question_has_content_img = has_content_img or content_has_image(
                    *[pp.get("text") for pp in q.get("parts") or []],
                    q.get("stem"),
                )
                if p.get("needsDiagram") and not fig and not has_inherited_fig and not has_structured_fig and not question_has_content_img:
                    issues["needsDiagram-without-figure"] += 1
                    issue_papers["needsDiagram-without-figure"].add(pid)
                    issue_parts["needsDiagram-without-figure"].add((pid, qnum, label))
                    issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                       "issue": "needsDiagram-without-figure", "detail": "needsDiagram=true but no figure"})
                if kind == "choice":
                    opts = (sp.get("choice") or {}).get("options") or []
                    ans = (sp.get("choice") or {}).get("answer")
                    if not (isinstance(ans, int) and 0 <= ans < len(opts)):
                        issues["choice-answer-out-of-range"] += 1
                        issue_papers["choice-answer-out-of-range"].add(pid)
                        issue_parts["choice-answer-out-of-range"].add((pid, qnum, label))
                        issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                           "issue": "choice-answer-out-of-range", "detail": f"answer={ans} options={len(opts)}"})
                    if opts and opts[0] == "Option A" and not fig and not has_content_img:
                        issues["placeholder-choice-without-figure"] += 1
                        issue_papers["placeholder-choice-without-figure"].add(pid)
                        issue_parts["placeholder-choice-without-figure"].add((pid, qnum, label))
                        issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                           "issue": "placeholder-choice-without-figure", "detail": "Option A-D options but no figure"})

                if kind == "missing":
                    issues["missing-answerSpec"] += 1
                    issue_papers["missing-answerSpec"].add(pid)
                    issue_parts["missing-answerSpec"].add((pid, qnum, label))
                    issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                       "issue": "missing-answerSpec", "detail": ""})
                if kind != "choice" and not oa:
                    issues["empty-officialAnswer"] += 1
                    issue_papers["empty-officialAnswer"].add(pid)
                    issue_parts["empty-officialAnswer"].add((pid, qnum, label))
                    issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                       "issue": "empty-officialAnswer", "detail": ""})

                flags = []
                # --- explanation (student-facing worked solution) checks ---
                exp_raw = p.get("explanation")
                exp = exp_raw.strip() if isinstance(exp_raw, str) else ""
                if exp:
                    stats["parts_with_explanation"] += 1
                if (p.get("markscheme") or "").strip():
                    stats["parts_with_markscheme"] += 1
                if not exp:
                    issues["missing-explanation"] += 1
                    issue_papers["missing-explanation"].add(pid)
                    issue_parts["missing-explanation"].add((pid, qnum, label))
                    issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                       "issue": "missing-explanation", "detail": "explanation missing or empty"})
                else:
                    exp_flags = []
                    if len(exp) < EXPLANATION_MIN_LEN:
                        exp_flags.append(("explanation-too-short", f"{len(exp)} chars"))
                    if len(exp) > EXPLANATION_MAX_LEN:
                        exp_flags.append(("explanation-too-long", f"{len(exp)} chars"))
                    ctrl = EXPLANATION_CONTROL.search(exp)
                    if ctrl:
                        exp_flags.append(("explanation-control-char", repr(ctrl.group(0))))
                    dollars = len(UNESCAPED_DOLLAR.findall(exp))
                    if dollars % 2:
                        exp_flags.append(("explanation-unbalanced-dollar", f"{dollars} bare $"))
                    if "\\(" in exp or "\\[" in exp:
                        exp_flags.append(("explanation-bracket-math", "uses \\(...\\) or \\[...\\]"))
                    m = SELF_CORRECTION.search(exp)
                    if m:
                        exp_flags.append(("explanation-self-correction", m.group(0)[:40]))
                    for name, detail in exp_flags:
                        flags.append(name)
                        issues[name] += 1
                        issue_papers[name].add(pid)
                        issue_parts[name].add((pid, qnum, label))
                        issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                           "issue": name, "detail": detail})
                if "explanationEn" in p:
                    issues["explanationEn-residual"] += 1
                    issue_papers["explanationEn-residual"].add(pid)
                    issue_parts["explanationEn-residual"].add((pid, qnum, label))
                    issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                       "issue": "explanationEn-residual", "detail": "retired field still present"})

                # Inline/display math uses geometry names like $RST$; they are not dropped ligatures.
                text_no_math = re.sub(r"\$\$[^$]*\$\$|\$[^$]*\$", " ", text)
                for name, rx in (
                    ("ligature-dropped", LIGATURE),
                    ("degree-symbol-missing", DEGREE),
                    ("percent-symbol-missing", PERCENT),
                    ("dot-leader-duplicate", DOTLEADER),
                ):
                    hay = text_no_math if name == "ligature-dropped" else text
                    hits = [m.group(0) for m in rx.finditer(hay)]
                    if hits:
                        flags.append(name)
                        issues[name] += 1
                        issue_papers[name].add(pid)
                        issue_parts[name].add((pid, qnum, label))
                        issue_rows.append({
                            "paper": pid, "question": qnum, "label": label, "marks": marks,
                            "issue": name,
                            "detail": "; ".join(dict.fromkeys(h[:40] for h in hits))[:240],
                        })
                if kind == "ai" and TRAILING_BLANK.search(text):
                    flags.append("trailing-answer-blank")
                    issues["trailing-answer-blank"] += 1
                    issue_papers["trailing-answer-blank"].add(pid)
                    issue_parts["trailing-answer-blank"].add((pid, qnum, label))
                    issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                       "issue": "trailing-answer-blank", "detail": "AI stem ends with ___"})
                if kind != "choice" and len(oa) > 500:
                    issues["official-answer-very-long"] += 1
                    issue_papers["official-answer-very-long"].add(pid)
                    issue_parts["official-answer-very-long"].add((pid, qnum, label))
                    issue_rows.append({"paper": pid, "question": qnum, "label": label, "marks": marks,
                                       "issue": "official-answer-very-long", "detail": f"{len(oa)} chars"})

                if kind == "ai":
                    cat = triage_category(text)
                    cat_parts[cat] += 1
                    cat_marks[cat] += marks
                    clean = (
                        bool(oa) and len(oa) <= 40 and len(oa.split()) <= 6
                        and not RUBRIC.search(oa) and oa not in NUMERIC_ONLY
                    )
                    if marks == 1 and clean:
                        short_clean["all"] += 1
                        short_clean[cat] += 1
                    triage_rows.append({
                        "paper": pid, "year": y, "question": qnum, "label": label,
                        "marks": marks, "category": cat, "official_len": len(oa),
                        "short_clean_1mark": int(marks == 1 and clean),
                        "text_flags": "|".join(flags),
                        "official_preview": " ".join(oa.split())[:160],
                    })
            if len(labels) != len(set(labels)):
                issues["duplicate-label-in-question"] += 1
                issue_papers["duplicate-label-in-question"].add(pid)
                issue_rows.append({"paper": pid, "question": qnum, "label": "", "marks": 0,
                                   "issue": "duplicate-label-in-question", "detail": ",".join(labels)})

        # explanationEn may also sit at question/root level; flag the paper once.
        if raw_has_explanation_en and pid not in issue_papers["explanationEn-residual"]:
            issues["explanationEn-residual"] += 1
            issue_papers["explanationEn-residual"].add(pid)
            issue_rows.append({"paper": pid, "question": "", "label": "", "marks": 0,
                               "issue": "explanationEn-residual",
                               "detail": "file contains retired key explanationEn"})

    triage_fields = ["paper", "year", "question", "label", "marks", "category", "official_len",
                     "short_clean_1mark", "text_flags", "official_preview"]
    with open(out / f"{subject}-ai-triage.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=triage_fields)
        w.writeheader()
        w.writerows(triage_rows)
    issue_fields = ["paper", "question", "label", "marks", "issue", "detail"]
    with open(out / f"{subject}-issue-list.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=issue_fields)
        w.writeheader()
        w.writerows(issue_rows)

    inv = {
        "subject": subject,
        "papers": len(files),
        "questions": questions_total,
        "parts": stats["parts"],
        "marks": stats["marks"],
        "questionsWithStem": stats["questions_with_stem"],
        "questionsWithStemFigure": stats["questions_with_stemFigure"],
        "specTypes": [{"type": k, "parts": spec_counts[k], "marks": spec_marks[k]}
                      for k, _ in spec_counts.most_common()],
        "byYear": {k: dict(v) for k, v in sorted(by_year.items())},
        "byVariant": {k: dict(v) for k, v in sorted(by_variant.items())},
        "figureFormats": dict(fig_fmt),
        "explanationCoverage": {
            "parts": stats["parts"],
            "withExplanation": stats["parts_with_explanation"],
            "missingExplanation": stats["parts"] - stats["parts_with_explanation"],
            "withMarkscheme": stats["parts_with_markscheme"],
            "explanationEnResidualParts": len(issue_parts["explanationEn-residual"]),
        },
        "issues": {
            k: {"parts": len(issue_parts[k]), "papers": len(issue_papers[k]), "rows": v}
            for k, v in issues.most_common()
        },
        "aiCategories": [
            {"category": k, "parts": cat_parts[k], "marks": cat_marks[k]}
            for k, _ in cat_parts.most_common()
        ],
        "shortCleanOneMark": dict(short_clean),
    }
    (out / f"{subject}-inventory.json").write_text(json.dumps(inv, ensure_ascii=False, indent=1))
    print(json.dumps({
        "subject": subject, "papers": len(files), "questions": questions_total,
        "parts": stats["parts"], "marks": stats["marks"],
        "specTypes": inv["specTypes"], "explanationCoverage": inv["explanationCoverage"],
        "issues": inv["issues"],
        "aiCategories": inv["aiCategories"], "shortCleanOneMark": dict(short_clean),
        "written": [str(out / f"{subject}-inventory.json"),
                    str(out / f"{subject}-issue-list.csv"),
                    str(out / f"{subject}-ai-triage.csv")],
    }, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
