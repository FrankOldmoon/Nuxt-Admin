#!/usr/bin/env python3
"""Audit drawing-grid tasks that ask the learner to label letters/points but
their grading spec (`answerSpec.drawing.grid.labels`) carries no labels.

Usage (from repo root):
    python3 .agents/skills/igclass-conversion-audit/scripts/drawing_label_audit.py [--report reports/drawing-label-audit.json]

Exemptions: `region` mode already requires choosing the R region selection,
and `curves` mode labels its curve tabs in the UI, so neither uses the free
text label tool for grading.
"""
import argparse
import json
import re
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
PAPERS = REPO / "modules/igclass/server/data/papers"

LABEL_ASK_RE = re.compile(
    r"\blabel(?:\s+(?:it|this|that|each|both|all|your"
    r"|the\s+(?:image|position|point|normal|end|region|graph|curves?|line|arrow)"
    r"|vector|line)\b|\s+\$?[A-Z]\b)"
    r"|with the letter\s+[A-Z]\b|\bdraw and label\b",
    re.I,
)
EXEMPT_MODES = {"region", "curves", "curve"}


def audit_paper(doc):
    issues, checked, labelled = [], 0, 0
    for q in doc.get("questions") or []:
        for p in q.get("parts") or []:
            drawing = (p.get("answerSpec") or {}).get("drawing")
            if not isinstance(drawing, dict) or drawing.get("mode") != "grid":
                continue
            grid = drawing.get("grid")
            if not isinstance(grid, dict):
                continue
            checked += 1
            labels = [str(v).strip() for v in (grid.get("labels") or []) if str(v).strip()]
            if labels:
                labelled += 1
            mode = grid.get("mode") or "shape"
            if mode in EXEMPT_MODES:
                continue
            text = re.sub(r"<svg[\s\S]*?</svg>", " ", f"{q.get('stem') or ''} {p.get('text') or ''}")
            m = LABEL_ASK_RE.search(text)
            if m and not labels:
                issues.append({
                    "paper": doc.get("id"),
                    "question": q.get("number"),
                    "label": p.get("label"),
                    "mode": mode,
                    "hit": m.group(0),
                    "tail": re.sub(r"\s+", " ", text)[-180:],
                })
    return issues, checked, labelled


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--report", help="write JSON report to this path")
    args = ap.parse_args()
    issues, files = [], 0
    checked = labelled = 0
    per_subject = Counter()
    for path in sorted(PAPERS.glob("*.json")):
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        files += 1
        found, c, l = audit_paper(doc)
        checked += c
        labelled += l
        issues.extend(found)
        if found:
            per_subject[str(doc.get("id", ""))[:4]] += len(found)
    print(f"papers={files} grid_drawings={checked} with_labels={labelled} issues={len(issues)}")
    if per_subject:
        print("by_subject:", dict(per_subject))
    for it in issues:
        print(f"  {it['paper']} Q{it['question']}{it['label']} [{it['mode']}] {it['hit']!r} :: ...{it['tail']}")
    if args.report:
        out = Path(args.report)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({
            "papers": files,
            "grid_drawings": checked,
            "with_labels": labelled,
            "issues": issues,
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("report:", out)
    raise SystemExit(1 if issues else 0)


if __name__ == "__main__":
    main()
