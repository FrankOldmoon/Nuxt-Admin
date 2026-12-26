---
name: igclass-conversion-audit
description: 只读检查 igclass 题库某学科真题的转换与自动判分现状：盘点卷数/题量/分值、判分类型与覆盖率、文本与评分依据缺陷、可转换候选，产出状态报告和清单。凡用户要求“检查/体检/摸底某科真题转换情况”“现在转了多少、还有哪些问题/能转”时使用；不修改题库，实际转换或修复转 igclass-paper-conversion。
agent_created: true
---

# IGClass 真题转换情况检查

## 原则

- **先只读**：默认不改题库 JSON、数据库或生成器；如需修复，明确告诉用户并转 `igclass-paper-conversion`。
- **分层给证据**：静态 JSON 检查、组件级 `grading-audit`、真实 Web/接口验收、原卷 PDF 抽检分开计数，禁止把组件级或 AI 抽样写成全量已验收。
- **按 `paper ID + 题号 + label` 定位**：所有清单可回溯；不按数据库流水号或数组下标推算题号。
- **先跑工具再人工抽样**：脚本给全量基线，结论中的每个缺陷类型至少抽 1–2 个回查原卷或截图确认。
- **候选 ≠ 已转**：分诊类别、短答案候选只是下一轮改造线索，必须在 MS 中印证后才能转换。
- 每次检查后把新坑写回 `references/audit-playbook.md`；易变数字和名单放 `reports/`，不写死进技能正文。

## 步骤

1. **确认学科与范围**
   - 确认 `<SUBJECT>`（如 `0620`/`0610`/`0625`/`0580`/`0478`/`9618`/`9701`），对应 JSON 在 `modules/igclass/server/data/papers/<SUBJECT>_*.json`，源卷在 `modules/igclass/papers/`。
   - `git status --short` 记下已有改动，避免把其他会话的改动算进本次结论。
   - 对照源 `_qp.pdf` 与 JSON 卷数、年份/场次/卷别；缺失先查源目录是否本来没有该 PDF，不按考试日历凭空补卷。

2. **静态盘点 + 文本/评分缺陷扫描**
   ```sh
   python3 .agents/skills/igclass-conversion-audit/scripts/audit_subject.py --subject <SUBJECT>
   ```
   写出 `reports/<SUBJECT>-inventory.json`、`<SUBJECT>-issue-list.csv`、`<SUBJECT>-ai-triage.csv`，并打印判分类型、缺陷计数、AI 分诊与短候选数。字段与判读见 `references/audit-playbook.md`。
   - 核对：缺失 `answerSpec`、空 `officialAnswer`、重复 label、卷总分与题数、配图与 `needsDiagram`、占位选项 `Option A–D` 是否缺图。
   - 扫描：连字/字形丢失、`°C`/`%` 丢失、点线重复题首、超长 MS、评分术语、AI 题尾 `___` 等；逐条写入 issue CSV。

3. **组件级全量审计**
   ```sh
   node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts <SUBJECT>
   ```
   覆盖该前缀全部卷，写出 `reports/<SUBJECT>-web-audit.json`。有 `issues` 时退出码为 1（正常，表示检出问题）。判读 `rate`、`issues`、`review` 的口径见 playbook；`ai-not-tested` 不等于 AI 已验收。需要真页面/教师揭晓时再用 `igclass-paper-conversion/scripts` 的 Web 审计脚本。

4. **抽检原卷，确认/排除误报**
   - 对文本缺陷抽 2–3 个用 PyMuPDF 读源 PDF，确认是抽取丢字形而非原题笔误；实例见 playbook。
   - 区分审计误报（`********`、代码块内 `# denotes`、题干词 `undefined`、synthetic label、hydration mismatch 等）与真实缺陷；在报告里单列。

5. **AI 分诊与可转换潜力**
   - 优先用该学科已有分诊脚本/分类器（如 `modules/igclass/scripts/cspapers/triage_9618.py`、`modules/igclass/scripts/igcse0620/review2026.py` 的分类规则）；`audit_subject.py` 的通用类别只是线索。
   - 报告各类别的小问数、分值分布，以及“1 分且答案 ≤40 字符、≤6 词、不含评分术语、非纯数字 1–4”的保守候选数；候选必须按 MS 逐题验证，排除 explain/draw/开放方案。
   - 同时核对代码是否已有对应控件/规则（`paperImport.ts`、`types/chemistry.ts`、`IgclassSelect.vue` 等），指出“控件存在但未使用”和“需要新控件”。

6. **写报告与产物**
   - 按 `assets/report-template.md` 写 `reports/<SUBJECT>-conversion-status.md`（或 `<SUBJECT>-batch-acceptance-report.md`）：结论摘要、覆盖、判分现状（小问与分值两口径）、验收结果、确认缺陷与误报、分诊潜力、下一步、产物与复现命令。
   - 统计用表，缺陷与名单用 CSV，附路径。
   - 结束后在 `.workbuddy/memory/YYYY-MM-DD.md` 追加简要记录。

7. **需要修复时**
   - 先读对应学科参考（`igclass-paper-conversion/references/` 下 0620/0610/0625/CS 等）；按 `igclass-paper-conversion` 的改库、生成器回归、Web 验收流程执行，再回来复跑本技能的盘点与 `grading-audit`。

## 参考

- 详细检查清单、命令、误报与各学科注意事项：`references/audit-playbook.md`
- 报告模板：`assets/report-template.md`
- 实际转换/修库技能：`../igclass-paper-conversion/SKILL.md`
- 已有报告样例：`reports/0620-conversion-status.md`、`reports/9618-batch-acceptance-report.md`、`reports/0478-*`
