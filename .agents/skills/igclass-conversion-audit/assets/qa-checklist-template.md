# <SUBJECT> <学科名> 真题「是否需原卷 PDF 图文对照」判定表与审核清单

日期：<日期>　范围：`modules/igclass/server/data/papers/<SUBJECT>_*.json`（N 份）＋源 QP/MS PDF（有则列）＋自动化审计产物。
审查口径：按 `igclass-conversion-audit` SKILL.md（2026-12-31 版）与 `references/audit-playbook.md`。**未取原卷 QP+MS 原卷 PDF 图文对照时，报告结论最高只能写 `⚠️ 未对照 / 待复核`，不得写 ✅**——即便 `validate` / `grading-audit` / `paper_full_attempt` 全绿，也只证明「JSON∩代码∩接口 自洽」，不证明「与原卷一致」。

---

## 零、一句话口诀

- **JSON 闭包层**（结构、规则、分数、标签、LaTeX、判分逻辑）→ 不截图也能过
- **原卷真值层**（文字、图、题归属、图归属、作图题型、答案、推理）→ 必须取原卷 QP+MS 原卷 PDF 图文 + 读 DB 数据与渲染/判分代码判读
- **视觉观感层**（控件观感、裁图切边、渲染错位）→ 必须渲染看图

原卷图文定义（2026-12-31 v7，取消截图）：`source_pdf_extract.py <pid> [q1,...|all]` 直接从原卷 QP/MS PDF 抽取每题图文——QP（Vision OCR 缓存 `tmp/qa-<SUBJ>/ocr/<pid>.json`）逐行文本 + 矢量图形统计（drawing 数/墨迹 bbox）+ NOT TO SCALE 检测，MS（文本层优先、无文本层页 OCR）逐行 Answer/Marks/Guidance 文本——存 `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（`version:'v6-pdf-source'`、`flags`）；电子题还原度仍由「DB `igclass_items` content/payload + 渲染代码 + 判分代码」静态判读；未做原卷 PDF 图文抽取时不得写「已核对」。

---

## 零之一、触发条件（先读这张，避免与第一章判定表冲突）

第一章判定表回答的是「没有截图时，这题能不能自动给结论」；这张回答的是「什么动作下必须截、截哪些题」。两者不冲突：**判定表定必要性（哪些题型不下截图断不了），整套卷规则定充分性（要「整卷逐题通过」就不许挑题）**。

| 你要做的审核动作 | 是否提取原卷 PDF 图文对照 | 范围 | 依据 |
|---|---|---|---|
| 快摸底（`audit_subject` + `grading-audit` + 条件 `paper_full_attempt`） | 不做 | — | §步骤 1–3，产出体检报告而非逐题结论 |
| 审**某一题**（issue 单题修复/复核） | 只对该题做 | 该题 | §468：issue 只改/只验那一题 |
| 审**一整卷**（逐题审核通过） | **每题都提取原卷 PDF 图文**（还原度读 DB+代码静态判读） | Q1..QN | 整套卷审核规则（2026-12-31 v7：直接从 QP/MS PDF 抽图文，取消截图） |
| 报告要写 `✅ 已提取原卷 PDF 图文（v6）` | 那一题 `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json` 为 `v6-pdf-source` 且 `flags=[]` | 该题 | 文末 v7：没有原卷 QP/MS 图文抽取结果即不算核对 |
| 纯文本无图填空题降级 | 可用 OCR/DOM 文本覆盖替代，但结论只能写「未对照截图」 | 该题 | 见第一章第 1 行 |

**执行口诀**：单项/抽检 → 只对 ❌/⚠️ 题提取原卷 PDF 图文；整卷逐题通过 → 全题号一次取完不挑题；没取的题在报告「是否对照截图」列写 `— 未提取原卷 PDF 图文`，不得混写「本卷逐题审核通过」。

---

## 一、题型判定表（核心）

> 标注：✅ 可自动通过（降级抽检）｜⏳ 可自动判但需抽检｜❌ 必须提取原卷 PDF 图文对照｜⚠️ 自动化只给候选队列，必须人看定性

| # | 题型 / 情形 | 无截图能否自动结论 | 状态 | 自动化手段 | 为什么 / 必看点 | 本卷适用数 | 实测结论 |
|---|---|---|---|---|---|---|---|
| 1 | 纯文本填空（fill-regex / fill-multi / fill-numeric），无图，MS 清楚 | ✅ 可自动通过（降级抽检） | | `validate_paper` + `audit_subject` + `explanation_standard_audit` + `markscheme_math_audit` + `grading-audit` + `paper_full_attempt`（可辅 `paper_render_check` 的 DOM 文本/OCR 词覆盖） | 边界值、等价写法、符号规则都在 JSON 内可复现；技能允许以文本覆盖替代裁图 | | |
| 2 | AI 判分题（specType=ai），纯文本 | ⏳ 可自动判分，答案可靠性仍需抽检 | | `paper_full_attempt`（测 `practice:true`、`llmParts` 结构）+ 直连 `POST /api/igclass/answer` 正反例（通用 LLM 抽样脚本待补；旧 `llm_audit_0580.mjs` 已删） | 自动化只证明「能判分、正反例闭合」，证明不了「评分点与 MS 一致」；MS 文本必须抽查 | | |
| 3 | 选择题（choice / select / matching） | ✅ 可自动通过 | | 选项结构校验（`Option A–D` 缺图占位）+ `paper_full_attempt` | 选项与 answerSpec 在 JSON 内闭合；前提是选项文本没被篡改，异常选项会被 `audit_subject` 直接命中 | | |
| 4 | 含图题（figure / needsDiagram） | ❌ 必须提取原卷 PDF 图文对照 | | `figure_provenance_audit.py` 仅报候选（`svg-broken-stroke-attr`、`svg-hand-authored`、`figure-ink-cut`、`figure-text-cut`、`figure-contains-part-text`、`figure-missing`） | 脚本不知道原卷有没有图、图在不在对的位置、裁图是否切边、轴刻度/NOT TO SCALE 是否缺失（w25_23 Q1 曾被误判为误报；s26_21 Q5 切标题行；s26_22 Q1 轴刻度切半） | | |
| 5 | 图文混排 / 图夹在两段之间 | ❌ 必须提取原卷 PDF 图文对照 | | `figure_order_audit.py` / `stem_figure_audit.py`（低置信 `manual` 队列） | `content-order-mismatch` 只报「不一致」，不判「谁对」；图文上下位置对错只能靠 QP 裁图 | | |
| 6 | 共享题干 / 公共表格 / (a) 之前共用句 | ⚠️ 自动仅启发式，误报漏报都真实存在 | | `validate_paper` 的 `context-not-hoisted`、`stem-not-hoisted`、`table-before-part-a`、`stem_trailing_instruction`、`label-in-stem` | 技能已记录：s26_13 Q15 等 6 处是误报，w25_12 Q5/Q9/Q13 等是漏报；JSON 自洽证明不了「该不该上提」，必须看原卷 (a) 之前有无共用语/表 | | |
| 7 | 子题该不该带父题干（`carryStem`） | ❌ 必须看原卷 | | 自动只能按「有没有规则/后验词」猜 | 规则：依赖父题干材料 → true；独立兄弟题 → false；判断依据是原卷子题是否引用父材料（s26_11 Q7(b)、s26_43 Q18(b)、s26_33 Q11(b) 类） | | |
| 8 | 作图 / 标记 / 涂色题（draw / mark / shade / construct / draw a ring） | ❌ 必须提取原卷 PDF 图文对照 | | `instruction-type` 规则只靠关键词 | 原卷 `draw/mark/shade` 被转成 `___` 填空时，**题面一改关键词就没了**，正则查不到；且常伴随臆造句子（s26_11 Q2/Q13、s26_23 Q6/Q7/Q16、m25_12 Q10(b)、w25_33 Q2(b)） | | |
| 9 | Show answer 答案 / 推理与 MS 是否一致 | ❌ 必须核对 MS 原文 | | `source_pdf_extract.py` 抽 MS PDF 逐行文本（Answer/Marks/Guidance）逐题核对；`paper_full_attempt` 等接口检查只验证**接口与字段**（200、非空、无 Wrong 误判、Correct answer 文本 vs officialAnswer） | 答案是 JSON 里写的，MS 才是真相：`6^{a-2}` vs `6^{n-2}`（s26_42 Q22(a)）只能人看；`ans-ms-mismatch` 504 条是启发式，绝大多数要裁图定性 | | |
| 10 | Explanation 分步与官方 MS 是否一致 | ⏳ 格式可自动查，推理正确性不能 | | `explanation_standard_audit.py`（步骤数、末行 `**Answer:**`、数值对账、warnings）+ `grading-audit/run.ts <SUBJECT>` 的 explanation 相关 issue | 格式/数值全绿 ≠ 推理对；漏关键步、步骤本身错只能对照 MS 原文 | | |
| 11 | 裁图切边 / 标签缺失 / 重复打印 | ❌ 必须渲染看图 | | `figure_provenance_audit.py` 只报候选（候选不是结论） | `figure-ink-cut` 等是「候选」不是「结论」：s26_22 Q1 轴刻度切半、s25_22 Q1(b) 重复打印、s25_11 Q15 单小问题干图丢失 | | |
| 12 | 控件观感与可操作性（grid / curve / shade / venn / hotspot） | ❌ 必须看截图/实测观感 | | `paper_full_attempt` 证明「能判分、正反例闭合」；`paper_check_audit` 查溢出/点击链路/`<hr>`/LaTeX 残留 | s26_11 Q18(b) 只连成直线折线但组件审计全绿；Submit 被 MathLive 键盘遮挡、网页渲染图错位（`svg-image-offset` s26_21 Q5）——只能人看 | | |
| 13 | 答案形式与控件类型不匹配（标准形式/质因数/幂；regex 里塞 √π\frac） | ✅ 可自动命中 | | `validate_paper` + 人工规则（`misclassified-form`、`repeat-vuln`） | 属结构层硬逻辑，不依赖原卷；但「原卷到底要求哪种形式」时仍要抽一张裁图 | | |
| 14 | 公式/LaTeX 渲染缺陷（formula 指数裸大括号、KaTeX error） | ✅ 可自动通过 | | `validate_paper` + `markscheme_math_audit.mjs` | 纯代码缺陷，与原卷比对无关 | | |
| 15 | 标签 / 难度 / 分数 / DB↔JSON 漂移 | ✅ 可自动通过 | | `metadata_audit.mjs` + 分数双路对账 + `sync_paper_full` dry-run | 数据一致性层，不依赖原卷 | | |
| 16 | 题干文字被臆造 | ❌ 必须提取原卷 PDF 图文对照 | | 无自动化手段（JSON 自洽） | m26_22 Q16/Q17/Q11、m26_12 Q27、s25_11 Q15 均属「臆造」，只能逐句对 OCR/裁图 | | |

**判定规则收束**：凡涉及「原卷长什么样」→ 必须提取原卷 PDF 图文对照，脚本只给候选队列；凡涉及「JSON 里写成什么样」→ 自动化可判。切分点即「JSON 真值 vs 原卷真值」。

---

## 二、审核执行步骤（按序）

1. **盘点 + 静态扫描**（全自动，不截图）
   ```sh
   python3 .agents/skills/igclass-conversion-audit/scripts/audit_subject.py --subject <SUBJECT>
   ```
   → `reports/<SUBJECT>-inventory.json` / `-issue-list.csv` / `-ai-triage.csv`。
2. **组件级判分审计**（全自动，不截图）
   ```sh
   node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts <SUBJECT>
   ```
   注意 exit code 1 = 检出问题，非崩溃。
3. **专项自动审计**（全自动，不截图；用于出候选队列）
   - `validate_paper.py`（结构/标签/公式/图文）
   - `metadata_audit.mjs`（标签/难度/分数对账/DB 漂移）
   - `markscheme_math_audit.mjs`（KaTeX/LaTeX 残留）
   - `explanation_standard_audit.py`（分步格式与数值对账）
   - `figure_provenance_audit.py` / `figure_order_audit.py` / `stem_figure_audit.py` / `stem_text_audit.py`（队列）
   - `ms_checklist.py`（MS 逐题标记）
4. **真实 UI 全小问作答**（自动化，不截图；证明「能跑通」而非「与原卷一致」）
   ```sh
   node .agents/skills/igclass-conversion-audit/scripts/paper_full_attempt.mjs --base <BASE_URL> --session <COOKIE>
   ```
   `targets` 省略 = 全卷 → 逐题 `target` + `attempts` 展开（`mode=audit`）。
5. **原卷 PDF 图文抽取 + 静态判读**（仅当需要 ✅ 级结论时执行）
   - 生成 `reports/<SUBJECT>-review/<PAPER>.md`（`mk_review_report.py`）
   - `python3 .agents/skills/igclass-conversion-audit/scripts/source_pdf_extract.py <pid> [q1,q2,...|all]` → 每题输出 `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（`version:'v6-pdf-source'`、`qp_text`/`ms_text`/`figures`/`not_to_scale`/`flags`），并在 stdout 打印 QP / MS 逐行文本；先看 `flags` 是否 `[]`（`no-qp-rect`/`no-qp-text`/`no-ms-rect`/`no-ms-text`），再读文本与图形统计。
   - **判读**：以抽出的 QP 文本行/图形（含 NOT TO SCALE、数值、标号、分值）与 MS Answer/Marks/Guidance 行对照；随后读 DB `igclass_items` 该题行（content/payload/options/answer/explanation/figures）＋ 渲染代码（`IgclassQuestion`/`IgclassComposite`/`IgclassFill`/`composeIgclassStemDoc`）＋ 判分代码（`computeIgclassRate`/`isIgclassAnswerComplete`）逐句核对原文/图归属/标签/答案/解析/判分；**原卷 OCR 有缺行/乱码时用 `pdf_ocr.py <pid> --force --out-dir ...` 重跑或对照 `answers.json` 修正**。
   - 对照失败项写入 `reports/<SUBJECT>-review/<PAPER>.md` 的「判断」列。
6. **复核结论**：按第一章表逐行填「适用数 / 实测结论」，并把不一致项写入第五章「确认缺陷」。

---

## 三、本卷自适应子集清单（填完后逐项打勾）

- [ ] 卷号 / 题号：________ ｜题型命中 #____｜是否含图：是/否｜是否含作图题：是/否｜是否共享题干：是/否
- [ ] 若有图：原卷 QP 有无图、图位置、裁图是否切边（对照原卷 PDF 图文 QP 裁图）→ 结论：________
- [ ] 若共享题干：公共句/表应在 (a) 之前还是 (a).text → 结论：________
- [ ] 若 `carryStem`：该子题是否引用父题干材料 → 结论：________
- [ ] 若作图/涂色：原卷指令词、转换后控件是否保留 → 结论：________
- [ ] Show answer：左列回填是否与 MS 答案/图一致、Correct answer 是否误判 Wrong → 结论：________
- [ ] Explanation：分步是否与 MS 推理一致、末行 `**Answer:**` 是否等于 officialAnswer → 结论：________
- [ ] 控件观感：Submit 是否被键盘遮挡、作图/涂色是否错位 / 只成直线 → 结论：________

---

## 四、审查结论（未截图时的合法口径）

| 结论值 | 含义 | 允许出现的条件 |
|---|---|---|
| ✅ 已自动通过（未截图对照） | 仅说明 JSON∩代码∩接口 自洽 | 该题仅命中 #1/#3/#13/#14/#15 这类闭包层规则，且未命中任何 ❌ 行 |
| ⏳ 自动通过 + 待抽检 | 自动能判分，但答案/推理需抽检 | 命中 #2/#10 |
| ⚠️ 未对照 / 待复核 | 存在原卷真值层或视觉观感层项 | 命中任何 #4–#9/#11/#12/#16，且未提取原卷 PDF 图文 |
| ❌ 缺陷 | 已对照确认不一致 | 原卷 PDF 图文 + DB/代码静态判读后判定 |

**禁止写法**：`validate 0 就写 ✅`、`旧报告按 JSON 反推自动打钩`、`Show answer 显示为空就说明无需回填`、`多选标签页面正常即无缺陷`、`源文件有 /Text 就写 PDF 一切正常`。

---

## 五、确认缺陷清单

| 行号 | 题型/情形 | 小问 | 卷 | 样例 | 证据（裁图/自动化输出） | 是否提取原卷 PDF 图文 | 处理建议 |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

---

## 六、误报与降级说明

- 被规则误报的项：规则名 + 原因（例如 `context-not-hoisted` 对自带完整场景的 (a) 误报）。
- 本轮以降级替代（OCR 文本覆盖 / DOM 文本覆盖 / DB+代码静态判读）而非原卷 PDF 图文的项：列出小问与 `render_residual_check` / `paper_check_audit` 输出位置，并注明「未提取原卷 PDF 图文对照」。

---

## 七、产物与复现

```sh
python3 .agents/skills/igclass-conversion-audit/scripts/audit_subject.py --subject <SUBJECT>
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts <SUBJECT>
node .agents/skills/igclass-conversion-audit/scripts/paper_full_attempt.mjs --base <BASE_URL> --session <COOKIE>
python3 .agents/skills/igclass-conversion-audit/scripts/source_pdf_extract.py <pid> [q1,q2,...|all]   # → tmp/qa-<SUBJ>/pdf-source/<pid>-q<q>.json（v6-pdf-source：QP/MS 文本行 + 图形统计 + NOT TO SCALE）
node .agents/skills/igclass-conversion-audit/scripts/render_residual_check.mjs <pid> [q1,q2,...|all]   # → tmp/qa-<SUBJ>/render-residual/<pid>-q<q>.json（渲染残余项兜底：KaTeX/破图/裁切/遮挡/重叠/Symbols）
```

- `reports/<SUBJECT>-inventory.json` / `-issue-list.csv` / `-ai-triage.csv` / `-web-audit.json`
- `reports/<SUBJECT>-review/<PAPER>.md`（逐题判断，未提取原卷 PDF 图文/`flags` 非空时禁用 ✅）
- 本判定表：`reports/<SUBJECT>-qa-checklist.md`
