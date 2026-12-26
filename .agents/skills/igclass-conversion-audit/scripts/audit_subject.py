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
        d = json.loads(Path(f).read_text())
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
                elif kind.startswith(("fill", "matching", "select", "computing", "construction", "hotspot", "numeric", "formula")):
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
                if p.get("needsDiagram") and not fig:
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
                    if opts and opts[0] == "Option A" and not fig:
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
                for name, rx in (
                    ("ligature-dropped", LIGATURE),
                    ("degree-symbol-missing", DEGREE),
                    ("percent-symbol-missing", PERCENT),
                    ("dot-leader-duplicate", DOTLEADER),
                ):
                    hits = [m.group(0) for m in rx.finditer(text)]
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
        "specTypes": inv["specTypes"], "issues": inv["issues"],
        "aiCategories": inv["aiCategories"], "shortCleanOneMark": dict(short_clean),
        "written": [str(out / f"{subject}-inventory.json"),
                    str(out / f"{subject}-issue-list.csv"),
                    str(out / f"{subject}-ai-triage.csv")],
    }, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
