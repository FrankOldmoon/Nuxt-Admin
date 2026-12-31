# 审核历史（仅作查询）

## 课程生产交接 v1

按[总控流程](../igclass-course-production/SKILL.md)、[当前验收标准](../igclass-course-production/references/standards.md)与[证据格式](../igclass-course-production/references/evidence.md)交接。旧批次数字、旧版页面结构和抽样经验仅供复现，冲突时采用当前标准。

验收范围以逐题清单为准。先盲看 QP、MS 推导预期，再比较控件和判分。所有规则题和 AI 题逐一验证桌面及触屏真实操作，测标准、典型错误、等价、空白、适用的部分分与边界。每卷抽一题、控件可见或 999991 反例只能用于预检。未实测 AI 条目单列 Pending。每批交付 grading 证据，按卷号、小问、版本、模型和评分材料回溯，分值变化后重新验证。仅在有授权的隔离账号交卷，留存恢复核验。

# IGClass 真题转换情况检查

## 0606 自动判分回归

运行 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/verify0606Drawing.ts`。核对作图题数、仅标值、缺图、错误转折、交换曲线、短线、漏点、解集端点及教师预填。对照 `audit_subject.py` 的作图误转填空、缺标注、标签和分值告警。确认同图叠加的原图坐标与点击位置一致，后问不能预先显示前问答案。

在仓库根运行 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/verify0606.ts`，逐题结果见 `reports/0606-rule-checks.json`。核查空答、扰动答案、等价写法、整对换序和缺步分值。多根题的错例不能简单统一加 1，避免变为另一合法根。跨问依赖须另测缺图、过短线与完整线。图形检查覆盖新题干字段中的 img、svg 及共享 stem。按[附加数学记录](../igclass-paper-conversion/references/additional-maths-0606.md)回看原卷。自动测试通过和官方过程分一致分别报告。

## 原则

- **先只读**：默认不改题库 JSON、数据库或生成器；如需修复，明确告诉用户并转 `igclass-paper-conversion`。
- **分层给证据**：静态 JSON 检查、组件级 `grading-audit`、真实 Web/接口验收、原卷 PDF 抽检分开计数，禁止把组件级或 AI 抽样写成全量已验收。
- **交互控件必须真点**：`grading-audit` 是用 `buildIgclassPrefillAnswer` 程序回填标准答案（且 `showResult` 可能直接渲染 `answerFigureSpec`），测不到学生真实点击路径。每轮必须用浏览器真实指针事件抽检交互题（尤其 `grid` 的 `curve`/`shape`/`shade`/`net`/`region`/`lines`、`construction`、`venn`、`slots`、`transform`），确认画出来的图形正确且能提交判对（如 0580_s26_11 Q18(b)：旧实现学生点 9 个点只连成直线折线，组件审计全绿也没发现）。
- **explanation 必查**：每个小问都必须有非空 `explanation`（学生提交后展示的解析），并确认 `explanationEn` 残留为 0（该字段已废弃）。静态脚本检查：缺失/空、过短（<8）或过长（>1100）、控制字符（`\f`/`\t` 被 JSON 误解析）、裸 `$` 为奇数（货币未转义 `\$`）、`\(...\)`/`\[...\]` 定界符、自纠独白（`...instead`/`correcting`/`? Checking` 等）；页面检查对**每个小问**确认初始文本不泄露解析、Show answer / Show all answers 的 `/api/igclass/scheme` 返回非空 `explanation` 且与 JSON 一致并真实渲染（`paper_check_audit.mjs` 已自动化，每卷 40–60 小问全点，改完逐题点 Reset 恢复本地状态再做 practice 提交，不再 reload 整页）。
- **解析格式必须过 0580 分步标准（2026-12-31 硬规则，所有学科）**：`explanation` 只能是 `**Step 1:** …\n**Step 2:** …\n**Answer:** …`（每步一行、无空行、2–6 步、末行 `**Answer:**` 与 `officialAnswer` 一致）。每科每轮审核**必跑** `python3 .agents/skills/igclass-conversion-audit/scripts/explanation_standard_audit.py --papers <学科前缀> --report reports/<学科>-explanations-standard.json`，`errors=0` 才允许出「解析通过」，`warnings`（省略号、mark code、Answer 行与官方数值不一致、meta 措辞）要逐条说明或修复。详见下节。
- **page-check 专项必跑**：新增/修改检查页后必跑 `scripts/paper_check_audit.mjs <paperId>`（见步骤 3.5），覆盖标题残留、`<hr>`、窄屏裁切、练习模式（单题 + 组合题子题）、网格曲线真实点击、逐小问 explanation。
- **图片顺序与 Symbols 条（2026-12-30 更新）**：展示图直接写在题干 content（`part.text` / `question.stem`）的 Markdown 顺序里，不再有 `figureFirst`；页面按原卷顺序“图 → 题干 → 填空”时，图就写在 `part.text` 开头；`Symbols` 符号工具条必须紧跟最后一个填空下方、中间不能被图片隔开。审查时在 `/paper-check` 截图/量 DOM 顺序确认；`figureFirst` / `options.figureFirst` / `bodyFirst` / `stemFigureFirst` 均已删除。
- **每卷逐题审核报告必须落盘到题库目录（硬规则，2026-12-29）**：按 `/paper-check/<subjectSlug>/<paperId>` 逐题审核后，必须把该卷的**格式化审核报告**保存到 `modules/igclass/server/data/papers/<paperId>.md`（与题库 JSON 同目录、同 paper ID 命名，如 `0580_m26_42.md`），不能只留在聊天回复或 `tmp/`。页面标题栏（题数/总分右侧）的「审核报告 / Audit report」按钮通过 `GET /api/igclass/admin/paper-report/<paperId>`（`paperReport.ts`）读取该文件并在弹窗渲染，所以 md 必须是有效 Markdown（表格可被 markdown-it 渲染）。报告**只写当前状态**：① 顶部元信息（paperId、审核 URL、日期、JSON md5、QP/MS 页码区间）；② 总览信息（结构、结论、校验统计）；③ **题目审核总览表（必做）**：表头固定列 `题号 | 文字 | 图片 | 分数 | 难度 | 标签 | 结构归属 | 题目类型匹配 | 正确答案作答 | 错误答案作答 | 解析 | 等价写法 | 页面 | 子题预览承上 | 结论`（可按学科补充列），每行一题（Q1..QN），每格填 ✅ 或**当前仍存在的**备注（⚠️/❌/说明）；列定义：文字=逐句原卷保真；图片=原卷 PDF 矢量裁图/无手绘/裁切完整；分数=QP=MS=JSON=DB；难度=assessment D1–D5 且 skills/signals 非空；标签=paperId+考纲/知识码+主题、无冗余、父子齐全；结构归属=stem/stemFigure/part 归属正确；题目类型匹配=控件/判分类型匹配任务（Show that/Prove that→关键步骤分步填空、幂/科学计数/质因数→formula 等）；正确答案作答/错误答案作答=全小问正反例实测；解析=explanation 非空、与 scheme 一致并渲染；等价写法=MS 接受写法覆盖；页面=QP/MS 截取、Show answer、console；子题预览承上=复合题子题单独 Preview 时是否按原卷依赖正确携带父题干文字/父图（依赖则带、自带完整条件则不带）；④ 仅记录**当前待处理问题/保留备注**与复现命令；⑤ 本报告路径。**已经修复的、没有问题的内容不要写进报告，也不要写修复记录/修复过程/“已修”字样**；修复题目/判分/图形后同步 JSON→DB→重跑该卷审核→更新同名 `.md`（把已解决项从报告和总览表备注中删掉，只保留当前状态与新证据）。
- **“逐题模拟做题”用 `paper_full_attempt.mjs`，不要拿 `paper_check_audit` 当全量**：`paper_check_audit` 的**提交仍是抽样**（1 个单题 + 1 个组合题子题的提交拦截、1 道 curve 点击；explanation 已是逐小问全量），其余题只有结构/渲染检查。需要证明“每道题在浏览器里都能作答并判对”时跑 `scripts/paper_full_attempt.mjs <paperId>`：用标准答案把全部小问在真实 UI 上填/选/点/拖完并提交（practice 模式），断言每题 `rate=1`、结果卡显示 Correct、服务端返回的 `scheme.explanation` 与 JSON 一致。

- **LLM 判分题（`kind:['ai']` / `aiRubric` / `IgclassMathsWork` / `maths` 布局）单独验收，且计入自动判分口径**：这类题不能再用 `buildIgclassPrefillAnswer` 自动填标准答案，也不能当 legacy `self`。`paper_full_attempt.mjs` 已把 `kind:['ai']` 单列为 `llmParts`（只检查 `IgclassMathsWork` 控件存在，不混入 `autoParts` 的负例闭合）；真实判分须走真实 `POST /api/igclass/answer`（`practice:true`）正反例抽样（旧 0580 抽样脚本 `llm_audit_0580.mjs` 已删除：0580 现无 `kind:['ai']` 小问；其余含 AI 判分题的学科按 `paper_full_attempt.mjs` 的 `llmParts` 清单直连接口做正反例，通用抽样脚本待补），`mathsRules.ts` 精确规则题正反例都要测；报告中确定性判分与 LLM 判分分开报数，两者合计才是自动判分覆盖率。
- **完整检查（用户要“全部检查完毕 / 一套一套来”时）四项缺一不可**：① `source_pdf_extract.py` 直接从原卷 QP/MS PDF 抽取每题图文（文字行/图形矢量统计/NOT TO SCALE；`flags=[]`）+ 读 DB `igclass_items` 数据 / 渲染代码 / 判分代码静态判读 + `render_residual_check.mjs` 渲染残余项兜底（`flags=[]`）；② `paper_full_attempt.mjs` 全小问正确作答（`rate=1`、UI Correct）；③ 同脚本默认 `QA_WRONG=1` 全部自动判分小问填错（`correct:false`、UI 非 Correct）；④ `qa_db_snapshot.mjs restore/verify` 清掉错答写入的 `igclass_mistakes`。原 `paper_render_check.mjs` 已删除（旧页面选择器，在新单题视图下不可用）。
- **按 `paper ID + 题号 + label` 定位**：所有清单可回溯；不按数据库流水号或数组下标推算题号。
- **先跑工具再人工抽样**：脚本给全量基线，结论中的每个缺陷类型至少抽 1–2 个回查原卷或截图确认。
- **候选 ≠ 已转**：分诊类别、短答案候选只是下一轮改造线索，必须在 MS 中印证后才能转换。
- 每次检查后把新坑写回 `references/audit-playbook.md`；易变数字和名单放 `reports/`，不写死进技能正文。

- **控件类型必须对得上答案形式（2026-12-28 实测）**：`kind='regex'` 的填空在前端只渲染普通文本框。凡答案需要写指数/上标/科学计数法（standard form、power of 10），必须 `kind='formula'` + `blanks` 写 LaTeX（如 `6.32 \times 10^{3}`），标准形式题再加 `rubric.criteria[i].form='standard-form'`（否则 `6320` 这类等价但不合规的写法会得分）。审查时逐题确认：控件是 MathLive 公式框，而不是普通 input；`validate_paper.py` 的 `regex blanks expect 10^n` / `formula blank looks like a regex` 两条现成告警要清零。
- **共享数据块/多段说明是否被上提（2026-12-29 #329420 新增）**：不只指令句——场景/数据表/key/“Complete these statements.”/图表说明等共享块若只写在 part (a) 而 (b)(c) 是裸从句（"___ % of…"、"Find the median."），即使共享块开头是 "The stem-and-leaf diagram shows…" 而不是任务动词、且各 part 没有公共前缀（`sharedStem` 不能自动上提），也必须整块进 `question.stem`。`validate_paper.py` 已扩展 `context-not-hoisted`（part(a) 含表格/key/共享指令/上下文段 + 后续 part 短且无表 + 无公共前缀）；审查时逐卷跑 validate 并清零；新规则全库 0580 初扫命中 54 套卷 92 题（含部分需人工判定是否真共享，如 "Complete the table of values…" 后 (b) 已重述函数式的可不动），2026 卷命中 20 余题须逐题处理。
- **表格在 (a) 之前、短上下文句在 (a) 之前（2026-12-29 #329516/#329522，validate 新增两条）**：① `table-before-part-a`——part(a).text 以 Markdown 表格开头且后续段落含 "Complete the table"（PDF 里表格在 `(a)` 行之上）必须把表格上提到 `question.stem`，子题只留指令；全库复扫 0 命中（范例 s26_23 Q2、s26_42 Q8、s26_43 Q11 等 7 题已修）。② `context-not-hoisted` 短上下文分支——无 stem 的多小问，part(a) 首段为 `The/A/An… is/are shown|drawn|given|shows …` 且含对象词 grid/graph/diagram/chart/figure/box/table/line/shape（不再要求 part(a) 全文 >120 字符）→ 报；2026 清零（范例 s26_23 Q8、s25_21 Q6/Q11、m25_12 Q10、s24_22 Q18、w24_21 Q22、w25_31 Q6 已修）。为什么此前漏检：上下文分支被 `len(texts[0])>120` 门槛挡住（"The line L is shown on the grid."+(a) 任务总长仅 ~50 字）；表格分支被 `_own_table_task` 整类抑制（表含 `___` 就当作 (a) 答题区，没区分表在 (a) 行上还是行下）。`validate_paper.py` 的 blanks 计数现在支持回退到 stem 占位符（子题只剩 "Complete the table." 时按 stem 的 `___` 个数核对）。（旧 `paper_render_check` 已删；其 dom-leaks `___` 规则曾排除 stem 表格单元格行尾占位符。）
- **「`(a)` 之前的图文一律属父题干」必查（2026-12-29 #329424/#329432/#329433/#329448；2026-12-30 按 content 图文混排改写）**：对每道 composite 题看原卷：第一个 `(a)` 标号上方的**所有文字**（场景/说明/表/key/"Complete these statements."）和**所有印刷图**都必须写进 `question.stem` 的 Markdown 内容（图按原卷位置直接写在 stem 文字中间；**不再有 `stemFigure` / `stemFigureFirst` / `part.figure` / `figureFrom`**）；`(a)` 的 text 只剩 `(a)` 之后的内容。检查三处：① `validate_paper.py` 的 `context-not-hoisted`（多段/表格/key/共享指令/上下文句，见 U-024~U-028）与 `stem-not-hoisted`；② 数据扫描 `question.stem` 非空且某 part（尤其 `label` 以 `(a)` 开头）仍有 content 图 → 该图应上提进 `question.stem`（交互答题区 `figureSpec`/`drawing`/`slots` 保留在 part）；③ **页面上图必须真的显示**——content 内嵌的 `<svg>` / `<img>` / `![alt](url)` 在 `/paper-check` 页面渲染后 `naturalWidth>0`、无 404。审查时逐题在 `/paper-check` 或截图确认 `(a)` 之前图文在父题干区且可见。`figure_first`/`stemFigureFirst` 旧字段已废弃，历史记录中的相关条目仅作核对依据（见文末「图文混排 content 口径」）。
- **数学答案控件必须是 MathLive（#329459）**：除上方“控件类型必须对得上答案形式”外，**质因数连乘/指数/幂/科学计数法**（如 `2^2 × 3 × 7`、`5.71 × 10^{-4}`、`10^{-4}`）也一律 `kind:['formula']`（MathLive），不能是 `regex`/普通 input。判读要点：`answerSpec.kind` 含 `formula`、`blanks` 是 LaTeX；标准形式题 `rubric.criteria[].form='standard-form'`（拒 6320/63.2×10^2）；质因数题 `rubric.awards[].match.type='primeFactors'`（value=N，form=product/list），不能退化为普通数值；1 分纯数字小问可保持 numeric（s26_13 Q19(b)=5）。页面/`full_attempt` 必须看到 `math-field`（MathLive）控件并能判对与拒错例。全库 0580 已修 8 处：2026 6 处（s26_13 Q19(a)(c)、s26_33 Q24(a)(b)、s26_23 Q9(b)、s26_31 Q21(a)）+ 2025/24 2 处（s25_23 Q8(a)、w24_41 Q1(a)(i)）；全库复扫「标准形式/质因数答案非 formula」= 0（注意 `rubric` 含 primeFactors 但答案是纯数字的 HCF/LCM 题用 exact/numeric 是正确的，不要误改）。
- **父/子题干字体必须统一（2026-12-29 #329459）**：所有题型的父题干（`IgclassQuestion` stem、`IgclassComposite` stem）与子题题干（composite 子题 title、`IgclassFill` 根/slotStem、`IgclassSelect` 两分支）必须统一 `.igclass-question-text`（`0.875rem / line-height 1.625 / font-weight 500`，定义在 `IgclassRichText.vue`）；不得残留 `text-base/text-sm/font-medium/leading-relaxed`。审查时在浏览器/截图里比对父题干与子题题干 computed style（font-size/weight/line-height 一致）；新增题型组件必须挂该类。
- **裁图边界与位图图必须对照原页（2026-12-29 #329468）**：`figure_provenance_audit.py` 新增三类检查（每次必跑并逐条定性）：① `svg-raster-figure`——裁图是嵌入位图（`<image href="data:image/png">`，纯位图页兜底），必须把 SVG 渲染出来与原页并排看四边（0580_s26_21 Q5 旧的 `96 90 374 270` 上边切标题行、左边切 "number of hours" 的 n、下边把 "(a) Complete the statement…" 包进图里；重裁 `91 104 340 224` 后干净）；② `figure-text-cut`——OCR 行与裁切框边半进半出（overhang ≥4pt/≥30% 行宽或 ≥3.5pt/≥35% 行高、≥18 字母数字，已排除封面/说明页并按题目锚定页+绘制得分选图所在页）；③ `figure-contains-part-text`——整行 `(a)/(b) …` 或任务指令落在裁切框内（裁图把下一小问题干裁进来）。后两类是**人工复核候选队列**：位图页 image=rect 判定确定性高（Q5 旧图即此类），矢量页可能因大裁切框内含未提取的文字而有假阳性（如 0580_w25_42 Q11 的网格虽 rect 覆盖到 Q12 文字，但渲染只有网格），必须渲染 SVG 看图后定性。另 `svg-broken-stroke-attr` 现已同时审计外链 `<img src="…svg">` 文件（2026-12-29 复扫 22–24 年 32 套卷 131 处旧裁图仍有裸 `width=/linecap=/dasharray=` 属性，待批量修复）。
- **`stem` 反向检查（2026-12-29 #329468）**：`complete the statement/sentence…` 这类 (a) 专属指令若留在 `question.stem` 或 stem 中残留 `(a) …` 段落，`validate_paper.py` 的 `stem-trailing-instruction` / `label-in-stem` 会报（范例 0580_s26_21 Q5、s26_43 Q8、w24_43 Q8，已全库复扫清零）。审核时逐题看原卷 `(a)` 行上方归属：引入共享材料的句子进 stem，只服务 (a) 指令留 (a)。
- **Show that / Prove that 证明题统一用“关键步骤分步填空”（2026-12-29 晚用户新规，取代旧 U-032 的 ai 规则）**：凡 `text` 含 `Show that` / `Prove that` 且需要分步推导的小问，统一改造为把**关键步骤列成几个要填的空**：`answerSpec.kind` 为多个 `formula`（MathLive 空，按需使用；数值步骤也可用 MathLive 输入数值），`blanks` 写标准表达式/数值，`allowPartial:true`，用 `rubric.criteria` 配 `weight`/`requires`/`decimalBand`（数值容差）/`degrees` 等；`text` 保留原卷 `Show that ...` 后按步骤补 `___` 提示行（如 “$\sin ADC =$ ___”“$ADC=$ ___°”），`example` 给出示例值。不要再用 `{"kind":["ai"],"maths":{}}` 的自由 Working 框，也不要用单个 regex 空吞掉全部过程；每一步的值要经独立验算，正反例都要通过 `grading-audit` 与 `full_attempt`。本卷示例：0580_m26_42 Q9(a) 2 空（体积/升数）、Q11(a) 2 空（$V-20=$12、$V=$32）、Q20(b) 3 空（sin ADC≈0.8677、ADC≈60.2、CAD≈85.8）。全库仍有旧卷待按同规则迁移。
- **位图裁图必须外链文件、禁止 JSON/DB 内联 base64（2026-12-29，`svg-raster-inline`）**：`figure_provenance_audit.py` 新增 `svg-raster-inline`——字段值同时含 `<svg` 与 `data:image` 即报（应改为 `public/papers/<pid>/q*_fig.svg` + `<img src="/igclass-assets/...">`，与 200KB 矢量内联阈值无关）；0580 目前仅 s26_21 Q5 曾内联，已外链化，全库该 flag = 0。外链后仍要确认 `GET /igclass-assets/...svg` 200 `image/svg+xml` 且页面截图完整。
- **内嵌位图 `<image>` 与 viewBox 原点对齐（2026-12-29 #329468 二次返工）**：`figure_provenance_audit.py` 新增 `svg-image-offset`——`<svg viewBox="x y w h">` 原点非 0 时，`<image>` 必须带 `x="x" y="y"`；缺省按用户坐标 (0,0) 放置，浏览器只露出错位的一角（0580_s26_21 Q5 裁切框重裁后 PNG 完整，但漏写 `x="91" y="104"`，页面只剩中间偏左下块、缺 y 轴名/数字与 swimming/cycling 图例）。修后已清零。**图形验收必须包含「浏览器页面里该题实际渲染的图」截图核对**——只 `render_svg.mjs` 渲染 SVG 文件或只看 PNG 发现不了这类 viewBox 偏移缺陷（两者都完整）。
- **图轴刻度/轴名/线端切边：像素级 `figure-ink-cut`（2026-12-29 #329490）**：OCR 行检测会漏掉小号轴刻度数字（0580_s26_22 Q1 散点图 x 轴 4.0–7.0 OCR 没识别，旧裁切框底部 y1=347.3 把数字切半并漏掉轴名，OCR 型 `figure-text-cut` 查不到）。`figure_provenance_audit.py` 新增 `figure-ink-cut`：150dpi 灰度像素检测，裁切框某条边「内侧 3.5pt 与外侧 3.5pt 的墨迹密度都 ≥2%」即判 ink 穿过边界（被裁断）。全库 78 套 252 处命中（2026：s26_23 Q3/Q18/Q20/Q23、s26_31 Q7、s26_33 Q11/Q21(b)/Q23(a)/Q26(a)、s26_42 Q11(a)、m26_12 Q6(a)；2025：m25_12 Q5(b)/Q10(a)、m25_22 Q13(a)、s25_21 Q6/Q20(a)、s25_43 Q26(a)、w25_23 Q1(a)、w25_33 Q9(a)、w25_41 Q29(a)、w25_43 Q18(a)——多为贴边 0 边距紧裁，需逐张渲染目测定性：刻度/轴名/箭头/边框被切则按墨迹实测扩框重裁，确认只是紧贴边框无缺字可记误报）。修后 s26_22 Q1 不再命中，渲染确认 4.0–7.0、x 轴名、y 轴名完整。
- **共享题干是否被上提**：多小问共用一句指令（"Write these numbers in standard form."、"Factorise completely." 等）必须放进 `question.stem`，不能被塞进第一部分 (a)。审查时看 (a) 的首段是否属于共享指令、而 (b)/(c) 是否缺失该上下文或重复同一句；`validate_paper.py` 的 `stem-not-hoisted` 会让它暴露。注意反例：若 (a)(b) 是不同任务（如 (a) Find…、(b) Solve…），共享句不能拿走。
- **SVG 裁图内容与题干重复**：新加的 `figure is text-only SVG (duplicates stem)` 检查会用 `data-text` 字形与题干比对，把“题干表格/整段文字被矢量化成图”的重复裁图揪出来（如 `0580_m24_32 Q2(a)(i)` 的 `q2_0_fig.svg`、`0580_w22_43 Q1(a)(i)` 的 `q1_0_fig.svg`、`0580_m24_12 Q16`）。审查时确认裁图里是真正的图而不是题干文字。
- **LaTeX 泄漏**：`validate_paper.py` 的 `latex-outside-math` 会在 `text`/`officialAnswer` 等字段里找 `\qquad`、`\ldots`、`\dot` 等未包在 `$...$` 里的宏。出现即说明货币 `\$` 转义时把数学宏暴露到正文（如 `0580_m24_32 Q2(a)(iii)`），页面会渲染出原始 `\qquad`。修复写法规避：改写成普通标点（逗号）而不是把 `$` 包进去。

- **图形原卷一致性必查（2026-12-28 用户反馈新增，硬指标）**：文本/overlay/marks 全绿不等于图形正确。每轮必须运行 `python3 .agents/skills/igclass-conversion-audit/scripts/figure_provenance_audit.py --subject <SUBJECT> --out reports/<SUBJECT>-figure-audit.json`，并把结果当作通过线：
  - `svg-broken-stroke-attr` 必须 **0**：裁图 `<path>` 里出现裸 `width=/linecap=/linejoin=/miterlimit=/dasharray=` 说明被旧版 `svgcrop.factor_repeats` 改坏（`stroke-*` 属性名被截断）——线宽/虚线/圆头零长度点线会丢（0580_s26_21 Q21(a) 的 EC 点线消失即此因）。修法：`<path>` 标签内改回 `stroke-width/stroke-linecap/stroke-linejoin/stroke-miterlimit/stroke-dasharray`；生成器已修为 `([a-zA-Z:-]+)`。
  - `svg-hand-authored` 必须 **0**（手工样例卷 `0580_s24_41` 等单独备案）：裁图 SVG 里出现 `<text>`/`aria-label=`/`font-size=` 即手绘/重画，必须换成原卷 PDF 矢量裁图（参考 0580_s26_12 Q8 手绘三角形、Q4 手绘格子、s26_11 Q11 手绘长方体）。
  - `figure-spec-replacement` 为**人工核对队列**：只有 `figureSpec`（numberline/tree/grid/venn/…）且该题没有任何 `figure/stemFigure`、题干又提到 diagram/graph/tree/number line/grid 等 → 逐题看 QP 原页：若原卷印刷了图就必须裁图（例：0580_s26_12 Q20 数轴、Q22 树图、s26_21 Q14 累计频率图）；若只是学生作答用的答题网格（"Draw … on the grid"）则可保留 `figureSpec`；原卷既有印刷图又有答题网格时两个都要（0580_s26_12 Q21(a)：上方灰白方块序列图 + 下方虚线网格）。
  - `figure-missing`（`needsDiagram`/题干图形提示词但整题无图）与 `figure-from-dangling`（`figureFrom` 指向不存在 label）逐条人工复核；`figure-missing` 可能是纯文字表/茎叶图描述的误报，须看原页定性。
  - 以上 `svg-*` 非零、或 `figure-spec-replacement`/`figure-missing` 未逐条给出原卷结论，本轮不得判「渲染/图形通过」。
- **标签规范（2026-12-28 用户反馈新增）**：试卷编号标签（如 `0580_s26_13`）已含年份/场次/卷别，**禁止再出现 `2026`、`June`、`Paper 13` 等冗余标签**（它们还会把 `0580/13` 误标成 Paper 13）。`igclass_items.tags` 必须是 `[试卷编号, ...考纲/知识码, 主题]`；`tags[0]` 是 paper_id（多条 SQL 依赖 `tags->>0`），不可改动。**composite 父题与子题都必须有并显示标签**（父题在 `IgclassQuestion.vue` 头部、子题在 `IgclassComposite.vue` 的 `subTags()`；曾经 `showTags = !isComposite` 把父题标签整体隐藏、子题只显示 syllabusCodes）。检查：`node .agents/skills/igclass-conversion-audit/scripts/metadata_audit.mjs --subject <SUBJECT>`，`tag-redundant / tag-empty / parent-tags-missing / child-tags-missing = 0`。
- **难度必须可追溯（不能乱标）**：0580 每个小问 DB `payload.meta.assessment` 必须存在且 `difficulty ∈ 1..5`、`tier ∈ Core/Extended`、`skills` 与 `signals`（判定依据，如 identify/construct/justify/model/prior-result/method-credit/multi-step）非空；由 `server/utils/mathsProfile.ts` 按题干动词/分值/M 分/前问依赖等规则确定，整题 `difficulty`=子题最大值。其他学科整题 difficulty 由分值档给出（≥15→4、≥10→3、≥6→2、其余 1）。检查：`metadata_audit.mjs`（`difficulty-missing/difficulty-invalid/difficulty-signals-missing/parent-difficulty-not-max-child = 0`）。
- **分数必须准**：小问 marks = QP 打印分 = MS 表格合计（双路核验）；DB 子题 `point` 之和 = 父题 `point`；JSON/overlay/DB/页面一致。检查：`metadata_audit.mjs` `marks-sum-mismatch = 0` + 上方 marks 双路脚本。
- **Marks / Partial Marks / Guidance 里的 KaTeX 渲染必须正确**：markscheme 用与前端相同的 markdown-it + `@mdit/plugin-katex`（`breaks:true, delimiters:'all', allowInlineWithSpace:true`）逐条渲染：**0 个 `.katex-error`、0 处 `$...$` 外的裸 LaTeX（`\frac` 等）、每行未转义 `$` 为偶数（货币写 `\$`）**。检查：`node .agents/skills/igclass-conversion-audit/scripts/markscheme_math_audit.mjs --subject <SUBJECT> --out reports/<SUBJECT>-markscheme-math.json`。
- **整卷裁图普查（2026-12-28 新增；2026-12-30 content 口径）**：`figure-spec-replacement` 只是线索——**交互答题区**（`answerSpec.drawing`/`grid`/`venn`/`numberline`/`dial`、`fill` slots 等，学生画/涂/拖的空白模板）保留 `figureSpec` 不是缺陷；**印刷的给定图**（图表/散点/折线/累计频率/序列图/数轴/树/附带图形的网格题）必须有 PDF 裁图——现在直接写进 content 的 Markdown（`part.text` / `question.stem` 里的 `<svg>` / `<img>` / `![alt](url)`）。判定要看 QP 原页：`grid` 题里若原卷已印了图形/曲线/数据点就必须裁图，纯空白网格/坐标轴可只留交互控件。`figure-missing` 要排除文字表（stem-and-leaf 用 Markdown 表）、只用文字描述的图（"A histogram is drawn…"）和纯代数题。共享图写在 `question.stem` 的 content 里一次；小问专属图写在该小问的 `part.text`；整体扫描页（如 0580_s26_21 p5）无法矢量裁图时用高 DPI clip 渲染嵌 PNG 的 SVG（外链 `<img src="/igclass-assets/...">`）。脚本已把 content 内嵌图（`<svg>`/`<img>`/`![alt](url)`）计入有图，不再误报。
- **逐句原卷保真（2026-12-28 第二次教训）**：OCR 覆盖率 / overlay marks / DOM section 数全绿都不能证明文字对。必须对每小问**逐句对照 QP 原页**，专抓三类：① `hallucinated-text` 原卷没有的句子（图上标注被写成题干句子，如 s26_11 Q11 "A cuboid measures 5 cm by 4 cm by 2 cm."）；② `stem-misplaced` 只属于某个小问的句子被上提到父题 `stem` 显示给整题（s26_11 Q4 "Points A and B lie on a circle…" 只属 (a)）；③ 措辞改动/漏句（"complete a net" 被改成 "complete the net"）。注意检查**数据库实际返回的 payload.stem/子题 title**（JSON 改对了但 DB 没同步时页面仍显示旧上提句）。
- **图形裁切边界完整性**：裁图不能只看 drawings 簇 bbox；必须把坐标轴数字、轴名 x/y、刻度、图例、图号、NOT TO SCALE、key 全部纳入，四边留 ≥2pt，并把 SVG 用 headless Chrome 渲染出来看四边有没有被切（s26_11 Q20 旧裁图切掉了 $y$ 轴字母与 x 轴 0..10 数字）。审计时对每个 figure 的 viewBox 对照原页文本 span 做边界检查 + 人工看图。
- **答案正确性与控件类型**：每个 blank 必须独立解题/反例验证：是否误收错值（`0.5` 不能是 $x=-1/2$ 的答案）、是否漏收等价写法（`-0.5`、`-1/2`、Unicode `−0.5`、`x=-1/2`）；数值/公式答案优先 `kind='formula'`（MathLive）；引用上一小问图形的 (c)/(d) 不应挂空白 `figureSpec` 网格。
- **markscheme 数学必须是 KaTeX**：`markscheme_math_audit.mjs` 新增 `markscheme-plain-math`（`$...$` 外出现 −/₂/≠/≤/≥/×/÷/√/π/θ/°、a/b 分数、^ 幂等即 flag）。该项必须报数并清零（或列明批量改写队列）；改完 markscheme 同时重跑渲染审计。2026-12-28 晚 0580 已批量清零：3,436 行改写（3,362 条唯一文本），DB 6,771 行 / 4,472 条含公式 **0 issues**；工具见转换 skill `scripts/markscheme_katex*.{py,mjs}`。注意审计脚本 `stripMath` 必须逐字符扫描并跳过 `\$`（不要用正则，否则含 `\$` 的行会误报 plain-math/raw-latex）。
- **用户反馈问题台账（强制）**：用户每报一个问题（题号 id、卷号、截图、现象）都由修复方在同一轮写入 `references/user-reported-issues.md`，并在本 skill 增补/修改对应检查规则或脚本；台账里的每条问题都是后续每轮审核的默认复查项，未清零不得判通过。只修数据不更新本 skill 与 conversion skill 视为未完成。

### 题型与 answerSpec 统一格式（2026-12-30 审核基线）

- **五类图形作答统一为 `answerSpec.drawing`**：`grid` / `venn` / `numberline` / `hotspot` / `dial` 不再各写一个顶层 key，JSON 一律 `answerSpec.drawing = { mode, <mode>: {...} }`（mode = `'grid'|'venn'|'numberline'|'hotspot'|'dial'`）。grid 的全部字段（含它自己的 `mode`：shape/curve/point/line/lines/shade/region/curves/scatter_line）原样放在 `drawing.grid`。全库已迁完（439 part：grid 393 / venn 20 / dial 11 / hotspot 8 / numberline 7），复检 `node scripts/migrate-drawing-answerspec.mjs --check` 必须输出 0；审核时看到顶层 `answerSpec.grid/venn/...` 即为未迁移。
- **DB `type` 与前端同时统一**：type 全部 snake_case 且与 i18n key `igclass.question.<type>` 一致：`short_answer`（旧 `short-answer`）、`single_choice`、`multiple_choice`、`true_false`、`fill`、`select`、`drawing`（**`grid`/`venn`/`hotspot`/`numberline`/`dial` 五类 DB 里一律是 `type='drawing'`**，不再有这些 type）、`transform`（显示名「选择填空题 / Transform」，通用结构化选填，不是只给「描述变换」）、`matching`、`timeline`、`computing`、`composite`、`classify`。英文标签由 type 派生（Select/Grid/Drawing/Transform/Timeline/Fill…）、中文直译（选择/作图题/图形题/选择填空题/排序题/填空题…）；前端没有 type→key 映射表。
- **`drawing` payload 的模式字段**：四类图形 `options.mode = 'venn'|'hotspot'|'numberline'|'dial'`；**grid 用 `options.kind === 'grid'`**，其 `options.mode` 仍是 grid 交互 mode（shape/curve/…）——审核检索 DB 的 grid 题要查 `type='drawing' AND payload->'options'->>'kind'='grid'`，不能查 `type='grid'`。hotspot 子模式在 `options.hotspot`（shade/line/cross），不占 `options.mode`。判分 `computeIgclassRate('drawing', answer, userAnswer, options)` / `isIgclassAnswerComplete('drawing', …)` 按 kind/mode 委派原规则；组件 `IgclassDrawingAnswer.vue` 分发 grid→`IgclassGridAnswer`、其余→原 4 个组件。**`figureFirst` / `options.figureFirst` / `bodyFirst` / `stemFigureFirst` 已于 2026-12-30 删除**（JSON/DB/运行时代码均清零），画图控件固定渲染在题干（含题干图）之后；图文顺序由 content Markdown 顺序决定。
- **脚本读取 `drawing.mode === 'grid'` 的写法**：`part.answerSpec.grid ?? (part.answerSpec.drawing?.mode === 'grid' ? part.answerSpec.drawing.grid : undefined)`。`paper_check_audit.mjs`、`paper_full_attempt.mjs`、`render_residual_check.mjs`、`grading-audit/regression.ts`、`samples.ts`、`validate_paper.py`（`STRUCTURED_KEYS`+drawing）、`audit_subject.py`（`spec_type`→`drawing-<mode>`）、`figure_order_audit.py`（`is_interactive`/`is_hotspot`）、`mk_review_report.py`（`fmt_types`/`stage`）均已兼容；若新脚本还按 `answerSpec.grid` 过滤，请按上式补 fallback。
- **DB 迁移**：`migrate.ts` 的 `migrateQuestionTypeNames()` 幂等改名（`short-answer`→`short_answer`、四类旧图形→`drawing`、`grid`→`drawing` + `options.kind='grid'`），dev 重启/热重载自动执行；自动迁移完可查 `SELECT type, count(*) FROM igclass_items WHERE category='question' GROUP BY 1` 确认无 `grid`/`venn`/`dial`/`hotspot`/`numberline`/`short-answer` 残留。
## 解析分步格式审计（所有学科，2026-12-31 起硬规则）

**标准 = 0580 现行解析格式**，全库统一、不分学科：

```
**Step 1:** <规则/公式/定义 + 代入>
**Step 2:** <化简/计算>
**Step 3:** <收尾/核对>
**Answer:** <最终答案，与 officialAnswer 一致>
```

- 每步独占一行，`**Step 1:**` 连续编号 2–6 步，步间无空行、无列表符、无其它标题；末行必须是 `**Answer:**`。
- `**Answer:**` 与 `officialAnswer` 数值/形式一致（官方答案是权威）；句子型官方答案（含 the/are/points/accept 等词）不做数值对账，避免误报。
- 行内 `$...$`（禁 `\(...\)`、`\[...\]`）、货币 `\$`、未转义 `$` 成对、`$` 外不得有裸 TeX；不提 M1/A1/B1；无自纠独白（wait/actually/note:/instead/hmm/let me/省略号）；不出现中文；长度 30–1100 字符；无 `\u005c` 这类 JSON 误转义。
- 命令（仓库根）：
  ```sh
  python3 .agents/skills/igclass-conversion-audit/scripts/explanation_standard_audit.py --papers <前缀> [--report reports/<前缀>-explanations-standard.json]
  ```
  输出 `parts / errors / warnings`；`errors>0` 退出码 1。**硬性判读**：`errors=0` 才算「解析格式通过」；`warnings`（ellipsis、meta_wording、mark_code、answer_mismatch、too_short）逐条给结论（可接受 / 需修），不允许只看计数。
- 渲染核对：`verify-explanation-render.mjs --subject <slug>` 或 `markdown-it + @mdit/plugin-katex` 自检，必须 0 `katex-error`、0 accent 警告、0 裸 TeX。
- 现状基线（2026-12-31 全库扫描，`reports/explanations-standard-all.json`）：**仅 0580（5523/5523）与 0606（1463/1463）达标**（0580 仅剩 241 条 warning：旧库省略号/mark code 等）。其余学科全部未合规，待按此标准补齐（parts 数即未合规数）：0455 1728、0460 1756、0478 1598、0509 304、0510 603、0610 5140、0620 7183、0625 3772、9231 1945、9618 2576、9696 1956、9700 1080、9701 5253、9702 1080、9708 1560、9709 2741、9868 396。盘点报告里要单独列「解析未合规」数量和样例；未补齐的学科不得写「解析已验收」。
- 补写/修复转 `igclass-paper-conversion`（`scripts/fill_explanations_steps.py` 生成、`scripts/sync_explanations_db.mjs` 落库）。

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
   - 核对 `explanationCoverage`：`withExplanation` 应等于 `parts`（缺失数 0）、`explanationEnResidualParts` 为 0；`issues` 里不得出现 `missing-explanation`、`explanation-*`、`explanationEn-residual`。
   - 解析格式：`python3 .agents/skills/igclass-conversion-audit/scripts/explanation_standard_audit.py --papers <SUBJECT>`，`errors` 必须为 0，`warnings` 逐条结论（判定口径见上节「解析分步格式审计」）。
   - 扫描：连字/字形丢失、`°C`/`%` 丢失、点线重复题首、超长 MS、评分术语、AI 题尾 `___` 等；逐条写入 issue CSV。

3. **组件级全量审计**
   ```sh
   node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts <SUBJECT>
   ```
   覆盖该前缀全部卷，写出 `reports/<SUBJECT>-web-audit.json`。有 `issues` 时退出码为 1（正常，表示检出问题）。判读 `rate`、`issues`、`review` 的口径见 playbook；`ai-not-tested` 不等于 AI 已验收。需要真页面/教师揭晓时再用 `igclass-paper-conversion/scripts` 的 Web 审计脚本。

3.5. **浏览器交互与 paper-check 页面专项（必做）**
   ```sh
   QA_COOKIE=/tmp/qa<SUBJECT>.cookie node .agents/skills/igclass-conversion-audit/scripts/paper_check_audit.mjs <paperId>
   ```
   检查 `/paper-check/<subjectSlug>/<paperId>`：题目数与 JSON 一致；右栏 SVG 叠加查看器（answers.json 200、页面数/chip 数与数据一致、SVG 图全部 naturalWidth>0、点 chip 打开解析弹窗且 Esc 关闭）；卡片上方无原始 `item.title`（单小问题 `title` 是整段题干）；无 `___` 误渲染的 `<hr>`（venn 等非填空题型常见）；900px 窄屏长公式可横向滚动不被 `overflow-hidden` 裁切；单题与组合题子题提交的 `/api/igclass/answer` 请求都带 `practice:true`（脚本拦截请求，不写库）；`grid mode:'curve'` 用真实鼠标点击表格点，SVG `path[d]` 必须出现平滑 `C` 段而不是纯 `L` 折线；**解析（explanation）**：**逐小问全量**——每道题点 `Show answer`（组合题点底部 `Show all answers` 一次揭晓全部子题），断言初始页面文本不出现解析、`/api/igclass/scheme` 的 `scheme.explanation` 非空且与 JSON 一致、结果卡里每个小问都渲染出解析（`Explanation` 标签数 ≥ 有解析的小问数，且正文片段按“字母数字紧凑串”命中；泄露检查限定在本 section 揭晓前的文本，并排除整题所有小问的题干/官方答案）；之后逐题点 `Reset`/`重做` 恢复本地状态（`clearQuestionState`/`resetAll`，不 reload 整页，避免 SSR 重载超时）再做 practice 提交检查（报告 `checks.explanation`，含 `parts/questions/skipped/leaked/schemeNonEmpty/matchesJson/rendered/failures`，失败 flag：`explanation-leak`/`explanation-label-count`/`explanation-missing-in-scheme`/`explanation-not-rendered`/`explanation-mismatch`/`explanation-not-tested`）。
   - **逐题审核报告落盘（必做）**：通过页面题号导航（`[data-qnav]` → `[data-active-question]`，当前为单题视图）逐题核对 Q1..QN 的题干/小问渲染、QP/MS crop 加载、输入控件类型、Show answer 解析、原卷 QP/MS 对照（含讲义/图形/分值归属、Show that/Prove that 必须关键步骤分步填空且 MathLive 空按需、印刷图必须 PDF 裁图、stem 归属规则），并把格式化逐题报告写入 `modules/igclass/server/data/papers/<paperId>.md`（格式见「原则」中的硬规则）；报告中的结论要与实际页面/数据校验一致，已确认缺陷与误报分开列出。
   - 另用真实提交（practice 模式）核对至少一题能判对并且数据库 `igclass_attempts/progress` 行数不变；`IgclassQuestion.practiceMode` 必须贯通到 `IgclassComposite`（组合题子题在 `IgclassComposite.vue` 里自己调 `/api/igclass/answer`，只改顶层无效）。
   - 交互脚本必须先等 hydration（`!app.config.globalProperties.$nuxt?.isHydrating`）再点击，否则得到“点了没反应”的假结果。
   - **全题逐小问模拟作答（需要“全部题都验过”时必跑）**：
     ```sh
     QA_COOKIE=/tmp/qa<SUBJECT>.cookie node .agents/skills/igclass-conversion-audit/scripts/paper_full_attempt.mjs <paperId>
     ```
     从 paper JSON 的标准答案驱动真实控件（`fill` 文本框/MathLive `math-field`、`select` 下拉、`grid` 曲线/直线/顶点拖动、`venn` 区域点击、`transform` 类型+参数、`construction` 两半径+圆弧交点点击），逐个提交并断言：HTTP 200、`practice:true`、`recorded:false`、`correct:true`、`rate:1`、结果卡出现 Correct、`scheme.explanation` 与 JSON 逐字一致；输出 `tmp/qa-<SUBJECT>/full-attempt/<pid>-full-attempt.json`。
     - 该脚本会**真的**提交（practice），错答会写入管理员的错题本 `igclass_mistakes`（practice 只免 progress/exp/attempts）。答案来自 MS 时不应产生错答；若调试中出现 `rate<1`，跑完按脚本头注释里的 SQL 清掉本次新增的 `igclass_mistakes` 行，并用 `SELECT count(*) FROM igclass_progress/attempts/exp_log/mistakes WHERE user_id=<admin>` 对比基线。
     - 分量：0580_s26_11 基线 47/47 小问全 `rate=1`、0 flags（2026-12-27）。
     - **正反例都跑**：默认 `QA_WRONG=1`，脚本对每个能自动判分的小问再用错答提交一次，断言 `correct:false`、结果卡非 Correct（`wrongPassed/wrongChecked`）。`neg-error`/`wrong-pass` 都是真 flag；手作/self 评分题只跑正例并计入 `manualParts`。错答会写入 `igclass_mistakes`，跑完统一还原并复核：
       ```sh
       node .agents/skills/igclass-conversion-audit/scripts/qa_db_snapshot.mjs snapshot   # 跑之前
       node .agents/skills/igclass-conversion-audit/scripts/qa_db_snapshot.mjs restore    # 跑之后
       node .agents/skills/igclass-conversion-audit/scripts/qa_db_snapshot.mjs verify
       ```
       批量时每卷用重试包装（3 次，仅对超时/网络崩溃重试，已有 summary 就停），并发 ≤2–3，且不要与 OCR 批处理同时跑，否则 dev SSR 会拖到 30s+ 出现 `(no json)`。产物 `tmp/qa-<SUBJECT>/full-attempt/<pid>-full-attempt.json`，判读字段 `parts/autoParts/manualParts/positivePassed/wrongChecked/wrongPassed/negSkipped/flags`。
     - **负例覆盖必须算术闭合**：`wrongChecked + negSkipped == autoParts`，否则聚合要判 `incomplete`（历史上 `grid mode:'region'` 在被点区域全为期望区域时 `gridPlan` 抛 `region-all-regions-expected` 被静默跳过，`flags:[]` 但 `wrongChecked < autoParts`，14 卷各漏 1 个小问）。现行规则：
       - `region`：有非期望可点区域 → 点它；全部区域都是期望 → 点 `expectedRegions.slice(0,-1)`（非空真子集，判分 `got != want` 得 `rate 0`）；**只剩 1 个可点区域且即答案**时 UI 无任何可提交的错答（空选择不完整），抛 `region-single-option`，这是唯一允许计入 `negSkipped` 的原因（如 `0580_w25_11` 10(a)、`0580_s26_22` 12(b)）。
       - `hotspot`：期望区域外有未被 `anyOf` 接受的区域 → 点它；每个单区域都被接受（`anyOf` 列出全部单区域，如 `0580_s26_33` 5(b)）→ 点两个被接受的区域（`anyOf` 只含单区域，故判错）。

3.6. **原卷 PDF 图文直接抽取 + 渲染残余项兜底（取代截图法与旧 `paper_render_check.mjs`）**
   ```sh
   python3 .agents/skills/igclass-conversion-audit/scripts/source_pdf_extract.py <paperId> <q1,q2,...|all>
   node .agents/skills/igclass-conversion-audit/scripts/render_residual_check.mjs <paperId> all
   ```
   `source_pdf_extract.py` 直接从原卷 QP/MS PDF 读图文（**不再截图**）：用 overlay `part.qp.rects`/`part.ms.rects` 定位每题区域，QP 走 Vision OCR 缓存（`tmp/qa-<SUBJ>/ocr/<pid>.json`，缺页自动补）、MS 优先文本层（无文本层页回退 OCR `<pid>-ms.json`），QP 图形从 PDF 矢量层统计 drawing 路径/位图与墨迹 bbox 并从文本检测 `NOT TO SCALE`；输出 `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（`version:'v6-pdf-source'`，`qp_text`/`ms_text`/`figures`/`not_to_scale`/`flags`）并在 stdout 打印 QP、MS 逐行文本。电子题还原度按「DB `igclass_items` content/payload + 渲染代码 + 判分代码」静态判读（见文末 v6/v7）。`render_residual_check.mjs` 查静态判不了的纯渲染项（KaTeX 报错/原始 LaTeX、破图/SVG 不可见、文字被裁、越界、控件重叠、Submit 被遮、grid 过小/被挡、Symbols 条位置）→ `tmp/qa-<SUBJ>/render-residual/<pid>-q<N>.json`，有 flag 退出码 1、另存整题截图。原卷 OCR 用 `scripts/pdf_ocr.py <pid>`（macOS Vision accurate 档，默认缓存 `tmp/qa-<SUBJ>/ocr/<pid>.json`，`--force` 重跑、`--out-dir` 可改）：fast 档（0）会**整行漏掉**原卷数学行，例如 `0580_w25_21` p11 的 `19 Solve.` 与 `(1/3)^x = 9^{x+4}`。
   `QA_COOKIE=/tmp/qa<SUBJECT>.cookie node .agents/skills/igclass-conversion-audit/scripts/paper_check_audit.mjs <paperId>`（页面专项：title 残留/`<hr>`/窄屏裁切/practice 提交抽样/overlay chips/curve 平滑/逐小问 explanation）仍可作页面级补充。

3.7. **LLM 判分抽样（题库含 `kind:['ai']` 小问时必做）**
   - 全量结构：`paper_full_attempt.mjs` 输出 `llmParts` / `llmUiPresent`（只验控件）；`work-check.ts <SUBJECT>` 校验 AI 题结构与提示数据。
   - 真实接口抽样：旧 0580 脚本 `llm_audit_0580.mjs` 已删除（0580 无 `kind:['ai']` 小问，且脚本硬编码旧绝对路径）。含 AI 判分题的学科（0610/0460/0620/0455/0625/9618/0478/0510/0509）：按 `paper_full_attempt.mjs` 输出的 `llmParts` 清单对 `POST /api/igclass/answer`（`practice:true`）做正反例（正例按 officialAnswer+explanation，反例 `999991`），断言正例 `correct:true/rate:1`、反例 `correct:false`、`recorded:false`；注意限流（~30 次/分钟）与 502/429 重试；通用抽样脚本待补。
   - 若出现 HTTP 502 `Uncertain or inconsistent mathematics assessment`：检查 `aiGrader.ts` 的 `validCredits()` 是否把模型省略的 `confidence` 字段当不合法（应为 `confidence === undefined` 接受、有值时才校验 0.65–1）。
   - 剩余风险：`maths.sheets` 作图/过程题没有参考图答案字段，无法全量自动正例；报告写明抽样范围与未覆盖数量。

3.8. **图形来源/保真度审计（必做，2026-12-28 起）**
   ```sh
   python3 .agents/skills/igclass-conversion-audit/scripts/figure_provenance_audit.py --subject <SUBJECT> --out reports/<SUBJECT>-figure-audit.json
   ```
   判读：`svg-broken-stroke-attr=0`、`svg-hand-authored=0`（手工样例卷备案除外）、`figure-spec-replacement` 与 `figure-missing` 逐条对原卷 QP 页给结论（裁图 / 保留答题区 / 补图 / 确认误报）。然后对至少所有 `figure`/`stemFigure` 为新裁或可疑的题做**原页 vs SVG 渲染对照**（headless Chrome 截图或页面截图）：虚线、点线、圆点、箭头、坐标轴、标签、子图一个都不能少；不能只凭 `validate_paper.py` 或 overlay。
   用户报过的同类问题（见 `references/user-reported-issues.md`）必须全部复查并在报告写明每条的状态。

4. **抽检原卷，确认/排除误报**
   - 对文本缺陷抽 2–3 个用 PyMuPDF 读源 PDF，确认是抽取丢字形而非原题笔误；实例见 playbook。
   - 区分审计误报（`********`、代码块内 `# denotes`、题干词 `undefined`、synthetic label、hydration mismatch 等）与真实缺陷；在报告里单列。

5. **AI 分诊与可转换潜力**
   - 优先用该学科已有分诊脚本/分类器（如 `modules/igclass/scripts/cspapers/triage_9618.py`、`modules/igclass/scripts/igcse0620/review2026.py` 的分类规则）；`audit_subject.py` 的通用类别只是线索。
   - 报告各类别的小问数、分值分布，以及“1 分且答案 ≤40 字符、≤6 词、不含评分术语、非纯数字 1–4”的保守候选数；候选必须按 MS 逐题验证，排除 explain/draw/开放方案。
   - 同时核对代码是否已有对应控件/规则（`paperImport.ts`、`types/chemistry.ts`、`IgclassSelect.vue` 等），指出“控件存在但未使用”和“需要新控件”。

6. **写报告与产物**
   - 按 `assets/report-template.md` 写 `reports/<SUBJECT>-conversion-status.md`（或 `<SUBJECT>-batch-acceptance-report.md`）：结论摘要、覆盖、判分现状（小问与分值两口径）、验收结果、确认缺陷与误报、分诊潜力、下一步、产物与复现命令。
   - 单卷逐题审核报告：`modules/igclass/server/data/papers/<paperId>.md`（与题库 JSON 同目录，按 Q1..QN 固定格式；缺失视为未完成该卷审核）。
   - 统计用表，缺陷与名单用 CSV，附路径。
   - 结束后在 `.workbuddy/memory/YYYY-MM-DD.md` 追加简要记录。

7. **需要修复时**
   - 先读对应学科参考（`igclass-paper-conversion/references/` 下 0620/0610/0625/CS 等）；按 `igclass-paper-conversion` 的改库、生成器回归、Web 验收流程执行，再回来复跑本技能的盘点与 `grading-audit`。

## 参考

- 详细检查清单、命令、误报与各学科注意事项：`references/audit-playbook.md`（§8 为 2026-12 新增的页面级/交互验收必读；§13 为 2026-12-27 新增的“完整检查：原卷 PDF 对照渲染 + 全题正反答案”必读；§14 为 2026-12-28 新增的“0580 全库 LLM 判分 + 标签复检”必读）
- 报告模板：`assets/report-template.md`
- 用户反馈问题台账（每轮默认复查）：`references/user-reported-issues.md`；图形来源/保真度审计脚本：`scripts/figure_provenance_audit.py`
- 实际转换/修库技能：`../igclass-paper-conversion/SKILL.md`
- 已有报告样例：`reports/0620-conversion-status.md`、`reports/9618-batch-acceptance-report.md`、`reports/0478-*`

- **JSON 删题后查 DB 残留**：修改 JSON 移除题目后，不仅改文件，还要确认 `seedPapers()` 重入库会清理该卷陈旧行（`paperSeed.ts` 已补）；用 `API items.length = JSON questions.length = 页面 section 数` 复核；`paper-check` 索引的 `questionCount` 是原卷印刷题数（官方撤销题仍计入），不要和 JSON 题数差异直接判缺陷。
- **Unicode 数学符号必须能判分**：`formula` / `irrationalRange` 题的 `example`、`officialAnswer` 常见 `√17`、`π+1`；`igclassLatexToExpr()` 必须同时支持 LaTeX（`\sqrt`、`\pi`）与 Unicode（`√`、`∛`、`π`），判据是 `grading-audit` 的 `teacher-score`/`positive` 全部通过，且非法的有理结果（如 `√16+0.5`）仍被拒。
- **批量页面审计先确认脚本自身无索引 bug**：同一题多个 `.igclass-grid` 时按全部 grid 小问定位，不能按 curve 子集下标；出 flag 先看截图/前一个控件是啥，区分脚本误报与真实缺陷（2026-12-27 0580 全量复审经验）。

### 0580_m26_42 审核问题回写（2026-12-29，后续每卷必查）

本轮逐题审核（`0580_m26_42`）发现并修复/提炼的通用规则：

- **图文位置与原卷 PDF 一致（2026-12-30 更新）**：不再用 `figureFirst`/`stemFigure` 参数；展示图按原卷位置直接写进题干 content 的 Markdown 顺序（图在文字前/段落间/后，块级独占一行或与文字同行内联），共享图写进 `question.stem`、小问专属图写进 `part.text`；所有画图/答题控件固定渲染在题干之后。验收时对照 `/paper-check` 页面 DOM 顺序与原卷。
- **Show that / Prove that 统一改关键步骤分步填空**（取代旧 U-032 的 ai 规则）：多个 `formula`（MathLive）空 + `allowPartial: true` + `rubric.criteria`（`weight`/`requires`/`decimalBand`/`degrees` 等），题干保留 `Show that ...` 后按步骤补 `___` 提示行（**一步一行、单独成段**，不要把两个空放在同一行；页面需目视/量 DOM 确认逐行填写），`example` 给示例；范例 Q9(a) 2 空、Q11(a) 2 空、Q20(b) 3 空。不要再用 `{"kind":["ai"],"maths":{}}` 自由 Working 框或单个 regex 空吞全部过程。
- **印刷图必须原卷 PDF 矢量裁图，禁止 `figureSpec` 重画**：Q13(a) 原为手写 grid+shapes `figureSpec` 且缺区域 R 的灰/白对比，改为 QP p9 矢量裁图并删除 `figureSpec`。`figure_provenance_audit.py` 对题干没有 diagram/graph 等关键词的填空可能漏报，必须人工检查“填空 + `figureSpec` 且 `answerSpec` 无 grid/venn/numberline 等交互区”是否其实是原卷印刷图。
- **逐词原卷保真，不得添加原卷没有的词**：Q2 原卷 `ABC is a right-angled triangle.` 被写成 `Triangle $ABC$ is a right-angled triangle.`（多出 `Triangle`）；审核要逐词 diff 原卷 OCR/PDF 文本（不只是抽句/语义），修完同步 JSON→DB。
- **多空独立答案必须任意顺序匹配**：Q13(a) 三个不等式应允许学生把任意不等式填在任意空，`answerSpec.rubric.unordered: [[0,1,2]]` + 每个空 regex；必须实测所有排列与等价写法（如 `y>=(-1/2)x+2`、`y>=2-(1/2)x`），错误答案/缺空判错。
- **Show that 分步填空一步一行**：每个关键步骤单独成段/一行，一个空一行，不把两个空放同一行（Q11(a) `V-20=___` 与 `V=___` 必须分行；Q9(a)、Q20(b) 同理），页面需目视核对逐行呈现。
- **stem 归属**：只属于 `(a)` 的句子不得上提 `question.stem`；`(a)` 标号上方的图文必须上提 `question.stem` 的 content（文字+图一起，图直接写在 stem 的对应段落；不再用 `stemFigure`）。
- **过程分采集**：含 “You must show all your working.” 或 MS 含方法分（B1/M1 等）的题不能只留终答空（Q10(a) 5 分含 B1/B1/M1 过程分 → `ai` + `maths` 分步过程+终答，或按 Show that 规则分步填空；页面必须有过程输入）。
- **markscheme 逐字对照原 MS**：Q22(a) Answer 行曾 OCR/转写成 `6^{a-2}`（原卷 MS 为 `6^{n-2}`）；除 KaTeX 渲染检查外，还要核对符号、变量/字母、答案行本身。
- **判分等价写法**：正则要覆盖 MS 允许的 `oe` 写法（Q5(a) 补 `5:38 pm`、`17h 38 mins` 等，拒 `18 38`）；负号兼容 Unicode `−`（Q7(a)）；分数/小数/根式等价优先用 `formula`（Q17(a) `-3/4` 与 `-0.75` 判对）；Q13(a) 三个不等式空必须用 `rubric.unordered: [[0,1,2]]` 做无序匹配（学生任意位置写任意不等式都判对），并用 API 实测全部排列/等价写法；不要再按空顺序写死正则。
- **误报**：Q18(b) 的 `figure-missing` 为误报（`A histogram is drawn ... height ... is 14 cm` 是文字给定的假定直方图，原卷无印刷图），不要硬补图。
- **报告只写当前状态**：修复后同步更新 `modules/igclass/server/data/papers/<paperId>.md`，删除已解决项、通过详情和修复记录/“已修”字样；页面 `/paper-check` 标题栏「审核报告 / Audit report」按钮读取该 md。

### 0580 互动与证据回归

0580_s26_22 Q12(b)（QP 8、MS 13）及 0580_w25_11 Q10(a)（QP 6、MS 7）已修复单一可点区域。复测全选、反选、漏选、清空和触屏修改，前者还要检查沿用前问边界、涂去不需要区域及标 R。选项全正确导致无法生成反例时记缺陷，禁止跳过后计通过。

从根目录运行 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0580`，再加环境变量 IG_AUDIT_WIDTH=390 重跑。用源卷小问总数与唯一题码校验覆盖。隔离组件标准样例、实际页面触控、评分接口、真实模型结果分别留证。在 modules/igclass 配置 QA_COOKIE 为本地测试会话文件路径后，用 tsx 运行 scripts/igcse0580 下的 criteria-test.ts、drawing-test.ts、steps-test.ts 和 drawing-ui.ts。保存题码、预期分和实际分，勿保存凭据。抽样通过不能替代逐题验收。

### 旧卷（2022–2025）批量审核经验（2026-12-29）

- **批量脚本** `tmp/qa-0580/bulk/audit_bulk_one.sh <pid>`（render×2 / check×2 / full×3，**以产物 mtime ≥ 启动时间判成功**）；`xargs -P 3~4`，并行 >4 时 dev server 易崩。**完成判据看日志里的 `] render OK`/`] check OK`/`] full OK` 三行**——`DONE` 在 full 失败后也照样写入；`full OK rc=1` 表示脚本跑完但 `flags` 非空（必看 `flags`，不能当通过）。`tmp/qa-0580/bulk/grading_one.sh <pid>` 跑 `grading-audit/run.ts`（自带 vite 5173 + Chromium，独立于 dev server）。
- **dev server 守护**：`/tmp/igclass-dev-watchdog.sh` 以 `/api/health` + `lsof :3000` + pid 文件防重启用 `nohup pnpm exec nuxt dev --host 127.0.0.1 --port 3000`；后台跑 `while true; do zsh /tmp/igclass-dev-watchdog.sh; sleep 6; done`。宿主休眠/沙箱中断会让一批任务瞬间全挂（`ERR_NETWORK_IO_SUSPENDED`、`Brokered program policy check unavailable`、`Cannot find module tsx`、`ERR_CONNECTION_REFUSED`），醒来后按失败清单重跑，别信那批产物。`sleep` 超过 Bash 前台超时会被 SIGTERM(143)，监控用短 sleep。
- **审计脚本三处修正**：① `fillPlan` 对 `slots`（Venn/图内填空）正例错误地直接用了 regex 字面量（`if (slots) return b`）→ 删掉，走 `sampleRegex`/example；② `wrongFormula` 对开放判据 `rubric.criteria[].irrationalRange` 只做数字 +1（`\sqrt{150}`→`\sqrt{261}` 仍在 [10,20] 内被判对）→ 命中 irrationalRange 时负例返回 `'2'`；③ `grading-audit` 的 `inputs` 检查对 `example` 多元素（同一空多个可接受写法如 `["25.2","25.20"]`）报错——example 应与 blanks 一一对应（旧卷个别题 example 写了 2 个，属数据待整理）。
- **真 bug：`matchPrimeFactorisation` 不认 `\cdot`**（MathLive 输出 `3^4\cdot5^2`）：`parseFactorExpression` 的乘号归一化只换了 `\times|×|·`，补 `\cdot`（`types/mathsDeterministic.ts`），单测 `3^4*5^2`/`\cdot`/`\times` 均 true、错例 false。这是 `paper_full_attempt` 唯一命中的真实判分 bug（m25_32 Q19(a)）。
- **新发现系统性问题**：`grading-audit` 的 `missing-maths-background`（ai 小问 `.math-work .sheet img` 数≠`maths.sheets` 数）与 `image`（`<img>` naturalWidth=0）暴露旧卷 357 个 ai 分步小问（59 卷）的 `maths.sheets` 没有 figure/stemFigure 底图（如 m24_32 Q2(c)(i) 转换图、w23_22 Q15(b) Venn 图）；这是内容缺口，不应在报告中当作通过。
- **validate 与修复配套**：每轮修完先全库 `validate_paper.py`（问题数 264→17，余 17 全是旧 `blanks N vs M` legacy answerSpec 队列），再对改动过的卷重跑 render/check/full/grading；`synth-fixed-pids.json` 是 `sync_db_text` 的输入，改过文本/题干/图的卷都要加进去。

### 2026-12-29 用户 15 题反馈：审核必须新增的「答案规则/题型」检查

旧的三步实测只证明「页面能渲染、按 answerSpec 填能判分、错答案不给分」，**正例是从 answerSpec 自己生成的，所以答案规则写错永远测不出来**（5.80 被接受、4,4,4 被接受、0.75 被接受、10^12 显示错位、排序题被拆成 4 个文本空……全部漏过）。以后每卷审核必须加：

1. **答案对账**：把每个 part 的 `answerSpec.blanks` / `rubric` 与 `markscheme` 的 `**Answer:**` 行逐字对（数值区间上下界、正负号、指数、可接受等价写法）；对不上即缺陷。
2. **可输入性**：regex 出现 `√ ∛ π sqrt pi \\frac` 或「Give answer in terms of π / exact value」而 kind=regex → 缺陷（学生无法输入，必须 formula+MathLive；精确/小数双收用 rubric.awards anyOf expression+numeric）。
3. **符号/重复值漏洞**：负数答案带 `[-−]?`；同一 alternation 组重复（4,4,4）；区间下界过宽；用 `computeIgclassRate` 专门试这些反例（正号、边界小 0.01、重复元素、上下界）。
4. **formula 指数花括号**：blank 出现 `\^(?!\{)\d{2,}` 即 MathLive 显示错位。
5. **指令-题型匹配**：`in order`,`Shade`,`Construct`,`Draw a line`,`Measure` → 若 answerSpec 是 fill/blanks 而不是 timeline(order)/shade/grid/construction/ai 即缺陷；`needsDiagram` 题 figure 若是表格截图且 text 已有 markdown 表 → 多余表图缺陷。
6. **原卷截图 vs 自绘**：原卷已有图（figure 外链/内联）但答题区用无 `overlay:true` 的 figureSpec 自绘 grid → 判「未在原图上作答」。
7. **裁图完整性**：用 pymupdf `get_drawings()` + `get_text('words')` 全量核对图线与边角标签（s26_31 Q11 因只算线没算 B 标签漏裁）。
8. **验证手段**：改完用 `computeIgclassRate` 跑正反例矩阵；`sync_formula_db` 按 code 精确 apply 后 dry-run 0；浏览器用新单题页（`[data-qnav=N]` → `[data-active-question]`）截图确认。

全库扫描（本轮）：S1 formula 裸多位指数 9 处（已修）；S2 regex 含根号/π 16 处（3 已转 formula，余 ~12 入队）；S3 负数答案带可选符号 ~70 处（入队逐条核）；排序题 17 处已全部 timeline 化（s26_31 Q6 / s26_33 Q6 / w25_12 Q16 既有 + 2026-12-30 批量 14 处：m25_12 Q8/s22_11 Q6/s23_11 Q7/s24_12 Q4/s24_13 Q6/s25_12 Q9/s25_31 Q10/s25_33 Q21(a)(i)/w22_33 Q1(e)/w23_12 Q5/w24_33 Q2(b)/w25_31 Q5(b)/w25_43 Q8/m25_22 Q5；平台 **timeline/Ordering** 拖拽题型已验证，勿再误判为缺少题型；m26_32 Q13(a) 自构数字非排序不适用）；画图/shade/construct 被填空化 4 题 + 未用原图 overlay 2 题（待开发/标定）。

### 0580_m26_32 审核问题回写（2026-12-29，后续每卷必查）

- **图文位置逐段对齐原卷，不只「图在前/在后」三种**：
  - 首段→图→余下题干（如 Q2 `The diagram shows…` / 图 / `By counting squares…`；Q20 `正名+最长边` / 图 / `周长+求x`）：fill 用 `answerSpec.figureFirst: "split"`，`IgclassFill` 把首段放图上、其余段落（含填空）放图下；short-answer 已有 lead/rest 分段（m26_42 Q10）。
  - 图在指令上方（Q3、Q18(a) 坐标网格，Q9(a)(i) 时钟，Q16(a) 点阵图）：`answerSpec.figureFirst: true`，`IgclassQuestion`/`IgclassComposite` 对 `grid`/`dial` 把作答区（图）渲染在题目文字之前，文字移到作答区下方；`paperImport` 对 grid/dial 也要把 `figureFirst` 透传到 options，否则前端拿不到。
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
- ~~**共用同一图的小问要显式上提 `stemFigure`**~~（已废弃，2026-12-30 图文混排）：s26_11 Q3 (a)(b) 是同一张角图，JSON 两份重复 `figure`，已改为 `question.stemFigure` + 删两子题 figure + `carryStem:true`；`Q10` 原卷是「首句说明 → 54° 角图 → 完成理由句」，fill 用 `answerSpec.figureFirst:'split'`。
- **审核证据必须核对 DB 实际 payload，不只 JSON/生成报告**：s26_11 的 Q4/Q7 在 DB 与 JSON 不一致（DB 旧同步仍带 stem，JSON 无）；批量报告只读 JSON + validate 误报导致把 Q2 结构打 ✅、Q4 标 false positive。以后每套先 `sync_paper_full_m2642.ts <pid>` dry-run 看 JSON↔DB 漂移，再逐题看页面/DB；报告结论以真实页面与 DB 为准。
- **本卷回归**：validate 0 problems；浏览器 Q1/Q2/Q4/Q7/Q12/Q15 顺序/预览正常（0 console error）；`QA_ONLY_Q=1,2,3,4,7,10,12,15` 真实正反例 23/23 通过 flags 0；报告 `0580_s26_11.md` 更新（md5 `56bc0510307fe739f207684842ea3128`），Q7/Q12/Q15 子题预览列显式列出携带/不携带。


### 图文顺序（PDF 段落级）与「单套逐题审核流程 v2」（2026-12-30 s26_11 二次纠偏，后续每卷必查）

- **根因（为什么一直漏）**：旧流程的「结构归属」列由 `validate_paper.py` 计算，它只做文本上提/重复词启发式，**从不检查图在文字段落之间的位置**；批量报告生成器把 validate 0 条直接写成 `✅`，而实际页面渲染对普通文本 fill 题的默认行为是 **文字 → 输入框 → 底部图**（图落在答题框之后），与 QP 版面的「文字 → 图 → 文字/答题线」不一致，所以 Q4/Q10/Q20 这类题一路被打勾。
- **硬规则（已废弃，2026-12-30 图文混排后作废）**：~~普通文本 fill 带图必须显式 `answerSpec.figureFirst`~~——现改为把图按原卷位置写进 `part.text` 的 Markdown 顺序（`<svg>` / `<img>` / `![alt](url)`），不再有任何 `figureFirst` 参数。下列旧条目仅作历史记录：
  - `'split'`：图位于某段文字之后、后续文字/答题线之前 → 首段文字 → 图 → 其余段（含 `___` 输入）；渲染结果 DOM 顺序应为 `T:… | FIG | T:… | IN`。
  - `true`：图在本题所有文字之前（整图置顶，如 m26_42 Q2、m26_32 Q17(b)/Q25）→ `FIG | T:… | IN`。
  - 留默认（不写）：等价于 `T:… | IN | FIG`，图在答题框之后，只有原卷图确实印在答题线下方才成立，否则一律算错。
  - 复合题父图 `stemFigure` 由父级统一渲染在子题上方，子题自身 `figure` 仍按上面三条处理。
- **共享指令句随表/列表一起上提**：s26_11 Q7 的 `Find the probability the total is` 是 (a)(i)-(iii) 共用，必须进 `question.stem`（跟在结果表后面），子题只保留变化对象：`12.` / `5.` / `a number that is less than 20.`；不得在每个子题里重复整句。
- **存量风险提示（2026-12-30 图文混排后口径）**：不再有 `figureFirst` 未设的问题；图文顺序以 `part.text` / `question.stem` 的 Markdown 顺序为准，逐题用 `figure_order_audit.py` / `stem_figure_audit.py`（content 版）按原卷 OCR 位置核对；`content-order-mismatch` 才需要改 text 顺序，未核对前不得给「结构归属 ✅ / 通过」。
- **单套逐题审核流程 v2（每套按此顺序走，禁止用脚本批量结论代替）**：
  1. `sync_paper_full_m2642.ts <pid>` dry-run 看 JSON↔DB 漂移，有漂移先对齐（DB payload 才是页面真实渲染来源）。
  2. 渲染 QP PDF 每页为图片，**逐题**读原卷：数清每题的 文字段落 / 图 / 表 / 答题线 顺序，记录哪些句子属于父题干、哪些只属于 `(a)`、哪些是独立兄弟题。
  3. 对照 JSON：`question.stem`/`stemFigure`/`stemFigureFirst` 归属；`parts[].text` 是否重复父题干或指令句；`carryStem` 逐小问（引用父材料→true，独立题→false）；带图小问逐个定 `figureFirst`（split/true/默认仅在底部时）。
  4. 浏览器 `[data-qnav]` 逐题切题走 DOM 序列（`T:`/`FIG`/`IN`），核对每条小问的图文顺序；打开每个复合题子题 Preview 核对父题干携带；用 `paper_full_attempt` 跑该卷正反例（`QA_ONLY_Q` 可先跑改动题），flags 必须为 0。
  5. 重跑 `validate_paper.py <json>`、`grading-audit/run.ts <pid>`；更新 `<pid>.md`（md5、总览统计、逐题结论只写当前状态，不写修复记录）。
- **s26_11 复核结论（2026-12-30）**：Q2 原卷 p3 纯文字无图（用户所指「图在两段文字中间」实为 Q4(a)）；Q4(a)/Q10/Q20 已设 `figureFirst:'split'`，浏览器 DOM 顺序实测为 `文字 → FIG → 文字 → IN`；Q7 stem 收尾 `Find the probability the total is`，子题仅 `12.`/`5.`/`a number that is less than 20.`；全卷 47/47 正反例通过 flags 0，validate 0、grading 0，DB 已对齐；报告 `0580_s26_11.md` md5 更新为 `d872edf604e9da4d77e380374da907f7`。


### 图文顺序自动判定脚本与 s26 剩余卷批量复核（2026-12-30）

- ~~**脚本**：`.agents/skills/igclass-conversion-audit/scripts/figure_order_audit.py`（旧版：只读判定 + `--apply` 写回 `figureFirst`）~~——2026-12-30 已改为 content 版只读审计（content 图顺序 vs OCR，见文末「图文混排 content 口径」；`--apply` 已移除）。
- **原理（零图片 token）**：OCR 缓存每行文字带 pt 坐标（页顶原点），内联 SVG 的 `viewBox` 与 `<img src="/igclass-assets/...">` 外链 SVG 文件里的 `viewBox` 也是同一套 pt 坐标；先用 overlay 各小问 `anchor.y`（≈ 分值/答题线）切出本小问纵向区间并叠加 QP 裁图矩形，过滤题号/标号/页眉/图内标注后，把图上方、下方的 OCR 行按词重合度（占比 ≥0.5）分配到 `text` 的 `\n\n` 段落：
  - 0 段在图上方、有段在图下方 → `figureFirst: true`（图在全部文字前，如 s26_21 Q4/Q7/Q15/Q23、s26_23 Q3/Q15/Q19/Q20/Q23/Q28、s26_33 Q10/Q22、s26_42 Q1/Q11/Q20、s26_43 Q17/Q21）。
  - 第 1 段之后、后续段之前 → `figureFirst: 'split'`（首段 → 图 → 其余段，如 s26_12 Q4/Q20、s26_31 Q5/Q15/Q17/Q26/Q28、s26_32 Q8、s26_43 Q10）。
  - 图在文字之后、仅剩纯答题空段 → 也是 `'split'`（如 s26_12 Q20）。
  - 同一图片在多个小问重复出现 → 不走自动改，先修结构（上提 `stemFigure`）。
  - 第 1 段之后但后续还有多段的需求（图夹在第 N 段后）当前 `'split'` 只拆首段；s26_32 Q8(a) 通过把图上方相邻两段按单 `\n` 合并成一段解决；以后遇到同类可继续合并前导段或再扩展数值型 `figureFirst`。
- **（历史记录，已废弃）`figureFirst` / `bodyFirst`**：2026-12-30 已从数据与代码全部删除；画图/交互控件固定排在题干（含题干图与文字）之后，图文上下位置由 content Markdown 顺序表达，不再用 `figureFirst`/`stemFigureFirst`。
- **s26 其余 10 套本轮结果**：自动判定写回 36 个小问 `figureFirst`（s26_12 3、s26_13 1、s26_21 4、s26_22 1、s26_23 6、s26_31 6、s26_32 3、s26_33 6、s26_42 3、s26_43 3）+ hotspot 5 个；结构手工修 4 题：s26_13 Q3（共享句+图进 stem/stemFigure、`stemFigureFirst:true`、子题只留 `**the line $AB$**` / `**the shaded region.**`、carryStem 均 true）、s26_13 Q14（`The diagram shows a right-angled triangular prism.` + 图进 stem/stemFigure，子题删重复图、carryStem 均 true）、s26_31 Q11（scale 两句+图进 stem/stemFigure、子题只留 Measure bearing / Find actual distance、carryStem 均 true）、s26_43 Q10（`Llew cycles to school.` 进 stem，(a) carryStem true + split，(b) carryStem false）；s26_32 Q8(a) 合并前导段。**s26_11 判定与现状完全一致（0 改动）**。
- **JSON↔DB 漂移**：同步 10 套共 51 行（含本轮修改 + 旧漂移：s26_23 Q2(b)/Q15(a)/Q22(a)(i)/(a)(ii)、s26_31 Q10(b)、s26_13 Q3 的 difficulty）。每套先 dry-run 看 PATCH 清单再 `--apply`（备份 `backup-db-<pid>-reportfix.json`，旧的先复制成 `-s26audit-pre.json`）。改 JSON 后必须重新 sync，否则页面读 DB 仍是旧结构。
- **validate 6 条 context-not-hoisted 均为误报**：s26_13 Q15、s26_21 Q10、s26_22 Q14、s26_33 Q8、s26_42 Q7、s26_43 Q19 都是 (a) 自带完整场景（不同餐厅/不同投资/不同数列），(b)(c) 各自另起场景，不应上提；validate 只因共享高频词（pizza/invests/sequence）报错。判定标准仍是后续小问是否引用 (a) 的上下文内容。
- **s26_32 原名卷报告的 Q8/Q20/Q26 本轮也补上了显式 `figureFirst`**（此前 m26_32 审核漏了这三个默认底部图，脚本首跑即标出），说明旧检查确实无法替代这个脚本。

- **全卷正反例脚本与 timeline**：`.agents/skills/igclass-conversion-audit/scripts/paper_full_attempt.mjs` 还是旧版「每页 cards 数量」选择器，在 paper-check 单题视图下全部报 `cards qN: 0 != N`（0 通过）；当前以 skill 版 `paper_full_attempt.mjs` 为准（旧 `_m2642` 副本已删除），本轮已给它补上 `timelinePlan`（`answerSpec.timeline.answer` 顺序，错答交换前两个条目的 `[data-orig]` 行拖拽），s26_31 Q6(a) 与 s26_33 Q6(a) 已通过。若沿用技能版脚本，需先把选择器改到 `[data-qnav]` / `[data-active-question]` 单题视图。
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

1. **原卷 PDF 图文直接抽取脚本** `.agents/skills/igclass-conversion-audit/scripts/source_pdf_extract.py <pid> [q1,q2,...|all]`（2026-12-31 v7，**取消截图**）：不打开浏览器、不生成图片；用 overlay `part.qp.rects`/`part.ms.rects` 定位每题 QP/MS 区域，从原卷 QP PDF（Vision OCR 缓存）与 MS PDF（文本层优先、无文本层页回退 OCR）直接抽取逐行文字与坐标，并从 QP 矢量层统计 drawing 路径/位图/墨迹 bbox、检测 `NOT TO SCALE`；每题输出 `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（`version:'v6-pdf-source'`）并打印 QP/MS 文本。旧 `dual_view_check.mjs`（QP+MS 源图列截图）已删除。
2. **MS 逐题对照清单** `.agents/skills/igclass-conversion-audit/scripts/ms_checklist.py <pid|--all-0580>`：导出 `tmp/qa-0580/ms-checklist/<pid>.md`（题号/小问/分数/officialAnswer/MS Answer 行/解析有无/标记），自动标记 `no-explanation`、`no-markscheme`、`no-ms-answer`、`ans-ms-mismatch`、`marks-mismatch(part vs **Marks:**)`；配合 `dual_view_check.mjs` 的 MS 源图列逐题核对措辞/单位/accept/guidance 与解析步骤。全库首跑：0 条缺解析/缺 MS；`ans-ms-mismatch` 504 条多为旧卷 MS `**Answer:**` 行只写中间步骤/oe 的启发式误报，仅作候选；`marks-mismatch` 12 条（如 s22_32 Q1(c)(ii)、s23_31 Q10(a)、s24_32 Q24(a)、w22_31 Q1(a)/Q29(a)、w25_21 Q8(a) 等）待对照 MS 裁图人工定性，不能直接当错误。
3. **作答态人工视角检查**：脚本 `paper_full_attempt` flags 0 之后，对结构改动题/点名题用 `QA_SHOTS=1 QA_ONLY_Q=<题号>` 生成逐小问“作答后”截图，人工看控件可操作、提交按钮未被遮挡、图上输入框/画板位置正常、解析与 MS 可展开、预览弹窗可作图。脚本正反例只证明“能判分”，观感/可作答性必须人看。
4. **报告题号直达链接**：全部 127 份 `0580_*.md` 矩阵的题号列已改为 `[Q12](http://localhost:3000/paper-check/igcse-0580/<pid>#12)` 形式（`/tmp/gen_0580_reports.py` 已同步），用户点一下就到对应题。

**收尾清单更新（每套必做）**：`sync dry-run=0` → `figure_order_audit` + `stem_figure_audit` 无差异 → 改动/复杂题 `source_pdf_extract.py` 直接抽原卷 QP/MS PDF 图文对照，并读 DB question 数据 + 渲染/判分代码确认还原度（不再截图）→ `ms_checklist` 无真实异常（有标记看 MS 裁图）→ `paper_full_attempt` flags 0（必要时 `QA_SHOTS=1` 看作答态截图）→ 报告链接/md5/统计更新。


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


## 22. 全库 0580 图文顺序/题干归属批量修复（2026-12-30）

目标：对全部 127 套 0580 批量跑 `figure_order_audit.py` / `stem_figure_audit.py`，高置信项自动修复并同步 DB、报告中体现。

### 已应用（有效、已同步 DB、validate 回归）
- 小问级 `answerSpec.figureFirst`：250 处候选中 **200 处生效**（154 `true` + 46 `'split'`），作用于 96 套卷。
- 题干级 `stemFigureFirst`：20 处（19 题 Figure 显式、`true`/`split`）。
- 另：重复同图上提 `stemFigure` 29 题 / 22 卷；剥离重复小问标号 164 处 / 7 卷（见前文）。
- **关键教训：`figureFrom` 共享图会被 importer 提升为 `stemFigure`**（`paperImport.ts` hoistFigure），挂在被引用源小问上的 `figureFirst` 不会生效（inert）。批量应用后必须用与 importer 相同的 `figureFrom` 复制逻辑判断 hoisted，**回退了 50 处 inert 变更**（37 `true` + 13 `'split'`，涉及 37 卷），否则报告会显示已改而页面无变化。
- **补充结构修复**：扫描「显式 `question.stem` 非空、无 `stemFigure`、单张小问图」题，用 `stem_figure_audit.audit_stem` 对合成 `stemFigure` 判定；将 **17 题**子题图提升为 `stemFigure` 并按 OCR 结论写 `stemFigureFirst`（14 卷），并清掉指向源小问的 `figureFrom` 与源小问 `figureFirst`。例外：`w25_41 Q5`（作图 construction 的 part 图，不能上提）、`w23_42 Q8`（图旁文字同行）留给人工。
- 回归：全量 validate 仍只有原有 16 条 legacy `blanks 0 vs N` + 7 条已定性 `context-not-hoisted`（m26_12 Q27 为把 stem 回到 (a) 后的预期提示）；DB dry-run 127 卷 0 漂移。抽检 8 套代表题 `paper_full_attempt_m2642.mjs` 正反例 flags 0（s25_13 Q9/15/21、m25_12 Q12/14、s26_43 Q10、s26_31 Q9/15、w25_32 Q10/19/24、s22_12 Q6、m23_12 Q10、s25_33 Q22/23）；dual_view 抽检 split / stemFigureFirst 渲染与原卷一致。
- 报告：111 份未审报告由 15 列升级为 17 列（新增「题干归属」「图文顺序」按当前 JSON 重算、md5 同步、列说明与批量修订说明）；已审 16 份同步 md5，并修正 m26_42 Q10 由 true 改 split 的单元格。

### 未解决、留人工队列（`tmp/qa-0580/figure-order/manual-queue-2026-12-30.md`）
- **`figureFrom` 结构归属类**：33 卷 / 45 题高置信候选（图实际印在 (a) 文本下方/属于 (b) 等嵌套小节，但数据把图挂在 (a) 且其他小问 `figureFrom` 引用 → importer 提升成题干图放到最上面，顺序仍错；不能只改 figureFirst，需要把图移到正确小问并处理重复题干句）。另有 ~191 行 manual。
- 小问级剩余 `manual` 412 题 / 低置信 172 题；题干级 `manual` 23 题 / 低置信 23 题（多为非内联 SVG、OCR 公式对不上、图旁双栏等）。
- `0580_s24_41` DB 旧代码命名（`s24-41-qN`）导致 sync 0 行，仍待迁移确认。
- 新 UI（`PaperCheckPaperView.vue`）题号从 `[data-qnav]` 按钮改为 `[data-qnav-select]` + hash `#N` 自动定位；旧脚本 `dual_view_check.mjs` 需跟进，`tmp/paper_full_attempt_m2642.mjs` 已兼容 hash 切换。


## 23. 2025 年 28 套逐套审核新增问题类型（2026-12-30 下午）

按「一套一套、按 PDF 顺序、逐题对照 QP/MS 裁图」审完 2025 年全部 28 套（m25 4 + s25 15 + w25 11 含已审 w25_11），本轮新增/固化的检查点：

- **作图/标记/涂色题被改成文字填空（最高频，12 题）**：`draw/mark/construct/shade/draw a ring around` 这类原卷任务不能做成 `___` 填空或正则，必须换作答层：
  - 图/网格上画线、标点、构造、画展开图 → `answerSpec:{kind:['ai'],maths:{sheets:[[w,h]]}}` + `part.figure`（单个 `<svg>`，尺寸=原图 viewBox 宽高）；text 只保留原卷指令句，**删掉臆造的补充句**（如 m25_12 Q10(b) 的 `Number of squares to shade = ___`、w25_33 Q2(b) 的填空）。例题：m25_12 Q10(b)/Q14(c)、m25_42 Q8(b)、s25_31 Q13(a)、s25_32 Q11(a)、s25_33 Q16(c)/Q18(b)、w25_32 Q15(a)、w25_33 Q2(b)、w25_43 Q4(a)。
  - 网格涂色 → `answerSpec.grid{mode:'shade',count:N}`（m25_12 Q10(b) 原为填空）。
  - `Draw a ring around ...` 选项题 → `kind:'select'` 多选项（accept 用 LaTeX 原串），不要用 regex 做单选（s25_13 Q10(a)、w25_43 Q9(a)）。
  - AI 作图小问在 `paper_full_attempt` 只记 `LLM` 行、不进 auto 正反例；validate 0 不代表作答可判分，仍要确认 `MathsWork` 能提交。
- **Show that / Prove 必须分步 formula**：单一 regex 空或单空 form 不通过 `has_show_nonstep`；统一改 `answerSpec:{kind:['formula',...], blanks:[...], example:[...], allowPartial:true, rubric:{criteria:[{weight,requires:[i]}]}}`，text 里写出中间步骤引导句 + `___`，答案保留足够精度（如 w25_42 Q7(a) 用 `decimalBand` 3 空 25.13/13.02/12.11）。本轮 17 题：m25_12 Q14(b)/Q25(a)、m25_22 Q10(a)/Q18(a)、m25_32 Q21(a)、m25_42 Q17(b)、s25_21 Q21(b)、s25_33 Q21(a)(ii)、w25_22 Q19(a)/Q23(a)、w25_31 Q12(a)、w25_32 Q28(a)、w25_41 Q14(a)/Q24(b)、w25_42 Q7(a)/Q16(a)。
- **grid（overlay）/dial/hotspot 交互小问必须有底图**：`part.figure = question.stemFigure`（字符串相同）否则页面不显示底图、grading 报 `grid`/`positive` issue。本轮补：s25_12 Q4(b)、w25_31 Q1(b)/Q12(b)（dial 饼图）、w25_12 Q5(a)、s25_31 Q5(b)、w25_13 Q1(b)。importer 对这些 kind 不提升 stemFigure，不会被 hoist 掉，复制即可。
- **重复打印 figure**：图片已由 stemFigure / grid 渲染自带时，子题上残留的 `figure` 会渲染两次（m25_12 Q5(b)、s25_22 Q1(b)、s25_23 Q6、w25_12 Q7(a)、w25_42 Q11 整页大 stemFigure）；删子题 figure 并视情况扩 `answerFigure` viewBox（m25_12 Q5(b)）。
- **裁图缺边/缺标签**（用 `crop_figure.py --list` 查 bbox 重裁）：m25_22 Q13（完整圆柱+NOT TO SCALE）、s25_43 Q26（左侧 y 被裁）、w25_33 Q9(a)（坐标网格 −5..5）、w25_41 Q29（三棱柱图），重裁后若图应共享用则升 `stemFigure`+`stemFigureFirst:true`。
- **题干归属（公共材料/图入 stem）**：数字列表、行程序说明、平行线说明、比例尺说明、A/B 分解式、情境句等入 `stem`；有图的（比例尺/袋子/坐标轴/柱状图）入 `stemFigure` + `stemFigureFirst`（`true` 或 `'split'`，split 需题干分两段 `\n\n`）；子题去前缀、`carryStem:true`；**独立小问用 `carryStem:false`**，写在 (a) 下方/内部的句子要留在 (a) 不要上提（s25_31 Q22、s25_42 Q17、s25_23 Q24(a)(ii)）。validate `context-not-hoisted` 对词面重合题（s25_31 Q22、s25_42 Q17）是误报。
- **图文顺序**：小问级 `figureFirst:true` / `'split'`（split 要求题干分两段，首段与余段用 `\n\n`；m25_12 Q25(a)、m25_22 Q6/Q7、s25_41 Q20(b)、w25_23 Q4 `split` 等）；题干级 `stemFigureFirst:true/'split'`。注意 `figureFrom` 源小问的 `figureFirst` 会被 importer hoist 成 stemFigure 而变 inert。
- **validate 剩余 3 条已定性**：s25_31 Q22、s25_42 Q17（context-not-hoisted 误报）、w25_21 Q20(b)(i)（legacy blanks 0 vs 5，空在树状图里）。
- **收尾复核**：28 套 validate / grading-audit / figure_provenance_audit / paper_full_attempt（含 `QA_ONLY_Q` 复核改动题，注意会覆盖 full-attempt 产物要备份恢复）/ DB dry-run 0 / 报告 17 列与 md5 全一致。报告生成器 `/tmp/mk_review_report.py <pid> [override.json]`。
- **dev 服务器**：新 UI 下切题用 `#N` hash；`pnpm dev` 易因 Chrome 僵尸挂起（`ECONNREFUSED`、`locator.click Timeout`），先 `pkill -f playwright_chromiumdev_profile; pkill -f "nuxt.mjs dev"; pkill -f "@nuxt/cli/dist/dev"` 再重启，`curl --retry 30 --retry-delay 2 --retry-connrefused http://127.0.0.1:3000/api/health` 等就绪；`timeout` 命令在 zsh 不存在。


### Report issue 复核与修复（2026-12-30 13:05）
- 查最新 report：`igclass_item_reports ORDER BY created_at DESC`（node pg 脚本，项目节点无 psql）。最新 #6 item 330769 = `0580-w25-11-q2`：用户指「普通画图题怎成简答题？有 grid 题型为何不用」「原卷图在上、文字在下，报告却打钩」。
- 核实属实：DB 子题 type=`short-answer`（ai kind→简答）；dual-view QP 裁图证实圆图在题干文字上方（JSON 有 stemFigure 无 stemFigureFirst）；旧报告 图文顺序写成「(a)文字→图；(b)文字→图」且满分。修复：Q2(a) `grid:lines + through/onCircle`（任意直径约束）、Q2(b) `grid:point + onCircle + count:1`，`question.stemFigure=圆图` + `stemFigureFirst:true`；新增约束判分见 paper-conversion skill 同日条目。
- 验收：validate 0 / grading 0 / 全卷 flags 0（auto 45 + AI 2）/ DB dry-run 0 / dual-view DOM：`FIG→题干文字→(a)(b)`、hint 正确 / 报告 Q2 行与 md5 更新。
- 教训：报告里「图文顺序」由 `own_img()` 按 JSON 推，容易被「有 stemFigure 但没写 stemFigureFirst」骗过；逐题看图时 stemFigure 的原卷上下位置必须与 `stemFigureFirst` 核对，报告 ✅ 不能代替原卷对照。AI 作图题先确认能否用 grid 约束确定性判分（grid 是 DB type=grid，AI MathsWork 是 short-answer）。


### 2025 报告 issue 复核（2026-12-30 13:50）：为什么审核没发现、报告却全打钩
- 用户连报 w25_12 Q5/Q9/Q13、w25_13 Q21/Q22 五题（item 330801/330805/330809/330844/330845）全部属实：① 原卷印在 (a) 之前的公共句被留在 `part(a).text`（`The diagram is made from equilateral triangles.`、两行温度数据、`These are the first four terms of a sequence. ...`）；② 单小问题干图丢失（`paperImport` 单小问分支漏掉 `question.stemFigure/stemFigureFirst`，w25_12 Q13 三棱柱、w25_13 Q22 坐标图；同类 s25_11 Q15 也漏）。
- 根因（必须记住）：旧报告的「题干归属/图文顺序」是 `own_img()` 从 JSON 反推的自动值，validate 0 就写 ✅；`figure_provenance_audit` 只看 JSON 字段；`grading-audit`/全卷正反例只验输入控件与判分；**没有任何一步逐句对照 OCR 行与原卷**。所以 JSON 本身归属错就会一路绿灯打钩。报告列只能当摘要，不能当核对证据。
- 新增 `.agents/skills/igclass-conversion-audit/scripts/stem_text_audit.py`（`--all-2025`）：用 OCR 行坐标取每道复合题 `(a)` 行以上的印刷行，与 part(a).text 各前缀段比对（内容词覆盖 ≥0.7 且不在 question.stem）报 `stem-in-a`；表格 Markdown 段跳过。OCR 会把题号 13 误识成 `(a)` 等，候选必须裁图目视确认。
- 按此全扫 28 套 2025，共修 22 套约 50 题：公共句/表/图/指令上提 `question.stem`（含 `Find the value of`、`Work out.`、`Solve.`、`Simplify.`、`Factorise.`、`Calculate.`、`Write down`、`These are...`、`Mai buys two batteries...`、`Line L is shown on the grid.`、`A school records...`、`The diagram is a garden...` 等）；共享图从 part(a) 移到 `question.stemFigure` + `stemFigureFirst:true`（s25_41 Q17/Q20、s25_42 Q13、w25_13 Q10、w25_33 Q5/Q16）；独立子题标 `carryStem:false`（s25_41 Q20(b)、w25_31 Q5(b)）；删除臆造句（m25_22 Q6、s25_33 Q2、s25_42 Q4、w25_43 Q3 括注、w25_32 Q12 `The circle shows the start...`、s25_11 Q15 编造的 cuboid 尺寸句）与重复上下文（w25_32 Q14 (b)(c)）；w25_21 Q20 上一轮误把 (a) 首句提进 stem 的回归也一并修回。w25_12 Q13/s25_11 Q15 删除与 `figureSpec` 重复的整张空白网格 `part.figure`（避免双层网格）。
- 验收：24 套 validate 0（仅 s25_42 Q17 误报、w25_21 Q20(b)(i) legacy）、grading-audit 全 0 issue、DB dry-run 0；报告用旧表 override（保留图片列注释/难度/结论/额外要点）重生成，md5 全部更新；w25_12 全卷 46/46 flags 0，w25_13 Q9/Q10 正反例通过（dev 服务在批量跑时崩溃导致其余整卷重跑未完成，以 grading-audit 为准）。
- importer 修复：`paperImport.ts` 单小问分支现在带 `question.stemFigure/stemFigureSpec/stemFigureFirst` 与 `question.stem` 合并标题；`IgclassQuestion.vue` 独立题新增 stemFigure 渲染（true=图上文下；'split'=首段→图→其余段；默认 文→图），composite 不重复渲染。


### 硬规则（2026-12-30 14:00 用户明确要求）
- **处理 report issue 只改被报的题、只验证被报的题**：禁止因 issue 修复重跑整卷 `paper_full_attempt` / 全卷 grading 重测（用户明确批评浪费时间）。流程：备份该卷 JSON → 只改对应题 → validate 该卷 → `sync_paper_full`（只同步漂移行）→ 仅对报的题跑 `dual_view_check.mjs <pid> <q>` + `QA_ONLY_Q=<q>` 正反例（备份/恢复 `-full-attempt.json`）→ 只更新报告里该题行与 md5。其它题不动、不重测。
- **报告里的 ✅ 不能再用 JSON 反推自动打钩**：只有经过原卷 OCR/裁图逐句核对的结论才能写 ✅；未核对就写 `未复核（JSON 自动推断）` 或留空。报告生成器 `own_img()`/`fmt_types()` 只是结构展示，不得当作审核证据。旧报告里批量生成的 ✅ 一律视为不可信，需逐题补核。

- **0580 short-answer 画图/证明收口（2026-12-30 晚）**：0580 的 short-answer 中画图/标注/作图/涂色一律改 `answerSpec.grid` 规则判分（overlay point/line、shade count+blocked、region cuboid/prism net、curve sketch、onCircle radius/rightTriangle），Show that/Prove that 改分步 formula 空；不再保留 AI maths 作图。2025 已清零（新增约束单测见 modules/igclass/test/contentGrading.test.ts）；旧卷 2022-2024 待迁移。


### 双栏对照截图 v2（2026-12-30 14:30）：两列完整版 + 报告「是否对照截图」列（注：已被 v4 三列版取代；三列法又于 2026-12-31 取消，现仅取 QP+MS 源图列，见文末 v6）
- 当时 `dual_view_check.mjs` 为两列输出（左=电子题初始态整体渲染，右=QP+MS 裁图合并一列）；输出存 `tmp/qa-0580/dual-view/<pid>-q<N>.png`（`tmp/` 已被根仓库 `.gitignore` 忽略，不进 git）。
- 报告第 17 列「是否对照截图」（共 18 列）规则已更新：现在要求三列（含最左 Show answer 后状态）才算已对照，见文末 v4。


### 整套卷审核规则（2026-12-31 v7：直接从原卷 QP/MS PDF 抽图文，取消一切截图）
- 用户要求「审核整套卷」时：对**每一题**用 `source_pdf_extract.py <pid> all` 从原卷 QP/MS PDF 直接抽取图文（`tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`，`version:'v6-pdf-source'`，`flags=[]`），对照 QP 文本行/图形统计/NOT TO SCALE 与 MS Answer 行；**不再截图**（旧三列/源图列截图脚本 `dual_view_check.mjs` 已删除）。题目还原度按「DB `igclass_items` 的 content/payload + 渲染代码 + 判分代码」逐题静态判读；可用 `validate_paper.py` / `explanation_standard_audit.py` / `grading-audit` / `paper_full_attempt` / `render_residual_check` 佐证。
- 报告「是否对照截图」列（列名保留）：有 `v6-pdf-source` 且 `flags=[]` → `✅ 已提取原卷 PDF 图文（v6）`；`flags` 非空 → `⚠️ PDF 图文抽取有缺项`；只有旧 v5 `dual-view/*.json` 截图 → `⚠️ 旧版源图列截图`；无 → `— 未提取原卷 PDF 图文`。
- 「整套卷」与「issue 单题」不同：issue 只改/只验那一题；整套卷才全卷逐题复核（但仍不要连带重跑全卷答题回归，除非用户要求）。


### 0580_w25_23 整套逐题双栏截图审核（2026-12-30 15:00，新流程首跑）
- 29 题全部生成两列截图（tmp/qa-0580/dual-view/0580_w25_23-q1..q29.png），逐张对照 QP/MS 发现并修复 8 题：Q3（3 个无标签空白→展开图 slots，按 PDF 方块中心算 x/y/w）、Q4（缺 5×19 小矩形图；Fill 仅支持单图，用嵌套 SVG 合并小图+大图，figureFirst:'split'）、Q8（向量 DE 定义上提 stem，删 (c) 重复）、Q13（裁图含题号“13”字形残留，按 transform matrix 删 2 个 `<use>`）、Q15（Factorise. 上提 stem）、Q17（曲线网格缺 width/height 退化成细线且与印刷网格重复：删 figure、figureSpec 设 600×340、删 shapes O）、Q18（公共句上提 stem，去掉改写句）、Q24(b)（补矩形图+figureFirst，删臆造句“A rectangle has sides…”）。
- 截图脚本增强：`captureFull` 隐藏 fixed/sticky 站点导航与浮动按钮、按元素高度临时放大 viewport 再整元素截图，解决高题左栏出现页头/浮钮；整套 29 题一次调用若中途 hash 导航销毁上下文，已加 evaluate 重试。
- 报告：新增「是否对照截图」列并全部标 ✅ 已对照；报告注明 w25_23 MS overlay 仅 Q22-29 有裁图（Q1-21 右栏 no MS crop 待补 overlay）；Q4 合并图后 P2 位于大图前，属 Fill 单图机制限制；Q17 负例仅 0.9655 非满分（flags 0）。验收：validate 0、grading-audit 47/0、DB dry-run 0、8 题 QA_ONLY_Q 正反例 flags 0。


### 双栏截图 v3（2026-12-30 15:25）：复合题子题单独渲染展开 + 图像型 MS 页补全（列布局历经 v4 三列→2026-12-31 取消，现只取源图列；展开子题与 MS 补全规则继续有效）
- `dual_view_check.mjs` 在截图前把 `PaperCheckCompositeDetails` 的 `<details data-composite-details>` 全部 `open=true`，等内部图片加载后再整题截图：左列现在同时包含「复合题主视图 + Show each sub-question separately 的每个子题独立渲染」，可一次核对子题 preview 的 stem/figure/previewStem 是否合理。`captureFull` 隐藏 fixed/sticky 站点浮层、按元素高度临时放大 viewport；`goto` 用 `domcontentloaded` + 120s 超时（dev 首次编译慢），active 取值失败会重试，seq 遍历加空节点防护。
- 扫描版 MS PDF（如 `0580_w25_23_MS.pdf` 第 4-8 页是 2332×3298 图像，无文本层）：`build_ms_svg.py` 的 `find_tables` 只能匹配有文本层的末页（原仅 12/47 parts）。补全方法：用 fitz 以 matrix 3x 渲染 MS 页 → PIL/numpy 暗像素投影找横向/纵向表格线（阈值：横线 dark>页宽50%，竖线>表高60%）→ 行带 y=线中心/3、x=最左/最右竖线/3（w25_23 为 x0=72,x1=539.3）→ 按行顺序映射 JSON parts（注意 Q16 一 part 对应 3 个连续行，给一个跨 3 行 rect 或用 rects 列表）写入 `part.ms.rects` → 用 `doc[pno].get_svg_image(text_as_path=True)` 生成 `p06-p08.svg.gz`。w25_23 补全后 MS 覆盖 47/47，左右截图右栏正常显示 MS。


### 裁图边缘核对教训（2026-12-30 15:32，0580_w25_23 Q1）
- Q1 双栏截图初看以为正常，用户指出左侧三角形右顶点被裁掉、且少了 NOT TO SCALE：原 figure viewBox x 144..398，但真实图形 draw bbox 156.6..417.6、NOT TO SCALE x417.9..456.6 → 裁窄了约 20pt；此前图审 `figure-ink-cut` 曾标出该题，报告却写成「ink-cut 误报」放过了。教训：**图审的 ink-cut/text-cut 候选不能靠“看起来差不多”批量判误报，必须放大到边缘看顶点/标注是否被切**；重裁用 PDF drawings 的真实 bbox 加边距（Q1 重裁区域 150,100..464,190）。


### 双栏截图提速（2026-12-30 晚）：单页多次切题 + 事件等待替代固定 sleep
- `dual_view_check.mjs <pid> <q1,q2,...>`（可一次传全部题号）：整个进程只 `page.goto(BASE + '/paper-check/igcse-0580/' + pid + '#' + qlist[0], { waitUntil: 'domcontentloaded', timeout: 120000 })` 一次；之后每题在循环里先同步 `page.evaluate` 读 `[data-active-question]` 的 `data-active-question`（读不到最多重试 3×300ms），与目标题相同直接截图；不同才 `location.hash = '#' + q` 并等 active 切到该题（最长 6s），失败才回退整页 `goto`（hash 导航会销毁 evaluate 上下文，须 try/catch 重试）。切换后 `page.waitForFunction` 等：active 题文字非空、内部所有 `img`（含 `[data-qp-crop] img, [data-ms-crop] img`）`complete && naturalWidth > 0`、`document.fonts.ready`、连续两帧 rAF；再展开全部 `[data-composite-details]` 并等其 open/文本/图片；最后 `captureFull` 截图。
- 不再用固定 `waitForTimeout` 等题渲染；`QA_DV_TIMING=1` 打印各阶段 `lap`（首屏加载 / activated+ready / compose / shot / errors）。实测 w25_23 Q4,18,29 三题：总耗时 16.5s（首屏编译 ~11s + 三题 0.7–2.2s/题），旧版约 8.3s/题；整套 29 题从 ~4 分钟降到预计 ~1 分钟。截图后打印 DOM 顺序（T:/FIG/IN）与 `errors` 列表，有 console error 要排查。
- 仍受首屏冷启动（Nuxt 首次编译）影响，整套卷建议先打开一次页面或等 health 就绪再跑。


### dev 守护 / 自动重启 `dev_guard.mjs`（2026-12-30 晚）
- `node .agents/skills/igclass-conversion-audit/scripts/dev_guard.mjs`（建议 `run_in_background: true` 长期跑）；环境变量：`QA_BASE`（默认 http://127.0.0.1:3000）、`QA_DEV_LOG`（默认 /tmp/nuxt_dev_guard.log，脚本自身 stdout 也可重定向）、`QA_GUARD_INTERVAL=5`（秒，轮询间隔）、`QA_GUARD_FAILS=3`（连续失败几次触发重启）。
- 逻辑：每 `INTERVAL` 秒 `fetch(BASE + '/api/health')`（4s 超时）；连续失败 `FAILS` 次 → `pkill -f playwright_chromiumdev_profile` / `nuxt.mjs dev` / `@nuxt/cli/dist/dev` 清僵死 → `spawn('pnpm', ['dev'], { cwd: ROOT, stdio: 日志 })` → 每 2s 探活最多 120s 等 healthy；单个 `pnpm dev` 退出（`exited code=...`）后也会在下次健康检查失败时触发重启。日志记录 `guard up / health check failed (i/n) / restarting dev server / starting pnpm dev / dev healthy after Ns / restart ok / dev recovered`。
- 关键坑：重启前必须 `child = null; starting = false` 并 `old.kill('SIGKILL')`，否则 `startDev` 因 `child` 未清空不会真正启动、只会看到 `pnpm dev exited code=0` 死循环；`waitHealthy` 若 `!child` 要提前返回；信号处理用 `setTimeout(() => process.exit(0), 300)` 而非 `await`（回调非 async 会报错）。
- 实测：人为 `pkill -f 'nuxt[.]mjs dev'` 后约 14s 自动恢复（`health check failed (1/2) → (2/2) → restarting → dev healthy after 15s → restart ok / dev recovered`）。dev 被守护时，跑批量 QA 脚本无需再手动 pkill/重启，若某次失败先看 `/tmp/nuxt_dev_guard.log` 是否正在恢复。


### 0580_w25_12 整套审核记录（2026-12-30 15:46–16:11，约 25 分钟）
- 耗时：双栏截图 27 题 **59 s**（单页多次切题）；逐张查看+局部放大约 8 分钟；改动题 `QA_ONLY_Q` 正反例 91 s（含首跑）/ 77 s；grading-audit **7 s**；全卷 `paper_full_attempt`（QA_SHOTS=0）**168 s**；总时长约 25 分钟。
- 修复 7 题：Q7（删 (b) 臆造句 `A disc is picked at random from the same bag.`、箭头 `\uparrow`→`\downarrow`、概率尺 grid 标签只留 0/1（去 1/2 与 y 轴数字））；Q12（图从 part(a) 升 `question.stemFigure`（默认 文字→图），修正单独渲染顺序；重裁 viewBox 132,74,350,92 补 NOT TO SCALE；part(a)(b) `answerSpec.figureFirst:'split'` 让子题预览 文字→图→指令）；Q13（删臆造句 `Its cross-section is a right-angled triangle with sides 3 cm, 4 cm and 5 cm. The length of the prism is 4 cm.`；重裁 viewBox 205,64,270,121 补 3 cm/4 cm/NOT TO SCALE）；Q14（重裁 viewBox 76,74,459,182 补 B/C 标签）；Q16（数字间距改单个 `$... \qquad ...$`）；Q19（(c) `answerSpec.figureFirst:'split'`）；Q24（重裁 viewBox 160,64,286,202 补 NOT TO SCALE）。
- **重大回归修复**：`IgclassComposite.vue` 删旧预览按钮时误删 `const api = useIgclassApi()`，`submitSub()` 里 `api.submitAnswer` 抛 ReferenceError 被 `catch {}` 吞掉 → **所有复合题 Submit 静默无请求**，`paper_full_attempt` 只报 `no /api/igclass/answer response within 12s`。恢复 `const api = useIgclassApi()` 后 Q3/Q7/Q12 立即通过，全卷 46 正 + 46 反 flags 0。以后任何“所有复合题提交超时”先查 `api` 实例与 catch 里的 console.error。
- 小坑：`Q20(b)/(c)` 用 `figureFirst:'split'` 会把父 stem（ℰ/A/B 三行）拆到 Venn 图两侧（Fill splitLead 只取首段）→ 回退；`Q27(a)` 把 `\quad` 改 `\qquad` 使 part 文本超过 120 字符，触发 `validate_paper.py` context-not-hoisted 阈值误报 → 保留 `\quad`。
- 后续优化写入报告 `0580_w25_12.md` 末尾：全卷回归并行/仅改动题、composite catch console+E2E、裁图边缘静态检查（viewBox vs PDF ink bbox）、臆造句 OCR 句级 diff、截图局部放大/diff 摘要、共享图在子题预览的语义。


### 三列对照截图 v4（2026-12-30 18:50 用户要求；**已于 2026-12-31 取消**，只取 QP+MS 源图列，见文末 v6；以下仅作历史记录）：最左列新增「点击 Show answer 后」状态
- **用户要求**：对照截图最左边再加一栏，即**所有题目点击 Show answer 之后的状态**，专门用来查看提交/显示答案后呈现的**答案记录（预填答案 + Correct answer）和解析（Explanation / Mark scheme / 答案图）是否正确**。原两列（左电子题初始态、右 QP+MS）保留为中间列与最右列。
- **脚本改动** `.agents/skills/igclass-conversion-audit/scripts/dual_view_check.mjs`：
  - 三列输出（compose 宽度 2100px，每列等宽）：**最左列「点击 Show answer 后（答案记录 + 解析）」、中间列「电子题初始态（未作答）」、最右列「原卷 QP 裁图 + 解析 MS 裁图」**。
  - 流程：先切到 `#<q>` 并展开 `[data-composite-details]` → 先截中间列初始态（保证未作答状态干净）→ 再真实点击 Show answer：先点主视图底部的 Show answer（复合题一次 `revealAllAnswers` 揭晓全部子题；单题走 `revealAnswer`），再点 `<details>` 内每个「单独展示子题」各自的 Show answer（覆盖子题独立预览的答案/解析面板）→ 等所有 Show answer 按钮消失、spinner 结束、math-field 就绪（事件/状态等待，不靠固定 sleep）→ 截最左列 → 截右列 QP/MS。因为 Show answer 只改本地 state、不调 submit，且切到下一题时 `:key="activeItem.id ?? activeQ"` 会自动重建组件，不会把已揭晓状态带到后续题。若人工在已揭晓页手动补拍初始态，先点 Reset 再截。
  - **前置条件**：必须等 Nuxt hydration 完成（`#__nuxt.__vue_app__`）再点按钮；在 hydration 前用 `el.click()` 不会触发 Vue handler（实测踩过）。
  - **自动校验 + 元数据文件**：除 `<pid>-q<N>.png` 外，同目录写 `<pid>-q<N>.json`（`version:'v4-3col-show-answer'`、`hasInitialShot/hasRevealedShot`、两张截图各自 md5、`qpCrops/msCrops` 数量、`reveal` 检查结果）。`reveal.flags` 非空表示自动检查发现异常：
    - `show-answer-not-all-revealed(n)`：仍有 Show answer 按钮未消失；
    - `scheme-http-non200:...` / `scheme-empty:...`：`/api/igclass/scheme` 非 200 或返回空 scheme（缺 answer/markscheme/explanation）；
    - `no-explanation-block-rendered` / `empty-block:...`：解析/正确答案区块没渲染或内容为空；
    - `wrong-badge-after-show-answer:n`：Show answer 后仍出现 Wrong 徽章。
  - **硬规则**：`reveal.flags == 0` 只代表“结构齐全、接口 200”，**仍必须肉眼对照最左列与右栏 MS 裁图**，核对：① 回填到输入框/下拉/画板里的答案是不是官方正确答案（不是正则源码、不是错误采样）；② Correct answer 文本与单位/集合/坐标格式是否正确；③ Explanation（Step 分步）与答案数值一致、无乱码或 LaTeX 错误；④ Mark scheme 分值、Accept/oe/Guidance 与 MS 裁图一致；⑤ 作图/涂色/Venn/坐标轴上的预填图形位置与 MS 答案图一致。`correctAnswer` 文字行在某些图形题（grid/drawing/hotspot）设计上为空字符串属正常（答案画在控件或 `answerFigure` 上），但若最左列既无回填图形、又无 Correct answer 文字、MS 也未画出答案，即判为缺陷。
- **报告判定更新**：报告生成器已收入 skill（`.agents/skills/igclass-conversion-audit/scripts/mk_review_report.py`，并同步 `/tmp/mk_review_report.py`），「是否对照截图」列改为读 `.json` 元数据判定：
  - 三列 v4 且 `hasRevealedShot=true` 且 `reveal.flags` 为空 → `✅ 已对照（含 Show answer）`（仍需人工看过最左列才改结论 ✅）；
  - 只有旧的 `<pid>-q<N>.png`（无 v4 `.json`）→ `⚠️ 旧两列（缺 Show answer 态）`；
  - 三列但 `reveal.flags` 非空 → `⚠️ Show answer 截图有异常`；
  - 无截图 → `— 未对照`。
  - **存量旧两列截图不会自动变成合格**：审核整套卷或复核报告列时，必须重跑新版 `dual_view_check.mjs` 覆盖生成三列截图与 `.json`；不得把旧两列截图写成已对照。
- 实测（`0580_s26_11` Q1 复合 select / Q2 复合公式填空 / Q6 尺规作图，输出到临时目录验证）：三题 `scheme` 接口全 200、`flags=0`、`errors 0`，最左列完整展示下拉/输入框预填、尺规作图弧线、`Correct`、`Correct answer`、`Explanation`（Step 1–3）、`Mark scheme`（Marks/Partial/Guidance）。


## 图文混排 content 口径（2026-12-30 迁移后；2026-12-30 晚脚本补齐）

原卷展示图现在直接写在题干 content（`part.text` / `question.stem`）的 Markdown 里，不再有 `figure` / `stemFigure` / `figureFirst` / `stemFigureFirst` / `figureFrom`（旧字段已从 JSON/DB 清零，历史记录里仍可能提到，按其上下文读作“历史核对依据”）。审核与脚本统一按下面口径：

- **content 中的图的形式**：内联 `<svg ...>...</svg>`、外链 `<img src="/igclass-assets/papers/<pid>/<file>.svg">`、Markdown `![alt](url)`；内联/块级由“是否与文字同段”决定（单独成段=块级居中；与文字同行=内联）。
- **只有交互答题画布保留独立图字段**：`answerSpec.drawing`（grid/venn/hotspot/dial/numberline）的 `part.figure` / `part.figureSpec`、`fill` slots 的 `part.figure`、`short_answer` maths 的 `part.figure`；`answerFigure`/`answerFigureSpec` 答案图照旧。
- **脚本判定「有图」**：都不再只看 `figure/stemFigure`，而是检查 content 的 `<svg>` / `<img>` / `![...](...)`：
  - `audit_subject.py`：`needsDiagram-without-figure` 已按“整题（stem 或任一 part text）有 content 图”豁免（共享图只在首个小问写一次也不再误报）；0580 由 1883 → 8（剩余 4 题 8 小问为纯文字/表格题，`needsDiagram` 误标）。
  - `figure_provenance_audit.py`：`figure-missing` / `figure-spec-replacement` 同样计入 content 图（0580：figure-missing 1577 → 37，figure-spec-replacement 147 → 31；剩余逐条人工定性，多为纯文字题/交互答题区）。
  - `stem_figure_audit.py`（**改写**）：从 `question.stem` content 解析图位置与块位，与原卷 OCR 判定对比：`ok` / `figure-only`（stem 仅图无文字）/ `content-order-mismatch` / `manual`（图无 viewBox、位图/远程 URL、或 viewBox 为 (0,0) 的自绘图）；不再写 `stemFigureFirst`，`--apply` 已移除。
  - `figure_order_audit.py`（**改写**）：同上，改为 `part.text` content 版：`ok` / `content-order-mismatch` / `manual`；不再写 `figureFirst`，`--apply` 已移除。
  - `mk_review_report.py`（**改写**）：`own_img()` 按 content 的 Markdown 块顺序推「图文顺序」列（图→文字 / 文字→图 / 首段→图→其余段 / 文字→答题区），「图片」列区分 无图 / 原卷矢量裁图（content 内嵌）/ 交互答题区 / 交互答题区（content 内嵌图）。
- **其它**：`grading-audit` 的 `diagram-review` 同样只认旧 figure 字段（内嵌 SVG 会被误报，需人工定性）；`validate_paper.py` 的 figure 字段检查仍只遍历旧字段（content 内嵌 SVG 的 XML/体积校验在迁移脚本里做）。

### 2026-12-31 更新：新单题视图适配 + 脚本自身修补（0580_s26_12 整套审核沉淀）
- **页面已是单题视图**：`/paper-check/<slug>/<pid>` 默认只有一个 `[data-active-question]`，切题走 hash `#N`（`location.hash='#N'` 或直接访问 `#N`），不再有 `section#q-N`。旧脚本（`paper_check_audit.mjs`、`paper_full_attempt.mjs`）此前都会 `sections 0 != N` / `cards qN: 0 != N` 整套空转。
  - `paper_full_attempt.mjs` 已修：加载后探测 `[data-active-question]`，`ensureQuestion(qn)` 按 hash 切题并等 active 文本/图片就绪；题容器改为 `[data-active-question]`（旧滚动视图自动回退 `section#q-N`）。并在 `makePlan` 补了统一 `answerSpec.drawing` 分发（grid/venn/dial/hotspot/numberline/transform）、count-only `shade` 正负例（无 `cells` 只有 `count` 时，正例涂 count 个合法格、负例涂 count-1 格）、`shape-drag` 负例在 `wrongPoint` 找不到点时的网格内兜底点。实测 0580_s26_12：`QA_DRY=1` 0 problems；`QA_ONLY_Q=7,12,13,21` 与 `29` 全 PASS、负例全拒、flags 0。
  - `paper_check_audit.mjs` 已修：加 `HAS_SINGLE/HAS_SECTIONS` 探测 + `switchQ` + `qRoot`，explanation 循环、Reset、trySubmit、curves 全部走切题；旧滚动视图不受影响。
  - **`_m2642/paper_full_attempt_m2642.mjs` 旧副本已于 2026-12-31 删除**（drawing / backdrop grid 定位已并入 `paper_full_attempt.mjs`）。
- **grid 定位坑（drawing 统一后必踩）**：`card.locator('.igclass-grid').first()` 会取到复合题 `Show each sub-question separately` 里**展开的重复 grid**（位置在页面下方，bbox 错，鼠标点空）；单题视图里 grid 必须在 `[data-active-question]` 主卡内且先 `scrollIntoViewIfNeeded()` 再取 bbox。`page_full_attempt` 实测修好（Q21(a) 正例 25 格=1）。
- **shade 完整度门槛**：`isIgclassAnswerComplete` 对 `mode='shade'` 只要求 `cells.length>0`，但实际组件有「≥2 格才可 Submit」门槛（`IgclassGridAnswer`），所以 count-only 规则（Q7(b) count=18、Q21(a) 25 格）**涂 1 格的负例永远 Submit 禁用**——负例要涂 `count-1`；Q21(a) 少了 1 格得分 0.96、多 1 格 0.96（非满分，因 `igclassGridShadeRate` 以 cell 集合相等判 1/0 再按比例混）。报告里这类 `neg-error submit-disabled` 归 UI 完整度门槛，不算判分缺陷。
- **三列截图脚本 `dual_view_check.mjs` v5（2026-12-31，已被同日 v6 取消三列取代：现只截 QP+MS 源图列）**：电子题两列改固定阅读宽 620px（`.col.q`），不再三列等宽 1/3（2100px 下 1/3 只有 ~690px 且题卡被压小，肉眼很难看清回填/解析）；`.col.src` 占余下宽度。截图缺失（`capture-missing`）也会进 `reveal.flags`。新增自动比对口径：**`Correct answer` 区块文本 vs `officialAnswer`/MS Answer 行、math-field 回填值 vs `blanks` 期望**——这两条能直接抓出 UI 层渲染风险（s26_12 Q18(a) 的 `8x+5y` 纯文本、Q6 Show answer 预填只回填括号片段导致本地判 Wrong）。
- **不再每题读原卷 PDF**：右侧 `[data-qp-crop]`/`[data-ms-crop]` 就是 QP/MS 原卷裁图，逐题核对以源图列（QP/MS 裁图）为准（三列法已于 2026-12-31 取消）。原卷 PDF 只在：① MS/QP 某页是位图（无文本层）需要看整页；② 核对 `NOT TO SCALE` 等边角文字/裁图是否切边时读。审核流程里「先盲看 QP、MS 推导预期」仍按 QP 裁图 + overlay 读，不重复打开整本 PDF。
- **报告生成器**：`mk_review_report.py <pid> <override.json>` 可跑，但结论段落需人工补 override（否则 `见矩阵备注` + `⚠️ 见总览` 占位行）；本次 override 结构见 `tmp/qa-0580/dual-view/0580_s26_12-*` 与报告本身。

- **不等式/区间答案的 regex 宽容度（2026-12-31 Q20 实测）**：用户会按原卷写法输入 `4<x⩽5`（省略 `-4` 负号）、`-4 < x ⩽ 5`、`5 ⩾ x > -4`、`x > -4 and x ⩽ 5` 等多种等价写法；`answerSpec.blanks` 的 regex 必须同时允许：①负号可缺（`(?:[-−]\s*)?4`）；②符号族 `<= | ≤ | ⩽`（以及反向 `>= | ≥ | ⩾`）；③`and`/`&`/`,` 连接的双条件；④字母可用 `[xX]`（MS 说 accept other letters）。另注意 `sampleFromRegex` 对交替取第一分支，Show answer 回填/Correct answer 文本就是从它来的——要让首分支能产出规范答案（如 `4<x⩽5`），不要被 `[A-Za-z]` 采成 `4<A⩽5`。验收：`computeIgclassRate('fill',[re],[user],options)` 正反例集合起跑（`4<x⩽5` 1 分、`4<x<5` 0 分），再到页面真实输入 + Show answer 各验一次。

### 0606 规则有效性
在项目根目录完成 verify0606.ts 后，运行 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/audit0606Validity.ts` 和 `python3 modules/igclass/scripts/igcse0606/review_grading.py`。按 reports/0606-ms-review.csv 逐题打开对应 MS 页，OCR 定位不代表评分点通过。对照旧错答、独立正答、无关答案、漏步、反号、开闭端点与图外坐标。核对原点与正斜率是否分别得分。核查新增前置条件只引用前面的空，按题复核跟随分。样例与答案同时生成的自洽检查须与独立回归分别报告。更新索引和数值样例须回到原始 PDF。评分表缺页、冲突及未验证的备选路线保留在复核清单。


### 脚本清单重整（2026-12-31）

脚本目录已按「原卷取图 / 静态审计 / 浏览器回归 / 报告 / 工具」重整，完整索引与用法见 `scripts/README.md`；所有 `tmp/` 产物按试卷前缀自动落到 `tmp/qa-<SUBJ>/...`（0580 仍为 `tmp/qa-0580/`，兼容旧报告），OCR 缓存默认 `tmp/qa-<SUBJ>/ocr/<pid>.json`。
- **已删除**（错误/多余）：`paper_render_check.mjs`（旧多 section 页面 + `.pcv-page` 选择器，在单题视图下 `sections 0 != 29` 直接失败，功能由 `paper_check_audit`+`paper_full_attempt`+`render_residual_check` 覆盖）；`llm_audit_0580.mjs`（仅扫 0580 且 0580 已无 `kind:['ai']` 小问=0 目标，硬编码绝对路径）；`_m2642/paper_full_attempt_m2642.mjs`（旧副本）；`scripts/__pycache__/`。
- **路径修正**：`dual_view_check.mjs` / `figure_order_audit.py` / `stem_figure_audit.py` / `stem_text_audit.py` / `ms_checklist.py` / `mk_review_report.py` / `pdf_ocr.py` 不再写死 `tmp/qa-0580/...`；`mk_review_report.py` 的 ROOT 改为按脚本位置推导（去掉硬编码 `/Users/oldmoon/...`）。

### 三列截图取消：只取 QP+MS 源图列（2026-12-31 用户要求，v6）

用户要求取消「三列截图」方法（Show answer 态 / 电子题初始态 / 原卷列），改为**只截取真题与解析 PDF 的 SVG 裁图那一列**作为原卷对照；电子题的还原度改由静态判读（见下）。

- **脚本**：`.agents/skills/igclass-conversion-audit/scripts/dual_view_check.mjs` 重写为单列源图：只截 `[data-qp-crop]`（QP 裁图）+ `[data-ms-crop]`（MS 裁图）垂直堆叠 → `tmp/qa-0580/dual-view/<pid>-q<N>.png`，同名 `.json` 为 `version:'v5-source-col'`、`qpCrops`/`msCrops`、`qpMd5s`/`msMd5s`、`flags`（`no-qp-crop` / `no-ms-crop`）。**已删除**：点击 Show answer、`#__nuxt.__vue_app__` 之后的 reveal 逻辑、`[data-active-question]` 电子题截图、`reveal.flags`、`hasRevealedShot`、两列/三列拼图；仍打印 DOM 顺序（T/FIG/IN）供与 DB 数据比对图文顺序。
- **报告口径**：「是否对照截图」列（列名保留）改按源图列判定：`.json` 为 `v5-source-col` 且 `flags=[]` → `✅ 已取源图列（v5）`；缺 QP 或 MS 裁图 → `⚠️ 源图列缺裁图`；无 `.json` 但有旧 png → `⚠️ 旧版截图（非源图列）`；无 → `— 未取源图列`。旧 v4 三列 `.json`/截图不再作为通过依据，也不要求重拍。
- **还原度判断改走「数据 + 代码」静态判读**（不再靠电子题截图）：
  1. 读 DB `igclass_items` 的该题行：`content`、`payload`（`title`/`stem`/`options`/`answer`/`explanation`/`figureSpec`/`point` 等）与 composite 父/子行（父 `payload.stem` + `options.questions` 子 payload），以及 `tags`/`meta.syllabusCodes`；
  2. 读渲染代码确认「显示什么、什么顺序、用什么控件」：`IgclassQuestion.vue`（`stemDoc = composeIgclassStemDoc(title, ownFigure)`）、`IgclassComposite.vue`（共享 `payload.stem` + 子题独立渲染）、`IgclassFill.vue`（`composeIgclassStemDoc(rawStem, figure)` + slot 模式）、`IgclassRichText`（`<svg>`/`<img>`/KaTeX 混排）、`PaperCheckPaperView` 的 QP/MS 裁图来源；
  3. 读判分代码确认「怎么判」：`computeIgclassRate` / `isIgclassAnswerComplete`（`types/content.ts` + `types/grading.ts`），核对 answerSpec/options 与 MS 的答案形式、容差、等价写法、分值与步骤分；
  4. 与原卷 QP/MS PDF 抽取的图文（`source_pdf_extract.py` 输出）逐句逐图比对；再用 `validate_paper.py`、`explanation_standard_audit.py`、`grading-audit`、`paper_full_attempt`、`render_residual_check`、`paper_check_audit` 等脚本佐证。
- **渲染残余项兜底脚本** `.agents/skills/igclass-conversion-audit/scripts/render_residual_check.mjs <pid> [q1,q2,...|all]`（2026-12-31）：三列取消后，专查「静态数据+代码判不了」的纯渲染/观感项——KaTeX 报错/原始 LaTeX 泄漏、图片破图/SVG 不可见（宽高≈0）、文字被裁（overflow hidden 不可滚）、元素越出题卡（off-card）、输入控件互相重叠（controls-overlap）、Submit 被遮挡（elementFromPoint）、`.igclass-grid` 过小/被遮挡、Symbols 工具条不在最后一个空下方或被图片隔开。每题输出 `tmp/qa-<SUBJ>/render-residual/<pid>-q<N>.json`（`flags` + `detail`），有 flag 或 `QA_SHOTS=1` 时另存 `<pid>-q<N>.png`（整题截图，仅人工复核）；有任意 flag 退出码 1。环境变量 `QA_BASE`/`QA_COOKIE`/`QA_SUBJECT_SLUG`/`QA_SHOTS`/`QA_RR_DIR`；学科 slug 自动按 `9xxx→alevel-<码>`、其余→`igcse-<码>`。它只作兜底，不替代「源图列 + DB/代码」判读，**不恢复三列截图法**。

### 画图题字母标注要求审计（2026-12-31，#330769）

- 每题 `answerSpec.drawing.grid` 的题干/子题干出现 `Label ...` / `label it C` / `Label the image P` / `label the position of L` / `with the letter B` 等明确标注指令时，必须存在非空 `grid.labels`；否则自动判分不要求字母、提交按钮不等标签（缺陷名 `grid-label-missing`）。
- 豁免：`region` 模式（区域选择已强制 R）、`curves`/`curve` 模式（曲线 tab 自带名称）。
- 脚本：`python3 .agents/skills/igclass-conversion-audit/scripts/drawing_label_audit.py [--report ...]`（全库 408 个 grid，修后 `with_labels=12 issues=0`）；`validate_paper.py` 同步内置同一规则。验收还要用 `computeIgclassRate` 验证带标签 rate=1、缺标签 rate=0；注意开放约束（圆周任意点）标签锚点须接受学生自己画的位置，不能只锚示例点。

### 数学答案正则审计（2026-12-31，#330774/#330795）

- 单空 `kind:['regex']` 若答案是纯负数值（如 `-7`）→ 应为 `numeric`（`numeric-expected`）；若是纯分数/带分数/根式/π（如 `5 1/3`）→ 应为 `formula` 并在页面出现 MathLive（`formula-expected`）。正则采样展示会把 `-7` 显示成 `7`、把混合数显示成 `51/3`，这是审核必查的 Correct answer 显示缺陷。
- 脚本：`python3 .agents/skills/igclass-conversion-audit/scripts/math_regex_audit.py [--report reports/math-regex-audit.json]`（全库 `papers=1740 single_regex_blanks=13097 issues=0`）；`validate_paper.py` 同步内置 `math-answer-as-regex` 两条。修正数据后用 `sync_fill_answers_db.ts --codes ... --apply` 只同步 answer/option 字段并验证 dry-run 0；formula 带分数要确认 `5\frac{1}{3}` 与 `16/3` 判等、`5.3` 判错。


### v7（2026-12-31）：原卷图文直接从 PDF 抽取，取消截图一步

- 用户要求「把真题和解析的 SVG 截图改为直接从原始 PDF 读取图文信息，省掉截图」。删除 `scripts/dual_view_check.mjs`；新增 `scripts/source_pdf_extract.py <pid> [q1,q2,...|all]`：
  - 定位：overlay `part.qp.rects` / `part.ms.rects`（`<pid>.answers.json`）；QP/MS PDF 按文件名 token 自动查找（兼容 `0580_w25_11_QP.pdf`、`0606_m26_qp_22.pdf` 等命名）。
  - 文本：QP PDF 文字层是混淆字形 → 走 Vision OCR 缓存 `tmp/qa-<SUBJ>/ocr/<pid>.json`（缺页自动 `pdf_ocr.py --pages` 补）；MS PDF 若文本层可读直接用 words（保存页面文本层符号字体可能把 `-`/`π` 映射成 `±`/`ʌ`，数值仍可辨），无文本层页回退 OCR `<pid>-ms.json`。
  - 图形：从 QP PDF `get_drawings()` 统计区域内非字形 drawing（过滤宽高均<16pt 的字形轮廓）与位图数量、墨迹 bbox；`not_to_scale` 由合并后的 QP 文本行匹配 `NOT\s*TO\s*SCALE`。
  - 输出：`tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（`version:'v6-pdf-source'`；`qp_text`/`ms_text` 逐行 `{page,t}`、`figures`、`not_to_scale`、`flags: no-qp-rect/no-qp-text/no-ms-rect/no-ms-text`）+ stdout 打印 QP/MS 逐行文本；有 flag 退出码 1。
- 报告口径：`mk_review_report.py` 的 `dv_status` 改读 `pdf-source/*.json`：`v6-pdf-source` 且 `flags=[]` → `✅ 已提取原卷 PDF 图文（v6）`；flags 非空 → `⚠️ PDF 图文抽取有缺项`；只有旧 `dual-view/*.json` → `⚠️ 旧版源图列截图`；无 → `— 未提取原卷 PDF 图文`。`0580_w25_11` 29 题已全部重跑为 v6 并重新生成报告。
- 视觉部分仅保留兜底 `render_residual_check.mjs`（电子题渲染残余项）与按需的 `paper_full_attempt` / `QA_SHOTS=1`；原卷侧不再截图。

### 填空 MathLive 控件与 Correct answer 回显审计（2026-12-31）

- 数学课程（0580/0606/9709/9231/math-g*）所有 fill 空必须渲染 MathLive（`options.mathLive[i]` hint 或 `isMathCourseItem` 命中）；其它科目仅当答案含 LaTeX/分数/根式/π/上下标/集合符号等普通输入无法完成的内容时用 MathLive。`validate`/审计看 `fillBlankNeedsMathLive` 与 `hideIgclassScheme` 后的 `options.mathLive`；答案隐藏前必须生成 hint，不能靠前端读取已删除的 answer。
- Correct answer 结果卡：`correct` 时优先显示 `formatIgclassUserAnswerText`（用户实际输入/选择），答错或无可展示用户作答时显示 `formatIgclassAnswerText`（默认合理答案）。回归单测：`mathLiveInput.test.ts`、`answerText.test.ts` 的 `formatIgclassUserAnswerText`。
