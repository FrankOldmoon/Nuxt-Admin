---
name: igclass-paper-conversion
description: 将 Cambridge IGCSE 或 A Level 的 QP、MS 真题 PDF 转成 igclass 电子题，修复图表（含 PDF 矢量裁图/内联 SVG）、交互、自动判分、教师 Show Answer 或逐题复核已有题库时使用。
---

# 真题转换与逐题验收

只读检查某学科当前转换现状、覆盖率、缺陷与可转候选时，先用 [转换情况检查](../igclass-conversion-audit/SKILL.md)（盘点脚本与检查手册），需要修改题库或判分再按本技能执行。

从项目根目录执行。先读对应科目的导入脚本和样本，检查 git 状态。保留已有人工校订，先跑差异清单，按 paper ID、number 和 label 定位，禁止按数据库流水号推算题号。

## 每轮改造都要回写技能

- 开始时读对应学科的复核记录。生物 0610 见 [生物真题](references/biology-0610.md)，化学 0620 见 [化学真题](references/chemistry-0620.md)。
- 每次修改真题、生成器、控件或评分规则后，在本轮结束前更新本技能。通用经验写入正文，学科经验合并到对应 references 文件，新增文件要从正文链接。记录可复现的卷号和小问、QP/MS 页码、误判原因、处理方法、至少一个边界反例、回归命令与未覆盖范围。已有条目随证据修订，避免堆叠重复日志。批次数字、完整题面和截图放 reports，技能中不保存凭据或学生资料。
- 复查生成器和附图脚本是否覆盖校订。在临时目录重建，按卷号、题号和 label 比较已核对字段，再跑修正脚本确认零变更。按原卷核对、组件通过、真实接口、模型实测分别计数。结尾检查技能链接和命令仍可用。

## 建立证据

1. 在 modules/igclass/papers 下配对同一课程、年份、场次、卷别的 QP 和 MS。区分只有 MS 的变体、撤题和漏题。对照封面总分、各小问分值、续页、附页和共用材料。
2. 用 PyMuPDF 渲染原页。乱码、上下标、分式、角度、μ、Ω、负号、表格行列和图中标签须看图确认。记录逐小问证据表，列出 ID、小问、QP 页、MS 页、原指令、控件、评分点、教师示例、网页截图和未决问题。没看过原图的行保持待复核。
3. 先看命令动词再选控件。逐个检查 draw、complete、shade、measure、show、explain。禁止把画线换成条数、夹角、性质填空。计量题核查屏幕缩放与标尺。需要过程分时记录依赖与可接受方法，证据不足保留人工复核。

需要从 PDF 提取图形时走矢量裁切，不要截整页位图：`render_pages.py` → `crop_figure.py --list` 定位 → `crop_figure.py` 裁成单行 SVG → 写入 `figure` / `stemFigure` / `answerFigure`。完整流程、五个必踩坑、文本层/MS 核对与网格改用 `figureSpec` 的规则见 [PDF 矢量图与试卷 JSON](references/pdf-to-web.md)。临时整页 SVG 注入后立即删除，不提交进仓库。

## 录入和判分

- 题库在 modules/igclass/server/data/papers，入口 server/utils/paperImport.ts。完整复原题干、共享材料和分题依赖，单独练习时仍要看到所需图。figureFrom 只能引用同题已有 label。题干图、作答层、答案图分别核查，保留 SVG 的 viewBox 和宽高比。
- 列表保留空行，检查实际 li 和圆点。表格后留空行，数学竖线用 TeX 的 \vert。___ 按阅读顺序放到目标单元格或正文，避免放进 KaTeX。图上填空使用 slots。检查原题预印单位，不在教师示例里重复。
- 在原图画轴用 figureSpec.overlay 和 grid.lines，坐标为 SVG 横坐标和取负的纵坐标。检查方向、允许位置、跨度、穿过指定点、重复线、逆序和公差。展开图用 grid.net 校验折叠。开放作图必须提供一个完整可画的示例，接受等价结果。
- 共用判分在 types/content.ts 和 types/grading.ts。数值须检查完整输入、单位大小写、量纲和 MS 精度。验证端点、负号、等价单位、错单位、数量级和多余文本。正则须锚定，含义复杂时提供 answerSpec.example。示例和评分依据经 server/utils/hideAnswers.ts 隐藏，教师揭示后才合并。
- 图形优先从 PDF 矢量层提取为单行 inline SVG；`figure` 与 `figureSpec` 同时存在时以 `figureSpec` 为准，改用裁切图必须把 `figureSpec` 置 null。网格、韦恩图、数轴、树状图用结构化 `figureSpec`，不要裁图；细节见 [PDF 矢量图与试卷 JSON](references/pdf-to-web.md)。
- 无 MS、提取乱码、实验自测值、证明与自由作图先标待复核。不得把非空、模型响应或从正则反推的例子算作独立正确性证据。保留脚本修正以便再次导入。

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
