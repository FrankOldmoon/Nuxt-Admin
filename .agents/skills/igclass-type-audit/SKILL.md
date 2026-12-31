---
name: igclass-type-audit
description: 按题目类型（fill：formula/numeric/regex/formula+numeric；drawing：curve/curves/lines/scatter_line/line/grid；transform/select/timeline/matching/multiple_choice；以及 proof/free_response/free_drawing 标签）批量审核 IGCSE/A Level 真题转换。先从 DB 盘点同类型小问并回绑每道题的原卷 QP/MS 页码与区域，再逐题读原始 PDF 内容对照题干/答案/解析/元数据，按类型跑规则、过程分、FT、渲染、触屏、真实接口回归，落证据到类型 ledger 并生成类型报告；最终每卷验收仍回写 per-paper ledger。当用户说“按题型审”“批量审某种题”“0580/0606 题型分布”“某类型判分是否都能实现”“还剩多少 free_response / free_drawing / proof”时使用。
agent_created: true
---

# 真题转换按题型审核 v1.2

按题型分组只是工作队列；证据粒度仍是**逐题**。每题都必须绑定到原卷 QP/MS（页码 + overlay 区域）并对照原始 PDF 内容，再查 JSON/DB/判分/页面/真实接口。服从[课程验收标准](../igclass-course-production/references/standards.md)、[证据格式](../igclass-course-production/references/evidence.md)与[逐卷审核 skill](../igclass-conversion-audit/SKILL.md)。需要改题时按[转换 skill](../igclass-paper-conversion/SKILL.md)执行（备份 → JSON → DB sync → 回归）。

## 0. 题型与标签口径

- **叶子小问**：`igclass_items where category='question' and type<>'composite'`；复合题只审子行，不审父行。
- **type**：`fill`、`drawing`、`transform`、`select`、`timeline`、`matching`、`multiple_choice`、`single_choice`、`true_false`、`numberline` 等。
- **fill 子型**：formula / numeric / regex / formula+numeric / keywords / set / ai。0580/0606 目前 `aiRubric`、`selfAssess`、`kind:'ai'` 均为 0；出现 AI 判分必须逐一真实验证，不得按规则题处理。
- **drawing 子型**：`grid` 的 `curve / curves / line / lines / scatter_line / shape / region / shade / point`，以及 `venn / numberline / dial / hotspot`。
- **审核标签**：`payload.meta.reviewTags`（不是 `type`）：
  - `free_response`：开放文本/解释（只应在 fill 的 keywords/AI/开放短答上；**transform、select、choice、multipleChoice、timeline、matching、computing、drawing 等结构化答案不得标 free_response**，打印文字 “Describe fully …” 也要按 `answerSpec` 结构化判）。
  - `free_drawing`：开放作图（curve/curves/scatter_line 等无固定图形约束）。
  - `proof`：Show that / Prove that 的分步空（仍是规则分步判分，但属人工复核优先项；可与 free_response 重叠）。
- 生成器 `modules/igclass/server/utils/questionReviewTags.ts` 是标签唯一来源；改标签后同步 agent JSON 与 DB `payload.meta.reviewTags`。

## 1. 盘点与绑定原卷（按类型）

```bash
S=.workbuddy/skills/igclass-type-audit/scripts
node "$S/type_worklist.mjs" --subject 0580                 # 全题型统计 + worklist
node "$S/type_worklist.mjs" --subject 0606 --type fill
node "$S/type_worklist.mjs" --subject 0580 --type free_response
node "$S/type_worklist.mjs" --subject 0580 --type free_drawing
```

产物：`tmp/qa-<SUBJ>/type-audit/v1/worklist.json` 与 `by-type/<group>.md`。每个 item 带：`id, code, paperId, question, label, type, subtype, marks, reviewTags, title, itemHash`。
`--type` 可填 `fill|drawing|transform|select|timeline|matching|multiple_choice`，也可填标签 `proof|free_response|free_drawing`。

`paperId` 来自 `tags` 里的 `0580_w25_11` 形式；原卷映射：
- `modules/igclass/server/data/papers/<paperId>.json`
- `modules/igclass/papers/igcse_<SUBJ>/<year>/<Session>/<paperId>_QP.pdf`、`_MS.pdf`
- overlay `0580_w25_11.answers.json` 的 `qp/ms rects`（`source_pdf_extract.py` 用）

## 2. 初始化类型证据清单

```bash
python3 "$S/mk_type_report.py" 0580 --type fill --init
python3 "$S/mk_type_report.py" 0580 --type free_response --init
```

默认 ledger：`tmp/qa-<SUBJ>/type-audit/v1/<group>.json`；报告：`reports/type-audit/<SUBJ>-<group>.md`。
复用条目已有记录不覆盖；`itemHash` 变化（题目/规则/DB 变更）后拒绝生成，必须重测受影响题或新版本复审。
每个 item 的 checks 固定 16 列：`source, marks, metadata, structure, positive, negative, blank, variants, rubric, explanation, answerDisplay, desktop, touch, preview, api, human`。仅 `pass/na` 不阻塞；`review/pending` → 待审核；任一 `fail` → 需修复；全部 `pass`（或规则无关项 `na` 附理由）才通过。原 v1 ledger 的造题/复审须按 16 列建新版本（v1.1）重测，旧 15 列记录不迁移、不沿用。

## 3. 原卷内容对照（逐题，按类型循环）

```bash
python3 "$S/prepare_sources.py" 0580 --type fill          # 按卷/题号调用 source_pdf_extract.py
python3 "$S/prepare_sources.py" 0606 --type drawing --dry-run
```

- 首选 `source_pdf_extract.py` 的 OCR 逐行文本 + MS 文本层（可读文本层优先），落盘在 `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`。
- 无 rect、跨页截断、OCR 低可信、符号缺失、公式风险（分式/指数/根式/表格/π/混合数）才用 PyMuPDF 读**原 PDF 对应局部**并与 MS 文本交叉核对；禁止整卷/网页截图当主要依据；OCR 缓存文本与局部高分辨率 OCR 文本可留，但不要保存整页页图。
- 官方答案和给分条件以原始 QP、MS 的可见内容为准。遇到根号、指数等符号差异，回看 PDF 局部，分开核对题库解析、页面显示和实际判分。仅 OCR 或 JSON 辅助字段（如 `officialAnswer`）转录有误时，单列数据差异，不据此判评分细则或人工复核失败。若差异传到页面或判分，记录具体影响并判对应检查项失败。
- 逐题核对：题干、公式/单位/刻度、图源与裁切、图文顺序、NOT TO SCALE、表格、carryStem、QP=MS=JSON=DB 分值、官方答案/可替代答案、解析 2–6 步 `**Step N:**` + `**Answer:**`、逻辑/漏项/等边标注等；元数据 D1–D5、skills/signals、syllabusCodes、topic、reviewTags 与题型匹配。
- `explanation`（解析内容）与 `answerDisplay`（答案展示）分两列落证据，不得互相替代（口径见 §4「解析与答案展示」）。
- 静态脚本每卷/每科跑：`validate_paper.py`、`explanation_standard_audit.py --papers`、`metadata_audit.mjs`、`markscheme_math_audit.mjs`、`math_regex_audit.py`、`drawing_label_audit.py`、`figure_order_audit.py`、`stem_figure_audit.py`、`stem_text_audit.py`、`figure_provenance_audit.py`。

### 3.1 视觉兜底：渲染题卡 vs 原卷 SVG 裁图（最后一道）

文本/OCR 覆盖不到的（纯位图公式框、小号轴刻度、漏字、图文错位）用配对兜底，**不替代文本取证，不做像素 diff**：

```bash
QA_COOKIE=/tmp/qa0580.cookie node "$S/visual_pair_check.mjs" --subject 0580 --type fill --subtype numeric --limit 5
QA_COOKIE=/tmp/qa0580.cookie node "$S/visual_pair_check.mjs" --subject 0580 --type transform --paper 0580_w25_11
```

- 前置：dev 在 `127.0.0.1:3000`（`QA_BASE` 可覆盖）、`QA_COOKIE` 为管理员 Netscape cookie jar；先跑过 `prepare_sources.py`（否则题记 `no-pdf-source`，只出图不查图/token）。
- 做法：打开 `/paper-check/<slug>/<pid>` 逐题切换，左截 `[data-active-question]`（最终渲染题卡），右截 `[data-qp-crop]`（`part.qp.rects` 对应的原卷 QP 页 SVG 裁图，页 SVG 的 `<img>`）与 `[data-ms-crop]`（MS 裁图），合成左右配对图 `tmp/qa-<SUBJ>/type-audit/v1/pairs/<pid>/q<Q><label>.png`。
- 自动结构检查（写 `pairs.json`，全部是**复核候选**，不直接判 fail）：`no-pdf-source`、`no-qnav`、`render-empty`、`no-qp-crop`、`qp-svg-broken`、`ms-svg-broken`、`figure-missing-render`（原卷区域 `figures.has_figure` 有图但渲染无 ≥48px svg/≥32px 已加载 img）、`figure-extra-render`（原卷无图但渲染有图/绘图区）、`token-missing`（QP OCR token 覆盖率 <0.85，或无图区域的数字 token 缺失；含图题数字常在图里不进 DOM，故含图题只按覆盖率判）、`shot-failed`；有任一 flag 退出码 1。
- 落地：`structure` 栏写「配对图 `pairs/<pid>/qN.png`；flag / token 覆盖率」；有 flag 的转 `human` 人工目视，逐题在配对图上确认后写 pass 或 fail 证据，不得只看自动指标放行。

## 4. 分类型判分验证

**所有题型按 [P0 / P1 验收规则](references/select-review.md) 的共通原则执行**。先从原始 QP/MS 固化独立期望和位置映射，再打开题库比对，严禁自洽测试作为原卷验证。检查各分档留空、异形载荷、同考点离群值、逐步数学推理和三种答案展示状态。select 必须执行该文档全部步骤。无证据、缺列和过期均不得通过。依赖校验同时覆盖页面读取和写库。

详细检查项见 [references/type-guide.md](references/type-guide.md)。硬规则：

- **过程分/B1/FT/形式约束是判分缺陷，不是“待复核”备注**：能规则化的必须实现并回归；确实不能安全规则化的明确写「仅总分」并给理由，不得用 review 代替修复。
- **M1 不纳入本 skill 的判分处理**（2026-12-31 用户规则）：MS 里标 M 的方法分（M1/M2 列式方法分）不要求建模、不要求回归、不计入判分缺陷；不要为 M1 写 `methodPattern`/`awards`。B1/B2 分档、FT、形式约束照常审；同一题同时有 B 分和 M 分时只验 B 分部分。
- **0580 已落地能力**（复用，不要重造）：
  - 过程空：`answerSpec.kind:['formula','numeric']` + `allowPartial:true` + `rubric.criteria[i]={weight, methodPattern}`（Working 空公式等价；只写方法/只写答案各得对应分）；答案空单设。
  - 分档：`rubric.awards`（`numeric`、`expression` 可带 `form`、`stemLeaf` full/partial）、`awards.totalMarks`、`awardMode:'additive'`。
  - 形式：`form:'simplified-fraction'`（拒 14/36 与未化简表达式）、`'mixed-number'`（16/3 按 B2、小数 0）、`'expanded'`、`'standard-form'`、`'factorised'`；`numeric` 的 `rubric.criteria[i].plainNumber` 拒 `1.753e8/×10^8`。
  - 作图：`grid.exact`（shade 全或全无）、`grid.pointPartial`（半径/方位带全分+B1）、`grid.curvePointMarks`（全对 4；9/7/5 点 B3/B2/B1）、`drawing` 已有 cuboidNetRate/region/constraints。
  - transform：`answerSpec.transformEquivalents`（如 90° clockwise about (0.5,3.5)）；select/timeline/matching 结构化判分。
  - 跨问 FT：`answerSpec.followThrough:{from:'(a)',op:'sum',max:80}`；组件传 `previous`，`answer.post.ts` + `server/utils/followThrough.ts` + `local_grade.mjs` 已支持。
  - 输入：茎叶图等数字列表用 `plainText:[true]`（普通 input，空格/逗号分隔；MathLive 会把空格当运算）；Venn 等槽位数值空用普通 56px input（`slotUsesMath` 仅公式槽用 MathLive）。
  - 1 分 Show that / 求中位数等无法分步时合并为**单空**，禁止多空均分制造虚假部分分。
- 每型生成矩阵：标准、反例、空白、等价 oe、形式违例、过程分只写方法/只写答案、边界、FT、重复/乱序/单位；存 `tests.json` 与每例输入/预期/实得。自洽测试与独立验证分列；真实接口单独记录。
- 自由文本（free_response）正则要覆盖 MS 的 oe 表达并拒绝反义/矛盾/错运算（如 Q7(b) 54 条表达回归）；同时保留 `free_response` 人工标签。
- free_drawing：绘制模式按 MS 分档（如 pointPartial/curvePointMarks/网格约束）；偏移、缺点、漏标、越界、多笔、顺序、跨问底图、答案泄露分测。AI 判分题逐问真实评分并记模型版本/缓存/耗时（本库当前为 0）。

### 解析与答案展示：`explanation` vs `answerDisplay`（两列分审，不得互相顶替）

| 列 | 审什么 | 证据必含 |
|---|---|---|
| `explanation` | 解析**内容** | MS 步骤 ↔ `**Step N:**` 比对：逻辑通顺、无漏步/错运算、与 `officialAnswer` 数值形式一致、2–6 步 + 末行 `**Answer:**`；`explanation_standard_audit.py --papers` 告警逐条核实（缺解析、长度、控制字符、`$`/括号不平衡、自纠独白、`explanationEn` 残留）。只核**文本本身**，不核页面怎么显示。 |
| `answerDisplay` | 答案**展示** | ① Show answer / Show all answers 经 `/api/igclass/scheme` 取到的 `scheme.explanation` 与 JSON 逐字一致；② 揭示前页面无该解析文本（无泄漏）；③ 结果卡 Correct answer 与 `officialAnswer`/`options.example` 同源且可读（正则采样不出 `51/3`、丢负号这类错值；`formatIgclassAnswerText`、`formatIgclassUserAnswerText` 已覆盖 correct=回显用户输入、否则回退标准展示）；④ 无遮盖（不溢出卡片、不被按钮遮挡）、无 `___` 占位残留（题干空白应替换为输入控件或槽位，源码 `___`/`\text{___}` 不得渲染成字面下划线；KaTeX 下的 `.katex-underline` 属正常，不算残留）；⑤ KaTeX 正常渲染、无 `$`/`\frac` 原样泄漏。 |

- 判分：`explanation` 只按解析文本定 pass/fail；`answerDisplay` 只按页面/接口展示定 pass/fail。**任一侧 fail 不得用另一侧 pass 抵掉**；`na` 必须写理由（如无解析则 `explanation` na，但 `answerDisplay` 仍查 Correct answer 展示）。
- 命令：`paper_check_audit.mjs <pid>` 输出 `checks.explanation`（parts/leaked/schemeNonEmpty/matchesJson/rendered）作 `answerDisplay` 的接口侧证据；页面遮盖/残留以题卡截图或 DOM 实测为证。
- 两者均缺时按 v1.1 新版本 ledger 重测，旧 v1 的 15 列记录不迁移、不沿用。

## 5. 页面、触屏与真实接口

- 静态/渲染：`render_residual_check.mjs <pid> all`（检查 off-card、text-clipped、控件重叠、Submit 遮挡）、`paper_check_audit.mjs <pid>`。
- 浏览器作答：优先按组件/类型批跑 `paper_full_attempt.mjs`；本地拦截用 `QA_LOCAL_ITEMS=<items快照>`，只用于本地规则验证，不得报作真实接口通过。
- **真实接口必须用隔离账号实测**：
  1. 选零记录测试账号（如 test19 / user 20），或专用 QA 账号；开发态登录用 `/api/auth/captcha` 的 `devText` + `POST /api/auth/login {identifier,password,captchaId,captchaText}`；paper-check 页面需 admin 权限时可带会话直接 `POST /api/igclass/answer {itemId,answer,practice:true,previous}`。
  2. 测前 `QA_USER_ID=<隔离id> node qa_db_snapshot.mjs snapshot`；测后 `restore`、`clean`、`verify`。`clean` 必须显式 `QA_USER_ID`（无默认值，防止误删 admin）；清理该 user 的 `mistakes/progress/attempts/exp_log/user_stats/mastery/quiz_records` 全部提交记录并确认 0。只读管理员状态，不点审核按钮。
  3. 逐题记录 `status/correct/rate/recorded=false`，FT 另测（如前问 20+30→50，和 85 不生效，超限仍认标准 55）。
- 桌面 1440px、触屏模拟 390px、独立预览；窄屏不等于触控；触屏窗格裁切等环境问题与规则缺陷分开记录，保留差异。

## 6. 汇总、报告、写库与回写

```bash
python3 "$S/mk_type_report.py" 0580 --type fill          # 生成 reports/type-audit/0580-fill.md
node "$S/sync_audit_db.mjs" 0580 --type fill --subtype numeric --dry-run   # 先看影响范围
node "$S/sync_audit_db.mjs" 0580 --type fill --subtype numeric             # 写 igclass_item_audits
node "$S/sync_audit_db.mjs" 0580 --stats                                   # 查看表内分布
```

- 报告含各检查通过数、需修复/待审核/通过分母与缺口、逐题行与证据；同一结论再回写对应卷的 `tmp/qa-<SUBJ>/v8/<paper>/review.json`，按卷 `mk_review_report.py` 生成最终验收 md。
- **每次更新 checks 后（改证据、重测、修题后复审）必须同步审核状态表**（§7）：`mk_type_report.py` 校验通过后再跑 `sync_audit_db.mjs`；它同样 fail-closed（依赖代码或任一 `itemHash` 变化即拒绝写库）。`pairs.json` 的 visual flags 会一并写入 `flags` 列。
- 按卷验收结论同步：`node "$S/sync_audit_db.mjs" 0580 --paper 0580_w25_11`（读 `tmp/qa-<SUBJ>/v8/<pid>/review.json`，先跑过 `mk_review_report.py`；默认依赖文件缺失/变化只告警，`--strict-deps` 可拒绝）。
- 区分「有规则判分」「规则已实测」「整卷验收通过」「人工复核」；未运行、跳过、超时、过期、未查证不得放行。报告里单独列「已自动修复」名单（题号 + 改了什么 + 回归结果）与「留给人工」名单（题号 + 为什么修不了 + 要核什么），两者不得混为一栏。
- **审核中发现问题即自动修复**（2026-12-31 用户规则）：能定位到根因、能本地/接口验证的缺陷（判分规则、解析/答案展示、元数据、选项文本、图源等）一律当场修掉并回归，不得只写进报告或标 review/pending 交给人工。修题按转换 skill 流程走：改 JSON 前备份、DB sync 前后 dry-run（updates:0）、改动后重跑受影响类型/题并刷新 ledger 版本、重新同步审核状态表；禁止无备份批量改库。修后重测通过才写 pass，并在证据记「已修：改了什么 + 回归结果 + 文件路径」。
- **确实判定不了/无法安全修复的才留给人工**：如原卷 OCR 不清、MS 本身有歧义、多解法无法穷举、修复会破坏其它题或需改组件代码的大改；必须写明「为什么修不了」+「人工要核什么」+ 题号，落在报告对应列出，不给 pass，按 review 留在报告缺口里由人工核对。禁止用「无法自动修」当偷懒理由。
- 旧人工结论遇内容/规则变化提示复审；保存复现材料，不保存会话密钥。

## 7. 审核状态表 `igclass_item_audits`（每道题一行，16 列 checks）

建表：`modules/igclass/server/plugins/migrate.ts` 幂等 DDL；Drizzle 定义 `modules/igclass/server/database/schema.ts` 的 `itemAudits`。主键 `id`，`item_id` 唯一（`REFERENCES igclass_items(id) ON DELETE CASCADE`）。

| 列 | 含义 |
|---|---|
| `item_id` | 叶子题目 id（唯一，upsert 键） |
| `subject` / `paper_id` / `question_no` / `part_label` | 学科、卷号、大题号、小问标签（如 `0580` / `0580_w25_11` / `14` / `(c)`） |
| `audit_type` / `subtype` | 题型与子型（`fill` / `drawing` / `transform`…；`numeric` / `curve` / `rotation`…） |
| `verdict` | `pending`（待审核）/ `pass`（通过）/ `fail`（需修复），与 ledger rollup 同规则：任一 fail→fail；有 pending/review 或无 pass→pending；pass/na 且至少一 pass→pass |
| `checks` | jsonb：16 列证据 `{source:{status,evidence},…}`（v1.1 起含 `answerDisplay`；旧行无该键按 pending，须重审） |
| `flags` | jsonb：复核候选（`visual_pair_check` 的 flags 等） |
| `item_hash` | 写入时的题目哈希；与当前 worklist `itemHash` 不一致即结论过期，重审前不得引用 |
| `ledger` / `ledger_date` | 来源 ledger 路径与版本日期 |
| `audited_at` / `updated_at` | 最近有证据写入时间 / 最近同步时间 |

- 查看入口：题型页工具栏「审核报告」按钮（`PaperCheckAuditReportDialog.vue`，筛选/分页/展开 16 列证据，API `GET /api/igclass/admin/item-audits?subject=&type=`）；题卡 `#id` 左侧按钮弹单题报告（`?itemId=`，同时列出该题 issue 并可删除）。
- 只由 `sync_audit_db.mjs` 写入（脚本不得代点管理员审核按钮）；查询示例：
  `select paper_id, question_no, part_label, verdict, flags from igclass_item_audits where subject='0580' and verdict<>'pass' order by paper_id, question_no;`
- 修题/规则变更 → 先复审 → 生成新 ledger → `mk_type_report.py` 通过 → 再同步；旧行在新 ledger 同步前仍是旧结论，`item_hash` 可用于识别过期。

## 工具索引

| 脚本 | 用途 |
|---|---|
| `scripts/type_worklist.mjs` | 读 DB 按 type/子型/标签盘点叶子题，生成 worklist.json 与 by-type 列表 |
| `scripts/mk_type_report.py` | 初始化/校验类型 ledger，fail-closed 生成类型 Markdown 报告 |
| `scripts/prepare_sources.py` | 按类型 worklist 分组调用 `source_pdf_extract.py`（dry-run/limit 可选） |
| `scripts/visual_pair_check.mjs` | §3.1 视觉兜底：逐题截「渲染题卡 \| 原卷 QP/MS SVG 裁图」配对图，输出 figure/token 结构指标与复核 flags |
| `scripts/sync_audit_db.mjs` | §6/§7 把按题型 ledger（`--type`）或按卷 ledger（`--paper`）同步到 `igclass_item_audits`；`--dry-run`/`--stats`/`--strict-deps`；依赖或 itemHash 变化拒绝写库 |

共享工具在 `../igclass-conversion-audit/scripts/`（source_pdf_extract、local_grade、render_residual_check、paper_check_audit、paper_full_attempt、qa_db_snapshot、README）与 `../igclass-paper-conversion/scripts/`（validate_paper、sync_*）。
