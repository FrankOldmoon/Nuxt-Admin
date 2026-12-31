#!/usr/bin/env python3
"""Audit math answers that are still graded with a plain `regex` blank.

Two high-signal defects from user feedback (#330774, #330795):
  1. `numeric-expected`   a single signed number answer (e.g. `-7`) written
                          as a regex — the regex-to-display sampler used to
                          drop the minus sign and Correct answer showed `7`.
  2. `formula-expected`   a single fraction / mixed number / radical / π
                          answer written as a regex — MathLive is never
                          rendered and Correct answer may show `51/3`.

Usage (from repo root):
    python3 .agents/skills/igclass-conversion-audit/scripts/math_regex_audit.py [--report reports/math-regex-audit.json]
"""
import argparse
import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
PAPERS = REPO / "modules/igclass/server/data/papers"

NEG_NUM = re.compile(r"^[-−–]\s?\d+(?:\.\d+)?\s*(?:°C|%|cm|m|kg|s)?$")
PURE_FRAC = re.compile(
    r"^-?\s*(?:\\?frac\{[^{}]+\}\{[^{}]+\}(?:\\(?:pi|π))?|\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+\s*\\?pi|\d+\s*π)$"
)
REGEX_ONLY = re.compile(r"^[\^\\s()\[\]0-9.\-−–|+*?{}$]+$")
FRAC_PATTERN = re.compile(r"/|\\\.\d|\\?frac|π|pi")


def audit_paper(doc):
    issues, checked = [], 0
    for q in doc.get("questions") or []:
        for p in q.get("parts") or []:
            spec = p.get("answerSpec") or {}
            kinds = spec.get("kind") or []
            blanks = spec.get("blanks") or []
            if len(blanks) != 1 or (kinds[0] if kinds else "regex") != "regex":
                continue
            checked += 1
            pat = str(blanks[0] or "")
            ans = str(p.get("officialAnswer") or "").strip()
            ans = ans.strip("$").strip()
            clean = re.sub(r"\\[dt]?dfrac", "frac", ans)
            clean = re.sub(r"\s+", " ", clean).strip()
            base = {"paper": doc.get("id"), "question": q.get("number"), "label": p.get("label"),
                    "pattern": pat[:120], "answer": clean[:100]}
            if NEG_NUM.match(clean) and REGEX_ONLY.match(pat):
                issues.append({**base, "issue": "numeric-expected"})
                continue
            if re.search(r"[=<>≤≥]|\bor\b|,|\be\.g\b|—|\(|\)", clean):
                continue
            if PURE_FRAC.match(clean) and FRAC_PATTERN.search(pat):
                issues.append({**base, "issue": "formula-expected"})
    return issues, checked


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--report", help="write JSON report")
    args = ap.parse_args()
    issues, papers, checked = [], 0, 0
    by_subject = {}
    for path in sorted(PAPERS.glob("*.json")):
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        papers += 1
        found, c = audit_paper(doc)
        checked += c
        issues.extend(found)
        if found:
            subj = str(doc.get("id", ""))[:4]
            by_subject[subj] = by_subject.get(subj, 0) + len(found)
    print(f"papers={papers} single_regex_blanks={checked} issues={len(issues)} by_subject={by_subject}")
    for it in issues:
        print(f"  {it['issue']} {it['paper']} Q{it['question']}{it['label']} :: {it['pattern']} :: ans={it['answer']}")
    if args.report:
        out = Path(args.report)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({
            "papers": papers, "single_regex_blanks": checked,
            "issues": issues, "by_subject": by_subject
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("report:", out)
    raise SystemExit(1 if issues else 0)


if __name__ == "__main__":
    main()
