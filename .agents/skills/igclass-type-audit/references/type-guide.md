# 分类型检查清单（igclass-type-audit v1）

按组取 `tmp/qa-<SUBJ>/type-audit/v1/by-type/<group>.md` 的题单逐题过。每组的 16 列检查项（source…human）含义同[逐卷审核](../../igclass-conversion-audit/SKILL.md)：`source/marks/metadata/structure/explanation/answerDisplay/desktop/touch/preview/api` 对所有题型共通（`explanation`=解析内容，`answerDisplay`=答案展示，口径见 SKILL §4），下面只列**判分相关列**（positive / negative / blank / variants / rubric）的题型要点。

## 共通前置（每型都做）

1. 原卷对照：`pdf-source/<pid>-qN.json` 的 `qp_text` / `ms_text` 逐行核对题干、数字、单位、公式排版、图对应关系；符号缺失/分式/指数/阶段表才回看原 PDF 局部并读 MS 文本层。
2. 分值：QP `[n]` = paper JSON `marks` = MS `**Marks:** n` = DB `payload.point` = 父行求和 `point`。
3. 元数据：`meta.assessment`（0580 D1–D5 + skills/signals，tier 与卷型一致）、`syllabusCodes`、`topic`、`reviewTags`。
4. 解析：2–6 步 `**Step N:** …` + 末行 `**Answer:** …`，与 `officialAnswer` 数值/形式一致，无漏步（如茎叶图漏列 11 这类）→ 写 `explanation`。
5. 答案展示：Show answer 经 `/api/igclass/scheme` 与 JSON 一致且揭示前无泄漏；结果卡 Correct answer 可读且与 `officialAnswer` 同源（无 `51/3`、丢负号类错值）；无遮盖、无 `___` 占位残留（`.katex-underline` 不算）、KaTeX 正常 → 写 `answerDisplay`。
6. `grading-audit` / `validate_paper.py` 本卷跑完；`render_residual_check.mjs` 无 off-card / text-clipped；`paper_check_audit.mjs` 通过。
7. 视觉兜底：对本组抽查（有 `no-pdf-source`/`figure-*`/`token-missing` 必看）跑 `visual_pair_check.mjs`，打开 `pairs/<pid>/q<Q><label>.png` 看左渲染题卡与右原卷 QP/MS SVG 裁图是否一致（图、刻度、公式、漏字）；配对图与 flags 写进证据，flags 是复核候选，不直接判 fail。

## fill（短答/填空）

子型按 `payload.options` 判定（`type_worklist.mjs` 的 `fillSubtype`）：

| 子型 | 判定 | 判分路径 | 该型重灾区 |
|---|---|---|---|
| `formula` | `formula[i]=true` | `isIgclassFormulaEquivalent` + `rubric.criteria[i].form` | 形式约束（simplified-fraction/mixed-number/expanded/standard-form）、等价式、方程等价、`%` 写法 |
| `numeric` | `numeric[i]=true` | `igclassNumericMatches` + `numericRules[i]` | 容差、单位、有效数字、`1.753e8`/`×10^8`（`plainNumber` 拒绝） |
| `formula+numeric` | 两者都有 | 逐空按各自 flag | 槽位错配、每空类型标反 |
| `regex` | 仅 `regex[i]=true` | `matchesPattern` | 答案覆盖不足 / 误收反义、错运算（如方向反了、单位错） |
| `keywords` | `keywords[i]=true` | `igclassKeywordRuleRate` | 关键词容错、否定词（`rubric.rejectNegated`） |
| `set` | `options.set=true` | 集合/无序比较 | 顺序、重复值（`rubric.unordered`） |
| `exact` | 所有 flag 为 false | 字符串全等 `value === key` | 空格/大小写/等价写法误伤；需要就升级为 formula/numeric/regex |
| `ai` | `aiRubric` / `kind:'ai'` | LLM 评分 | 本库 0580/0606 为 0；出现必须逐问真实验证并记模型/耗时 |

fill 必查规则：

- **过程分**：MS 的 B1/B2 必须建模；M1/M2 方法分不在本 skill 处理范围（不建模、不回归、不计缺陷）。多空题：`options.allowPartial:true` + `rubric.criteria:[{weight, methodPattern}]`（methodPattern 只认方法式，权重按 B 分）, 答案空给权重；单空 2+ 分：多空拆分或 `rubric.awards`。只写方法/只写答案/写错终答分档各测一例。
- **分档**：`rubric.awards`（numeric/expression 可带 `form`、`stemLeaf: full 3 / partial 1`）与 `rubric.unordered`。
- **FT（跨问）**：`answerSpec.followThrough:{from:'(a)',op:'sum',max:80}`；客户端 `IgclassComposite` 传 `previous`，`answer.post.ts` 用 `followThroughAnswer`。前问错、前问对、和超限三例。
- **MathLive 输入**：答案需要空格/逗号分隔（茎叶图、数字列表）→ `options.plainText:[true]`；数值槽位 → `slotUsesMath(i)` 走普通 input（56px），不要让 MathLive 吃掉空格。

## drawing（作图 / 图象 / 涂格）

子型 = `options.mode`：`curve` / `curves` / `line` / `lines` / `scatter_line` / `shape` / `region` / `shade` / `point` / `venn` / `numberline` / `dial` / `hotspot`。

- 原卷对照：题图、给定底图（`given`/`blocked`/`net`）、坐标轴刻度、网格范围 `bounds`、`NOT TO SCALE`、点/线/曲线读数是否与原卷一致；`figure.overlay` 与 `answer` 的点坐标必须能画回原卷。
- 判分能力（用前先确认该题 options 配了哪套）：
  - `exact`（shade 全对才给分）、`tolerance`、`count`、`pointTolerance`、`lineTolerance`、`band`（scatter line 上下界）、`fullSpan`/`minSpanRatio`/`strictSegments`。
  - `curvePointMarks:{points,thresholds,totalMarks,tolerance}`：先查覆盖率，再按正确点数 B1–B3 分档（MS 按 5/7/9 点给分）。
  - `pointPartial:{origin,fullRadius,fullBearing,partialRadius,partialBearing}`：几何作图全分/半分档（B1）。
  - `drawing.kind:'cuboid'` + `expectedRegions`（展开图/区域）。
- 回归矩阵：全对、缺一（分档点）、偏移出容差、多画/乱画、拖动顺序、跨问底图继承、`free_drawing` 标签题额外测「MS 是否只能整体判/需人工」。
- 触屏：310px 窗格裁切、拖拽用鼠标模拟要如实标注（`QA_TOUCH=1`），不能把「手指能拖」写进证据。

## transform（变换描述/作图）

- `answer.type`：`translation` / `reflection` / `rotation` / `enlargement` / `shear` / `stretch` / `description`。
- 各字段（type / 方向 / 角度 / 中心 / 向量 / 比例因子）逐一 1 分：`options` 字段缺一即是缺陷。
- 等价：`answerSpec.transformEquivalents`（如 rotation 反向等价 `90° clockwise about (0.5,3.5)`），回归测正例、等价、反向、中心错、角度错、顺序错。
- 标签不得是 `free_response`（`suggestReviewTags` 的 `structured` 分支）。

## select / multiple_choice / timeline / matching

- select：`answer` 选项 + `options.accept/groups`；回归按 [select 专项验收](select-review.md) 独立取证、逐空映射、全组合和空白矩阵、同类考点复核、三态展示与证据校验。
- multiple_choice：`answer` 索引数组，`options` 文本；测全对、漏选、多选、错选（多选多给/少给 0 分口径）。
- timeline：`answer` 排序索引 + 展示顺序；对照原始 QP/MS 测全排列、重复和空白。按 MS 验证相对顺序 B1，排除 M 类方法分。直接揭示和独立预览的两处答案须同序且保留单位、指数。0580 跑 conversion-audit 的 timeline_0580.mts。
- matching：配对映射；测全对、漏配、错配、一对多。
- 这些类型同样要求：题干/选项/图与原卷一致、解析分步、`marks` 一致、不得 `free_response`。

## proof 标签（Show that / Prove that）

- 属 fill/drawing 的规则分步题，但列为人工复核优先项；`human` 栏必须有依据。
- 2+ 分证明题按 MS 步给 `rubric.criteria[].methodPattern` 或 `rubric.awards`；**1 分证明题/求中位数等无法分步时合并为单空**，禁止多空均分。
- 回归：完整推导、跳步、只写结论、结论对但中间错、等价代数变形。

## free_response 标签（开放文本/解释）

- 只应出现在 fill 的 keywords/AI/开放短答；`transform/select/choice/multipleChoice/timeline/matching/computing/drawing` 不得带此标签（由 `questionReviewTags.ts` 的 `suggestReviewTags` 生成并同步 JSON+DB）。
- 判分：regex/keywords 必须覆盖 MS 的 oe 表达（同义动词、不同句式），同时拒绝反义/矛盾/错方向/错运算/负值/单位错。正例 ≥ 10、反例 ≥ 10（如 0580_w25_11 Q7(b) 54 条表达回归）。
- 保留 `free_response` 人工标签；若规则判分仍不能安全覆盖，标 `仅总分` 并在 `human` 写明理由，不能用 `review` 掩盖判分缺陷。

## free_drawing 标签（开放作图）

- 出现在 drawing 的 curve/curves/scatter_line 等无固定图形约束题。
- 先确认可判参数：`curvePointMarks` / `pointPartial` / `band` / `tolerance` / `count`；MS 分档必须逐一测到（全对、卡档、低于最低档、空白）。
- 若 MS 只给整体分（无分档），改 `仅总分` 并写明；不得伪造部分分。
- 触屏 310px、窗格滚动、重绘/撤销/清除（组件支持时）单独记录。

## 题型报告与回写

- 每组报告 `reports/type-audit/<SUBJ>-<group>.md`。
- 某题结论稳定后，把对应 check 结论回写 `tmp/qa-<SUBJ>/v8/<paper>/review.json` 的同题同列，再按卷 `mk_review_report.py <pid>` 生成最终逐卷验收 md；类型报告与逐卷报告结论必须一致。
- 每次 ledger/check 更新或修题复审后，同步审核状态表：`mk_type_report.py` 通过 → `node sync_audit_db.mjs <SUBJ> --type <group> [--subtype ...]`（或按卷 `--paper <pid>`）；`pairs.json` 的 flags 一并写入 `flags` 列，`item_hash` 用于识别过期结论。
- 修题后的顺序：备份 JSON → 改 JSON → DB sync（dry-run updates:0）→ 重跑受影响类型测试 → `type_worklist` 重生成 → 新版本 ledger 复审。
