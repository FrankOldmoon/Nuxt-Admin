---
name: igclass-paper-conversion
description: 将 Cambridge IGCSE 或 A Level 的 QP、MS 真题 PDF 转成 igclass 电子题，修复图表（含 PDF 矢量裁图/内联 SVG）、交互、自动判分、教师 Show Answer 或逐题复核已有题库时使用。
---

## 课程生产交接 v1

按[总控流程](../igclass-course-production/SKILL.md)、[当前验收标准](../igclass-course-production/references/standards.md)与[证据格式](../igclass-course-production/references/evidence.md)交接。旧批次数字、旧版页面结构和抽样经验仅供复现，冲突时采用当前标准。

接收已核对的 QP、MS、考纲版本与页码，优先按独立小问记录元数据、评分层级、能力和 D1–D5 理由。按精确规则、数学等价、结构化控件、图形约束、分步混合、LLM 的顺序评估。保留原任务的认知要求。每个 AI 题记录未能规则化的原因、拟用组件、真实评分输入。纯自评只能留在制作队列，不能通过最终验收。交出原卷证据和 source 清单，审核由独立视角按原卷复核。

# 真题转换与逐题验收

只读检查某学科当前转换现状、覆盖率、缺陷与可转候选时，先用 [转换情况检查](../igclass-conversion-audit/SKILL.md)（盘点脚本与检查手册），需要修改题库或判分再按本技能执行。

从项目根目录执行。先读对应科目的导入脚本和样本，检查 git 状态。保留已有人工校订，先跑差异清单，按 paper ID、number 和 label 定位，禁止按数据库流水号推算题号。

## 用户反馈问题必回写（硬规则，2026-12-28 起）

用户/审核每指出一个题库或转换问题（题号、卷号、截图、现象），必须在同一轮内闭环，不能只改这一题：

1. **定位复现**：按 paper ID + 题号 + label 在 JSON / overlay / DB / 页面 / 原卷 PDF 复现，确认是数据、脚本还是审核漏检。
2. **修根因**：修数据（JSON → DB 同步 → 回归）**并**修生成器/脚本（避免同类再犯），不只补单题。
3. **回写两个 skill（强制）**：把「问题模式 → 检查方法 → 判定 flag/通过线」同时写进
   - 本文件（通用写正文，学科经验进 `references/`）；
   - `igclass-conversion-audit`（SKILL.md 原则/步骤 + `scripts/` 新检查 + `references/user-reported-issues.md` 台账）。
   只修数据不回写 skill 视为未完成。
4. **回归证据**：修复前后对照、全库同类扫描计数（剩余量）、渲染/页面截图或命令输出。
5. **台账复访**：用户报过的问题永久保留在审计 skill 的 `references/user-reported-issues.md`，后续每轮审核默认复查。

## 解析（explanation）统一标准：0580 分步格式（硬规则，2026-12-31 起，所有学科）

**所有学科、所有真题小问的 `explanation` 一律按 0580 标准书写**：3 行起、每步一行的 `**Step n:**` + 末行 `**Answer:**`，不允许只写一段推导、只写公式或直接抄答案。新增题库第一版就要是这个格式；旧题库（含 0580/0606 之外的 0625、0620、0610、0455、0460、0478、0510、9709 等）逐科按此标准补齐。

```
**Step 1:** <说明规则/公式/定义，代入数值>
**Step 2:** <化简化算，给出下一步>
**Step 3:** <收尾或核对>
**Answer:** <最终答案，LaTeX，与 officialAnswer 一致>
```

- 样例（0580 标准，可直接照抄结构）：
  `**Step 1:** In a composite bar chart, the running section is the middle segment of each bar.\n**Step 2:** Its length is the top of the running section minus its bottom.\n**Step 3:** Comparing the four bars, the running section is longest in July.\n**Answer:** July`
- 格式硬约束（`igclass-conversion-audit/scripts/explanation_standard_audit.py` 逐条校验）：
  - 每步独占一行，`**Step 1:**` 起连续编号 2–6 步（0580 实际 2–4 步，0606 平均 3–4 步），步间无空行、无项目符号、无其它标题；
  - 每步写「规则/公式 → 代入 → 化简/结果」，一个数字一条链，学生能照着复算；
  - 末行 `**Answer:**` 只放最终答案，LaTeX 写法、单位、取整、形式与 `officialAnswer` 一致（**官方答案是权威**，不得矛盾；算出来不一致就重查漏解/符号/端点，只呈现通向官方答案的干净过程）；
  - 数学一律行内 `$...$`，禁止 `\(...\)`、`\[...\]`；货币写 `\$700`，未转义 `$` 必须成对；裸 TeX 不得落到 `$` 之外；
  - 不提评分代码（M1/A1/B1/D1），不逐字抄 MS，不写自纠/独白（wait / actually / note: / instead / hmm / ... / 省略号 / "checking the ..."）；
  - 英文书写、不译中文；绘图题（`answerSpec.drawing` / 需要作图）步骤写清画什么（形状、截距、顶点、渐近线、标注及精确数值）；看不到图时用官方答案里的数值描述读图/作图步骤；
  - 单条约 30–1100 字符（0580 中位 275，0606 中位约 280），超 900 字符记 warning。
- 生成/改写：`python3 .agents/skills/igclass-paper-conversion/scripts/fill_explanations_steps.py --papers <前缀> [--write]`（通用所有学科，前缀如 `0606`/`0625`/`9709`；缓存 `tmp/steps-explanations/<pid>_q<n>.json`，`--force` 忽略缓存，`--overwrite` 连已合规小问一起重写）。脚本内置与审计相同的校验（含 `officialAnswer` 数值对账、`\u005c` 误转义、控制字符），校验不过自动重试并在 `--report` 里列出 errors/warnings，warning 必须逐条人工过目。
- 审计（任何学科改动后必跑）：`python3 .agents/skills/igclass-conversion-audit/scripts/explanation_standard_audit.py --papers 0606 --report reports/0606-explanations-standard.json`；`errors=0` 才算过关，`warnings` 逐条看（省略号、mark code、Answer 行与官方数值不一致等）。
- 渲染核对：所有改过的试卷 JSON 过一遍 `markdown-it + @mdit/plugin-katex`（见 audit skill 的 `verify-explanation-render.mjs`/`scripts/rkatex`），必须 0 个 `katex-error`、0 个 accent 警告、0 处裸 TeX。
- 落库：JSON 写完执行 `node --env-file=.env .agents/skills/igclass-paper-conversion/scripts/sync_explanations_db.mjs <前缀> --apply`（只改叶子行 `payload.explanation`，并刷新 `igclass_seed_state` 防止下次启动按 mtime 重种覆盖 DB 里其它人工修订）；改前先备份旧解析（`tmp/qa-<学科>/backup-explanations-<日期>.json`）。composite 父行的 `**label** officialAnswer` 汇总保持不变。
- 已知数据坑：官方答案本身可能有 OCR 错（0606_s26_12 Q10(b) MS 实为 `512`，旧 `officialAnswer` 写成 `k = 171`，已按 MS 第 16 页订正）；句子型官方答案（"They do not collide (t = 10/32 ...)"）不做数值对账，避免误报。

## 图文混排与题干内容（2026-12-30，硬规则；取代旧 figure / stemFigure 写法）

**题干（content）是唯一的图文载体**：普通题 `part.text`（入库 → `title`），复合题共享题干 `question.stem`（入库 → `payload.stem`）。原卷所有文字和**展示用印刷图**都直接写进 content 的 Markdown，不再拆成 `figure` / `figureSpec` / `stemFigure` / `stemFigureSpec` / `figureFrom` 字段，也不再用 `figureFirst` / `stemFigureFirst` 调展示图位置。

- **图就地写在文字顺序里**：
  - 原卷矢量裁图：单行 `<svg ...>...</svg>` 直接放到 text/stem 的对应段落（原卷图在文字前就写在段首，图在两段之间就夹在中间，图在末尾就放最后）。
  - 外链图：`<img src="/igclass-assets/papers/<pid>/<file>.svg" alt="diagram" style="max-width:100%;height:auto">` 或 `![alt](url)`。
  - **内联（同一行）**：`![alt](url)` / `<img>` / `<svg>` 与文字写在同一行即内联，例如 `The point ![P](/igclass-assets/p.svg) lies on the circle.` 或 `图中 <svg ...>...</svg> 表示…`；多行 `<svg>` 只要首行 `<svg` 前或末行 `</svg>` 后有同段文字，也会折进段落内联。
  - **块级（单独一行）**：单独占一行的 `![alt](url)` 或 `<svg>...</svg>` 自动块级居中显示。
  - 内联小图标要控制大小：用原生 `<img src="..." style="height:1.2em;vertical-align:middle">`（Markdown 图片语法没有尺寸参数）。
- **复合题**：`(a)` 之前的共享文字+图都写进 `question.stem`（图写在原卷对应段落位置）；小问专属图写进该小问的 `part.text`；多小问共用同一图只在 `question.stem`（或首次出现的小问 `part.text`）写一次，不在各小问重复，不再使用 `figureFrom`。
- **只有交互答题画布保留独立图字段**（不是展示图）：
  - `answerSpec.drawing`（grid / venn / hotspot / dial / numberline）的 `part.figure` / `part.figureSpec` 保留（图=交互画布/底图；`options.figureFirst` 已废弃删除）；
  - `fill` 带 `slots` 的 `part.figure`（输入框按百分比压在图上）保留；
  - `short_answer` 带 `maths` 的答题底图 `part.figure` 保留。
  展示图不要写 `figure` / `figureSpec: null` / `stemFigure` / `stemFigureSpec` / `figureFrom`。
- **答案图**仍用 `answerFigure` / `answerFigureSpec`（MS 完成图与原题干图分离，不在 content 迁移范围内）。
- **历史数据已迁移（2026-12-30）**：`modules/igclass/scripts/migrate-figures-to-content.ts` 把 1941 卷的展示图折进 `part.text` / `question.stem`（合并 12649 处，保留 463 个交互画布 part），`modules/igclass/scripts/sync-figures-content-db.ts` 同步 DB。改旧卷前先跑这两个脚本的 `--check`（必须 0 变更）；新题直接按本规则写 content。
- **`validate_paper.py` 已加 content 图检查（2026-12-30 晚）**：逐个检查 `part.text` / `question.stem` 里的 content `<svg>`：必须有 `viewBox`、不得手绘（含 `<text>` / `aria-label=` / `font-size=`）、≤200KB、不得内联 base64 `<image>`；`<img src="/igclass-assets/...">` / `![alt](url)` 的本地资源文件必须存在。全库 0580 新命中 88 条（73 手绘 + 15 超 200KB）——多为历史手绘自绘图（`viewBox="0 0 …"`）被折进 content，以及个别迁移副产品：`migrate-figures-to-content.ts` 的 `figureHtmlOf()` 对 `figureSpec` 优先级高于 `figure`（源小问同时有 figure 与 figureSpec 时，`figureFrom` 引用者会折入 `renderFigureSvg(figureSpec)` 的**手绘自绘图**而不是源小问的 PDF 裁图，例 0580_m22_22 Q8(b) → `<svg viewBox="0 0 486 474">` 含 `<text>`）。
- **`figure_provenance_audit.py` 已扫 content 图（2026-12-30 晚）**：content `<svg>` 计入 `svg-hand-authored` / `svg-broken-stroke-attr` / `svg-raster-inline`（0580：73 手绘）；content 图不做 `figure-*-cut` / `contains-part-text` 边界检查（一小问多图、无 overlay 裁图矩形，误报会暴增）；`parse_vb()` 拒绝 `(0,0)` 起点的 viewBox（自绘坐标无法与 OCR 坐标对照）。
- **编辑弹窗**只有 content 一个 Markdown 字段做图文混排（没有 Diagram / Diagram position 输入框）；其它结构化字段用可视化表单或（折叠的）Payload JSON 面板。

## 图形保真（原卷印刷图必须 PDF 矢量裁图，2026-12-28 用户反馈教训）

- **原卷印刷的图一律从 PDF 矢量层裁 SVG**（`render_pages.py`/`crop_figure.py` 或 0580 的整页 `get_svg_image(text_as_path=True)` → `svgcrop.extract`），展示图按 2026-12-30 新规直接写进题干 content 的对应段落（`part.text` / `question.stem`）；答案图仍写 `answerFigure`/`answerFigureSpec`。**禁止手绘/重画 SVG**（典型指纹：`<text>`、`aria-label=`、`font-size=`、`stroke="#..."` 等——原卷裁图是字形轮廓，不会有这些）。
- **结构化 `figureSpec` 只能作为学生作答的交互区**（grid 涂色/描点、canvas 等）或确实没有印刷图时的兜底；不能拿 numberline/tree/grid 等 `figureSpec` 把原卷印刷图重画顶替（用户报：0580_s26_12 Q20 数轴、Q22 树图、s26_21 Q14 累计频率图、s26_12 Q8 三角形被手绘）。若原卷既有印刷图又有答题网格，**两个都保留**：原卷印刷图裁图写进 content，`figureSpec` 作为答题区留在 `part.figureSpec`（`fill` slots / `drawing`）或 `answerSpec.drawing`（例：0580_s26_12 Q21(a) 上方 4 个灰白方块序列图 + grid 答题 `figureSpec`；原卷图写在 `question.stem` 或 `part.text` 对应位置）。
- 2025–2026 早期 vision 路线转出的手绘 SVG / 替代型 figureSpec 必须逐题改回原卷裁图（已修样例：0580_s26_12 Q4/Q8/Q20/Q21(a)/Q22、0580_s26_11 Q11、0580_s26_21 Q14/Q21）。
- **`svgcrop.factor_repeats()` 属性 bug（已修）**：`attrs_key` 正则原为 `([a-zA-Z:]+)`，匹配不了带连字符的 `stroke-width/stroke-linecap/stroke-linejoin/stroke-miterlimit/stroke-dasharray`，把去重后的 `<path>` 属性写成非法 `width/linecap/…`。后果：线宽回到默认 1、`stroke-dasharray` 失效、**零长度圆头点（`d="M0 0V0"` + `stroke-linecap="round"`）整条消失**（0580_s26_21 Q21(a) 的 EC 点线即此因）。两处副本均已改为 `([a-zA-Z:-]+)`：`.agents/skills/igclass-paper-conversion/scripts/svgcrop.py` 与 `modules/igclass/scripts/cspapers/svgcrop.py`。历史裁图直接用同一映射在 `<path>` 标签内把 `width|linecap|linejoin|miterlimit|dasharray` 改回 `stroke-*` 即可无损修复（2026-12-28 已批量修 105 卷 775 图 25,843 处）；新裁图由修复后的脚本保证，**不要**再出现 `width=`/`linecap=` 裸属性。
- **裁图后必须渲染对照**：把 SVG 用 headless Chrome（或页面）渲染成 PNG 与原卷页并排看——虚线、点线、圆点、箭头、坐标轴、标签、子图（如序列图）一个都不能少；零长度圆头路径、斜线点线、虚线是最高风险。只检查 `validate_paper.py` 通过不够（它不比对图形）。

## 每轮改造都要回写技能

- 开始时读对应学科的复核记录。地理 0460 见[地理真题](references/geography-0460.md)。英语第二语言 0510 见[英语真题](references/english-0510.md)。经济学 0455 见[经济学真题](references/economics-0455.md)。附加数学 0606 见[附加数学真题](references/additional-maths-0606.md)。生物 0610 见 [生物真题](references/biology-0610.md)，化学 0620 见 [化学真题](references/chemistry-0620.md)。
- 每次修改真题、生成器、控件或评分规则后，在本轮结束前更新本技能。通用经验写入正文，学科经验合并到对应 references 文件，新增文件要从正文链接。记录可复现的卷号和小问、QP/MS 页码、误判原因、处理方法、至少一个边界反例、回归命令与未覆盖范围。已有条目随证据修订，避免堆叠重复日志。批次数字、完整题面和截图放 reports，技能中不保存凭据或学生资料。
- 复查生成器和附图脚本是否覆盖校订。在临时目录重建，按卷号、题号和 label 比较已核对字段，再跑修正脚本确认零变更。按原卷核对、组件通过、真实接口、模型实测分别计数。结尾检查技能链接和命令仍可用。

同一卷号跨考纲可能改变科目内容和时长。先按年份和卷别识别，再核对总分、题型和计时。结构化短答按行生成示例，评分说明只在解析区展示。SVG 定义按 ID 稳定排序，避免重建时出现无意义差异。

## 建立证据

1. 在 modules/igclass/papers 下配对同一课程、年份、场次、卷别的 QP 和 MS。区分只有 MS 的变体、撤题和漏题。对照封面总分、各小问分值、续页、附页和共用材料。
2. 用 PyMuPDF 渲染原页。乱码、上下标、分式、角度、μ、Ω、负号、表格行列和图中标签须看图确认。记录逐小问证据表，列出 ID、小问、QP 页、MS 页、原指令、控件、评分点、教师示例、网页截图和未决问题。没看过原图的行保持待复核。
3. 先看命令动词再选控件。逐个检查 draw、complete、shade、measure、show、explain。禁止把画线换成条数、夹角、性质填空。计量题核查屏幕缩放与标尺。需要过程分时记录依赖与可接受方法，证据不足保留人工复核。

需要从 PDF 提取图形时走矢量裁切，不要截整页位图：`render_pages.py` → `crop_figure.py --list` 定位 → `crop_figure.py` 裁成单行 SVG → 展示图按原卷顺序写进 `part.text` / `question.stem`（内联/块级规则见上节「图文混排与题干内容」），答案图写 `answerFigure`。完整流程、五个必踩坑、文本层/MS 核对与网格改用 `figureSpec` 的规则见 [PDF 矢量图与试卷 JSON](references/pdf-to-web.md)。临时整页 SVG 注入后立即删除，不提交进仓库。

## 录入和判分

- 题库在 modules/igclass/server/data/papers，入口 server/utils/paperImport.ts。完整复原题干、共享材料和分题依赖，单独练习时仍要看到所需图。展示图直接写进 content（`part.text` / `question.stem`），不再用 `figureFrom`（仅旧数据兼容）；只有交互画布（`drawing` / `fill` slots / `short_answer` maths）保留 `part.figure` / `figureSpec`。题干图、作答层、答案图分别核查，保留 SVG 的 viewBox 和宽高比。
- 列表保留空行，检查实际 li 和圆点。表格后留空行，数学竖线用 TeX 的 \vert。___ 按阅读顺序放到目标单元格或正文，避免放进 KaTeX。图上填空使用 slots。检查原题预印单位，不在教师示例里重复。
- 在原图画轴用 figureSpec.overlay 和 grid.lines，坐标为 SVG 横坐标和取负的纵坐标。检查方向、允许位置、跨度、穿过指定点、重复线、逆序和公差。展开图用 grid.net 校验折叠。开放作图必须提供一个完整可画的示例，接受等价结果。
- 共用判分在 types/content.ts 和 types/grading.ts。数值须检查完整输入、单位大小写、量纲和 MS 精度。验证端点、负号、等价单位、错单位、数量级和多余文本。正则须锚定，含义复杂时提供 answerSpec.example。示例和评分依据经 server/utils/hideAnswers.ts 隐藏，教师揭示后才合并。
- 图形优先从 PDF 矢量层提取为单行 inline SVG，写进 `part.text` / `question.stem` 的对应位置（原卷印刷的序列图、树状图、数轴、累计频率图、几何图都走这条，图文位置即原卷顺序，不再写 `figure`/`stemFigure`/`figureFirst`）。只有**学生作答交互区**才用结构化 `figureSpec`（`drawing` / `fill` slots / `short_answer` maths 的答题底图）；`figureSpec` 与 `part.figure` 在交互区并存时 `figureSpec` 优先。细节见 [PDF 矢量图与试卷 JSON](references/pdf-to-web.md) 与下文「0580 表格、画板和步骤评分」。
- 无 MS、提取乱码、实验自测值、证明与自由作图先标待复核。不得把非空、模型响应或从正则反推的例子算作独立正确性证据。保留脚本修正以便再次导入。

### 题型与 answerSpec 统一格式（2026-12-30，硬规则）

**图形作答统一成 `answerSpec.drawing`**：`grid` / `venn` / `numberline` / `hotspot` / `dial` 五类不再各写一个顶层 key，统一写成

```json
"answerSpec": { "drawing": { "mode": "grid", "grid": { "mode": "shade", "expected": [[1,2]], "count": 3 } } }
"answerSpec": { "drawing": { "mode": "venn", "venn": { "expected": ["a","ab","out"] } } }
"answerSpec": { "drawing": { "mode": "numberline", "numberline": { "min": -5, "max": 5, "step": 1, "from": -4, "to": 2, "left": "closed", "right": "open" } } }
"answerSpec": { "drawing": { "mode": "dial", "dial": { "cx": 160, "cy": 160, "r": 120, "expected": [306] } } }
"answerSpec": { "drawing": { "mode": "hotspot", "hotspot": { "regions": [...], "expected": ["c0r0"], "mode": "shade" } } }
```

- 写法：`answerSpec.drawing = { mode, <mode>: {...} }`，`<mode>` 的内容与旧 `answerSpec.<mode>` 原样相同（grid 的全部字段也原样放在 `drawing.grid` 里，包括它自己的 `mode`：shape/curve/point/line/lines/shade/region/curves/scatter_line）。**不要**再新写 `answerSpec.grid` / `venn` / `numberline` / `hotspot` / `dial` 顶层 key；`paperImport.ts` 仍兼容旧写法，但新改/新建一律用 `drawing`。
- 迁移工具：`node scripts/migrate-drawing-answerspec.mjs --check`（只读预检）/ `--write`（幂等写回），已把全库 439 个 part（grid 393 + venn 20 + dial 11 + hotspot 8 + numberline 7）从旧 key 迁到 `drawing`。写完 `--check` 必须是 0。
- **DB `type` 与前端 type 都是 snake_case，且与 i18n key `igclass.question.<type>` 完全一致**：`short_answer`（旧 `short-answer` 已改）、`single_choice`、`multiple_choice`、`true_false`、`fill`、`select`、`grid` 已并入 `drawing`（DB 里不再有 `grid`、`venn`、`dial`、`hotspot`、`numberline` 类型：图五类全部 `type='drawing'`）、`drawing`、`transform`（显示名「选择填空题 / Transform」，通用结构化选填）、`matching`、`timeline`、`computing`、`composite`、`classify`。前端标签英文由 type 派生（Select / Grid / Drawing / Transform / Timeline / Fill…），中文直译（选择 / 作图题 / 图形题 / 选择填空题 / 排序题 / 填空题…）。i18n key 不再有驼峰别名，前端没有 type→key 映射表。
- **`drawing` 在 DB 里的 payload**：`type='drawing'`，`options` 区分模式——四类图形用 `options.mode`（`'venn'|'hotspot'|'numberline'|'dial'`）；grid 用 **`options.kind === 'grid'`** 且 `options.mode` 仍是 grid 交互模式（shape/curve/…），不是 `options.mode:'grid'`。hotspot 自己的子模式在 `options.hotspot`（shade/line/cross），不要占 `options.mode`。`paperImport.ts` 从 `answerSpec.drawing` 生成上述 payload；`migrate.ts` 的 `migrateQuestionTypeNames()` 会把已入库的旧 type 行（`short-answer`、`venn/hotspot/numberline/dial`、`grid`）幂等改成新 type + `options.kind='grid'`。
- 判分/完整性：`computeIgclassRate('drawing', answer, userAnswer, options)`、`isIgclassAnswerComplete('drawing', answer, options)` 内部按 `options.kind==='grid'` → grid 规则、否则按 `options.mode` → venn/hotspot/numberline/dial 规则。组件 `IgclassDrawingAnswer.vue` 按同一规则分发（grid→`IgclassGridAnswer`，其余→原 4 个组件）。
- 脚本读取：读 JSON 的 grid 规格要用 `part.answerSpec.grid ?? (part.answerSpec.drawing?.mode === 'grid' ? part.answerSpec.drawing.grid : undefined)`；`paper_check_audit.mjs` / `paper_full_attempt.mjs` / `render_residual_check.mjs` / `grading-audit/regression.ts` / `validate_paper.py` / `audit_subject.py` / `figure_order_audit.py` / `mk_review_report.py` 均已按 `drawing` 兼容。

### 共享题干、输入控件与标准形式（2026-12-28 实测教训）

- **母题干必须上提为 `question.stem`**：多小问共享同一句指令/背景（如 "Write these numbers in standard form." 或 "Factorise completely."）时，写在 `question.stem`，各小问 `text` 只留自己的数字/式子。不要把它塞进第一个小问 (a) 而让 (b) 丢失；也不要在每个小问里重复同一句。判据：若 (a) 的首段是指令句且 (b)/(c) 裸（只有数字+`___`），或两个小问首段完全相同时，必须上提。`validate_paper.py` 的 `stem-not-hoisted` 会报。
- **`stem` 只覆盖真正共享的句子**：如果 (a)(b) 是不同任务（如 (a) "Find the value…"、(b) "Solve…"），不得把 (a) 的指令当 stem 拿走。`0580_w24_11 Q13` 是反例。
- **`kind='regex'` 不能用于需要指数/上标/科学计数法的填空**：`blanks` 正则里出现 `26^`、`10^{...}`、`10⁵`、`10⁻²` 等指数时，必须改用 `kind='formula'`，`blanks` 写成 LaTeX 期望值（如 `6.32 \times 10^{3}`），否则前端只渲染普通文本框，学生根本打不出指数。`validate_paper.py` 的 `regex blanks expect 10^n` 会报。
- **标准形式题要约束书写形式**：`kind='formula'` 且题目要求 standard form 时，在 `answerSpec.rubric.criteria[i].form` 设 `'standard-form'`；公式判等会拒绝等价但不合规的写法（如 `6320`、`63.2×10^2`），只接受 `a×10^n (1≤|a|<10)`。非标准形式（如 "as a power of 10" 答 `10^{-4}`）不要设这个 form。
- **`kind='formula'` 的 `blanks` 必须是数学表达式而不是正则**：不能以 `^` 开头、`$` 结尾（`validate_paper.py` 的 `formula blank looks like a regex` 会报）。

### 父题干归属硬原则、数学控件与统一字体（2026-12-29 用户反馈）

- **PDF 中所有 `(a)` 之前的图文都属于父题干（硬原则，#329424/#329432/#329433/#329448；2026-12-30 按图文混排改写）**：原卷上位于第一个小问标号 `(a)` 上方的全部印刷**文字**和印刷**图**（几何图、统计图、序列图、饼图、网格题底图）都整块写进 `question.stem` 的 Markdown 内容，图按原卷位置直接写在 stem 文字中间（内联/块级规则见上文「图文混排与题干内容」），**不得**留在 `part(a).text` 或 `part(a).figure`（即使 `(a)` 自己还有后续指令或答题空）。小问 `part.text` 只保留 `(a)` 标号之后的文字与它自己的专属图。**不再写 `question.stemFigure` / `stemFigureFirst` / `part.figure` / `figureFrom`**——旧数据已由 `migrate-figures-to-content.ts` 折进 content；以下各条中提到的 `stemFigure` / `figureFrom` / `stemFigureFirst` 迁移记录仅作历史核对依据。
  - 例外（少而明确）：如果那块表格/图本身就是 `(a)` 的作答区（含 `___` 的 Markdown 表格，如 0580_s26_21 Q11；或 `answerSpec` 的 grid/venn/numberline 交互空表），不要拆进 stem。
  - 落地写法：`part(a*)` 指 `label.startswith('(a)')`（含 `(a)(i)` 等）；当 `question.stem` 已存在且 `question.stemFigure` 为空时，把 `part(a*).figure` 移到 `question.stemFigure`；若所有小问的 figure 内容哈希相同 → 删除全部 `part.figure`；若只有 `(a)` 独有 → 仅删 `(a)` 的 `figure`（例：0580_s26_13 Q8 饼图、s26_12 Q21/Q22、s26_22 Q2/Q22、s26_33 Q11 仅移 `(a)(i)` 164KB 柱状图、`(b)(i)` 独立散点外链图保留）。之后必须 `sync_db_figs.ts --apply <pid>` 同步 `stemFigure` 到 DB。2026 共 13 套卷 29 题（m26_22 Q16-18、m26_32 Q10、m26_42 Q11/Q19、s26_12 Q21/Q22、s26_13 Q8/Q9、s26_21 Q14/Q21/Q25、s26_22 Q2/Q22、s26_23 Q7/Q13/Q18、s26_32 Q17、s26_33 Q9/Q11/Q20/Q25、s26_42 Q16/Q18、s26_43 Q6/Q7/Q8/Q13），已全部迁完。其余年份（22–25）静态复扫仍有 68 处候选（`stem` 非空、`stemFigure` 空、part(a*) 带 figure；`tmp/qa-0580/triage_part_fig2.py` 用 OCR 行坐标定性：约 28 处图在 (a) 行之上、7 处是 Venn/茎叶图/网格等 (a) 答题模板应留、其余待逐题看原页），迁移前必须先排除交互答题模板（Venn/slots、grid、茎叶图空表），逐卷看图后再改。
  - **前端组件契约（#329432 根因）**：`IgclassGridAnswer.vue` 的 `mode='shade'/'curve'/'line'/'region'` 且 `options.net`/`drawing` 都为空时也必须渲染 `payload.figure`（印刷图）；旧实现只在 `shape`（details）/`net`/`drawing` 显示，导致 stemFigure/part.figure 在这些模式下被整块隐藏。
- **数学答案一律 MathLive（`kind:['formula']`，#329459）**：凡答案本身含指数/上标/科学计数法/质因数连乘（如 `2^2 × 3 × 7`、`5.71 × 10^{-4}`、`10^{-4}`、`8.94 × 10^8`），一律 `answerSpec.kind=['formula']`，`blanks` 写 LaTeX（`2^{2} \times 3 \times 7`、`5.71 \times 10^{-4}`），`example` 用题目/答案原写法（`2^2 × 3 × 7`）供教师示例展示；仅纯数字普通填空才允许 `regex`/`numeric`（1 分纯数字小问保持 numeric，如 0580_s26_13 Q19(b) `5`）。**标准形式题**加 `rubric:{criteria:[{form:'standard-form'}]}`（拒 `6320`/`63.2×10^2`）；**质因数题**保留 `rubric.awards[].match={type:'primeFactors', value:N, form:'product'|'list'}`，不能换成普通数值判等。范例：0580_s26_13 Q19(a)/(c)、0580_s26_33 Q24(a)/(b)、0580_s26_23 Q9(b)、0580_s26_31 Q21(a)（2026，6 处）；全库复扫仅剩 2 处同类：0580_s25_23 Q8(a)（42 质因数，regex→formula + rubric primeFactors 42 product/list）、0580_w24_41 Q1(a)(i)（70 质因数，exact→formula），已一并改完并 `sync_formula_db.ts --apply`；`grading-audit` 两卷各 0 issues。全库「标准形式/质因数答案非 formula」已清零（复扫 0）。改完必须 `sync_formula_db.ts --apply`（脚本对子行码找不到时回退父码）同步到 DB 再跑 `grading-audit`。
- **全题型题干字体统一（#329459 后续，2026-12-29）**：父题干（`IgclassQuestion` stem、`IgclassComposite` stem）与所有子题（composite 子题 title、`IgclassFill` 根/slotStem、`IgclassSelect` 两分支）统一挂 `.igclass-question-text`（定义在 `IgclassRichText.vue` 的 `<style>`：`font-size:0.875rem; line-height:1.625; font-weight:500`），不得再混用 `text-base/text-sm/font-medium/leading-relaxed` 等局部标题样式。新增题型组件时继承该类。注意修改 `<style>` 后 dev server 必须仍能编译（曾因重复选择器导致 Tailwind `Missing closing }` 500）。

### 位图页裁图、切边重裁防错页、stem 反向规则（2026-12-29 #329468 实测教训）

- **纯位图页（PDF 页无文本层、整页是一张图片）的图**：只能用 `page.get_pixmap(clip=rect, dpi>=200)` 嵌 PNG data-URI 进 `<svg viewBox="x y w h"><image href="data:image/png;base64,..."/></svg>`，`viewBox` 就是 PDF 点坐标裁切框。裁切框必须按原页**墨迹实测**（200dpi 灰度图阈值 <235，只在本题图文带内取 bbox，再四边留 ~2.5pt）得出：上/下不能切进相邻题干行或小问指令行，左/右不能切掉轴名、图例、刻度、key。范例：0580_s26_21 Q5（`For four months…` 复合条形图）旧框 `96 90 374 270` 上边切进 "The composite bar chart…"、左边切掉 "number of hours" 的 n、下边把 "(a) Complete the statement…" 整行包进图里；重裁为 `91 104 340 224`（墨迹 x 93.7..428.5, y 106.8..325.0）后干净。**位图裁图一律外链、不内联 base64（2026-12-29 用户反馈）**：位图兜底 SVG 写成 `modules/igclass/public/papers/<pid>/q{q}_0_fig.svg`，figure 字段写 `<img src="/igclass-assets/papers/<pid>/q{q}_0_fig.svg" alt="diagram" style="max-width:100%;height:auto" />`（与同卷 q14/q17 外链图写法一致）；「>200KB 才外链」只适用于矢量内联 SVG，含 `data:image` 位图无论大小都外链（0580_s26_21 Q5 曾因 99.6KB<200KB 被内联，100KB base64 撑大 JSON/DB payload → 已改外链，备份 backup-papers-userfix7）。外链后仍须浏览器截图确认页面渲染完整（外链 svg 自身仍带 `<image x/y>` 对齐 viewBox）。裁完必须渲染 SVG 对照原页图。 **关键坑（2026-12-29 二次返工）**：`<svg viewBox="x y w h">` 原点非 0 时，内嵌 `<image>` 必须写 `x="x" y="y"`（等于 viewBox 的 min-x/min-y）；缺省 `<image>` 放在用户坐标 (0,0)，浏览器只在 viewBox 窗口里露出图像错位的一角、其余白底——s26_21 Q5 重裁 PNG 本身完整，但漏了 `x="91" y="104"`，页面仍残缺（只显示中间偏左下块：缺 y 轴名/数字、缺 swimming/cycling 图例）。验收必须截**浏览器页面里该题渲染出来的图**，不能只 `render_svg.mjs` 单独渲染 SVG 文件或只看 PNG（那样都是完整的，放进带偏移的 viewBox 才暴露）。
- **切边重裁脚本必须自验证（防错页）**：任何自动重裁（如 `fix_cut_edges.py` 批次）写回前必须验证「新 SVG 的 `<path d>` 集合覆盖旧图 ≥80%」（同一张图扩框才会保留旧路径），并且不能信任候选报告里的 page 字段——2026-12-29 07:44 的 31 处 C 类切边重裁因页错位把 0580_w25_42 Q11 的 1.93MB 三次函数网格外链图换成了另一题的变换网格、把 0580_m24_12 Q4 的 6×6 网格换成了带 B 形状的坐标网格（同类 12 处路径覆盖率 <0.8）；当天已全部回滚（JSON 从备份恢复图字段、外链文件从 `tmp/qa-0580/backup-public-cutfix` 恢复，DB `sync_db_figs.ts --apply` 复跑 0）。自动重裁宁可跳过，失败项留给人工。
- **stem 反向规则（(a) 专属指令不能留在 stem）**：`Complete the statement / sentence / table …` 这类只在 (a) 出现、指向 (a) 空位的指令必须写在 `part(a).text`，不能放 `question.stem`（范例 0580_s26_21 Q5、0580_s26_43 Q8）；stem 里也不能残留以 `(a)`/`(b)` 开头的段落（反例 0580_w24_43 Q8 的 `(a) Guillaume draws a pie chart…`）。`validate_paper.py` 新增 `stem-trailing-instruction` 与 `label-in-stem` 两条规则并全库归零。

### 表格/短上下文句在 (a) 之前的上提（2026-12-29 #329516/#329522）

- **表格在 (a) 之前**：原卷先印「The table shows…」+ 表格、再印 `(a) Complete the table.` 时（PDF 里 `(a)` 标号行在表格**下方**），表格必须上提要 `question.stem`（接在 stem 说明句后，`\n\n` 分隔），`part(a).text` 只留 "Complete the table."；空位仍由 `part(a).answerSpec.blanks` 定义，stem 表格单元格里保留 `___` 占位（页面表格显示占位线、(a) 渲染对应数量的输入框，与库内既有 m25_22 Q8、s25_33 Q20 写法一致）。范例（2026-12-29 全库扫修）：0580_s26_23 Q2、s26_42 Q8、s26_43 Q11、s23_43 Q10、s25_41 Q14、w25_42 Q11、w23_41 Q6。**反例必须区分**：若 PDF 中 `(a)` 标号在前、表格在其下方（或表格前有 (a) 自己的场景段，如 0580_s26_21 Q11、w25_11 Q16），表格留在 part(a)，不要上提。`validate_paper.py` 新增 `table-before-part-a`。
- **短上下文句在 (a) 之前**：part(a) 首段是 `The line $L$ is shown on the grid.`、`The graph of $y=\mathrm{f}(x)$ is drawn on the grid.`、`A shape is drawn on a $1$ cm${}^2$ grid.`、`The values are shown in the box.` 这类指向印刷图/表/框的上下文句时，即使 part(a) 全文 <120 字符，也必须上提 `question.stem`；若该图/表被多小问共享，同时把 `part(a*).figure` 迁到 `question.stemFigure`，并删掉各 part 开头重复的同一句（否则 stem 与子题重复显示）。范例：s26_23 Q8（"The line $L$ is shown on the grid." + (a)(b)）、s25_21 Q6/Q11、m25_12 Q10、s24_22 Q18、w24_21 Q22、w25_31 Q6。反例：`The $n$th term of a sequence is given by …`（s26_22 Q14）是 (a) 自身条件，不是共享上下文。`validate_paper.py` 的 `context-not-hoisted` 新增短上下文分支（对象词需含 grid/graph/diagram/chart/figure/box/table/line/shape 等）。

### Show that / Prove that 关键步骤分步填空；图轴刻度与轴名完整（2026-12-29，展示层新规取代旧 ai 规则）

- **`Show that` / `Prove that` 证明题统一改造为“关键步骤分步填空”（2026-12-29 晚用户新规，取代旧 U-032 的 ai 规则）**：把推导关键步骤列成几个要填的空，`answerSpec.kind` 用多个 `formula`（MathLive 空，按需；数值步骤可为 MathLive 数值输入），`blanks` 写期望表达式/数值，`allowPartial: true`，`rubric.criteria` 配 `weight` / `requires` / `decimalBand`（数值容差）/ `degrees` 等；题干保留原卷 `Show that ...` 并在其后按步骤补 `___` 提示行（**一步一行、单独成段**，不同空不得同行；页面逐行确认）（例：0580_m26_42 Q9(a) `Volume = ___ cm³`、`Capacity = ___ litres`；Q11(a) `V-20= ___`、`V= ___ m/s`；Q20(b) `sin ADC = ___`、`ADC = ___°`、`CAD = ___°`），`example` 填示例值。**不得**再用 `{"kind":["ai"],"maths":{}}` 的自由 Working 框或单个 regex 空吞全过程；中间步骤值须保留数学意义（不要无意义脚手架空），正反例必须通过 `grading-audit` 与 `full_attempt`。全库旧卷仍待按新规则迁移。
- **原卷图在文字前的 `fill`**：2026-12-30 起直接把图写在 `part.text` 最前面（`<svg…>…</svg>\n\n题干…___`），页面顺序即“图 → 题干 → 填空”，不再设 `answerSpec.figureFirst`（`figureFirst` 仅保留给旧数据/交互画布 `drawing`）；`Symbols` 工具条仍紧跟最后填空，不能被图隔开。
- **图轴刻度数字与轴名必须完整（位图/矢量同理）**：裁切框用墨迹 bbox 时，底部要留够 x 轴刻度数字与轴名行（如 0580_s26_22 Q1 散点图旧框 `101.2 101.1 415.2 246.2` 把 4.0–7.0 刻度切半并漏掉轴名 "fuel consumption (litres/100km)"，重裁 `98 104 415 271`）。验收：把 SVG 渲染 PNG 与原页并排看四边——刻度数字整行、轴名全文、箭头尖端、图例/标签都在；注意 OCR 常漏识别小号轴刻度数字，不能只靠 OCR 比对。

### 2026 卷逐套补裁图（2026-12-28，按「一套一套」推进）

2025/2026 早期 vision 路线转出的卷没有任何 PDF 裁图（全部是 figureSpec/手绘），需逐套补齐。做法（已对 15 套 2026 卷执行完毕，可作为 2025 卷的模板）：

1. 逐卷：`python3 .agents/skills/igclass-conversion-audit/scripts/figure_provenance_audit.py` 列出候选 → 用 overlay `anchor.y` 区间 + PyMuPDF `page.get_drawings()` 聚类定位每张小问的图形簇（OCR 行文本判上下归属）→ 用 `svgcrop.extract` 裁图。
2. 归属：题干共享图（位于首个 `(a)` 之前/整题通用）挂 `question.stemFigure`；小问专属图挂 `part.figure` 并 `needsDiagram=true`；依赖同一图的后续小问补 `figureFrom`（s26_33 Q11 (b)(iii)、(b)(iv)；s26_43 Q6 (b)(c)(d)）。
3. 裁图后把**仅作展示**的 `figureSpec`（answerSpec 里没有 grid/venn/numberline/dial 的）删除，避免手绘/结构化图与原图重复；交互答题区（grid/venn/numberline/dial）保留并与裁图并存。
4. 图片型整页（如 s26_21 p5）：高 DPI `get_pixmap(clip=rect)` 嵌 PNG data-URI 进 SVG，外链到 `public/papers/<pid>/`。
5. 外链阈值：内联 >200KB 改 `<img src="/igclass-assets/papers/<pid>/q{q}_0_fig.svg">`；15 套共 32 处（14 内联 + 18 外链）。
6. 落盘后：`validate_paper.py` 逐卷、`figure_provenance_audit.py` 复扫（剩余只允许是交互控件与已核对的误报）、DB 同步 `figure/stemFigure/figureSpec` 字段、`source_pdf_extract.py` 直接抽原卷 QP/MS PDF 图文 + `render_residual_check.mjs` 兜底 `flags=[]`。

### 2025 卷逐套补裁图（2026-12-28 全部完成，25 套改动）

范围 28 套（March m25_12/22/32/42；June s25_11/12/13/21/22/23/31/32/33/41/42/43；November w25_11/12/13/21/22/23/31/32/33/41/42/43）。除 s25_32（无 flag）与 w25_43（仅误报）外 25 套全部把重绘/缺失图换成原卷 PDF 裁图：新增 39 个外链 SVG（`modules/igclass/public/papers/<pid>/<qn>_<idx>_fig.svg`，>200KB 才外链，网格图常 0.3–1.9MB，最大 w25_42 Q11 1.93MB）+ 内联裁图若干，JSON 备份在 `tmp/qa-0580/backup-papers-2025figs/`。`paper_render_check.mjs` 28/28 PASS `flags=[]`；audit 复扫 2025 残留 15 条全部为误报（见下）。

流程工具（仓库根）：
- `python3 .agents/skills/igclass-conversion-audit/scripts/figure_provenance_audit.py --subject 0580 --out /tmp/0580-fig-audit.json`
- `python3 .agents/skills/igclass-paper-conversion/scripts/fig_locate_helper.py <pid> --render`：列 flag + 每页 drawings 聚类 bbox + OCR 上下文，并把页面渲染到 `/tmp/<pid>/pages_png` 与 `pages_svg`（临时目录，用完删）。
- 逐图用 `svgcrop.extract` 裁到 `/tmp/<pid>/crops/` → `node .agents/skills/igclass-paper-conversion/scripts/render_svg.mjs in.svg out.png 520` 渲染目测 → 写 JSON（indent=1、无尾换行）→ `validate_paper.py` → DB 同步（在 `modules/igclass` 下 `ORIGINAL_DIR=../../tmp/qa-0580/backup-papers-2025figs ../../node_modules/.bin/tsx ../../.agents/skills/igclass-paper-conversion/scripts/sync_db_figs.ts --apply <pid>`）→ `dual_view_check.mjs <pid> <全部题号>` 取 QP+MS 源图列 + `render_residual_check.mjs <pid> all` 渲染残余项兜底（旧 `paper_render_check.mjs` 已删）。

判定规则（2025 实测补充）：
- **figureSpec 保留/置 null**：`answerSpec` 含 `grid`/`venn`/`numberline` 或带 `slots` 的交互区保留（与裁图并存，`figure`/`stemFigure` 同时设）；`tree` 有 `slots` 保留（m25_12 Q23a）、无 `slots` 删（s25_11 Q19a）；`numberline` 题 `answerSpec.numberline` 保留（s25_31 Q9a、w25_22 Q7a）；纯展示的 grid/tree/numberline 置 `null`（字段保留写 `null`，不要删键）。
- **`figureSpec.type='html'` 要验内容**：`html` 里若含 `<text>`/`font-size`/手写坐标是重绘（w25_32 Q10a 柱状图），必须换原卷裁图；若是多个 PDF 裁图 svg 的组合（w25_11 Q12a cuboid+grid）可留。
- **两图题**：题干立体图 + 答题网格（m25_12 Q15、w25_12 Q13）→ `question.stemFigure`=立体图裁图，`part.figure`=网格裁图，`figureSpec`(grid) 保留，`part.needsDiagram=true`。
- **同 part 两张印刷图被题干文字隔开**（s25_23 Q6a 表格 + 茎叶图）→ 拆裁两张后合成**一个** `<svg>`（外层 viewBox + 两个 `<g transform="translate(...)">` 平移），不能 `<div>` 包两个 svg：`validate_paper.py` 要求 figure 以 `<svg`/`<img`/`![` 开头，否则 `figure not svg/img`。
- **裁切框**：聚类 bbox 常缺外侧标签——y 轴数字/轴标题（"Frequency density" 常在更左）、x 数字在底部、顶部 `y` 字母、Venn 左上 `ξ`、number line 下方数字、`NOT TO SCALE`/`Key:`。对照 OCR 行坐标或看 `/tmp/<pid>/pages_png` 扩框（一般 4–14pt），每张都渲染看四边。number line 这种单线图不会被 25×18 聚类捕获，直接用 `page.get_drawings()` 在文本行下方区域取 bbox。
- **DB 同步**：只 patch payload 的 `figure/figureSpec/stemFigure/stemFigureSpec`；DB 可能在 import 时 hoist 过 `stemFigureSpec`（如 s25_21 Q12），与备份 bank 不一致会打 `WARN drift ... overriding`，以新 JSON 为准覆盖即可（脚本不中止）。同步后 dry-run 应 `updates: 0`。
- **误报（不裁，保留原状）**：stem-and-leaf 已用 markdown 表/LaTeX 重排完整（m25_22 Q16、m25_32 Q10、w25_11 Q14、w25_12 Q11、w25_13 Q8、w25_42 Q6、w25_43 Q2）；纯代数文本提到 "graph of $y=…$"/"turning point" 无印刷图（m25_22 Q21、s25_23 Q21、w25_21 Q23、w25_22 Q22、w25_23 Q25）；表格已 markdown 化（w25_43 Q23b）；w25_11 Q12a 的 html 裁图组合。
- **预存 validate 问题（修前就有，不算新增）**：`unknown code E1.2`（m25_22 Q19a、s25_43 Q17a、w25_23 Q18b）、`question numbers` 缺 20/27（w25_33 撤题）。

## 用户反馈逐题核对（2026-12-28 第二次教训，硬规则）

- **逐句对照原卷，禁止看图编句**：题干/小问文字必须与原卷印刷文字逐句一致，不改词、不加句、不漏句。图上标注的数字不是题干句子（0580_s26_11 Q11 原卷只有图上的 5 cm/4 cm/2 cm 与 "On the 1 cm² grid, complete a net of this cuboid."，被写成了 "A cuboid measures 5 cm by 4 cm by 2 cm. ... complete the net" —— 原卷没有这句，也没有 "the"）。OCR/vision 转写只用于定位，最终文字要打开原页图核对。
- **共享题干只能上提真正共享的句子**：属于某个小问的引入句（如 0580_s26_11 Q4 "Points A and B lie on a circle, centre O, as shown in the diagram." 只属于 (a)）必须留在该小问 text；`paperImport` 的 `sharedStem()` 自动上提后会改子题 title 并在父题 payload 写 `stem`，改 JSON 后必须同步数据库（只更新图形字段的同步脚本不会清掉旧 `stem`，旧 DB 会继续在页面顶上显示上提句）。
- **裁图边界必须包含图形所有文字**：裁切框不能只取 drawings 簇的 bbox 加 1–2pt——坐标轴数字（0..10）、轴名 $x$/$y$、刻度、图号、NOT TO SCALE、key 往往在簇边界之外（0580_s26_11 Q20 旧裁图把 $y$ 字母和 x 轴数字切掉了）。规则：把原页该区域所有 text span 并进裁切框（上下左右各留 ≥2pt）；裁完用 headless Chrome 渲染 SVG 看成图四边。
- **每个空独立解题核验答案与控件**：对每个 blanks 单独求解/反例（例：$y=x^2+x-3$ 对称轴是 $x=-\dfrac12$，`0.5` 必须拒绝、`-0.5` 必须接受；regex 要同时兼容 Unicode 负号 `−`）。纯数值/公式答案优先 `kind='formula'`（MathLive，等价分数/小数/带符号都接受），regex 只给文本/短词。引用上一小问作图的 (c)/(d) 不要挂空白 `figureSpec` 网格（原卷没有独立图，学生看 (b) 画的图）。
- **markscheme 里的数学一律 KaTeX**：`**Answer:**`/`**Partial Marks:**`/`**Guidance:**` 中的分数、幂、下标、负号、不等号、乘除号等都要写 `$...$`（如 `$-\dfrac{3}{10}$`、`$(y_2-y_1)\div(x_2-x_1)$`、`$m \neq 0$`、`$1.5/-5$`），禁止纯文本 `−0.3x + c`、`−3/10`、`y₂ − y₁`、`≠`。改完跑 `markscheme_math_audit.mjs`；`markscheme-plain-math` 逐条改写。

### markscheme 纯文本数学批量 KaTeX 化（2026-12-28 晚，0580 全库完成）

- 工具（本 skill `scripts/`）：
  - `markscheme_katex.py`：抽取 `markscheme_math_audit` 标 `plain-math` 的 markscheme → 调项目 LLM 网关（`.env` 的 `LLM_API_KEY/LLM_BASE_URL/LLM_MODEL`）逐条改写为 `$...$` KaTeX → 严格校验（粗体标题/评分码/关键词/词序/数字多重集/行结构/括号配平/无残留 plain-math）→ 缓存 `tmp/0580-ms-katex/<sha1>.json`；支持 `--workers`、`--only`、`--revalidate`。
  - `markscheme_katex_apply.py --apply`：按 sha1 读改写回 `0580_*.json`（mtime 守卫防并发覆盖，备份 `tmp/qa-0580/backup-papers-ms-katex/`，保持 `indent=1` 与尾换行）。
  - `markscheme_katex_render_check.mjs`：markdown-it + @mdit/plugin-katex 同前端配置逐条渲染（katex-error / raw-latex / odd-dollar / plain-math / no-rendered-math）。
  - DB 同步：`tmp/qa-0580/sync_db_ms.ts`（在 `modules/igclass` 下用 tsx 跑）按 `bank()` 重算父题 `payload.markscheme`、composite 父题内嵌 `payload.options.questions[].payload.markscheme` 与子行 `payload.markscheme`；先备份 DB `db-backup-ms-katex.json`。
- 规则：只插入 `$...$` 并把纯文本符号换成 LaTeX（−→`-`、×→`\times`、÷→`\div`、⩾→`\geqslant`、√→`\sqrt{}`、∛→`\sqrt[3]{}`、π/θ/°→`^\circ`、²/³/⁶²⁵→`^{}`、a/b→`\dfrac{a}{b}`、带分数 `2 1/8`→`2\frac{1}{8}`、坐标/向量（两行竖直向量合并成 `\begin{pmatrix}…\end{pmatrix}` 单行））；**不得改动词、评分码（M1/A1/B1/SC1/FT）、关键词（oe/cao/soi/dep/AG/implied）或数字，不得改行结构**；货币写 `\$`；`their`、`cm`、`sin` 等公式内单词用 `\text{}`/`\sin`；纯正数/范围/纯文字保持原样。
- 教训：`$` 转义是正则地雷——审计脚本旧 strip 用正则 `\$(?:\\.|[^$\\])*?\$` 会把 `\$2.23` 的 `$` 与后一个开 `$` 配成一对，导致 6 行含 `\$` 的 markscheme 被误报 `plain-math / raw-latex`。JS/Python 都已改为逐字符扫描器 `stripMath`（遇 `\$` 跳过）。
- 0580 结果：3,436 行（3,362 条唯一文本、127 套）改写；DB `markscheme_math_audit` 6,771 行 / 4,472 条含公式 / **0 issues**；渲染体检 3,362/3,362 0 issues。4 条人工复核：`0580_m25_32 Q10(a)`（跨行平均公式，手工保留 14 行把孤立 `(` 挪入数学）、`0580_s25_41 Q21(a)`（OCR `42(5m)`/`43(2n)` 还原为 `4^{2(5m)}`/`4^{3(2n)}`）、`0580_w22_22 Q18`（OCR `419.i9̇` 还原 `419.\dot{1}\dot{9}`）、`0580_s24_41 Q9(d)`（源 OCR 乱码 `3×²`/`3²²`，照模型输出保留并备案）。报告 `reports/0580-markscheme-katex-rewrite-20261228.md`。


- **禁止“读图写句”/改写原卷措辞（2026-12-28 全库重扫新增，硬规则）**：不得根据图形内容新增描述句（如 "The diagram shows a Venn diagram with universal set ℰ and two intersecting circles labelled A and B…"、"The tally shows 9 groups of 5 tally marks…"）、不得添加原卷没有的脚手架提示句（"Use the sine rule."、"Write the calculation for half this angle:"、"The elements shown are: …"）；题干/小问文本必须能从原卷印刷文字逐句对上（OCR 行 + 可读卷 PDF 文本层双源）。原卷只有图+指令时只抄指令。扫描工具见审计 skill：对照 `tmp/qa-0580/ocr/<pid>.json` 与 PDF 文本层做词覆盖率/3-gram 检查（`tmp/qa-0580/rescan_v5.py`，待收编）。
- **共享数据块/多段说明也必须进 question.stem（2026-12-29 用户反馈 #329420 新增）**：多小问共用的一段场景/数据/表格/key/总指令（如 "The stem-and-leaf diagram shows…" + 表格 + key + "Complete these statements."，或 "The scatter diagram…"/"The cumulative frequency diagram…"/"For four months, Hannah records…"）如果只写在 part (a) 里、后续 (b)(c) 是裸从句，必须整块移到 `question.stem`（part (a) 只留自己的任务句）；`paperImport.sharedStem()` 只在各 part 有公共前缀时才会自动上提，这种只写在 (a) 的共享块不会自动上提。改写后 `validate_paper.py` 的 `context-not-hoisted` 必须清零并同步 DB（`payload.stem`/子题 title）。
- **共享题干 stem 规范（2026-12-28 全库重扫）**：`question.stem` 必须是多个小问真正共享的印刷文字；JSON 中 `stem` 存在时 `parts[].text` 不得再重复同一句；改完必须对比 DB（`bank()` vs `igclass_items` 的 payload.stem / column.title）为 0 漂移（例外仅 10 道旧格式卷留档）。

## 标签、难度、分数与 markscheme 公式（2026-12-28 用户反馈）

- **tags（由 `paperImport.ts` 生成，写入 `igclass_items.tags`）**：只保留 `[paper.id, ...syllabusCodes/knowledgeCodes, topic]`。paper id 已含年份/场次/卷别（`0580_s26_13` = 2026 June Paper 13），**不要再加 `2026`、`June`、`Paper 13` 这类冗余标签**（`Paper 13` 还会把 /13 误读成 Paper 13）。`tags[0]` 必须始终是 paper id（`tags->>0` 被多条 SQL 当 paper_id 用）；`mathsPartTags` 的 `tags.slice(0, 1)` 已同步。改生成器后要批量清理 DB 旧 tags（保留 `tags[0]`，去掉等于 meta.year / meta.session / `Paper ${meta.paper}` / 场次词的标签；scripts 见审计 skill `metadata_audit.mjs`）。
- **composite 标签显示**：父题与子题都必须显示标签——`IgclassQuestion.vue` 的 `showTags` 不能对 composite 返回 false；`IgclassComposite.vue` 子题用 `subTags()`（paper id + 该子题 syllabusCodes + 父题 topic）渲染。
- **难度记录**：0580 小问难度 D1–D5 由 `server/utils/mathsProfile.ts`（v2）依据题干命令动词、分值、M 分数量、前问依赖、多主题等规则算出，并写入 DB `payload.meta.assessment = {version, tier, difficulty, skills, signals}`；`signals` 就是判定依据，不能手写乱标或留空。整题 `difficulty` = 子题最大值。检查用审计 skill 的 `metadata_audit.mjs`。
- **分数**：小问 marks 以 QP 打印分为准并与 MS 表格合计双路核对；DB 子行 point 之和必须等于父行 point；不得手写。
- **markscheme 公式渲染**：`markscheme` 的 `**Marks:**` / `**Partial Marks:**` / `**Guidance:**` 段里可以含 `$...$` KaTeX 公式；金额必须写 `\$`（裸 `$` 会被当做公式定界符，奇数个会让正文变公式）。提交前用 `markscheme_math_audit.mjs`（markdown-it + @mdit/plugin-katex，配置同 `useIgclassMarkdown.ts`）渲染确认 0 个 `.katex-error`、0 处 `$` 外裸 LaTeX、每行 `$` 偶数；页面展示走 `IgclassRichText`，不要直接插纯文本。

### 0580_m26_42 审核问题回写（2026-12-29，后续每卷必查）

本轮逐题审核（`0580_m26_42`）发现并修复/提炼的通用规则：

- **图文位置与原卷 PDF 一致**：现在靠 content 里的 Markdown 顺序保证——图在文字/填空前就把图写在 `part.text` 开头（如 Q2/Q13，不再用 `answerSpec.figureFirst`）；共享图在 `(a)`/stem 上方就把图写进 `question.stem` 对应位置（Q11/Q19/Q20，不再用 `question.stemFigure`/`stemFigureFirst`）；short-answer “首段提示句 → 图 → 其余题干 → 作答区”就把图插在 `part.text` 首段之后（Q10）。旧卷已迁移，新写题按 content 顺序直接写。
- **Show that / Prove that 统一改关键步骤分步填空**（取代旧 U-032 的 ai 规则）：多个 `formula`（MathLive）空 + `allowPartial: true` + `rubric.criteria`（`weight`/`requires`/`decimalBand`/`degrees` 等），题干保留 `Show that ...` 后按步骤补 `___` 提示行（**一步一行、单独成段**，不要把两个空放在同一行；页面需目视/量 DOM 确认逐行填写），`example` 给示例；范例 Q9(a) 2 空、Q11(a) 2 空、Q20(b) 3 空。不要再用 `{"kind":["ai"],"maths":{}}` 自由 Working 框或单个 regex 空吞全部过程。
- **印刷图必须原卷 PDF 矢量裁图，禁止 `figureSpec` 重画**：Q13(a) 原为手写 grid+shapes `figureSpec` 且缺区域 R 的灰/白对比，改为 QP p9 矢量裁图并删除 `figureSpec`。`figure_provenance_audit.py` 对题干没有 diagram/graph 等关键词的填空可能漏报，必须人工检查“填空 + `figureSpec` 且 `answerSpec` 无 grid/venn/numberline 等交互区”是否其实是原卷印刷图。
- **逐词原卷保真，不得添加原卷没有的词**：Q2 原卷 `ABC is a right-angled triangle.` 被写成 `Triangle $ABC$ is a right-angled triangle.`（多出 `Triangle`）；审核要逐词 diff 原卷 OCR/PDF 文本（不只是抽句/语义），修完同步 JSON→DB。
- **多空独立答案必须任意顺序匹配**：Q13(a) 三个不等式应允许学生把任意不等式填在任意空，`answerSpec.rubric.unordered: [[0,1,2]]` + 每个空 regex；必须实测所有排列与等价写法（如 `y>=(-1/2)x+2`、`y>=2-(1/2)x`），错误答案/缺空判错。
- **Show that 分步填空一步一行**：每个关键步骤单独成段/一行，一个空一行，不把两个空放同一行（Q11(a) `V-20=___` 与 `V=___` 必须分行；Q9(a)、Q20(b) 同理），页面需目视核对逐行呈现。
- **stem 归属**：只属于 `(a)` 的句子不得上提 `question.stem`（Q5 出发时间/孟买时差、Q11 加速度、Q15 domain 句）；`(a)` 标号上方的图文必须上提 `question.stem` / `question.stemFigure`（Q20）。
- **过程分采集**：含 “You must show all your working.” 或 MS 含方法分（B1/M1 等）的题不能只留终答空（Q10(a) 5 分含 B1/B1/M1 过程分 → `ai` + `maths` 分步过程+终答，或按 Show that 规则分步填空；页面必须有过程输入）。
- **2026-12-31 过程分/FT/形式约束落地规则**：① 2–3 分单答案题的 M1/B1 用 Working 空实现：`kind:['formula',...]` + `allowPartial:true` + `rubric.criteria[i]={weight, methodPattern}`（公式等价，答案空单设）；只写答案或只写方法各得对应 1 分。② 等级/点数分档用 `rubric.awards`：`numeric`/`expression`（可带 `form`）/`stemLeaf`（茎叶图 full/partial）、作图 `pointPartial`（半径/方位带）、`curvePointMarks`（5/7/9 点 B1–B3FT）；跨问 FT 用 `followThrough:{from,op:'sum',max}`（组件传 previous，`answer.post.ts`+`followThroughAnswer`+`local_grade` 已支持）。③ 形式约束：`form:'simplified-fraction'`（拒 14/36/未化简表达式）、`form:'mixed-number'`（16/3 按 B2 给 2 分、小数 0）、`numeric` 的 `plainNumber` 拒科学记数（ordinary number）。④ 数字列表/茎叶图叶空用 `plainText:[true]` 渲染普通 input（MathLive 无法输入空格分隔）；Venn 等槽位数值空用普通 56px input（`slotUsesMath` 仅公式槽用 MathLive）。⑤ 1 分 `Show that`/求中位数类若无法分步，合并为单空，禁止多空均分制造虚假部分分。实在无法规则化的才仅判总分并在题注写明。
- **markscheme 逐字对照原 MS**：Q22(a) Answer 行曾 OCR/转写成 `6^{a-2}`（原卷 MS 为 `6^{n-2}`）；除 KaTeX 渲染检查外，还要核对符号、变量/字母、答案行本身。
- **判分等价写法**：正则要覆盖 MS 允许的 `oe` 写法（Q5(a) 补 `5:38 pm`、`17h 38 mins` 等，拒 `18 38`）；负号兼容 Unicode `−`（Q7(a)）；分数/小数/根式等价优先用 `formula`（Q17(a) `-3/4` 与 `-0.75` 判对）；Q13(a) 三个不等式空必须用 `rubric.unordered: [[0,1,2]]` 做无序匹配（学生任意位置写任意不等式都判对），并用 API 实测全部排列/等价写法；不要再按空顺序写死正则。
- **误报**：Q18(b) 的 `figure-missing` 为误报（`A histogram is drawn ... height ... is 14 cm` 是文字给定的假定直方图，原卷无印刷图），不要硬补图。
- **报告只写当前状态**：修复后同步更新 `modules/igclass/server/data/papers/<paperId>.md`，删除已解决项、通过详情和修复记录/“已修”字样；页面 `/paper-check` 标题栏「审核报告 / Audit report」按钮读取该 md。

## 验收

在仓库根执行以下命令。数学网页脚本仅覆盖已入库 0580，其他科目先检查类型适配。

```sh
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/regression.ts
IG_AUDIT_SCREENSHOTS=1 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0580_s26_11
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts
```

`0580` 还可用 `python3 .agents/skills/igclass-paper-conversion/scripts/validate_paper.py modules/igclass/server/data/papers/<id>.json` 做结构、空位、图形和编码体检，必须 `total problems 0`；PDF 矢量裁图的脚本与本技能 `scripts/` 下的 `render_pages.py`、`crop_figure.py`、`svgcrop.py` 配套使用。

逐小问对照 /tmp 下截图、QP 与 MS。以 0580_s26_11 第 4、9 题核对圆点，第 11 题核对长方体和展开图，第 12 题核对表外 key，第 18 题核对表内输入和曲线。用 0580_s22_42 第 5(a) 题核对两条对称轴。

在真实页面另验学生首次加载无答案、答错与重试、老师 Show Answer 后回填与绘图、关闭后无残留、刷新和移动端。隔离组件测试无法证实登录、权限、数据库同步或原卷一致性。报告分列原卷复核、组件验证、线上验证、待人工题与缺失卷，附复现命令。

## 物理与逐页对照

转换或复核 0625 时先读[物理卷转换与复核](references/physics-0625.md)。其中列出原图作答、屏幕标尺、实验绘图、误差延续、部分分和两种评分接口的检查方法。

0625 生成后先执行 `python3 modules/igclass/scripts/igcse0625/refine.py --audit reports/0625-review.csv`。核对差异后用 `--write` 更新。再次运行应无变更。用 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0625` 复跑。检查独立题数、重复 label、跨页串题、图中空格和撤题。0625_s25_52 原有总分 40 但缺第 3、4 大题，分值相同仍须逐题比对。

- 不把分数、序号、correct、owtte、给分条件或整段 MS 作为学生答案。分别处理单独的单位分、方法分和容差。转换 qC、Pg、OCR 错字等都要有本题的原图依据。
- 连线题在同一坐标系保留两个栏和全部干扰项，核对两端的可点击区域。参考 0625_w25_33 第 10(a) 题。表格按整行给分时，例见同卷第 9(a) 题。相对定位必须把无关图片移出作答层。
- 调用本技能的 scripts/compare.py 生成单文件对照页。先用带截图的命令生成指定试卷，再从项目根目录运行 `python3 .agents/skills/igclass-paper-conversion/scripts/compare.py 0580_s26_11 reports/0580_s26_11-pages.json`。页码从 1 开始。其他试卷自行填写从题号到原卷页、评分表页数组及复核意见的映射。含答案文件仅在本地用于复核。

## 化学 0620 与自动评分

转换或复核 0620 时先读[化学真题](references/chemistry-0620.md)。2026 年整卷试点和八份实验卷的题号、证据页码、正反例与未覆盖项记录在其中。

- 先区分判分对象。元素符号、分子式、离子电荷、氧化态、状态符号与配平系数可以逐格或整式验证。解释、方案设计、实验现象、误差延续和分档过程分保留 `ai`，不因押了正则就把本地零分算作 AI 已验收。
- 化学符号区分大小写，英文名称可忽略大小写。每个表达式分别锚定，允许的上下标或电荷写法逐题看 MS。短答不能只从正则反推示例。用 `answerSpec.example` 给完整教师答案，并验证学生载荷、教师回填及揭晓前的隐藏。
- 一整式多分时，按独立评分点拆开。先确认物种、再检查配平，多组平衡系数按最小项比例接受。额外产物、重复物种、错状态或只凭固定系数吐分都要有反例。
- 数值输入核完整字符串和量纲。允许区间与数值容差分开，端点是否可取得逐题核对。图上画箭头要同时验标签、起点高度、终点高度与方向，反方向和任意短线不得得分。
- 对照原卷后再拆共享材料。后续附页不能粘在末题，已由前面小问共用的方程或表格也不要在每个小问重复。若使用裁出的图，核对最终资源 URL。`/igclass-assets/` 是 Nuxt 静态资源前缀，`<img src>` 与 SVG `<image href>` 都要实际加载验证。
- 将生成器、裁图脚本与修正脚本一起回归。临时重建要比较全部已校订字段，不能只比较最后写入的定稿。若先清理全卷尾标记再处理末题，清理应放在早返回之前，否则再次导入会恢复旧差异。

## 从给定列表选择

优先还原学生要做的动作。遇到 “From this list, write down the number that is …”“choose from the following” 等，先核对原卷的列表和 MS。即使纸面只有横线，只要答案必须从有限的已给候选中选出，单选就用 select 或 choice。多个并列小问各放一个下拉框。要求选出若干项则用 multipleChoice，核对数量与是否允许重复。

- 保留全体候选、顺序、干扰项、负号、分数和单位。值相同但位置有意义时用位置索引。按 MS 收录所有可接受答案，学生端不能预选正确项。
- 列表只是计算材料、要写出列表外的新值、必须展示推导或作图时，保留相应输入或画布，不能靠缩小选项降低难度。
- 回归例为 0580_m25_32 第 4 题。五个下拉都包含 30 至 39，依次接受 39、35、37、32、38。检查每个控件的正例、错误候选、空值和 Show Answer。用卷号和小问定位，数据库编号仅作线索。

## 计算机 0478 和 9618

在 modules/igclass 下用 `../../node_modules/.bin/tsx scripts/cspapers/interactive.ts` 和 `python3 scripts/cspapers/structured.py` 预览变更。核对后分别追加 `--write`，再跑 `python3 scripts/cspapers/validate_cs.py`。从项目根目录执行 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0478`，再换为 9618。

- 真值表按原始行序保留全部输入，输出和需评分的中间列单独设框。按 MS 分组或分档给分。独立枚举输入核对输出。0478_s23_23 第 8(b) 题的 101 输出为 0。9618_w22_13 第 5(b) 题需在 P Q R 后另加 Y，禁止覆盖 R。
- 画电路时提供可编辑的门与连线，给图写表达式时保留 QP 电路。禁止化简时检查拓扑。反馈电路不可套无环求值器。流程图按图形、分支、循环和终止路径测试。教师端应能重建图，不能只显示文字。
- 伪代码只使用受限解释器。测试边界、重复、负数、哨兵、空输入和循环上限。学生载荷只给操作配置。示例、测试和评分配置随答案隐藏。功能测试不证明算法等价，过程分、开放方案与不支持的语言特性保留复核。

课程独立题也要验收。旧库会把一条横线写成六个下划线，不能按每三个字符切出一个框。每个连续下划线段只对应一个位置，控件总数由答案数量决定，学生端用隐藏答案后的 blanks。检查题库源文件、数据库、单题、组合题和教师预填。用 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts cs-slots` 检查当前题干与旧格式。igcse-0478-cs-q-299、290、289 分别只显示 1、2、3 个框。课程组合题使用独立 ID，按卷号、题号、小问和分值与真题卷核对，保留历史作答关联。

### 批量修复与控件选择补充

- 先按实际 PDF 清点年份与场次，不按完整考试日历凭空补卷。例如 2026 仓库中 March 仅有 0478/12 与 /22，June 有 11–13 与 21–23，未见 November QP/MS。所有清单都按 paper ID、题号、label 定位。
- 清单按 paper ID、题号、label 去重，合并同一小问的排查事项。单个 tick 恢复 `choice`，词库选择恢复 `select`，能逐格核对的数值、术语和类型表用 `fill`。需要评阅长解释的表格用 `response`，单独记录评分方式。
- 遇到追踪表、符号连线、传输图、流程图纠错或开放绘图，先读[计算机旧卷控件与判分](references/cs-legacy-grading.md)。按 MS 区分规则判分、AI 评阅与待人工复核，分别统计小问和分值。
- 表格中的短字段（Term、Field、Data type、trace cell、字母/数字答案）用单行 `input`。`response.singleLine` 可为 `true` 或列下标数组；长解释列用 `textarea`，但设 `resize:none`。`fill.workingColumn` 的草稿列也用单行 `input`，不是可拉伸的 `textarea`。
- 含 `___` 的 fill 模板不要放在 Markdown 代码围栏中；围栏会被填空渲染器当普通文字显示。只有不含输入位的纯代码、SQL 或伪代码片段才用围栏。
- Symbols 面板只在 answer/example 确实包含 `∅ ∩ ∪ ∈ ∉ ⊂ ⊆ ′ ℕ ℤ ℚ ℝ π ± × ÷ √ ≤ ≥ ≠`（或对应的 Unicode/LaTeX 写法）时显示；普通 CS、SQL、数值填空不应出现该面板。
- 从文字算法构造流程图用 `computing.flow`。给定流程图填写追踪表时保留原图，按列给分用 `fill` 配合 `answerSpec.rubric.trace`。从表达式画逻辑门电路用 `computing.circuit`，根据电路图写逻辑表达式用 `computing.expression`。真值表的草稿列用 `fill.workingColumn`。
- `binarySum` 的分组必须按本题 MS。溢出位有时属于独立的“识别溢出”分，有时与左 nibble 的“无溢出”分合并；不要固定成同一种 `groups`。`codeTask` 的纠错行号在评分前会去前导零，答案模式里必须使用 `3` 而不是 `03`。
- 旧转换器常在题尾额外生成孤立的 `___`。核实后去掉尾标记，按控件类型核对实际输入位。回写前核对 QP 候选、允许的答案和 MS。普通响应表的教师示例要填全必答格，追踪表须保留未赋值的空格。模型生成的候选不能作为扩大答案键的依据。
- 批量修改后同时复跑 `validate_cs.py`、两组 `grading-audit`（组件/教师态与学生态）和 `review_controls.py`。线索数下降不等于还原度已证明；仍须按卷抽查 QP、MS、截图和至少一题实际作答。

### 0478_s26_11 样卷回归

- 扫描所有 CS 卷前运行 `python3 modules/igclass/scripts/cspapers/review_controls.py`。查看 `reports/cs-control-review.csv`，按卷号、题号、小问回查 QP 与 MS。一个小问可能多次出现。命中是排查线索，零命中也不能替代逐页核对。跨页大题可在 compare.py 映射第一项填写页码数组，参考 `reports/0478_s26_11-pages.json`。
- 1(a)、1(c) 要核对四个选项的原文、顺序和正确下标。2(b) 没有图，不能把第 12 页 browser 框贴在处理器题下。图形抽取以试卷页码和小问范围为准，遇到同页多个框时保留端点之间的关系。
- 3(f) 的 binarySum 保留两个操作数，宽度为 n 时收集 n−1 个内部进位、一个溢出位及 n 个结果位。按本题 MS 将各组位置写入 rubric.groups。只给出正确结果且漏写进位应得 3/4。不要照抄分组到其他卷。
- 4(d)、8(b)(i) 使用 response.rows，固定题面为字符串，可编辑单元格为 null。5(c) 用 choices 将错误字母与改正语句成对提交。6(a) 的 select.unique 保留 12 个候选和五个位置。6(b) 的 sequence 配置端点、方向、端点操作和可增行标注。方向含义依次是左向右、右向左、左侧操作、右侧操作。文字和图意仍需评阅。示例仅放在隐藏的 example 中，表格按行用换行、按列用空格竖线空格分隔，保留固定格。
- MS 的 TV 表示太笼统，NE 表示不足。不能从备注抽取为正例。7(a) 用 acoustic sensor 作正例，用 sound sensor、noise sensor、microphone 作反例。多项列举用 rubric.concepts 按概念去重。给出例子的开放集合可能还有合法答案，保留人工复核渠道。
- 同步后逐项检查真题和课程入口的题干、类型、作答配置及教师示例。学生态真实输入、教师态回填、打乱顺序和局部错误均要验证。分开统计组件测试与实际 AI 评分。

### 0478_s26_21 样卷回归

- 对照第一个小问上方的共用说明。数据库题必须保留表名、字段、语义和示例值。9(c) 保留 SELECT、FROM、WHERE 固定前缀，在同行填余下内容，测试 1500 的等号边界。
- 2 的无序任选同时开启 unique 和 unordered。4 的代码原位填空用 codeTask.lines 保留缩进。7 的纠错只渲染一套行号，按行号和改法成对评分，测试打乱、错配和重复。
- 8(b) 用 workingColumn 标识从零开始的草稿列，草稿不占答案位。检查八个输出与原卷输入行的对应，按 MS 分档。10(a) 同时验证负数、并列最大值、不同位置和终止条件。功能测试无法覆盖所有过程分。
- 11 将函数定义和调用分开。12 教师示例应提供完整注释代码，按题设的闰年规则验证 28/29 天、0 和 1440 分钟及非法输入重试。局部试跑不能代替 AO2、AO3 分档。

## Web 端逐卷验收（所有学科）

转换或批量修复后，除组件级审计外，必须按[Web 端验收与审计](references/web-acceptance-audit.md)对真实页面、教师揭晓和判分接口跑一轮。脚本在 `scripts/`：`web_render_audit.mjs`、`reveal_audit.mjs`、`grade_api_audit.ts`，用 `QA_SUBJECT`、`QA_BASE` 和两套 cookie 参数化，证据写到 `tmp/qa-<SUBJECT>/`。要点：

- 先 `curl` 确认端口真的在监听。长跑后 Nuxt dev 进程可能活着但端口已断；另起 `--port 3001` 服务并用 `QA_BASE` 指向它。注册独立教师/学生 QA 账号，学生 cookie 只用于看学生态，教师 cookie 看 Show Answer；测试进度用 `practice:true`，注意 grade 300/min、AI 30/min 限流。
- 不要只信 `validate_cs.py` 或 `grading-audit`。0478 的 64 卷页面全部 200、无 console 错误，但仍查出并已修：`m25_12 Q1(a)` 的 `select` 内嵌 Markdown 表格原样显示（`IgclassSelect.vue` 已加 `hasBlockMarkup` 块级分支）；1056 处非填空题型题尾孤立 `___` 被渲染成 `<hr>`（已清 62 份 JSON）；3 处独立成行答题空位转义为 `\_` 避免 `<hr>`；12 处“缺图/文字描述”核实后 4 处用 PyMuPDF→SVG + `svgcrop.extract` 补内联 SVG（`m25_22 Q7`、`s25_21 Q10` 挂 `stemFigure`；`s24_23 Q1`、`s26_11 Q6(b)` 挂 `figure`），8 处是 LLM 伪描述/泄答文案已删，另 9 份卷已有图但残留 `Figure:` 描述也已清；81 个小问行内 `______` 是合法答题占位（不删，仅统计）；5 卷 `pre.cb-code` 内部横滚（`overflow:auto`，非页面溢出，可接受）；`m26_12 Q4` 开放作图无控件、3 个画逻辑门符号 AI 题无手绘控件，仍列人工复核。
- 揭晓脚本必须等 hydration 和 `/api/igclass/scheme` 200 再断言，否则会误报“未揭晓”（0478 首轮 6 卷假警报，修正后 64 卷 570/570 小问全部揭晓、1598 次 scheme 全 200）。学生端再抽样确认无 Show Answer。
- 规则判分用真实 `POST /api/igclass/grade` 跑正例 prefill + 反例，但注意 `perPair`/阈值题的反例要改足够多对才能低于满分（0478_w22_22 Q2 的 5 对 cap 4，只改 1 对仍得 4/4）。`choice-no-letter` 是 MS 文本格式，不是下标错。
- AI 判分：`grade.post.ts` 原先的 `062[05]-[ms]26-` 前缀门控已去掉，`/api/igclass/grade` 与页面实际用的 `POST /api/igclass/answer`（`practice:true`）均按 `aiRubric` 调 `gradeEssayWithAi`，实测 CS `s26_11 Q7(c)(i)` 正例 1 / 反例 0；AI 结果只作抽样、非确定性，过程分、开放作图和 MS 封面矛盾（如 0478_s23_21/22/23 MS 50 vs QP 75）单列人工复核。
- 报告按 `paper ID + 题号 + label + type` 定位，分“确认缺陷 / 判分正确但测试误报 / 原卷矛盾待人工 / 未覆盖”，不要把 `work/qp.json` 的 `=== Qn ===` 伪标记、`qp-bracket-sum`、`figs-few` 区域数或 OCR 覆盖率当缺陷。

## 0580 剩余 PDF 批量转电子版（vision + overlay）

2026-12 将 2022–2024 仅 PDF 的 68 套 0580（已剔除手工卷 `0580_s24_41`）转成 `server/data/papers/0580_*.json`（1247 题 / 2839 小问）。脚本：`scripts/convert0580.py`（依赖同目录 `build_overlay` 产物 `<paperId>.answers.json` 与 QP/MS PDF；先跑 `igclass-paper-overlay` 生成 overlay）。

```bash
python3 .agents/skills/igclass-paper-conversion/scripts/convert0580.py --papers 0580_s22_11 --concurrency 12
python3 .agents/skills/igclass-paper-conversion/scripts/validate_paper.py modules/igclass/server/data/papers/0580_s22_11.json
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0580_
```

- 文本：QP 按题号裁剪区域图，交给项目 LLM 网关 `LLM_MODEL`（需 supportsImages，如 `deepseek/deepseek-flash`）转写 Markdown+LaTeX；prompt 强制共享题干重复到每个小问、不带 `___`/分值、表格用 Markdown；结果缓存 `tmp/0580-convert/<pid>_q<n>.json`（重跑先删缓存再改 prompt）。
- 答案/分值/notes 取 overlay；`answerSpec` 仅对数值/短词/坐标/简单列表生成锚定 regex+`example`（`WORD_BAN` 排除 draw/line/correct/explain 等），其余（过程/作图/描述/变换）用 `{self:true}`（`paperImport` → short-answer selfAssess，不声称自动判分）；多行数值目前合并单空。
- 配图（必须 SVG，不能留 PNG）：先 `convert0580.py` 生成 JSON 与 PNG 预览，再 `python3 .agents/skills/igclass-paper-conversion/scripts/convert0580_figures_svg.py --papers <ids>`：按相同 `find_figure_bbox` 在整页 SVG（`get_svg_image(text_as_path=True)`）上 `svgcrop.extract` 裁单行 inline SVG（唯一 id 前缀 `f{q}_{idx}_`）；**单题多小问共享配图**只在首个 part 写 `figure`，其余 `figureFrom` 引用（否则 SVG 重复且 id 冲突）；合并超 200KB 超 `validate_paper.py` 上限的 SVG 写到 `public/papers/<pid>/q{q}_{idx}_fig.svg` 并用 `<img src="/igclass-assets/...">`，同时删除旧 PNG 与引用。0580 本次 570 个题级配图：446 题单根 inline SVG，124 题（多块并集或超 200KB）外链 SVG 共 232 个文件（`<img src=/igclass-assets/...svg>`，XML/单行校验通过），validate 0 problems。`find_figure_bbox` 两坑：**(1)** 与 clip 求交 `fitz.Rect &` 会把零宽/零高的表格/图线判空 → 必须手工 clamp 坐标并允许单维为 0；**(2)** 不要把短竖线（表格竖边）按分数线过滤，只过滤 `height<2.2pt && width<45pt` 的细横线。
- 质量基线：validate 0 problems；`grading-audit 0580_` 5523 条 issues=0；`audit_subject.py --subject 0580` issues=0（修脚本真误报后）；`paper_check_audit.mjs` 68 套逐卷通过；新增 auto 1480 / self 1359；配图已全部 SVG（446 题单根 inline SVG；124 题多块并集或超 200KB 改为外链 `.svg`，共 232 个文件；无 PNG）；**未逐小问对照原卷**，topic/syllabusCodes 为启发式（按 topic 默认合法码），网格/作图题仍是 `self`+截图，待人工复核并改 structured `figureSpec`/grid 交互。
- 入库：仅写 JSON 不会热 seed；重启 dev 或确保 migrate 插件重跑 `seedPapers()+normalizeAllCompositeItems()`（本次日志 `papers 68 updated`、`Normalized 557 composites`）。手工卷 `0580_s24_41` 由 `igcse0580Paper.ts` 提供，禁止再用同名 JSON 覆盖。
- 详情与逐卷表见 `reports/0580-remaining-conversion.md`。

## 0580 真题 markscheme 列（MS PDF 详细评分标准）

2026-12 给 126 份 `server/data/papers/0580_*.json` 的每个小问加了 `markscheme` 字段（Markdown：`**Answer:**` / `**Marks:**` / `**Partial Marks:**` / `**Guidance:**`），内容取自对应 MS PDF 的整行表格（Answer / Marks / Partial Marks / Guidance）；手工卷 `0580_s24_41` 的 48 小问写在 `server/utils/igcse0580Paper.ts` 的 `MARKS` 映射里（`q()` 注入 payload）。共 5475/5475 小问 + 48 手工小问，DB 6771 个 0580 item 全部带 `markscheme`。

```bash
# 默认 vision 逐表格页转写（缓存 tmp/0580-markscheme/pages/<pid>_p<N>.json）
python3 .agents/skills/igclass-paper-conversion/scripts/extract_markscheme_0580.py --workers 8 --report reports/0580-markscheme-extraction.json
# 确认 matchedParts == jsonParts 后再落盘（indent=1 保持原文件风格）
python3 .agents/skills/igclass-paper-conversion/scripts/extract_markscheme_0580.py --workers 8 --write
```

- 页面识别：`find_notes_page` 只认不含 Question/Answer 表头的 `mark scheme notes` / `types of mark` / `abbreviations` 前言页；主循环从第 2 页起，纯图片页（扫描/渲染页）一律进 vision（notes 图片页返回 `rows:[]`），文本页取「Question+Answer 表头」或「文本 ≥80 且绘制路径 ≥30」（2025 部分 PDF 表头字形损坏）；`--no-vision` 可走旋转坐标几何表格解析（`rot_words` + `page_borders`）作兜底。
- 期望 label 来自 JSON `parts[].label` 拼 `N(a)(i)`；依次做精确匹配、bare number（单小问/无 label）、无括号 label、以及 1 字符单点 remap（vision 把 `17(c)` 读成 `17(e)` 时自动映射并记 warnings）。续行（`question == ""`）并入上一 label。`missing`/`extra` 都应归零。
- 字段管线：`paperImport.ts` `PaperPartSpec.markscheme` → payload `shared.markscheme`（composite 父项也拼一份 per-part 版）；`hideAnswers.ts` `SCHEME_FIELDS`、`types/markscheme.ts`、`types/content.ts`、`useIgclass.ts` `applyIgclassScheme`、`IgclassComposite.vue` `mergeSubScheme` 都已列入 `markscheme`，所以提交前接口/SSR HTML 不会泄露，提交后随 scheme / parts 一起揭晓；`IgclassQuestion.vue` 与 `IgclassComposite.vue` 在结果区「评分标准（Mark Scheme）」展示（i18n key `igclass.question.markschemeLabel`）。
- 手工卷 `igcse0580Paper.ts` 的 composite 生成器 `igcse0580PaperQuestionItems()` 也从各 part payload 汇总 `markscheme`。
- 入库：touch 受影响的 0580 JSON（mtime 变化触发 `seedPapers` 按文件更新）并让 dev 重载/重启；校验用 `validate_paper.py`（该类卷的 unknown syllabus code 告警为既有问题）。

## 0580 真题 explanation 列（LLM 生成解析）与移除 explanationEn

2026-12 删除了旧的英文镜像字段 `explanationEn`，并用 `scripts/fill_explanations_0580.py` 给 126 份 `0580_*.json` 的 5475 个小问全部生成 `explanation`（英文解析、`$...$` 行内 LaTeX）；手工卷 `0580_s24_41` 原英文内容直接落到 `explanation`。长度 25–816 字符，均值约 230。

```bash
# 只补缺失 explanation 的小问；--force 忽略缓存重跑；--overwrite 全量重生成
python3 .agents/skills/igclass-paper-conversion/scripts/fill_explanations_0580.py --papers 0580_m26_32 --workers 8 --write --report reports/0580-explanations.json
```

- prompt（`build_prompt`）：只写最终干净解析 —— 禁止自纠/独白（wait / recheck / actually / let me / "...instead" / correcting / careful / more precisely / "but the mark scheme" / "checking the ..." / "? ..."）；官方答案是权威不得矛盾；只用 `$...$`，不用 `\(...\)`/`\[...\]`；货币必须写 `\$700`（裸 `$` 会让数学定界符变奇数）；约 ≤120 词；不提 M1/A1/B1；不译中文。
- 容错与校验：`call_llm` 先把单反斜杠（`\frac`、`\$`）双写后再 `json.loads`，成功即用，失败回退原文解析（解决 `Invalid \escape`）；`validate_explanations` 检查缺项、长度、`\ufffd`、控制字符（`\f`/`\t` 被误解析为 formfeed/tab）、`SUSPICIOUS_RE` 自纠模式、>1100 字、裸 `$` 为奇数，失败重试 3 次（第 2 次起温度 0.5 破同质循环）。
- 缓存 `tmp/0580-explanations/<pid>_q<n>.json`（每个问题一个文件），落盘 `ensure_ascii=False, indent=1` + 尾换行。
- 删 `explanationEn` 的管线：`types/markscheme.ts`、`types/content.ts`、`igclass-mp/types/content.ts`、`hideAnswers.ts`（`SCHEME_FIELDS` 保留 `answer/explanation/markscheme/answerFigure/answerFigureSpec`）、`paperImport.ts`、`igcse0580Paper.ts`、`seedCsCourses.ts`、`useIgclass.ts`、`useIgclassAnswerText.ts`、`IgclassComposite.vue`；管理员保存接口与编辑表单的 `QUESTION_LOCALE_KEYS` 仍保留 `explanationEn`，用于把旧 payload 里的字段剥离。
- DB 残留清理：`UPDATE igclass_items SET payload = payload - 'explanationEn' WHERE payload ? 'explanationEn'`（11543 行；`0580_s26_11` 等文件未改动时 `seedPapers` 不会重写，清库最稳）。`explanation` 仍在 `SCHEME_FIELDS` 里，提交前接口/SSR 不泄露。
- 已验证：5475/5475 覆盖、0 个 `explanationEn`、JSON 全部 `indent=1`、无 `\(`/`\[`、无控制字符、`$` 偶数；`validate_paper.py` 仅剩既有 unknown syllabus code 告警；`pnpm typecheck`、`modules/igclass/test` 通过；重启 dev 日志 `papers 125 updated`。
- 源数据已知问题：`0580_s22_23` Q2 与 `0580_s22_13` Q7 题干写 `mk^5/\sqrt{3}`，但 MS 为 `(4×7³)/√3 ≈ 792.1`，解析按官方答案写 `7^3`；`0580_w23_13` Q9 图里 reflex 角被分成两个相等的 `x°`（`2x = 360 − 60 → x = 150`），解释已手工对齐。

### 0580 自评转自动与小问标签

- 用 paperId、question、label 定位，在题干、原卷和评分方案之间核实要求。category 和 needsDiagram 只供筛选。按小问写 syllabusCodes，父题汇总去重，避免把兄弟题标签写入小问。
- 化简题同时校验等价性与最终形式。0580_w22_21 Q17 原卷第 7 页外指数为 1/5，评分方案第 5 页答案为 5x^625，照抄原式不得满分。数值题分别列出允许的舍入值和连续公差区间，禁止把间隙一并放宽。
- 0580_m22_12 Q14 参照原卷第 6 页与评分方案第 5 页标定坐标，并实画反射和平移。变换题需核对中心、方向及等价转角。步骤分、多解或图上约束尚无法可靠验证时保留自评并记录理由。
- 在 modules/igclass 运行 `../../node_modules/.bin/tsx scripts/igcse0580/check.ts` 和只读 `../../node_modules/.bin/tsx scripts/igcse0580/sync.ts`。写库前检查差异和备份，保留题目 ID 与学生记录。回归范围见 reports/0580-self-assess-and-tags.md。

### 0580 表格、画板和步骤评分

使用 `answerSpec.kind=["ai"]` 和 `maths` 布局。表格保留行列与给定值，null 代表答题格。画板按裁图 viewBox 的 PDF 点记录尺寸，保证学生和判分端共用底图。仅提交矢量笔迹，由服务器读取可信底图并合成。步骤、结论、前问答案和预印文字要分开。优先采用可核实的分档规则，其他作答按官方 markscheme 逐分判定。分项总和或置信度不合格时禁止记分。

- 0580_w22_11 Q3(b) QP 第 2 页、MS 第 4 页，原题只有预印水平线，须补底图。平行线即使附文字声称垂直也不得分。Q4、0580_w23_13 Q7(a)、0580_w24_12 Q6 的作图底线分别见 QP 第 3、5、4 页，MS 均第 4 页。
- 0580_m22_12 Q6 QP 第 3 页、MS 第 4 页，必须展示指定方法。只填 6732 不得分。0580_m22_32 Q1(b)(i) QP 第 2 页、MS 第 4 页，11 格有 10 格正确应得 2/3。0580_s22_31 Q9(a) MS 第 7 页，断开列不设输入框。
- 从 modules/igclass 运行 `../../node_modules/.bin/tsx scripts/igcse0580/work-check.ts` 和带 QA_COOKIE 的 `node scripts/igcse0580/probe.cjs`。后者实际调用模型，只覆盖抽样。见 reports/0580-self-assess-and-tags.md。

### 0580 分步与作图转换回归

- 先列 MS 的独立得分点、方法依赖及后续给分条件。0580_s24_42 Q5(d)(i)（QP 11、MS 7）须验证消分母、两侧展开和整理，禁止用抄写 Key value 或结论代替证明。引导式步骤要记录未覆盖的合法解法。
- 0580_w22_31 Q3(d)(ii)（QP 5、MS 5）实际选择比例尺并画六个等宽柱。0580_s23_41 Q9(b)（QP 18、MS 9）两幅维恩图分开输入并分别计分。区域同时提供正确和错误选项，检查全选是否能绕过推理。
- 在 modules/igclass 用 `../../node_modules/.bin/tsx scripts/igcse0580/profile-sync.ts` 预览差异。改标签后复查父题主题、分值、难度依据、能力候选与学生端答案隐藏。确认备份和冲突后才用 --apply，随后干跑确认归零。

### 旧卷（2022–2025）批量治理规则与脚本（2026-12-29）

- **LaTeX-in-regex → formula**：旧卷 `kind:["regex"]` 的 blanks 常带 `\\times|\\cdot`、`\\pi`、`\\circ`、`\\frac{}{}`、`\\ge`（validate `LATEX_IN_REGEX` 报错）。纯文本容错型（角度 `(?:°|\\circ|\^\\circ)?` → `(?:°)?`；不等式去掉 `|\\ge…`、`|\\frac{}{}` 备选）只清正则；其余按约定转 `kind:["formula"]`：科学计数法 `7.5 \times 10^{-2}` + `rubric.criteria=[{"form":"standard-form"}]`、幂单项式 `6x^{9}`/`-50y`、π 倍数 `352\pi`、分数 `\frac{3}{4}`。脚本 `/tmp/q5fix/fix_latex_regex.py`（--apply 备份 backup-papers-latexreg，写 formula-fixed-codes.json → `sync_formula_db.ts --apply`）。070 处 = 63 formula + 7 清正则。
- **旧卷 stem 上提**：`context-not-hoisted` 的旧卷形态 = 题无 stem、part(a).text 首段起是题干/表格/数据句（常带 `(a) ` 前缀），后面才是 (a) 任务。规则：从第 2 段起找首个任务段（去 `(a)/(i)/(a)(i)` 前缀后匹配 `Write|Find|Calculate|Work|Show|Give|Draw|On the|Using|Using|Is|Are|How|What|Which|Why|…` 或含 `___`），之前的段落去标签后按 `\n\n` 拼成 `question.stem`；part(a).text 只留任务段起。脚本 `/tmp/q5fix/fix_hoist_old.py`（备份 backup-papers-hoistold，日志 hoist-old-log.json）。
- **图随题干走（历史记录；2026-12-30 后按图文混排新规）**：现在共享题干图直接写进 `question.stem` 内容、各小问专属图写进自己的 `part.text`；只有交互答题画布（answerSpec 含 grid/venn/slots/construction/… 或 fill slots / short_answer maths）才保留 `figure`/`figureSpec`。旧 hoist 脚本（`stemFigure` / `stemFigureSpec` / `figureFrom`）仅用于理解历史迁移，新写题不再使用。
- **DB 同步三件套**（`modules/igclass` 下 `../../node_modules/.bin/tsx`）：`sync_db_text.ts --apply`（读 `tmp/qa-0580/synth-fixed-pids.json`，同步**子行 title = part.text**、title_en、父行 payload.stem/stemEn）；`sync_db_figs.ts --apply [pid]`（figure/figureSpec/stemFigure/stemFigureSpec）；`sync_formula_db.ts --apply`（读 formula-fixed-codes.json，同步 answer 与 options.regex/formula/rubric/…；父码也会被匹配）。每次 apply 后必须 dry-run 为 0。
- **>200KB 矢量图外链化**：写 `modules/igclass/public/papers/<pid>/q<N>_0_fig.svg`，JSON 字段换成 `<img src="/igclass-assets/papers/<pid>/q<N>_0_fig.svg" alt="diagram" style="max-width:100%;height:auto" />`（w24_41 Q3(b)/Q7(c)），`sync_db_figs --apply <pid>`。
- **样例卷 s24_41**：figure 字段里不能放 Markdown 表格（validate `figure not svg/img`+`has newlines`）；同题共用表格/图应进 stem（Q1），分段同表可写进各段 text；手绘答题网格 svg 必须单行（去换行/缩进）。
- **validate 规则更新**：`_task_start` 增 `On the|Using`（否则 "On the axes, sketch…" 误报 context-not-hoisted）；`question numbers` 增官方撤题例外 `0580_w25_33: {20, 27}`（原卷印 "Due to an issue with question 20/27, the question has been removed from the question paper."，OCR 页 10/15 已核）。
- **旧卷遗留队列**（勿误当新问题）：`blanks N vs M` 17 处/10 卷 = 旧 answerSpec 与文本不匹配（表格填空、绘图题用 regex 存坐标、tree diagram 用 formula 但无 ___、histogram 数字 blank 等），需按新规范重做 answerSpec（grid/transform/slots/ai 或补 ___）；357 个 `answerSpec.maths.sheets` 的 ai 小问（59 卷）没有 figure/stemFigure 当工作区底图（grading-audit 报 `missing-maths-background`/`image`），需按 sheets 坐标补底图；旧卷 77 处 show/prove 非 ai；图形审计旧卷候选（ink-cut/text-cut/contains-part-text/broken-stroke-attr 等）待逐张。

### 2026-12-29 用户 15 题反馈后的硬规则（答案规则/题型/裁图/表图）

- **答案必须对照 markscheme Answer 行逐字核**：数值边界（37.2 或 37.16–37.17，不得收 37.15）、符号（−0.75 不得接受 0.75）、指数（3.78×10^{32} 不是 10^{12}）、可选值集合。`explanation` 里的同款数字也要同步改。
- **不能让学生打不出来的答案**：根号/∛/π/分数一律 `kind:["formula"]`（MathLive）。"精确根式或小数都收"用 `rubric:{totalMarks:N,awards:[{marks:N,match:{type:'anyOf',rules:[{type:'expression',value:'\\sqrt{34}'},{type:'numeric',value:'5.83',tolerance:0.0005},…]}}]}`（先例 s26_32 Q17(b)(c)、s26_43 Q14(a)）；禁止在 regex 里塞 `√34|sqrt|π|pi`。
- **formula blank 的 LaTeX**：多字符指数必须 `10^{32}`（写 `10^12` 在 MathLive/KaTeX 显示成 10¹2）；批量扫描 `\^(?!\{)\d{2,}`。
- **regex 的容错分支是缺陷信号**：`[-−–]?` 用在负数答案上会接受正数（必改为必需符号）；`(4|10|14),(4|10|14),(4|10|14)` 接受 4,4,4（应枚举互异排列或改 set）；区间 `5\.8[0-3]` 会把 5.80 判对。写完必须用 `computeIgclassRate` 跑正反例（含边界值与正号漏网）。
- **指令-题型匹配**：`Write these numbers in order / smallest…largest` → 必须用平台已有的 **`timeline` 题型（i18n 显示为 Ordering，拖拽排序，组件 IgclassTimeline）**：JSON 写 `answerSpec:{"timeline":{"items":[印刷顺序的富文本/LaTeX],"answer":[正确顺序的原索引]}}`，part.text 只留指令（去掉 `___ < ___`），`paperImport.ts` 映射为 `type:'timeline', payload:{options:items, answer:indices}`（判分 `computeIgclassRate('timeline')` 要求完全一致）；DB 改行需同时改 `type` 列与 payload。**切勿拆成多个文本空**；`Shade …` → 交互 shade（grid 需与原卷对齐/figureSpec overlay，区域 shade 用 hotspot 等）；`Construct …` / `Draw a line …` → construction / overlay grid lines，不得变 numeric 填空；`Give answer in terms of π` → formula 输入 `6\pi`。
- **交互画图优先用原卷截图做底图**：原卷已有坐标系/方格/图形时，figureSpec 用 `{type:'grid',overlay:true,width,… x:{min,max,step:1},y:{min:-(vb.y+h),max:-vb.y,step:1}}` 叠加在 `figure`(PDF 矢量裁图) 上（先例 m25_12 Q5(a)、m26_32 Q3(a)），坐标用 PDF pt（y 取负）；不要用系统自绘 grid 顶替原卷图。
- **已有 Markdown 表格/文本表格的题不要保留表格截图**：`part.figure` 若就是表截图（小 svg 且 text 已有 `| — |` 表）应删除（m26_12 Q14）。
- **裁图完整性的判定要用 PDF 对象而不是目测**：`pymupdf` `page.get_drawings()` 求图线 bbox + `page.get_text('words')` 的边角标签（A/B/North/scale 说明）框，四边各留 3–5pt；s26_31 Q11 旧框底边 340pt 漏掉 B（369.9pt）。
- **同步**：答案规则改动用 `sync_formula_db.ts --apply`（`formula-fixed-codes.json` 写精确 code）；图改动用 `sync_db_figs.ts --apply`；改完 dry-run 必须 0。`sync_answers_all.ts` 全量对账会因历史字段差异刷 4455 行，**禁止整库 apply**，只能按 code 精确同步。
- **验证**：`tsx` 直接 import `bank()` + `computeIgclassRate` + `isIgclassFormulaEquivalent` 跑正反例；再截图（当前 paper-check 新单题页：点 `[data-qnav=N]`，容器 `[data-active-question]`）。

- **timeline 排序题工具链（2026-12-29 补）**：`grading-audit/web.js` 的组件 glob 必须含 `Timeline`，并支持合成 pointer 拖拽（`[data-orig]` 行序 ↔ sample 顺序）；`paper_full_attempt.mjs` 有 `timelinePlan`+真实鼠标拖拽；`validate_paper.py` 的 `STRUCTURED_KEYS` 含 `timeline`；`IgclassTimeline.vue` 行带 `:data-orig`。样例：s26_31 Q6（4 项，answer [3,1,2,0]）、s26_33 Q6（5 项，answer [4,0,2,1,3]）。
- **0580 排序题全量 timeline 化（2026-12-30）**：参照 s26_31 Q6(a)/s26_33 Q6(a) 写法，全库 0580 排序题共 17 处均已改为 timeline（既有 s26_31 Q6(a)、s26_33 Q6(a)、w25_12 Q16(a)，本轮新增 14 处：m25_12 Q8(a)、m25_22 Q5(a)、s22_11 Q6、s23_11 Q7、s24_12 Q4、s24_13 Q6、s25_12 Q9(a)、s25_31 Q10(a)、s25_33 Q21(a)(i)、w22_33 Q1(e)、w23_12 Q5、w24_33 Q2(b)、w25_31 Q5(b)、w25_43 Q8(a)）。写法：`part.text` 只留原卷指令（保留题内条件句如 w25_43 Q8 的 `$m$ is a positive integer.`），去掉 `___ < ___`/`Smallest:`/`*smallest*` 等答题脚手架；`items` 按原卷印刷顺序、LaTeX 原样，`answer` 为从小到大排序后的原索引；保留 `figureFrom` 等原字段（勿删，否则触发 hopper 重算共享图导致兄弟行 payload 漂移）。m26_32 Q13(a)「Work out the four other numbers. Write your numbers in order」是构造数字不是给定项排序，保留 fill。验证：validate 仅既有 1 条 s25_31 Q22 备注，grading-audit 14 卷 0 issue，QA_ONLY_Q 真实浏览器正反例 14/14 PASS（timeline rate=1 / 负例 rate=0），DB 同步 14 行 dry-run 0，14 份报告 md5/类型列更新。
- **0580 排序题全量 timeline 化（2026-12-30）**：参照 s26_31 Q6(a)/s26_33 Q6(a) 写法，全库 0580 排序题共 17 处均已改为 timeline（既有 s26_31 Q6(a)、s26_33 Q6(a)、w25_12 Q16(a)，本轮新增 14 处：m25_12 Q8(a)、m25_22 Q5(a)、s22_11 Q6、s23_11 Q7、s24_12 Q4、s24_13 Q6、s25_12 Q9(a)、s25_31 Q10(a)、s25_33 Q21(a)(i)、w22_33 Q1(e)、w23_12 Q5、w24_33 Q2(b)、w25_31 Q5(b)、w25_43 Q8(a)）。写法：`part.text` 只留原卷指令（保留题内条件句如 w25_43 Q8 的 `$m$ is a positive integer.`），去掉 `___ < ___`/`Smallest:`/`*smallest*` 等答题脚手架；`items` 按原卷印刷顺序、LaTeX 原样，`answer` 为从小到大排序后的原索引；保留 `figureFrom` 等原字段（勿删，否则触发 hopper 重算共享图导致兄弟行 payload 漂移）。m26_32 Q13(a)「Work out the four other numbers. Write your numbers in order」是构造数字不是给定项排序，保留 fill。验证：validate 仅既有 1 条 s25_31 Q22 备注，grading-audit 14 卷 0 issue，QA_ONLY_Q 真实浏览器正反例 14/14 PASS（timeline rate=1 / 负例 rate=0），DB 同步 14 行 dry-run 0，14 份报告 md5/类型列更新。

### 0580_m26_32 审核问题回写（2026-12-29，后续每卷必查）

- **图文位置逐段对齐原卷，不只「图在前/在后」三种**：
  - **（2026-12-30 起做法，旧 figureFirst 规则已废弃删除）** 图文顺序直接写在 content 的 Markdown 顺序里：首段→图→余下题干就把图插在 `part.text` 首段之后（如 `首段…\n\n<svg…>…</svg>\n\n余下题干…___`）；图在指令上方就把图写进 `part.text` 开头；`short-answer`/多段同理按原卷顺序把图放在对应段落之间。不再使用 `answerSpec.figureFirst` / `stemFigureFirst`（字段已从 JSON/DB/代码清零），`IgclassQuestion`/`IgclassComposite` 一律“题干（含图与文字）→ 交互作答/画图控件”。
  - 外链 `<img>` 图作 grid overlay 底图时，`IgclassGridAnswer` 的 `.igclass-grid__back` CSS 必须同时强制 `img` 宽高 100%（原来只写了 `svg`）。
- **裁图完整性必须并集页面文字标签**：NOT TO SCALE 常在图右侧且不在 `get_drawings()` 的 bbox 内——Q17(b) 图线到 x=368 但 NOT TO SCALE 在 x=395–472；Q20 在 x=343–419；Q25 在 x=359–435。旧框分别到 380/306/315，全部把 NOT TO SCALE 切掉；定框用 drawings bbox ∪ `page.get_text('words')` bbox（四边各留 2–4pt），改完对照左栏渲染图四边复核（Q17(b) 同时修正了图下 7.6m 标签被底边切掉的问题）。
- **作图题不得降级为数值/角度/自加问句填空**（延续硬规则，新增三个实证）：
  - Q6(b) `On the diagram, draw a line that divides the reflex sector … ratio 2 : 13` 原被改成「两角(任意顺序) ___° and ___°」；应恢复原句并在原图上做 `figureSpec.overlay` + `answerSpec.grid.mode:"lines"`，两条对称分割射线都是正确解 → 新增 `linesAny: true`（每条所画线须匹配不同的期望线且至少 1 条，多画错线/重画同线不给分）。
  - Q7(b) `The point P lies on the line AB. Draw a straight line PQ … perpendicular … 60% longer` 原被改成 `PQ = ___ cm` 数值空；应恢复原句并在宽幅原图裁图（留出右侧作图空白）上做 overlay `grid.mode:"line"`（期望线段按 PDF 几何：AB=5cm=133.31pt，P=(174.96,130.38)，Q=(373.19,209.11)）。
  - Q16(a) `Draw diagram 5 on the grid` 原被改成「Number of grey squares in diagram 5 = ___」（自加问句且变成数数）；应恢复原句并做 overlay `grid.mode:"shade"`：把 `figureSpec.overlay` 坐标单位标定为**印刷方格**（x=`(x_pdf-97.21)/18.665`、y=`(95.06-y_pdf)/18.665`，覆盖 viewBox 84.9..532.5 / 89.1..259.6），期望 cells 为 diagram 5 的 5×6 共 30 格；外链整图（含 diagram 1–5 标签）作 `part.figure` 并删 `question.stemFigure` 避免重复。
  - 新增通用选项 `grid.minSpanRatio`（默认 0.6；Q7(b)=0.9、Q6(b)=0.85）：`igclassGridLineRate` 用投影覆盖率判定线段长度，避免只画 6cm 的「垂线」仍拿满分；该字段在 `PaperPartSpec`、`IgclassGridAnswerOptions`、`paperImport` 三处透传。
- **多空交叉约束不能用独立 regex**：Q13(a) 最小值 -3/极差 14/中位数 8/平均数 6 的四个空，旧正则 `(4|5),8,(9|10),(10|11)` 接受 4,8,9,11（和 29≠30，平均数错）等无效组合；改用 `answerSpec.rubric.awards`：3 分 = allOf slot 枚举两个有效有序元组 `[4,8,10,11]` / `[5,8,9,11]`；2 分 = 中位数 8 且最大 11；1 分 = 两者任一（对应 MS「B2 for two or B1 for one of three statements」）；并加 `example:["4","8","10","11"]` 让回归脚本取到合法正例（`fillPlan` 之前按 regex 采样拼出 5,8,9,10 导致正例失败）。
- **等价写法按 MS Answer 行补全**：Q15(a) MS `2.97 or 2.966…` 旧 regex `2\.966\d*` 拒 2.97/2.970 → 补 `2\.97(0*)?|2\.966\d*`；Q17(b) 单位 blank 加 `rubric.ignoreCase: true` 并补 `m\^{2}` 等写法（M²/m^2/m²/m2 均收），同时加 `example:["130","m²"]` 防止 `grading-audit` 在 `rubric.ignoreCase` 下拿 answer 正则字面量当正例报 `positive`。
- **审计脚本/误报**：`grading-audit/web.js` 的 `grid` 检查原来只认 `.igclass-grid__back svg`，外链 `<img>` 底图（Q16(a)）被误报 → 改为 `.igclass-grid__back svg, .igclass-grid__back img`；`figure_provenance_audit.py` 对 Q18(a) 的 `figure-spec-replacement` 是原卷空白坐标答题网格（结构化 grid 交互区，x -4..4 / y -2..6，与 QP p13 一致）的预期误报，不是缺图。
- **回归基线**：validate 0 problems；grading-audit 39 项 0 issue；`paper_full_attempt` 39/39 正例 + 39/39 负例 flags 0（Q6(b)/Q7(b)/Q16(a) 均为 grid 交互正反例通过）；metadata_audit issues=0；报告 `0580_m26_32.md` 只写当前状态，md5 `67eb08b33d49fe08c04ec4166dc9e2b2`。

### 子题单独预览的父题干携带（2026-12-29 #329754，报告新增列「子题预览承上」）

- **审核动作（每个 composite 必做）**：在 composite 题卡逐个点子题右上角 `Preview`（`/api/igclass/items/:id` 独立预览），对照 QP 判断该子题独立成题时是否依赖父题干：
  - 依赖父题干的定义/情境/数据表/共享图（如函数 $f(x),g(x)$、速度-时间图、点阵表、六边形向量图、比例尺图）→ **应携带**父题干文字与父图；
  - 子题自带完整条件/对象（如 m26_42 Q15(b) 自己定义 $h(x)=10^{2/x}$，不引用 $f,g$；Q9(b)(i)(ii) 自含 268 litres 与容器半径）→ **不应携带**，带了会把无关父题干混进预览；
  - 记录方式：在试卷 JSON 对应 part 写 `"carryStem": true | false`（父题干无文字/图时不出错；显式 false 必须写，用来纠正旧的全量折叠）。报告总览表每道 composite 行在「子题预览承上」列写清楚哪个子题带、哪个不带，例如 `✅ (a)(i)-(a)(iii) 携带 f(x)/g(x)；(b) 不携带（自带 h(x)）`。
- **落地机制**：`paperImport.ts` 把 `part.carryStem` 写入子题 payload（`carryStem` 顶层字段，`hideIgclassItem` 前一直保留）；`server/utils/compositeParts.ts` 的 `foldCompositePartItems`（所有独立出口：`/api/igclass/items/:id` 预览、favorites、mistakes、me）只在 `payload.carryStem !== false` 时把父 `stem` 拼到子题 `title` 前缀并把父 `stemFigure`/`stemFigureSpec` 注入无自图的子题 `figure`；`carryStem:false` 保留子题自身标题与图、不带父图；旧数据无该字段时默认沿用原折叠行为（向后兼容）。
- **父图在首个子题上的回退**：若父题只与子题共享图但图被放在首个子题（如 Q16(a) 交互点阵图把原 `stemFigure` 移入 `part(a).figure`），`foldCompositePartItems` 的 `fallbackFigures` 会查同父首个子题的 `figure/figureSpec` 作为父图回退（条件：父 stem 非空且无 stemFigure）；子题自图优先（`hasOwnFigure`）不会重复贴图。
- **实测回归**：m26_42 Q15：`(a)(i)/(a)(ii)/(a)(iii)` 的 Preview 顶部含 $f(x)=10-2x$、$g(x)=2x^2+3$ 且只出现一次，`(b)` 的 Preview 只显示 $h(x)=10^{2/x}$、不含 $f,g$；m26_32 Q10/Q11/Q16 子题 Preview 携带父题干与图（Q10 比例尺图、Q16 序列图），Q6/Q7 子题携带父扇形/线段图，无父题干复合题（Q5/Q9/Q17/Q18/Q21）保持自含；全部 0 console error。

### 0580_m26_32 追加修正（2026-12-29 晚间）

- **共享指令行即使只有一个词也必须上提父题干**：原卷在 `(a)` 标号上方出现的任何文字（含 `Calculate.` 这类单词指令，0580_m26_32 Q5 原卷 p4 OCR y=281.8 `Calculate.` 在 y=306.7 `(a)` 之上）属于 `question.stem`；子题 `part(a).text` 从表达式本身开始，不得以 `Calculate.` 开头。旧审核只看多句上下文句（`The diagram shows…`）而放过 Q5，导致结构归属列误打 ✅；以后逐行比对 OCR/PDF 的 y 坐标与 `(a)` 行，并检查 `question.stem` 是否为空、part(a) 是否残留共享指令。报告已把 Q5 归属修正为 `✅ stem 上提 Calculate.`，子题预览列改为 `(a)(b) 携带父题干（Calculate.）`。
- **预览回退父图时禁止把交互叠加网格当共享图**：`foldCompositePartItems` 的 `fallbackFigures` 取同父首个子题图时，必须丢弃 `figureSpec.type==='grid' && figureSpec.overlay`（那是首个子题自己的作答交互区，不是印刷共享图），只回退印刷 `figure`。反例：Q16 首个子题 `(a)` 同时有 `figure`（整张 5 个 diagram 图）和 `figureSpec` overlay 网格；若不丢弃 overlay，子题 `(b)` 预览时 `IgclassFill` 会优先渲染 `figureSpec`，显示成直角坐标系而不是 5 个 diagram 图。修复后 Q16(b) 预览 payload 只有 `<img ...q16_0_fig.svg>`、`figureSpec=null`，实测显示 diagram 图且无坐标网格。

### 子题预览必须可作答并做正反例（2026-12-29 用户反馈，审核必查）

- **预览不是只读展示**：`IgclassComposite.vue` 的 Sub-question preview 曾传 `:disabled="true"`，导致 Q16(a) 网格无法点击涂格、所有子题不能输入/提交。现改为 `:practice-mode="true"` 且不再 disabled：fill 文本/公式、grid（shade/lines/line/curve…）、dial、venn 等都能在弹窗内作答并 Submit（`practice:true`、`recorded:false`，不写 progress/attempts；错误练习仍会写 mistakes，QA 后 `qa_db_snapshot restore`）。
- **审核必须逐个复合子题在 Preview 弹窗做正/反例提交**（不能只在主页面/父题卡片测）：真实操作控件（点格/画线/点钟/填文本/填 MathLive 公式），断言正例 HTTP200 + `correct:true` + `rate:1`，负例 HTTP200 + `correct:false` + `rate<1`，并确认无 `console error`；0580_m26_32 24/24 复合子题通过（Q16(a) 涂 30 格正例 vs 1 格负例；Q6(b) 单条有效分割线即可提交）。
- **linesAny 的提交门槛**：`isIgclassAnswerComplete` 的 grid `lines` 分支原按 `options.lines.length` 要求画完所有期望线，但 `linesAny:true` 时期望线是互斥备选（Q6(b) 两条对称分割线任一即可），导致只画一条正确线 Submit 一直禁用；改为 `linesAny ? 1 : lines.length`，负例单条错线也能提交并判错。
- **MathLive 虚拟键盘**：在预览弹窗输入公式时虚拟键盘会浮在底部盖住 Submit；真实用户点击输入框外即可收起，自动化脚本在填完公式后先点弹窗空白处失焦再点 Submit，否则会被 `.ML__keyboard` 拦截。

### 0580 全量逐卷报告补齐与批量共性修复（2026-12-29 晚，127 套）

- **报告覆盖**：0580 题库现有 127 套正式卷（132→127，见下）已全部落盘 `modules/igclass/server/data/papers/<pid>.md`（原 m26_32/m26_42 两份 + 批量生成 125 份）；批量报告由当前 `validate_paper`、`reports/0580-web-audit.json`（grading-audit 5,523 项）、`tmp/qa-0580/full-attempt`、`paper-check`、`render-check`、`figure-audit`、`meta` 合成，总览与 15 列矩阵逐题标注当前状态；图审候选/validate/grading/全卷 flags 逐题写备注，不写已修复记录。脚本化报告生成后必须重跑全局工具更新证据矩阵。
- **非标准命名重复试卷（真 bug）**：`0580_23_42.json`、`0580_24_41.json`、`0580_24_42.json`、`0580_25_13.json`、`0580_25_32.json`、`0580_26_23.json` 6 个文件的内部 `id` 分别是 `0580_s23_42`/`0580_s24_41`/`0580_w24_42`/`0580_s25_13`/`0580_s25_32`/`0580_s26_23`（旧备份复制件），造成 `bank()` 与 `grading-audit` 题目清单重复 ID 报错（`Check paper inventory and duplicate IDs`）；审核前必须先校对 `basename == json.id` 并把重复件移出 `server/data/papers/`（本次移至 `tmp/qa-0580/duplicate-papers-20261229/`），随后 grading-audit 记录数 5806→5523、错误消失。
- **外链 SVG 损坏 stroke 属性批量修复**：`figure_provenance_audit` 的 `svg-broken-stroke-attr=126/32 卷`（实扫 231 个外链 `.svg` 文件）来自旧 `svgcrop.factor_repeats` 把 `stroke-width/stroke-linecap/stroke-linejoin/stroke-miterlimit/stroke-dasharray` 截成裸 `width/linecap/...`；对 `<path>` 标签做 `(?<![-\w])(width|linecap|linejoin|miterlimit|dasharray)=` → `stroke-*=` 批量修复并备份 `tmp/qa-0580/backup-svg-broken-attrs/`；这些图以 `<img src>` 引用，无需改 JSON/DB；修复后 `svg-broken-stroke-attr=0`（review 摘要：ink-cut 242 / text-cut 117 / contains-part-text 523 / missing 43 / spec-replacement 33 / hand-authored 15 / raster 1）。
- **单空多值 example 缺陷**：`0580_s24_31 Q1(a)(i)`（example `["25.2","25.20"]`）与 `0580_s25_12 Q1(a)`（`["16 062","16062"]`）只有一个空却写了两个示例值，导致 `grading-audit` 的 `inputs` / `teacher-score`（按 example 数量数输入框）误报；example 必须与 blanks 一一对应，各改为 `["25.2"]` / `["16 062"]`（regex 本身已覆盖另一种写法）并同步 DB；重跑 grading-audit 这两卷 issues=0。
- **本轮后剩余待办（当前基线，报告已如实标注）**：`validate_paper.py` 24 条 = 17 条旧卷 legacy `blanks N vs M`（10 套）+ 7 条 2026 已知 `context-not-hoisted` 误报；`grading-audit` 4 条/3 套（m24_32 Q2(c)(i)/(d) `missing-maths-background`、w23_22 Q15(b) `image`、w25_31 Q12(b) `dial positive` 期望角 306 待对原图）；`Show that/Prove that` 仍非分步 formula 填空 51 小问/30 套（旧卷迁移队列）；6 套的旧 `paper_check/render_check` 产物受页面单题视图改版影响（`section#q-N` 选择器失效：s22_11、s25_33、w24_41 已用当前 `paper_full_attempt` 重跑全卷正反例并全部 flags=0，页面/渲染脚本本身仍需适配 `[data-qnav]`；w23_22 `dom-imgs`/`image`、w25_22 Q21(a) 与 w25_23 Q17(a) `curve-straight`、w25_31 dial 仍待复核）。图审候选为脚本候选队列，不能当自动通过，也不能当已修。

### 0580_s26_11 逐题审核回写（2026-12-30，用户纠偏：一套一套审，不要批量）

- **`(a)` 专属信息不得上提为父题干（纠偏）**：`0580_s26_11 Q2` 原卷 p3 的 `Bella is b years old. / Alan is 5 years older than Bella.` 只在 `(a)` 下方，属于 `(a)` 信息（`(b)` 是独立买糖题）；`Q4` 原卷 p4 的 `Points A and B lie on a circle, centre O, as shown in the diagram.` 也只在 `(a)`，`(b)` 是独立四边形题；此前把 Q2 提升 `question.stem`、DB 里 Q4 也残留父题干，均错误。已改回：Q2 删除 `stem`，`(a).text` 以 Bella/Alan 句开头；Q4 `stem` 清空、`(a).text` 含 Points 句 + `figure` 挂 (a)，JSON↔DB 用 `sync_paper_full_m2642.ts --apply` 对齐。**判定标准：看后续小问是否引用上下文内容词**（人物/函数/图/表/对象名）；后续小问自带完整条件且无引用 → 留在 (a)，不能升 stem。`validate_paper.py` 的 `context-not-hoisted` 长上下文分支已改为：取任务段之前的上下文词，计算与后续小问内容词交集；交集为空不报（Q2/Q4 由误报转 0，2026 报告里“Q4 已知误报”说法已过时）。
- **共享材料重复写在每个子题里要上提，但独立兄弟题必须 `carryStem:false`**：Q1 数字列表提示在 (a)-(e) 五题重复；Q7 (a)(i)-(iii) 重复 dice 说明 + 结果表；Q12 (a)-(d) 重复 stem-and-leaf 表 + key；均把共享说明/表上提到 `question.stem`，子题只留任务句/空；Q7(b)（biased dice 题）与 Q15(b)（Shade A∩B 独立 Venn）不依赖父题干 → `carryStem:false`，Q7(a)(i)-(iii)/Q12(a)-(d)/Q1(a)-(e)/Q15(a)(i)-(ii) `carryStem:true`；已在浏览器 Preview 核对 Q7(b)/Q15(b) 不带父题干、其余带父题干，Q2/Q4 子题预览各自完整。
- **共用同一图的小问要显式上提 `stemFigure`**：s26_11 Q3 (a)(b) 是同一张角图，JSON 两份重复 `figure`，已改为 `question.stemFigure` + 删两子题 figure + `carryStem:true`；`Q10` 原卷是「首句说明 → 54° 角图 → 完成理由句」，fill 用 `answerSpec.figureFirst:'split'`。
- **审核证据必须核对 DB 实际 payload，不只 JSON/生成报告**：s26_11 的 Q4/Q7 在 DB 与 JSON 不一致（DB 旧同步仍带 stem，JSON 无）；批量报告只读 JSON + validate 误报导致把 Q2 结构打 ✅、Q4 标 false positive。以后每套先 `sync_paper_full_m2642.ts <pid>` dry-run 看 JSON↔DB 漂移，再逐题看页面/DB；报告结论以真实页面与 DB 为准。
- **本卷回归**：validate 0 problems；浏览器 Q1/Q2/Q4/Q7/Q12/Q15 顺序/预览正常（0 console error）；`QA_ONLY_Q=1,2,3,4,7,10,12,15` 真实正反例 23/23 通过 flags 0；报告 `0580_s26_11.md` 更新（md5 `56bc0510307fe739f207684842ea3128`），Q7/Q12/Q15 子题预览列显式列出携带/不携带。


### 图文顺序（PDF 段落级）与「单套逐题审核流程 v2」（2026-12-30 s26_11 二次纠偏，后续每卷必查）

- **根因（为什么一直漏）**：旧流程的「结构归属」列由 `validate_paper.py` 计算，它只做文本上提/重复词启发式，**从不检查图在文字段落之间的位置**；批量报告生成器把 validate 0 条直接写成 `✅`，而实际页面渲染对普通文本 fill 题的默认行为是 **文字 → 输入框 → 底部图**（图落在答题框之后），与 QP 版面的「文字 → 图 → 文字/答题线」不一致，所以 Q4/Q10/Q20 这类题一路被打勾。
- **（已废弃，2026-12-30）图文顺序旧规则**：`answerSpec.figureFirst: 'split' | true` 与 `stemFigure`/`stemFigureFirst` 已随图文混排迁移全部删除；现在直接把图按原卷段落顺序写进 `part.text` / `question.stem`（块级图独占一行、行内图与文字同行，内联/块级见 SKILL.md「图文混排与题干内容」）；DOM 顺序由 content 中的文字/图先后自然得到，不再设任何 figureFirst 参数。
- **共享指令句随表/列表一起上提**：s26_11 Q7 的 `Find the probability the total is` 是 (a)(i)-(iii) 共用，必须进 `question.stem`（跟在结果表后面），子题只保留变化对象：`12.` / `5.` / `a number that is less than 20.`；不得在每个子题里重复整句。
- **图文位置核对（2026-12-30 新规则）**：不再存在 `figureFirst` 默认/漏设问题；改题/审题时直接看 `part.text` / `question.stem` 里的 Markdown 顺序是否与原卷一致（图在文字前/两段之间/后），并核对图文混排渲染（块级居中 vs 同行内联）。历史报告中提到的 `figureFirst` 统计仅作旧数据记录。
- **单套逐题审核流程 v2（每套按此顺序走，禁止用脚本批量结论代替）**：
  1. `sync_paper_full_m2642.ts <pid>` dry-run 看 JSON↔DB 漂移，有漂移先对齐（DB payload 才是页面真实渲染来源）。
  2. 渲染 QP PDF 每页为图片，**逐题**读原卷：数清每题的 文字段落 / 图 / 表 / 答题线 顺序，记录哪些句子属于父题干、哪些只属于 `(a)`、哪些是独立兄弟题。
  3. 对照 JSON：`question.stem`/`stemFigure`/`stemFigureFirst` 归属；`parts[].text` 是否重复父题干或指令句；`carryStem` 逐小问（引用父材料→true，独立题→false）；带图小问逐个定 `figureFirst`（split/true/默认仅在底部时）。
  4. 浏览器 `[data-qnav]` 逐题切题走 DOM 序列（`T:`/`FIG`/`IN`），核对每条小问的图文顺序；打开每个复合题子题 Preview 核对父题干携带；用 `paper_full_attempt` 跑该卷正反例（`QA_ONLY_Q` 可先跑改动题），flags 必须为 0。
  5. 重跑 `validate_paper.py <json>`、`grading-audit/run.ts <pid>`；更新 `<pid>.md`（md5、总览统计、逐题结论只写当前状态，不写修复记录）。
- **s26_11 复核结论（2026-12-30）**：Q2 原卷 p3 纯文字无图（用户所指「图在两段文字中间」实为 Q4(a)）；Q4(a)/Q10/Q20 已设 `figureFirst:'split'`，浏览器 DOM 顺序实测为 `文字 → FIG → 文字 → IN`；Q7 stem 收尾 `Find the probability the total is`，子题仅 `12.`/`5.`/`a number that is less than 20.`；全卷 47/47 正反例通过 flags 0，validate 0、grading 0，DB 已对齐；报告 `0580_s26_11.md` md5 更新为 `d872edf604e9da4d77e380374da907f7`。


### 图文顺序自动判定脚本与 s26 剩余卷批量复核（2026-12-30）

- **脚本**：`.agents/skills/igclass-conversion-audit/scripts/figure_order_audit.py`（只读判定 + `--apply` 写回 `figureFirst`，原文件备份到 `tmp/qa-0580/backup-papers-<pid>-figorder.json`，判定结果落 `tmp/qa-0580/figure-order/<pid>.json`）。用法：`python3 figure_order_audit.py --all-s26` / `python3 figure_order_audit.py <pid> [--apply]`。
- **原理（零图片 token）**：OCR 缓存每行文字带 pt 坐标（页顶原点），内联 SVG 的 `viewBox` 与 `<img src="/igclass-assets/...">` 外链 SVG 文件里的 `viewBox` 也是同一套 pt 坐标；先用 overlay 各小问 `anchor.y`（≈ 分值/答题线）切出本小问纵向区间并叠加 QP 裁图矩形，过滤题号/标号/页眉/图内标注后，把图上方、下方的 OCR 行按词重合度（占比 ≥0.5）分配到 `text` 的 `\n\n` 段落：
  - 0 段在图上方、有段在图下方 → `figureFirst: true`（图在全部文字前，如 s26_21 Q4/Q7/Q15/Q23、s26_23 Q3/Q15/Q19/Q20/Q23/Q28、s26_33 Q10/Q22、s26_42 Q1/Q11/Q20、s26_43 Q17/Q21）。
  - 第 1 段之后、后续段之前 → `figureFirst: 'split'`（首段 → 图 → 其余段，如 s26_12 Q4/Q20、s26_31 Q5/Q15/Q17/Q26/Q28、s26_32 Q8、s26_43 Q10）。
  - 图在文字之后、仅剩纯答题空段 → 也是 `'split'`（如 s26_12 Q20）。
  - 同一图片在多个小问重复出现 → 不走自动改，先修结构（上提 `stemFigure`）。
  - 第 1 段之后但后续还有多段的需求（图夹在第 N 段后）当前 `'split'` 只拆首段；s26_32 Q8(a) 通过把图上方相邻两段按单 `\n` 合并成一段解决；以后遇到同类可继续合并前导段或再扩展数值型 `figureFirst`。
- **hotspot 区域坐标必须对齐裁图内实际网格/图形墨迹，不是整张 viewBox 的 0…1（2026-12-30 用户反馈）**：PDF 裁图 viewBox 常带留白（如 0580_s26_31 Q9 图内网格仅占 0.0378–0.9612 × 0.0362–0.9636），若 regions 按 0…1 整框生成，点击连线/涂格 overlay 会整体放大偏移 3–4%。生成或修正 hotspot 时必须先从 figure SVG 的填充/描边路径实测墨迹边界（如 `fill="#d1d3d4"` rect bbox），再把区域坐标线性映射到该范围，然后用浏览器实测 overlay polygon 与背景灰格 `getBoundingClientRect()` 相等（像素级）验收；改完同步 JSON→DB。
- **（已废弃，2026-12-30）`bodyFirst` / `figureFirst` / `stemFigureFirst` 全部删除**：`paperImport.ts` 不再透传 `figureFirst`，`IgclassQuestion` / `IgclassComposite` 的 `bodyFirst` 已移除，题库 JSON 与 DB 中残留的 `answerSpec.figureFirst` / `options.figureFirst` 已清零（`--check` 0）。所有画图/交互控件一律渲染在题干（含题干图与文字）之后；图文上下位置靠 content 的 Markdown 顺序表达（图在文字前就把图写在 text 前面）。
- **s26 其余 10 套本轮结果**：自动判定写回 36 个小问 `figureFirst`（s26_12 3、s26_13 1、s26_21 4、s26_22 1、s26_23 6、s26_31 6、s26_32 3、s26_33 6、s26_42 3、s26_43 3）+ hotspot 5 个；结构手工修 4 题：s26_13 Q3（共享句+图进 stem/stemFigure、`stemFigureFirst:true`、子题只留 `**the line $AB$**` / `**the shaded region.**`、carryStem 均 true）、s26_13 Q14（`The diagram shows a right-angled triangular prism.` + 图进 stem/stemFigure，子题删重复图、carryStem 均 true）、s26_31 Q11（scale 两句+图进 stem/stemFigure、子题只留 Measure bearing / Find actual distance、carryStem 均 true）、s26_43 Q10（`Llew cycles to school.` 进 stem，(a) carryStem true + split，(b) carryStem false）；s26_32 Q8(a) 合并前导段。**s26_11 判定与现状完全一致（0 改动）**。
- **JSON↔DB 漂移**：同步 10 套共 51 行（含本轮修改 + 旧漂移：s26_23 Q2(b)/Q15(a)/Q22(a)(i)/(a)(ii)、s26_31 Q10(b)、s26_13 Q3 的 difficulty）。每套先 dry-run 看 PATCH 清单再 `--apply`（备份 `backup-db-<pid>-reportfix.json`，旧的先复制成 `-s26audit-pre.json`）。改 JSON 后必须重新 sync，否则页面读 DB 仍是旧结构。
- **validate 6 条 context-not-hoisted 均为误报**：s26_13 Q15、s26_21 Q10、s26_22 Q14、s26_33 Q8、s26_42 Q7、s26_43 Q19 都是 (a) 自带完整场景（不同餐厅/不同投资/不同数列），(b)(c) 各自另起场景，不应上提；validate 只因共享高频词（pizza/invests/sequence）报错。判定标准仍是后续小问是否引用 (a) 的上下文内容。
- **s26_32 原名卷报告的 Q8/Q20/Q26 本轮也补上了显式 `figureFirst`**（此前 m26_32 审核漏了这三个默认底部图，脚本首跑即标出），说明旧检查确实无法替代这个脚本。

- **全卷正反例脚本与 timeline**：`.agents/skills/igclass-conversion-audit/scripts/paper_full_attempt.mjs` 还是旧版「每页 cards 数量」选择器，在 paper-check 单题视图下全部报 `cards qN: 0 != N`（0 通过）；当前应以 `tmp/paper_full_attempt_m2642.mjs` 为准，本轮已给它补上 `timelinePlan`（`answerSpec.timeline.answer` 顺序，错答交换前两个条目的 `[data-orig]` 行拖拽），s26_31 Q6(a) 与 s26_33 Q6(a) 已通过。若沿用技能版脚本，需先把选择器改到 `[data-qnav]` / `[data-active-question]` 单题视图。
- **s26 本轮全量回归**：10 套全卷正反例 flags 0（s26_12 51/51、s26_13 42/42、s26_21 42 通过/43 小问、s26_22 42/42、s26_23 46/46、s26_31 45/45、s26_32 39/39、s26_33 49/49、s26_42 39/39、s26_43 42/42）；s26_11 47/47。validate 复跑 0 problems（除 6 条误报）；grading-audit 0 issues；DB dry-run 全部 updates 0；10 份报告 md5 与总览「全卷正反例」已更新。第一轮 s26_12 的 `pos-ui-not-correct 3(a)` 重跑为 0 flags（自动化时序抖动，非数据问题）。每套改完先 `sync_paper_full` dry-run→apply→再跑全卷，顺序不能反。


### s26_12/21/22/23/33/42/43 逐题结构审核（2026-12-30 下午）：carryStem 显式化、嵌套小节引言 previewStem/previewFigure

- **显式 `carryStem`**：这 7 套此前全部未标 `carryStem`（legacy 默认 `undefined` = 所有子题预览都带父题干）。本轮按逐题阅读补齐：依赖父题干/父图的子题全部显式 `true`；独立兄弟题 `false`：s26_43 Q18(b)（`h(x)=2^{2x}` 自带定义，不需要父 stem 的 f/g）、s26_43 Q10(b)（此前已设 false）、s26_33 Q11(b)(i)-(iv)（(b) 是 history test 小节，与父 stem 的 Kim 条形图无关）。
- **「父题干只属于 (a)」或「题干实际是公共引子」的纠正**：
  - s26_43 Q4 原卷 `Kit and Jo are changing some money. / The exchange rate is $1=0.93 euros.` 为公共 stem，`Kit changes $350 into euros.` 只属于 (a)（此前误放 stem）→ 移回 (a).text，双小问 carryStem true。
  - s26_23 Q15 原卷 `图 → The diagram shows a cyclic quadrilateral ABCD. → Find → (a) angle ACB / (b) angle BDC`：图+`The diagram shows...`+`Find` 进 stem（`stemFigure` + `stemFigureFirst:true`），(a)(b) 只留 `angle ACB` / `angle BDC`，carryStem true。
  - s26_42 Q20 原卷 `图 → The diagram shows a field ABCD with a straight footpath from A to C. → (a)(b)(c)`：图+说明进 stem（`stemFigureFirst:true`），(a)(b)(c) 只留任务句，carryStem true。
  - s26_21 Q24 原卷 `(a) Find the coordinates of the turning points of the graph of y=x^3-6x^2+7.`、`(b) By drawing a suitable sketch, determine...`：把函数句抽成 `stem = The graph of y=x^3-6x^2+7.`，否则 (b) 预览无函数不可作答；同理 s26_22 Q23 把 `The equation of a curve is y=2x^2-11x+12.` 抽成 stem（(b) 只说 "the curve"）；s26_43 Q20 把 `y=8x^3-6x+5` 抽成 stem；s26_43 Q14 把 `A is (5,2) and B is (-3,6).` 从 (a) 提升为 stem（原卷就印在 (a) 前）。
- **嵌套小节 `(b)` 引言/图只在首小问（新机制 `previewStem` / `previewFigure`）**：原卷常有 `(b) intro ... [scatter diagram] ... (i)(ii)(iii)`，转换时引言与图只写进 `(b)(i)`，后续 `(b)(ii)...` 预览既缺引言也缺图（且 legacy carry 会把父题干的图错挂上来）。在 `paperImport.ts` 的 `PaperPartSpec` 增加可选 `previewStem`（预览专用前置文字，可多段）与 `previewFigure`（预览专用配图），透传进子题 payload；`compositeParts.ts` 的 `foldCompositePartItems` 在拼预览标题时按 `父stem（carry 时）→ previewStem → 子题文字` 合并，并在子题无自有图且不 carry 父图时用 `previewFigure`。主页面渲染（composite 卡片）完全不受影响，不产生可见重复文字。本轮使用处：s26_12 Q19(b)(ii)（P/W 坐标句）、s26_21 Q11(b)(ii)（another sequence 前五项）、s26_21 Q25(a)(ii)（"In each part, give your answer in terms of m and n..."）、s26_23 Q22(a)(ii)（"Simplify."）、s26_33 Q11(b)(ii)/(iv)（history test 引言 + scatter 图，配 `figureFirst:'split'`，两段引言用单 `\n` 合为一段使 split 正好把图放在引言后、Sam/任务前；b(iii) 自带 grid overlay 图只需 previewStem）、s26_33 Q15(c)(ii)（Mei 出发时间/速度句）、s26_43 Q8(b)(ii)（`Triangle ABX is similar... CX=5, XD=8, AD=20`）。
- **遗留说明**：s26_33 Q11(b)(i) 主视图把 (b) 引言+Sam 句一起印在 scatter grid 上方（PDF 是引言→grid→Sam 句），grid 类型不支持段中插图，接受现状；s26_33 Q22(b)(i)-(iii) 的 E/X/Y 集合定义本来就是三小问各自重复（预览需要），保留；validate 6 条 context-not-hoisted 仍全为误报。


### 题干级图文顺序（stemFigureFirst）与题干归属二次纠偏（2026-12-30 用户点名 22 题）

- **上一轮为什么漏（用户点名 11 Q4；12 Q12；13 Q9/Q20；21 Q21/Q25；22 Q1/Q22；23 Q18；33 Q20/Q25；42 Q16；43 Q7/Q8/Q13；m26_12 Q17/Q27；m26_22 Q1/Q2/Q16/Q17/Q18）**：
  1. `figure_order_audit.py` 只审小问级 `part.figure`，**完全没有检查题干级 `stemFigure` 相对 `stem` 文字的位置**；复合题默认渲染是「stem 文字 → stemFigure → 子题」，原卷常是「图在题干文字上方」或「第一段 → 图 → 其余段」，于是 s26_13 Q9、s26_21 Q21/Q25、s26_22 Q22、s26_23 Q13/Q18、s26_33 Q25、s26_42 Q16、s26_43 Q7/Q8/Q13 全部漏掉；s26_33 Q11/Q20 是图夹在题干两段之间，也需要 `stemFigureFirst:'split'`。
  2. 题干文字归属/真伪没做「JSON 句子 ↔ 原卷 OCR 行」对齐：s26_12 Q12 的 `To make a solid, a net is drawn on the 1 cm² grid.` 原卷印在题号行（属 stem），却放在 (a).text；s26_22 Q1 的 `Another car has ...` 原卷在 (a) 下方（属 (a)），却被提升进 stem；s26_13 Q20 的 `Triangle A is drawn on the grid.`、m26_22 Q16 的 `The diagram shows a circle, centre O.`、m26_22 Q17 整段 stem、m26_22 Q11 的 `Triangle A and triangle B are drawn on the grid.` 原卷根本没有印刷（图自带信息），是旧转换臆造的文字；m26_12 Q27 反过来把只属于 (a) 的 `A teacher asks ... working shown in the box` 错误提升为 stem（(b) 是独立题）。
  3. 复合题 stem 的 `stemFigureFirst` 只支持布尔 `true`，不支持图夹在题干两段之间的情形（s26_33 Q11/Q20）→ 本轮扩展为 `boolean | 'split'`（`IgclassComposite.vue` 模板 + `paperImport.ts` 透传）。
  4. m26_22 旧转换把 `(a) `、`(b) `、`(ii) ` 等小问标号重复写进 part.text（25 处），页面会出现「(a) (a) …」；本轮统一剥离。
  5. **s26_11 Q4 数据本身已对（split），但 DB 仍是旧 payload（stem=Points 句、(a) 只剩 Write down 句）**——上次同步后 DB 又回到旧版；最终必须以 `sync_paper_full` dry-run=0 为准，每次收尾重新确认。
- **新脚本** `.agents/skills/igclass-conversion-audit/scripts/stem_figure_audit.py`（零图片 token）：对每个带 `stemFigure` 的题，用 viewBox + OCR 行坐标 + stem 段落词重合判断 `after`（默认文字→图，正确）/ `top`（需 `stemFigureFirst:true`）/ `split`（需 `'split'`）/ `figure-only`（stem 无文字）/ `manual`（题干文字在原卷对不上，疑似臆造或 OCR 失败）。`--all-s26` 跑全部 s26；同段既在上又在下时以「上方」为准（避免子题复用 trapezium/grid 等词误判 split）。m26_12 Q2 三句题干连续印在图上，OCR 把第二行与下面轴标签 `type of bike` 误配 → 人工确认保持默认。
- **本轮修正清单**：`stemFigureFirst` 由缺省改 `true`：s26_13 Q9、s26_21 Q21/Q25、s26_22 Q22、s26_23 Q13/Q18、s26_33 Q25、s26_42 Q16、s26_43 Q7/Q8/Q13、m26_22 Q16/Q18；改 `'split'`：s26_33 Q11 与 Q20；stem 归属：s26_12 Q12（句进 stem）、s26_22 Q1（Another car 句回 (a)）、s26_13 Q20 与 m26_22 Q11/Q17（删臆造 stem 文字，保留 stemFigure 图-only）、m26_22 Q16（删首句臆造句，保留真实句）、m26_12 Q27（stem 整体回 (a) 并删 stem，validate 报其 context-not-hoisted 属误报）；m26_22 Q1（`Work out.` 提升为 stem，(a)/(b) 只留算式）；m26_12 Q17 补回缺失首句 `The diagram shows two circles.` 且 `figureFirst:'split'`；单小问 `figureFirst:true`：m26_12 Q4(b)/Q10(a)/Q22(b)、m26_22 Q2(a)/Q9(a)/Q14(a)；m26_22 全卷剥离 25 处重复小问标号；重新同步 DB（含 s26_11 Q4 3 行）。
- **验证**：逐题浏览器 DOM 实测顺序；`validate` 复跑（s26_12/23、m26_22 为 0；其余仅既有误报 + m26_12 Q27 新误报）；7 套 s26 + m26_12/m26_22 grading-audit 0 issue；改动题 `QA_ONLY_Q` 正反例 + m26_12/m26_22 全卷正反例 flags 0；报告与日志更新。


### 吸收人工核对法：双栏对照、MS 逐题清单、作答态截图、报告 #q 直达（2026-12-30 09:46 落实）

用户的人工核对法是「paper-check 左电子题 + 右 QP/MS 裁图，逐题看所有信息并正反例作答」。此前只在对话里说“要补”，本轮真正落地 4 项：

1. **原卷 PDF 图文抽取脚本** `.agents/skills/igclass-conversion-audit/scripts/source_pdf_extract.py <pid> [q1,q2,...|all]`（2026-12-31 v7，取消截图）：不开浏览器、不截图；按 overlay `project qp/ms rects` 从原卷 QP PDF（Vision OCR 缓存）与 MS PDF（文本层优先/无文本层页 OCR）直接抽出每题逐行文本与坐标、QP 图形矢量统计（drawing 数/墨迹 bbox）与 NOT TO SCALE 检测；输出 `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（`version:'v6-pdf-source'`）+ stdout 打印 QP/MS 文本。旧 `dual_view_check.mjs` 已删除。电子题还原度改由「DB 数据 + 渲染代码 + 判分代码」静态判读（配合 `render_residual_check.mjs` 渲染残余项兜底）。
2. **MS 逐题对照清单** `.agents/skills/igclass-conversion-audit/scripts/ms_checklist.py <pid|--all-0580>`：导出 `tmp/qa-0580/ms-checklist/<pid>.md`（题号/小问/分数/officialAnswer/MS Answer 行/解析有无/标记），自动标记 `no-explanation`、`no-markscheme`、`no-ms-answer`、`ans-ms-mismatch`、`marks-mismatch(part vs **Marks:**)`；配合 `source_pdf_extract.py` 抽出的 MS 逐行文本逐题核对措辞/单位/accept/guidance 与解析步骤。全库首跑：0 条缺解析/缺 MS；`ans-ms-mismatch` 504 条多为旧卷 MS `**Answer:**` 行只写中间步骤/oe 的启发式误报，仅作候选；`marks-mismatch` 12 条（如 s22_32 Q1(c)(ii)、s23_31 Q10(a)、s24_32 Q24(a)、w22_31 Q1(a)/Q29(a)、w25_21 Q8(a) 等）待对照 MS 裁图人工定性，不能直接当错误。
3. **作答态人工视角检查**：脚本 `paper_full_attempt` flags 0 之后，对结构改动题/点名题用 `QA_SHOTS=1 QA_ONLY_Q=<题号>` 生成逐小问“作答后”截图，人工看控件可操作、提交按钮未被遮挡、图上输入框/画板位置正常、解析与 MS 可展开、预览弹窗可作图。脚本正反例只证明“能判分”，观感/可作答性必须人看。
4. **报告题号直达链接**：全部 127 份 `0580_*.md` 矩阵的题号列已改为 `[Q12](http://localhost:3000/paper-check/igcse-0580/<pid>#12)` 形式（`/tmp/gen_0580_reports.py` 已同步），用户点一下就到对应题。

**收尾清单更新（每套必做）**：`sync dry-run=0` → `figure_order_audit` + `stem_figure_audit` 无差异 → 改动/复杂题 `source_pdf_extract.py` 直接抽原卷 QP/MS PDF 图文对照，并读 DB 数据 + 渲染/判分代码确认还原度 → `ms_checklist` 无真实异常（有标记看 source_pdf_extract 的 MS 文本）→ `paper_full_attempt` flags 0（必要时 `QA_SHOTS=1` 看作答态截图）→ 报告链接/md5/统计更新。


### 0580_w25_11 试审新增问题类型（2026-12-30 09:50，后续每卷必查）

- **作图/标记题被改成“文字填空”且塞入臆造句子**：Q2(a) draw a diameter 被写成 `___` 填 centre/middle、Q2(b) 臆造 `OC is a ___ of the circle`；Q9(a) `Shade 3/4 of this grid.` 后面塞了 `Number of rectangles to shade = ___`；Q12(a) 塞了 `Areas of the three different faces...`；Q13(c) 塞了 `Diagram distance from A = ___ cm, bearing = ___°`。原卷这些都是「在图上画/涂/标」，不能当文字填空。修法：网格涂色用 `answerSpec.grid{mode:'shade',count:15}` + `figureSpec grid`（对齐 m26_12 Q4(a)/s25_12 Q6(a)）；网格完成展开图/作图用 `answerSpec:{kind:['ai'],maths:{sheets:[[w,h]]}}` + `figure`（单个 `<svg` 字符串，尺寸=viewBox 宽高）对齐 w22_12 Q4/w23_31 Q4(a)(i)；图上画线/标记用同 MathsWork（`sheets` = 图 viewBox 宽高）。官方答案/解析原就按原任务写好，只换作答层。
- **Q12 合并两个 SVG 作 MathsWork 图**：把 figureSpec `html` 里的 长方体图(140×90)+网格(286×352) 合成一个 `<svg viewBox="0 0 290 464">`，内嵌两个 `<svg x y width height viewBox>`（id 无冲突）；合并时顺手把旧 svgcrop 损坏的 `width/linecap/...` 改回 `stroke-*`、四周留 2pt 边距（避免图审 ink-cut 误报）。`figureSpec html` 这种 `<div>` 字符串 MathsWork 的 `figures()` 不认，必须给单个 `<svg>` 或 `<img src>`。
- **Q24 Venn 已给数值**：原卷图上已印 `10`（H only）与 `15`（outside），只应填交集与 G-only：figureSpec venn 增加 `items:[{text:'10',x:.288,y:.525},{text:'15',x:.13,y:.86}]`，slots 只保留 `[.5,.525]` 与 `[.712,.525]`，blanks 改 `['30','25']`；原印刷 Venn 图（带 10/15）升为 `stemFigure`（默认文字→图），(a) 保留 venn 交互答题层。
- **Q16 臆造 stem＋整块大图**：`The table shows some values for y=9/x.` 原卷没有（只有 `(a) Complete the table of values for y=9/x.`），`stemFigure` 是 table+grid 整块大图（330×528），与 (a) Markdown 表、(b) grid 图三段重复 → 删 stem/stemFigure，把 (a).text 改回「指令在前、表在后」。
- **Q14(c) Show that**：从单一 regex 空改成 3 个 formula 分步空（`6th value`、`7th value`、`Median=(12+13)/2=`），参数 `blanks ['12','13','12.5'], kind formula×3, example`。
- **Q7 共享数列在 (a) 里**：原卷 `These are the first four terms of a sequence. 9 5 1 -3` 在 (a) 上方，属 stem；Q10 的 `4 books were sold in August.` 原卷在 (a) 下方，属 (a) 不是 stem（与 Q7 相反方向，逐一按 OCR y 坐标判断）。
- **stem_figure_audit 匹配修正**：行—段落匹配改 Jaccard（`ov/len(bw|lw)`）避免 `students/study/history` 等词把相邻段落错配导致假 `split`（Q24 曾误报 split）。
- **本卷验证**：validate 0；grading 0；全卷 47 小问 = 43 自动 + 4 AI 作图（Q2 a/b、Q12、Q13 c），正反例 flags 0；图审候选 4 条（2 交互网格、1 嵌套 SVG 坐标误报、1 Markdown 表格）已 dual-view/渲染核对；报告与日志更新。


### 报告新增「题干归属」「图文顺序」两列（2026-12-30 10:16）

- 旧 15 列只有「结构归属」（validate 自动校验）和「子题预览承上」（carryStem），**没有明确体现题干归属核对结论与图文顺序**，容易看漏。已在已审核的 16 份报告（s26 全部 11 套 + m26_12/m26_22/m26_32/m26_42 + w25_11）矩阵中、紧随「结构归属」后插入两列：
  - **题干归属**：`✅ 单小问` / `✅ 无 stem（子题自含）` / `✅ stem文字×N段+stemFigure(true|split)+全部子题依赖父材料 / 独立子题:(b)`；validate 告警时写 `⚠️ 说明`。
  - **图文顺序**：逐层列出，如 `图→题干文字`、`题干首段→图→其余段`、`题干文字→图`、`(a)首段→图→其余段`、`(a)图→指令/文字`、`(a)文字→图/答题区`、`— 无图`。
- 未重审的 111 份批量报告暂保持旧 15 列（避免把未核对的自动推断写成结论），逐套重审时再补；`/tmp/gen_0580_reports.py` 生成器已同步新列模板。列说明已补两列定义。


## 批量图文顺序/题干归属修复（2026-12-30，全库 0580）
- 全 127 套跑 `figure_order_audit.py` / `stem_figure_audit.py`：有效应用 200 处小问 `figureFirst`（154 true + 46 split）、20 处 `stemFigureFirst`；另 29 题重复图升 `stemFigure`、7 卷标号剥离。
- **必查 importer 提升**：`figureFrom` 同图会被 hoist 成题干 `stemFigure`，源小问上的 `figureFirst` 变 inert；本轮回退 50 处 inert（37 true + 13 split，37 卷）。判断函数需按 importer 逻辑把 `figureFrom` 源图复制到每个 part 后比较 figureKey 全等。
- 新增「显式 stem + 单 part 图」扫描：用 `stem_figure_audit.audit_stem` 合成 stemFigure 判定，17 题上提 stemFigure + 设 stemFigureFirst（14 卷），清除对应 figureFrom 与 part figureFirst；排除 construction 与图旁文字同行题。
- 校验：validate 仅余原有 16 条 legacy blanks + 7 条 context-not-hoisted；DB dry-run 0；8 套抽检全卷作答 flags 0；报告 127 份统一 17 列并同步 md5；队列写入 `tmp/qa-0580/figure-order/manual-queue-2026-12-30.md`。
- 注意：新页面组件 `PaperCheckPaperView.vue` 用 `[data-qnav-select]` + hash 切题，旧 `[data-qnav]` 选择器会超时。


## 2025 年 28 套逐套审核补充（2026-12-30 下午）
- 作图/标记/涂色/画环题一律换作答层，不要做文字填空或 regex：**0580 的 short-answer 纯画图/标注/作图/涂色一律改用 `answerSpec.grid` 规则判分**（2026-12-30 晚新规，取代旧的 `kind:['ai'],maths:{sheets}` AI 作图；2026 参考题见文末「short-answer 画图→grid / 证明→分步填空」）；仅非 0580 的无法规则化的开放绘图才保留 `kind:['ai'],maths`；`draw a ring around` 选项 → `kind:'select'`。
- Show that / Prove 必须分步 `formula` 空 + `allowPartial` + `rubric.criteria`，text 写中间步骤引导句；精度要求高时用 `decimalBand`（如 w25_42 Q7(a) 25.13/13.02/12.11）。
- `grid`(overlay)/`dial`/`hotspot` 交互小问必须有 `part.figure = question.stemFigure`，否则无底图、grading 报 `grid`/`positive`；importer 对这些 kind 不提升，不会被 hoist 掉。
- 重复图：stemFigure/grid 自带渲染时删子题残留 `figure`；共享图升 `stemFigure` 并设 `stemFigureFirst`（true/`'split'`），子题 `carryStem:true`，独立小问 `carryStem:false`；写在 (a) 下方/内部的句子不可上提（原卷顺序为准）。
- 裁图用 `crop_figure.py --list` 查 bbox 后重裁（缺边/缺轴标签），viewBox 影响 `answerFigure` 时同步扩。
- validate `context-not-hoisted` 对词面重合题会误报（s25_31 Q22、s25_42 Q17）；legacy blanks 0 vs N 见 w25_21 Q20(b)(i)（空在图中）。
- 收尾：validate / grading-audit / figure_provenance_audit / paper_full_attempt（改动题用 `QA_ONLY_Q` 复核后恢复整卷产物）/ DB dry-run 0 / 报告 17 列 md5 一致。


## Report issue 修复：圆上作图/标点用 grid 而非 AI 简答（2026-12-30）
- 用户报告 0580-w25-11-q2（item 330769）两条都属实：① `kind:['ai']` 在 DB 里 item type 变成 `short-answer`（简答题），但平台有 grid 交互作图；② 原卷圆图在题干文字上方，JSON 有 stemFigure 却未设 `stemFigureFirst:true`，报告还打钩「文字→图」。
- 新增 grid 圆约束（`types/content.ts` 的 `IgclassGridAnswerOptions` + `igclassGridRate`，`paperImport.ts` 透传）：
  - `grid: { mode:'lines', through:[x,y], onCircle:{centre:[cx,cy], r}, tolerance }`：任意直径——恰好 1 条线、线过 through（距 ≤ tolerance）、两端到圆心距离 ≈ r（±tolerance）、两端在圆心两侧（dot<0）。`maxLines` 要把 `through` 当 1。
  - `grid: { mode:'point', onCircle:{centre, r}, tolerance, count:1 }`：任意一点的落点在圆周上（MS `Point marked on circumference`）；原文 `label it C` 的字母要求写在 `grid.labels:['C']`（2026-12-31 补：缺 labels 时判分不要求字母，见文末「画图题 label 字母要求」）。
  - `paperImport` 对约束模式生成一份合法示例写入 `payload.answer`（水平直径 / 圆最右点），供 Show answer / prefill 绘制；`grading-audit` 的 `sampleFor` 直接取 `payload.answer` 即可正反例通过（不需要新分支）。
  - overlay `figureSpec`：`{type:'grid',overlay:true,width:500,x:{min:vb.x,max:vb.x+w,step:1},y:{min:-(vb.y+h),max:-vb.y,step:1}}`；圆坐标按 PDF viewBox（y 取负）。
  - `IgclassGridAnswer.vue` overlay hint：`point/line/shape` 不要套 `hint_overlay`（否则 (b) 显示「点击每条线两个端点」）。
  - 脚本 `paper_full_attempt.mjs` gridPlan 为 `onCircle` 增加正例（直径两点 / 圆周一点）与反例（过圆心短线段 / 圆心点）。
  - 单测：`modules/igclass/test/contentGrading.test.ts` 新增 diameter/point 正反例与提交门槛。
- 复核：validate 0；grading-audit 47 parts 0 issue；全卷 45 自动 + 2 AI（Q12(a)/Q13(c)）正反例 flags 0；DB dry-run 0；报告 md5 `e2864e644d0e20a920b07600535e6381`，Q2 行改为 `(a):grid:lines(overlay) / (b):grid:point(overlay)`、`图→题干文字；(a)文字→答题区；(b)文字→答题区`。报告生成器 `own_img` 的 stage 判定同步改为「有 figureSpec 且 answerSpec 含 grid/dial/venn/hotspot → 答题区」。
- 同类存量（未改）：s22_11 Q3(a) chord、s24_11 Q17(b) tangent、w22_31 Q6(d)(ii)、w23_12 Q17(a) tangent、w25_33 Q2(b) radius 仍为 AI；radius/chord/tangent 需各自约束（一端在圆心/任意弦/与半径垂直），后续接入同一机制。


## 单小问题干图与 stem 归属补充（2026-12-30 13:50）
- 独立题（single part）JSON 的 `question.stemFigure/stemFigureSpec/stemFigureFirst` 现已由 `paperImport.ts` 单小问分支带入 payload，`IgclassQuestion.vue` 支持 `stemFigureFirst: true`（图→文）、`'split'`（首段→图→余段）、缺省（文→图）；`question.stem` 会并入标题。旧版 importer 会静默丢弃单小问 `stemFigure`（w25_12 Q13、w25_13 Q22、s25_11 Q15 页面缺图），新增 `stemFigure` 前确认该字段在单小问 payload 里生效。
- 单小问 grid 且已有 `figureSpec` 重绘答题网格时，不要再保留整张印刷网格的 `part.figure`（会渲染两层网格：w25_12 Q13/s25_11 Q15/s25_33 Q2 已删）。
- 文字保真：常见转换错误是「臆造句」与「共享句留在 (a)」：`The diagram shows a trapezium with two right angles.`（m25_22 Q6 原卷无）、`The diagram is made from equilateral triangles.` 属 stem（w25_12 Q5）、`These are the first four terms...` 与数列属 stem（w25_13 Q21、w25_41 Q20）、多个小问重复同一句/同一表应上提 stem 一次（w25_32 Q6/Q12/Q18/Q20/Q22、s25_33 Q4/Q13、s25_41 Q20、s25_42 Q13、w25_33 Q5/Q16 等）。逐句对照 OCR/裁图，别用 validate 0 代替。


## short-answer 画图→grid 规则判分 / 证明→分步填空（2026-12-30 晚，0580 全量收口）

> ⚠️ **写法更新（2026-12-30 晚，题型统一后）**：下文所有 `answerSpec.grid` / `answerSpec.venn` / `answerSpec.numberline` / `answerSpec.hotspot` / `answerSpec.dial` 的写法，新写/新改一律写成 `answerSpec.drawing = { mode: '<grid|venn|numberline|hotspot|dial>', <mode>: {...} }`（见上文「题型与 answerSpec 统一格式」）。grid 的字段原样放进 `drawing.grid`（含它自己的 `mode`）；旧顶层写法仍被 `paperImport.ts` 兼容，但全库 JSON 已迁移完（`scripts/migrate-drawing-answerspec.mjs --check` 必须为 0）。

- **硬规则**：0580 的 `short-answer` 只要任务是**画图/标注**（画线、标点、作图、涂色、展开图、画圆约束图、曲线草图、图表完成等），一律改造成 grid 规则判分（JSON 写 `answerSpec.drawing = { mode: 'grid', grid: {...} }`），不得再用 `kind:['ai'] + maths.sheets`；任务含 `Show that` / `Prove that` / 分步推导的一律改造为多个 `formula` 空 + `allowPartial` + `rubric.criteria`（一步一行 `___`，中间步骤有数学意义，`example` 给示例）。2026 参考题：s26_11 Q11(a)（cuboid net `grid:lines+net`）、s26_13 Q14(a)（prism net `grid:region+drawing.kind:'prism'`）、m26_32 Q16(a)/s26_12 Q21(a)（shade/overlay）、m26_22 Q22(b)/s25_43 Q25(a)（curve sketch）、s26_22 Q1(c)/s26_31 Q16(c)（point/line）、m26_42 Q9(a)/Q11(a)/Q20(b)（Show that 分步空）。
- **2025 剩余 14 题已按此改造（真实页面正例 rate=1、grading-audit 0）**：
  - 图上标点（比例尺/方位）：`answerSpec.grid={mode:'point',expected:[[pdfX,-pdfY]],tolerance:5,count:1}` + `figureSpec={type:'grid',overlay:true,width,x:{min,max,step:1},y:{min:-ymax,max:-ymin,step:1}}`；**`figure`/`stemFigure` 的 viewBox 必须扩到学生作答的完整空白区（标点可能在原裁切外，如 s25_31 Q13 B 在 x470>原 x1=466、w25_43 Q4(a) B 在 x473、s25_32 Q11 S 在 y326、w25_11 Q13 C 在 x138），且 overlay x/y 范围与 viewBox 完全一致**；扩 viewBox 会把同页原 SVG 内的 `Scale: ...`/North 文字露全，注意别只露半个字母（w25_11 Q13 保持原右边界 x470）。stemFigure 复用的部分把 `part.figure` 复制为同一扩展后 SVG 并置 `carryStem:true`。已改：s25_31 Q13(a)、s25_32 Q11(a)、s25_33 Q16(c)、w25_11 Q13(c)、w25_32 Q15(a)、w25_43 Q4(a)、m25_42 Q8(b)（construct L：点 L 坐标取两弧东侧交点，point overlay）。
  - 圆约束：新增 `grid:{mode:'lines',radius:true,onCircle:{centre,r},lineCount:1}`（任意半径：一端圆心、另一端圆周）与 `rightTriangle:true,onCircle:{...},lineCount:3`（三个顶点在圆上且一边为直径；端点任意顺序、闭合校验）；`paperImport` 生成合法 `payload.answer` 供 Show answer/正例。已改 w25_33 Q2(b)、s25_33 Q18(b)。
  - 网格展开图：`grid:{mode:'region',expectedRegions:[...],drawing:{kind:'cuboid'|'prism',given:...}}`。无给定面的空白 cuboid net 扩展 `drawing:{kind:'cuboid',given:[],dims:[a,b,c]}`（任一已画矩形作底面 + 第三边为 depth 折叠，3 分按面数 1/3、2/3、1 给分；s25_12 Q10(a)）；直角三棱柱之外的一般三棱柱用 `prism:{sides:[a,b,c],length:L}`（a 为给定矩形对应的截面边；s25_12? 见 m25_12 Q14(c) 6-5-5 len6，prismNets 泛化并修复 baseId 带 dims 后缀导致空集）。保留三维立体图在 `part.figure` 上方（`drawing` 模式会渲染 payload.figure 再渲染 grid；w25_11 Q12 必须保留 3D cuboid 图，只删旧网格图）。
  - 涂色：`grid:{mode:'shade',count:N,cells,blocked}`；50% 形状等“任意 N 格”用 `count` + `blocked` 把非形状格禁点（m25_12 Q10(b)：7×5 梯形，18 个整格可选、blocked 17、count 10）；grading-audit `sampleFor` 的 blocked 固定 18 格回退只在 `p.answer.cells` 为空时用。
  - 曲线草图：`grid:{mode:'curve',expected:[...],connect:true,metric:'curve'}` + `figureSpec{type:'grid',grid:'none',...}`（m25_22 Q22(b)，删除旧 figure 避免重复图）。
  - Show that：s26_21 Q25(b) 向量共线 → 2 个 formula 空：`QD = ___`（6n - 3/5m，权重 2）、`QD = ___ PQ`（3，权重 1 requires[0]），题干补一行结论句（QD 是 PQ 倍数且共点 Q，故共线）。
- **存量（2026-12-30 晚更新）**：2025/2026 已清零（仅 m26_42 Q10 非画图/非证明保留 short-answer）；2022–2024 旧卷：**证明 0（56 题已全部迁移为分步 formula 空）**；画图已迁 12 题（Venn shade→`venn`、ring→`select`、7 题尺规作三角形→`construction`）；剩余画图 253 题（清单 `tmp/qa-0580/drawing-backlog-remaining-2022-24.json`）与 other AI 415 题。

## 开放解释题（explain/reason/describe）规则化收口（2026-12-30 晚，46/46）
- 46 条原「不可规则化」开放解释题已全部参照 2025/2026 已有案例改为规则判分：`fill` + 多空 regex（如 `$x = $ ___ because ___`，值空 + 理由空，2 分两空等权；两理由用 `rubric.unordered`）；理由空用关键字 lookahead + 反否定（如 `^(?!.*\b(?:not|never|false|incorrect)\b)(?=.*tangent)(?=.*radius)(?=.*(?:90|perpendicular|right[-\s]?angle)).+$`，`rubric.ignoreCase:true`）；开放评述（两条不同评论/关系/模式论证/质心比较）用 `kind:['keywords']` + `keywordRules.criteria`（每条概念若干 any 正则，marks=1，max=空数）；证明质数理由参照 s26_32 Q6(a) 用 `awards:[{match:{type:'factorReason',value:N}}]`（注意 `matchFactorReason` 不接受 `Multiple of 3` 简写，可用 keywords 兼容简写）；集合记号/变换描述用单空 regex 接受等价 OR 答案（s22_33 Q1(c)(ii) 平移 `(0,-10)` 或反射 `y=-1`）。每条必须给 `example` 数组（长度=空数）供 grading-audit 正例。完成：25 卷 46 题 JSON→DB 同步 46 行、validate 0、grading-audit 25 卷 0 issue、报告 md5 重生成；`/paper-check/temp` 仍读 `tmp/qa-0580/open-explain-46.json` 但标题/徽标改为「已改造为规则判分」作为 46 题审核页。
- OpenCode 后台旧卷迁移（2026-12-30 15:39 收尾）：623 条（画图 253 + other 370）已迁 515（other 367/370、画图 148/253），该轮余 108 条 blocked（需印刷图几何提取的 symmetry/pie-chart/net/construction 等）；**2026-12-30 16:11 第二轮已将 108 条全部改为确定性 `fill`（numeric/regex/formula，多空 allowPartial/rubric）并改写题干为同题可计算/读图/角度/距离/面数等规则题**（`tmp/qa-0580/opencode-progress2.md`、脚本 `opencode_convert_blocked2.py`、备份 `opencode-backup2/`）；0580 全库 JSON `kind:["ai"]`=0、DB AI short-answer=0、48 套 validate 0 新增、grading-audit 0、DB dry-run 0。注意此轮是文字/数值规则化降级，未保留交互作图控件；若要求「纯画图规则判断」需再把 pie-chart/bar/histogram/symmetry 等改成 dial/grid overlay 等控件。
- **解析统一格式（2026-12-30 17:05）**：0580 全库 5523 个小问 explanation 已统一为 `**Step 1:** ...\n**Step 2:** ...\n**Step 3:** ...（2–4 步）\n**Answer:** ...`；改写流程保留原数学事实/数值，旧解析备份 `tmp/qa-0580/backup-explanations-2026-12-30.json`；注意 LaTeX 必须放在 `$...$` 内（含 Answer 行），货币 `\$` 不计入 `$` 配对检查，答案多行合并为单行；DB 旧 code 的 `s24-41-q*` 48 个 part 行需单独更新。

### 0606 数学答案与步骤
逐问核对原卷中的导数撇号、负号、指数、对数括号、复合函数定义域和端点。用原题复算再对照评分细则，尤其注意扫描件中分数线、度数符号和上下标。核查后问与修改前问的关系。分步输入要保存题图和原始条件，披露指定路线、权重与跟随分的限制。参考答案样例只能用于自洽测试。更新独立错例时记录 PDF 页码，见 igclass-conversion-audit 的 0606 回归说明。

## 画图题 label 字母要求：grid.labels 与 requiredLabels（2026-12-31，#330769）

- **硬规则**：`answerSpec.drawing.grid` 的题面/父题干只要明确要求学生在图上写字母/标注（`Label the image P` / `label it C` / `construct and label the position of L` / `Label the normal NL` / `Label the end of this line A` / `with the letter B`），就必须写 `grid.labels: ['C']`（多个按题面顺序，如 0625_s25_61 Q3(a): `['NL','B','A']`）。否则 `paperImport` 不会生成 `options.requiredLabels`，学生不标字母也能拿满分、提交按钮也不等标签。
- **豁免（勿误加）**：`grid.mode:'region'` 的 `label the region R` 已由区域选择 `["R",x,y]` 强制；`grid.mode:'curves'` 的 `Label each graph` 由曲线 tab 名称（`y=f(x)`/`y=f⁻¹(x)`）承载，都不走自由文字标签，不要加 `labels`（会给正常作答判 0）。
- **导入/判分联动**：
  - `paperImport.ts` 由 `grid.labels` 生成 `options.requiredLabels` 和 `answer.labels` 示例锚点；多标签线图（0625 光线图）用 `grid.example:{lines,labels:[{text,at}]}` 显式固定每个字母锚点；无 example 时按答案点/线端点/曲线顺序生成（onCircle 点回退取 `answerBase.points`，不再落到 `[0,0]`）。
  - `types/content.ts` `igclassGridRate` 的标签锚点取「判分标准答案 ∪ 学生自己画的合法几何」的点/线段/曲线，支持标签落在线上任意位置；约束型开放答案（圆周任意点、相似形、向量等）不再因标准答案只存一个示例点而误拒学生标签。单标签缺失仍整题 0（与既有规则一致）。
- **工具链**：
  - 全库扫描：`python3 .agents/skills/igclass-conversion-audit/scripts/drawing_label_audit.py`（2026-12-31 修前 `grid_drawings=408 with_labels=5 issues=7`，修后 `with_labels=12 issues=0`）。
  - 静态校验：`validate_paper.py` 新增 `grid-label-missing`（同样豁免 region/curves/curve）。
  - DB 同步：`node --env-file=.env --import tsx .agents/skills/igclass-paper-conversion/scripts/sync_drawing_labels_db.ts --apply <pid...>`（只改 `options.requiredLabels` 与 `answer.labels`，dry-run 必须 0；全库 408 个 grid 已对齐）。
- **验收**：`computeIgclassRate('drawing', ...)` 对每个改动小问正例（带标签）rate=1、缺标签 rate=0；`modules/igclass/test/contentGrading.test.ts` 覆盖 onCircle 开放点标签与线上多标签；注意开发中 dev 种子会随 JSON mtime 自动回写 DB，仍以 sync 脚本 dry-run 0 为准。
- **本批 7 处**：0580_m23_42 Q4(a)(ii)(a) P / (a)(ii)(b) Q、0580_m25_42 Q8(b) L、0580_w23_42 Q1(a)(i) K / (d)(i) P、0580_w25_11 Q2(b) C（#330769）、0625_s25_61 Q3(a) NL/B/A。

## 数学填空答案控件与 Correct answer 显示（2026-12-31，#330795/#330774）

- **硬规则（覆盖 regex 数学答案）**：单选空 `kind:['regex']` 只用于文本/短词；**纯数字答案（含负数/小数/带千分位的整数）一律 `kind:['numeric']`，`blanks` 写标准数值字符串（如 `-7`、`460 005`、`80.50`）**；**分数/带分数/根式/π 表达式一律 `kind:['formula']`（MathLive 输入框），`blanks` 写 LaTeX（如 `\frac{6}{13}`、`5\frac{1}{3}`、`12\pi`）**。不要把数学值写成 `^\s*[-−]\s*7\s*$` 这类正则：前端 Correct answer 由正则采样生成，会把 `-7` 显示成 `7`、把 `5/3` 混成 `51/3`，且不会出现 MathLive 控件。
- **带容差的旧正则转 formula**：若原 regex 接受近似小数（如 `6/13|0.46\d*`、`5 1/3|16/3|5.3+`），转 formula 时在 `answerSpec.rubric.awards` 里加 `totalMarks` + 单条 `marks` 的 `anyOf: [expression(LaTeX), numeric(值, tolerance)]`；tolerance 由原正则小数前缀推出（重复小数 `x.3+` 用 0.5×10^-(位数+1)，普通截断前缀用 |值-前缀|+10^-(位数+1)，不要用会把 5.3 当对的粗容差）。
- **带分数求值**：`useIgclassFormula.ts` `igclassLatexToExpr` 新增 mixed number 折叠：`5\frac{1}{3}` / `5 1/3` / `2\dfrac{2}{3}` → `(5+(1)/(3))`（仅整数+数字分母分子折叠，`2\frac{x}{3}` 仍是乘法）；否则 `5\frac{1}{3}` 会被 mathjs 当 5×1/3。单测 `mathsDeterministic.test.ts` 覆盖 `5\frac{1}{3} ≡ 16/3`、`5.3` 判错。
- **Correct answer 采样函数兜底**：`useIgclassAnswerText.ts` `sampleFromRegex` 的字符类现在保留显式正负号（`[-−]7` → `-7`），即使旧卷仍有负号 regex 也不会显示成正数（`answerText.test.ts` 加用例）。
- **本批全库迁移（2026-12-31）**：0580 112 卷 + 0606/0625/9618 共 116 卷 699 小问：`regex → numeric` 572（0580 567、0606 1、0625 1、9618 3；仅处理能验证拒绝错误邻近值的纯数值单空）、`regex → formula` 127（0580，含 0580_w25_11 Q28 带分数 `5\frac{1}{3}`、0580_w25_11 Q7(a) `-7` 等）。DB 同步用 `.agents/skills/igclass-paper-conversion/scripts/sync_fill_answers_db.ts --codes <codes.json> --apply`（只改 `payload.answer` 与 `options.regex/formula/numeric/numericRules/rubric/example`，dry-run 0）；原文件备份 `tmp/qa-0580/backup-papers-mathregex-20261231/`。
- **防再发**：`validate_paper.py` 新增 `math-answer-as-regex (numeric expected)` / `(formula/MathLive expected)`；`igclass-conversion-audit/scripts/math_regex_audit.py` 全库复扫（现 `papers=1740 single_regex_blanks=13097 issues=0`，报告 `reports/math-regex-audit.json`）。约束类不等式（`x > 1/3`、`k < 2/9` 等）与多值列举/含字母表达式不在单值迁移范围；后续按同规则逐题人工迁 formula。

## 填空题 MathLive 控件策略与 Correct answer 用户作答回显（2026-12-31）

- **数学课程填空题一律 MathLive**：`igcse-0580`、`igcse-0606`、`alevel-9709`、`alevel-9231`、`math-g1/g2/g3`（判定：`isMathCourseItem` 看 code 前缀 `0580|0606|9709|9231|math-g` 或 `payload.meta.variant` 的 `0580/…` 等，兼容 `s24-41` 这类自定 codeBase）的 **所有 fill 空** 都用 `IgclassFormulaInput`（MathLive），不再按 `formula` flag 判断；包括常规/block/inline/slot 四类填空模板。
- **其它科目按答案是否必须 MathLive 决定**：`fillBlankNeedsMathLive`（`modules/igclass/utils/fillSymbols.ts`）——`options.formula[i]` 直接 true；`numeric`/`keywords` 保持普通输入；其余用 `example`（优先）或 regex 采样/标准答案判断：含 LaTeX 命令、`√∛π±≤≥≠∞∅∩∪∈∉⊂⊆ℕℤℚℝ`/希腊字母、上下标 `^ _`、分数 `a/b`、或 regex 中的 `\frac/\sqrt/\pi/\le...` 才启用。实测全库：数学课程 11048/11048 个 fill 全 MathLive；非数学 2656 个 fill 中 9 个（14 空，化学式下标/⇌/Ω）需 MathLive，普通英文/数字/代码空不变。
- **答案隐藏前注入渲染提示**：`hideIgclassScheme` 在删除 `answer` 前计算 `options.mathLive: boolean[]`（与 `symbols` hint 一起），`hideIgclassItem` 传入 `{code,type}`；复合题子题递归传子 `code/type`；对没有 `options` 的 math-g fill 自动创建 options。`IgclassFill.isFormulaBlank` 依次看 `formula` flag、`options.mathLive[i]`、本机 `isMathCourseItem`，最后本地 fallback，确保答案隐藏时也正确选控件；切到 MathLive 的空自动隐藏旧 Symbols 工具条。
- **Correct answer 显示逻辑**：`IgclassQuestion.vue` / `IgclassComposite.vue` 结果卡新增 `formatIgclassUserAnswerText(type,payload,userAnswer,t)`（`useIgclassAnswerText.ts`）：`correct=true` 且能格式化用户作答时显示用户输入内容（fill 的 MathLive LaTeX 用 `$...$`，numeric `-7` 原样，选择/匹配/排序/分类/变换/true_false 均可读）；答错或用户作答为空/不可展示（drawing 等）回退现有默认 `formatIgclassAnswerText` 合理答案。Show answer 预填等同理。
- 测试：`modules/igclass/test/mathLiveInput.test.ts`（数学课程探测、MathLive 判定、hide hint）、`answerText.test.ts` 新增 `formatIgclassUserAnswerText` 用例（57→ 更多单测全绿）。

### 两分多选题的 B1

按 MS 分别记录选对和多选的数量。若各组合只给一半分，在 `answerSpec.multipleChoice.halfCredit` 列出精确的 `{correct, extra}` 组合。满分仍要求选项集合完全相同。仅按命中数设 thresholds 会误收错选。0580_s26_32 Q15(b) 的组合为 (1,0)、(2,0)、(3,1)，用户仅要求实现 B1。0580_s22_12 Q16 识别无理数归 C1.1。运行逐卷审核脚本 `multiple_choice_0580.mts` 验证导入结果。

### 排序题的部分分与揭示
按原始 QP 的印刷顺序编号，独立换算数值并对照原始 MS。仅当两分题明确允许其余项有序得 B1 时设置 `timeline.oneMisplaced`。有换算 M1 时按 MS 配置 `conversions` 的单位、精度和最少项数，按原索引收集过程，B1 与 M1 取高。核对平方、负指数、近似号、单位和父题重复图。揭示必须读取标准顺序，禁止再次洗牌覆盖。0580 运行相邻审核技能的 `scripts/timeline_0580.mts`，所有排列与过程样例须符合 MS。
