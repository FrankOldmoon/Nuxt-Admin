---
name: igclass-conversion-audit
description: 盘点 IGClass 学科真题转换和自动判分，或按原始 QP/MS 逐卷逐小问审核内容、交互和评分并生成可追溯报告；审核中发现的问题能修的当场自动修复（备份→改→回归→复审→同步），判定不了的留报告人工核对。大改/批量转换仍转 igclass-paper-conversion。
---

# 真题审核 v8

本文件是现行流程。服从[课程验收标准](../igclass-course-production/references/standards.md)及[证据格式](../igclass-course-production/references/evidence.md)。[历史经验](references/history-v7.md)及旧模板仅作案例查询，旧截图流程、抽样放行、默认通过、批量改库均停用。
审核可写本次 QA 证据、同卷审核报告，并在发现问题时按第 4 节「发现即修」自动修复（备份→改 JSON/DB→回归→复审→同步）；判定不了或修不动的留给报告人工核对。大改/批量转换另按 [转换技能](../igclass-paper-conversion/SKILL.md) 执行。

## 1. 确定范围

- 学科摸底用 scripts/audit_subject.py，按卷、大题、独立计分小问、分值和判分路径分列。不得由盘点生成通过结论。
- 审卷一次处理一套。执行目录为仓库根，S=.agents/skills/igclass-conversion-audit/scripts，P 为完整卷号，D=tmp/qa-学科/v8/卷号。工具见[索引](scripts/README.md)。
- 首先 python3 "$S/source_pdf_extract.py" "$P"。按原 PDF 页码逐问推导预期并落盘，再查题库。无 rect、跨页截断、OCR 低可信、符号缺失或公式风险必须回看原 PDF 对应区域。必要时用 PyMuPDF 直接读取原页局部，禁止恢复整卷网页截图。零告警只说明提取流程完成。
- 记录原题表达式、表格、单位、刻度、图形、QP/MS 分值、官方解法、可替代答案、精度/形式、过程分与 FT。题库预填不能作为唯一真值。
- 官方答案和给分条件以原始 QP、MS 的可见内容为准。遇到根号、指数等符号差异，回看 PDF 局部，分开核对题库解析、页面显示和实际判分。仅 OCR 或 JSON 辅助字段（如 `officialAnswer`）转录有误时，单列数据差异，不据此判评分细则或人工复核失败。若差异传到页面或判分，记录具体影响并判对应检查项失败。

## 2. 建立清单

python3 "$S/mk_review_report.py" "$P" --init --dependency QP路径 --dependency MS路径 --dependency DB快照路径 生成分小问的证据清单。单小问也保留原 label。不要用大题或父行代替小问。缺证据逐格为未验证。每条填状态及可复核证据（文件、页码、输入、预期和实得），不适用必须写理由。
按 code 和题源定位 DB，验证 JSON/DB 一致，禁止写库。检查原始 QP/MS、DB 快照、渲染器、判分引擎及相关资产版本，使用 --dependency 跟踪额外文件。任一依赖变化后重测受影响项。保留旧记录，未确认影响范围时整卷重审。

## 3. 静态核对

- 每卷运行 ../igclass-paper-conversion/scripts/validate_paper.py、explanation_standard_audit.py --papers 卷号、metadata_audit.mjs、markscheme_math_audit.mjs。按题型补跑图源/顺序、drawing_label、math_regex、stem_text 等，逐条核实告警。
- 对照 QP 原文与数学符号、单位、图源和裁切、图文混排顺序、NOT TO SCALE、表格、题干归属、carryStem 和独立预览。确认 QP、MS、JSON、DB 分值一致，核实 D1–D5、skills/signals、考纲标签及题型匹配。图形统一 drawing 下仍须按具体任务检查。
- 解析需 2–6 行 **Step N:** 和末行 **Answer:**，校验逻辑、官方答案、无废弃 explanationEn、LaTeX、答案回显和揭示前保密。格式检查不等同于内容审核。审核分两列：`explanation`（解析内容：步骤/MS/官方答案）与 `answerDisplay`（展示：Show answer 回显一致、Correct answer 可读、无遮盖、无 `___` 残留、无泄漏），互不顶替；口径见 [igclass-type-audit §4](../igclass-type-audit/SKILL.md)。

## 4. 判分与交互

- 逐问测独立标准、典型错答、等价写法、空白，按需加精度、形式、重复、乱序、单位、部分分、依赖及 FT。保存每例输入、预期和实得。自洽测试与独立验证分列。代码、组件、浏览器、真实接口、AI 结果分别记录。
- **过程分/FT/形式约束必须修复，不得只记为待复核**（2026-12-31 用户规则）：MS 的 B1/部分分/FT/形式约束属于实际判分缺陷；能规则表达的必须落地——Working 过程空+权重、`methodPattern`/`form`（`simplified-fraction`/`mixed-number`/`expanded` 等）、`rubric.awards`（含 `stemLeaf`）、图形 `pointPartial`/`curvePointMarks`、跨问 `followThrough`、`plainText` 普通输入等，修完回归正反例与边界。确实无法安全规则化的，明确采用「仅总分」并在证据写明原因，不再作为「待复核」放过。
- **M1 不纳入本 skill 的判分处理**（2026-12-31 用户规则）：MS 标 M 的方法分（M1/M2 列式方法分）不要求建模、不要求回归、不计入判分缺陷；不要为 M1 写 `methodPattern`/`awards`。B1/B2 分档、FT、形式约束照常审；同题同时有 B 分与 M 分只验 B 分部分。
- **发现即修（2026-12-31 用户规则）**：审核发现的问题——判分规则、解析/答案展示、元数据、选项文本、图源、分值、结构等——能定位根因且能验证的，当场修掉并回归，不得只写进报告或标 review/pending 丢给人工。流程：备份 JSON → 改 JSON → DB sync（dry-run updates:0）→ 重跑受影响题/类型 → 复审 → 刷新 ledger → 同步审核状态表；每处修复在证据里记「已修：改了什么 + 回归结果 + 文件路径」。
- **确实判定不了才留人工**：原卷 OCR 不清、MS 本身有歧义、多解法无法穷举、修复会破坏其它题、需改组件代码的大改——写明「为什么修不了 + 人工要核什么 + 题号」，按 review 留在报告缺口，不得伪装成 pass。
- 0580 重点回归最简、带分数、因式分解、作图字母、唯一可点区域与解释反义句。0606 运行 modules/igclass/scripts/grading-audit 下 verify0606.ts、verify0606Drawing.ts、audit0606Validity.ts 和 scripts/igcse0606/review_grading.py。已认可的 564 道多分单输入题允许正确输入拿满分。与 MS 过程分差异单列，不能据此放宽明确形式或证明要求。
- Drawing 按描点、线/曲线、图形变换、阴影、构造、展开图、统计图、自由画图等分测偏移、缺点、漏标、越界、额外笔迹、顺序、替代路线、跨问底图与答案泄露。AI 逐问测试真实模型、正反例、稳定性、超时和重试，记录版本与缓存，未测待核。
- 运行 render_residual_check.mjs、paper_check_audit.mjs 和 paper_full_attempt.mjs。先核对脚本副作用。仅授权隔离账号可真实提交（隔离账号须有审核页权限；可用 `test19/Test@123` 走 `/api/auth/login`，开发态 captcha 用 `/api/auth/captcha` 的 `devText`；无审核页权限时可直接带会话 `POST /api/igclass/answer {itemId,answer,practice:true,previous}` 逐小问实测）。practice 也会写错题本：**测前必须 `qa_db_snapshot.mjs snapshot`，测后 `restore` 并 `clean`（删除该 user 的 mistakes/progress/attempts/exp_log/user_stats/mastery/quiz_records 全部提交记录），再 `verify` 确认该账号记录清零**（`clean` 必须显式设置 `QA_USER_ID=<隔离账号 id>`，禁止用默认值，否则会误删 admin 记录）；完整快照留档。未做真实接口实测才可用隔离本地判分并明确 API 未测；不得将本地拦截结果报作线上接口通过。
- 每问桌面和触屏检查首次加载、输入修改清空、提交反馈、解析、按钮遮挡、Symbols、MathLive 和子题预览。窄屏不等同触控，注入 LaTeX 不等同于真实键入。失败按题重跑，保留差异。只在诊断异常时存必要证据。

## 5. 结论

- 专项优先核查 proof、free_response、free_drawing。追加复查原因可写 answer_format、partial_marks、follow_through、multiple_methods、source_uncertain、automation_blocked，仅用于证据，勿自动扩展库内标签。
- 机器结果与人工审核分列。管理员状态以页面为准。脚本不得代点审核按钮。旧人工结论遇内容变化提示复审，不得当作新证据。
- python3 "$S/mk_review_report.py" "$P" 生成同卷 Markdown。逐问汇总，失败优先，其次未验证/待复核，全部适用项有证据才通过。未运行、跳过、超时、过期、未查证的误报都不能放行。保存复现材料，禁止保存会话密钥。
- 报告生成通过后，把逐问题结论同步到审核状态表 `igclass_item_audits`（每题一行，含 verdict/checks/flags/item_hash/ledger）：`node ../igclass-type-audit/scripts/sync_audit_db.mjs ${P:0:4} --paper "$P" --dry-run` 再去掉 `--dry-run` 执行；证据/结论更新后必须重跑。表结构见 [igclass-type-audit SKILL §7](../igclass-type-audit/SKILL.md)。
- 分开报告配置覆盖、独立实测、整体验收及人工进度，给出分母和缺口，列出题号、严重程度、修复建议及复测条件。报告必须另起两栏：「已自动修复」（题号 + 改了什么 + 回归结果 + 文件路径）与「留给人工」（题号 + 为什么修不了 + 要核什么），缺陷不得只以建议形式留在报告里不修。

## 6. 审核问题标记（管理员题卡右上角图标）

- 题卡 `#id` 左侧的按钮（仅管理员可见，`IgclassItemAuditButton` / `data-item-audit-btn`）点击弹出该题的审核报告（`igclass_item_audits` 的 verdict + 15 列 checks）；弹窗底部同时列出挂在该题上的审核问题，可点「已修复」删除（`IgclassItemIssueFlag.vue` 旧 ⚠ 图标已并入该弹窗）。无审核记录的题也显示按钮，弹窗提示「暂无审核记录」。
- 审核发现题目有缺陷时，把问题挂到题上（`item_issue.mjs`；题卡 `#id` 左侧按钮弹窗内可见并删除）：
  `node .agents/skills/igclass-conversion-audit/scripts/item_issue.mjs add <code|itemId> "问题描述" ["问题2" ...]`
- 修复并复测通过后立即删除对应记录，图标随之消失：`item_issue.mjs fix <issueId...>`；整题已清用 `item_issue.mjs clear <code|itemId>`；`list <code|itemId>` 查看未关闭问题。
- 记录存 `igclass_item_issues` 表（`modules/igclass/server/plugins/migrate.ts` 幂等建表）；管理接口 `GET/POST/DELETE /api/igclass/admin/item-issues`（需 admin 登录）。图标组件 `modules/igclass/components/IgclassItemIssueFlag.vue`，挂在 `IgclassQuestion.vue` 题卡 header 右上角。

### 0580 多选题回归

在仓库根运行 `node_modules/.bin/tsx .agents/skills/igclass-conversion-audit/scripts/multiple_choice_0580.mts`。核对无理数题的 C1.1 及关联技能，检查含 B1 的多选题是否有部分分规则。Q15(b) 的 256 种集合应有 244 种零分、11 种一分、1 种满分。任一不符即失败，另核对真实接口。列式 M1 不在本次修复范围内。

### timeline 回归
先读原始 QP 和 MS，再独立计算有序索引。0580 运行 `node_modules/.bin/tsx .agents/skills/igclass-conversion-audit/scripts/timeline_0580.mts`。漏给相对顺序 B1、缺换算 M1 入口、叠加给分、非法排列得分或泄漏换算答案均判失败。桌面及触屏分别提交并直接揭示，复合题再测独立预览。上下两处答案必须与 MS 同序，公式、单位、指数及近似号正确且父题无重复裁图。
