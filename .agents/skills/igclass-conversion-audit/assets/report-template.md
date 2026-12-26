# <SUBJECT> <学科名> 真题转换现状检查

日期：<日期>　范围：`modules/igclass/server/data/papers/<SUBJECT>_*.json`（N 份）＋源 PDF 对照＋组件审计。检查只读，未改题库。

## 一、结论摘要

- 结论 1–3 句话：覆盖情况、确定性自动判分占比（小问与分值）、最大风险。
- 关键数字：`N 卷 / N 题 / N 小问 / N 分`；`choice` N 条（N 分）；确定性规则 N 条（N 分）；AI N 条（N 分）。
- 未解决/未覆盖：写清组件审计、真实页面、AI 实测各自做到哪一层。

## 二、覆盖与结构

| 年份 | 卷数 | 题数 | 小问 | 分值 |
|---|---:|---:|---:|---:|

- 源 `_qp.pdf` 与 JSON 对照（缺失/合法缺口说明）。
- 结构校验：缺 `answerSpec`、空 `officialAnswer`、重复 label、卷总分（举例异常卷及原因）、配图 (`needsDiagram` vs `figure`)、占位选项缺图。

## 三、判分现状

| 类型 | 小问 | 占比 | 分值 | 占比 | 判分方式 | 验证结果 |
|---|---:|---:|---:|---:|---|---|
| `choice` | | | | | single_choice | grading-audit rate=1 |
| 确定性 fill/matching/… | | | | | … | |
| `ai` | | | | | AI rubric | 未测（ai-not-tested） |

## 四、验收结果

1. 组件级 `grading-audit/run.ts <SUBJECT>`：记录数、类型分布、rate、issues/review 汇总（含 exit code 1 是检出问题）。
2. 真实 Web/接口（若跑）：页面状态码、stray-hr/raw-table-sep、揭晓 X/Y、scheme 状态、学生态、grade 正反例与限流。
3. 原卷 PDF 抽样：抽查了哪些 `paper Qn label`，确认了什么（如连字/°C 丢失）。

## 五、确认缺陷

| 问题 | 小问 | 卷 | 样例 | 证据 | 处理建议 |
|---|---:|---:|---|---|---|

逐条说明已确认 vs 误报（列出误报规则与原因）。

## 六、AI 分诊与可转换潜力

| 类别 | 小问 | 分值 | 建议控件/备注 |
|---|---:|---:|---|

- 短净候选 N 个（1 分、≤40 字符、≤6 词、无评分术语、非纯数字）；这些只是候选，必须 MS 逐题验证。
- 已有但未使用的控件/规则；缺失的能力。

## 七、下一步（优先级）

1. …
2. …
3. …

## 八、产物与复现

- `reports/<SUBJECT>-conversion-status.md`（本报告）
- `reports/<SUBJECT>-inventory.json`
- `reports/<SUBJECT>-issue-list.csv`
- `reports/<SUBJECT>-ai-triage.csv`
- `reports/<SUBJECT>-web-audit.json`

```sh
python3 .agents/skills/igclass-conversion-audit/scripts/audit_subject.py --subject <SUBJECT>
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts <SUBJECT>
```
