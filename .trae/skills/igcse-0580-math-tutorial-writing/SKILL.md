---
name: igcse-0580-math-tutorial-writing
description: 编写或重写 IGCSE 0580 Mathematics（doc 44）课程章节教程：开头先写官方 Syllabus 要求与学习目标，再列 Key terms 术语表；知识点逐个讲解并配 HyperFrames 英文科普视频、HTML 图解/内联 JS 互动、多种互动题型与历年真题；结尾用思维导图、总结和 5–8 道综合历年真题练习。用于该课程各 topic / subtopic 章节的教程编写、互动升级与验收。
---

# IGCSE 0580 Mathematics 章节教程写法

把 IGCSE 0580 的每一节写成「Syllabus 要求 → 学习目标 → Key terms → 知识点逐个讲解（HyperFrames 英文科普视频 + HTML 互动组件 + 多种互动题型/历年真题）→ 思维导图 + 综合历年真题练习」的交互式教程。课程正文使用 **英文**（与 IGCSE 试卷、现有章节一致）；本 skill 的说明使用中文。

适用范围：`doc 44`（`IGCSE 0580 · Mathematics`）所有 topic 与 subtopic。参考已写章节：`C1.2 · Sets`（section 2355）、`C7.1 · Transformations`（section 2418）；旧版试验样例为 `01 · Number`（section 2353）及其 18 个子章节（2354～2371），新结构以本文件为准。

## 数据位置与写入方式

- 章节内容在 PostgreSQL `doc_sections.content`（Tiptap JSON：`{ "type": "doc", "content": [...] }`），`doc_id = 44`。
- 目录结构是两层：
  - topic 页：`parent_id IS NULL`，如 `2353 01 · Number`；
  - subtopic 页：`parent_id = topic id`，如 `2354 C1.1 · Types of number` …… `2371 E1.18 · Surds`。
- 数据库连接：`postgres://postgres:postgres@localhost:5432/nuxt_igclass`。
- 本地开发地址：`BASE_URL` 默认 `http://127.0.0.1:3000`（不要写死 3010；需要时可用环境变量覆盖）。
- 官方考纲 PDF 在 `modules/igclass/public/syllabus/`：
  - `0580_syllabus_2028-2030.pdf` / `0580_syllabus_2028-2030_update.pdf`（优先使用最新版）
  - `0580_syllabus_2025-2027.pdf` / `0580_syllabus_2025-2027_update.pdf`
  - 用 PyMuPDF 只读抽取当前 section 对应 code（如 `C1.1`、`E1.18`）的官方 learning outcomes 与 notes/examples，**不要凭记忆编造考纲原文**。
- 视频产物在 **仓库根目录** `public/videos/0580-<code-slug>.html`（不是 `modules/igclass/public`），页面路径 `/videos/0580-<code-slug>.html`。
- 题目在 `igclass_items`：`subject_id = 81`、`category = 'question'`。
  - 题码形如 `0580-m25-12-q1`（年份、月份/session、paper、题号）。
  - 组合题子题用 `基础题码@(标签)`，如 `0580-m25-12-q4@(a)`、`0580-m25-32-q20@(b)(i)`；标签是 `payload.options.questions[].label`。
  - 题目的考纲归属在 `payload.meta.syllabusCodes`（如 `["C1.4"]`），选题时优先用包含当前 subtopic code 的题。
  - 题型有 `fill`、`composite`、`venn`、`grid`、`transform`、`numberline`、`select`、`dial` 等；`fill` 题干常放在 `igclass_items.title` 列，`composite` 的子题题干在 `payload.options.questions[].title`。
- 只改写 `doc_sections` 的目标 section；**不要修改题库题目数据**。写前必须：
  - 备份原 `content` 到临时 JSON；
  - 校验每个 section 标题与数据库现有标题完全一致；
  - 校验所有题码的基础码存在；带 `@` 的题码必须能在 `payload.options.questions` 中找到对应 `label`；
  - 同一 section 内题码字符串不重复；
  - 在事务中更新：`update doc_sections set content = $1::jsonb, updated_at = now() where id = $2`。
- 不要重播种整门课程。写库后运行浏览器验收。

## 章节整体结构（固定顺序）

### A. Subtopic 教程（C1.1～C1.16、E1.17、E1.18 等）

每节 `content` 数组按以下顺序，**H2 标题固定**以便校验：

1. **导语段落**（1～2 句，点明本节考纲范围与核心问题）+ **学习提示 blockquote**（常见考法 / 易错点）。
2. **`📜 Syllabus requirements`（二级标题）**
   - 第一个 H2，紧接导语之后。
   - 放官方考纲对本节的要求：从对应 syllabus PDF 抽取 `Candidates should be able to:` 下的原文条目；多条用 `bulletList` 或 `data-gp="syllabus"` 的 `htmlBlock` 呈现。
   - 每条标注 `[Core]` 或 `[Extended]`；同一 code 同时包含 Core 与 Extended 时都要列出，不合并改写；可附一句英文说明 notes/examples。
   - 末尾注明来源版本，如 `Source: Cambridge IGCSE Mathematics 0580 syllabus 2028–2030, p. 18`。
   - 不要在这一节展开讲解或放题目，只呈现考纲要求。
3. **`🎯 Learning objectives`（二级标题）**
   - 第二个 H2。
   - `data-gp="goal"` 的 `htmlBlock`：3～5 条可检验的学生目标（英文 `I can ...`，由考纲要求转写）+ 学习路径（Watch overview → Read the visual → Worked example → Practice → Summary）。
4. **`📖 Key terms`（二级标题）**
   - 第三个 H2。
   - 保留 Tiptap 术语表（普通 `table` 节点），两列表头固定 `Term` / `Meaning`；
   - 收录 8～14 条本节核心术语，用一句可背诵的英文结论式解释；
   - 表格放在第一个知识点 H2 之前。
5. **`🎬 Video overview`（二级标题）**
   - 第四个 H2（每个 subtopic 固定一个总览视频，不放每个知识点）。
   - 嵌入 `video` 节点（见下方「HyperFrames 视频规范」），视频文件为 `/videos/0580-<code>-<slug>.html`。
   - 视频为 **English narration + English captions**，60～100 秒，用 6 个场景/12 句旁白覆盖本节的核心概念、常见错误和一个快速例题。
   - 视频下方用一两句英文说明视频覆盖的知识点范围（视频不替代文字和互动）。
6. **3～6 个知识点 H2**（命名如 `1 · Types of number`、`2 · Prime factors, HCF and LCM`，一个 H2 一个核心概念）
   - 每个 H2 下按「讲解 → 图解/互动 → 例题 → 练习 → 易错/考试提示」组织：
     - **文字讲解**：可用 `paragraph`、`bulletList`/`orderedList`、对比 `table`，关键公式用真实 **`mathBlock`** 节点，行内数学用 **`mathInline`** 节点（段落、列表内均可）；不要求每个 H2 都长成同一种模板；
     - **HTML 图解/互动**：每个知识 H2 **至少一个 `htmlBlock`**（`gx-` 样式图解 / 规则卡 / 对比表 / 步骤流程 / worked example / 预测或非传统互动）；至少一节内有一个 `.gx-lab` 或 `data-gx-widget` 的真实互动实验；
     - **worked example**：至少一个完整、核算过的例题；
     - **practice/题型**：可组合多种形式，不要只堆历年真题：
       - 历年真题：`igcseQuestion` 节点（每个知识 H2 视情况放 1～2 个，优先用有互动作答的特殊题型/子题）；题目前后用英文说明考点或步骤；
       - 自编例题/变式/概念检查：worked example、`data-gp="practice"` 练习块（含 `<details>` 答案与解析）、或 `.gx-lab` 内的非传统互动（点击图形区域、配对、排序、令牌点选、数轴、计算实验等）；自编题要明确标为 `Practice` / `Practice question`，不能伪装成 past-paper 题；
       - 可以某个 H2 只用自编互动/例题而不放 `igcseQuestion`，也可以某个 H2 只有真题；整节正文知识 H2 内的真题建议 2～4 道，按考纲需要灵活组合；
     - **Common mistake**（现象 → 原因 → 正确写法）和 **Exam tip**（每个知识点尽量都有）。
7. **最后一节固定为 `📝 Summary and exam practice`**，内部顺序固定：
   - `vue` 思维导图节点（`attrs: { type: "mindmap", title: "... · Knowledge map", height: 480, expandLevel: 2, content: markdown }`）；
   - `data-gp="explore"` 的「🧪 Interactive explore」`htmlBlock`：小型自测/实验/checklist（含 `.gx-lab` 或 `.gx-predict` + `<details>`、`.gx-check-list`）；
   - 知识点总结 `htmlBlock`（formula recap / common mistakes / self-test `<details>`）；
   - 加粗段落 `✍️ Exam-style practice` + **综合历年真题 5～8 道**（必须比旧版更多、覆盖本节主要考法；可与自编综合题/变式题搭配，但综合练习以历年真题为主）：
     - 优先选尚未在本节知识 H2 使用的题，同节不重复；
     - 覆盖 Core 与 Extended（若本节有 Extended content）；可直接用 `note` 标注 `Paper 2 · June 2024` 或 `Extended` 等提示；
     - 混合使用 `igcseQuestion` 的不同题型，避免全是同质 `fill`；不要为凑题量重复堆砌同质题。

### B. 父章节 / Topic 导览页（如 `2353 01 · Number`）

**父章节不是教程，只是子章节的统领/目录页。** 像 `2353 01 · Number` 这种 `parent_id IS NULL` 的 topic 页，只负责把本主题后续全部子章节（`parent_id = 当前 topic id`）按顺序展示出来，让学习者一眼看到「本节有哪些子章节、各自讲什么、先学哪节」，绝不写成第二套教程或把第一个子章节提前讲一遍。

要求：
1. **篇幅极简**：整页顶层块 ≤ 8 个；正文纯文本建议 ≤ 500 英文单词；不要堆长段落或大段讲解。
2. 开头：1～2 句主题简介 + 一句 blockquote（说明「本页是主题目录，具体方法请打开各子章节学习」）。
3. **子章节总览（核心，不可省略）**：从数据库读取 `doc_sections` 中 `parent_id = 当前 topic id ORDER BY sort_order, id` 的全部子章节，完整列出，不遗漏、不新增、不改标题：
   - 用一个 `htmlBlock` 卡片列表或 Markdown 表格/列表即可：每行 `代码 · 标题` + 一句话覆盖范围（可选：状态 Core/Extended 或 Paper）；
   - 标题必须与数据库完全一致（`C1.1 · Types of number` 这种，含代码前缀与中点）；
   - 可以附章节链接 `/doc/44/<childId>`（可选，不做强制）。
4. 可选补充（合计 ≤ 2 段/列表）：本主题在 Paper 1–4 的分布、Core/Extended 差别或推荐学习顺序，用 `paragraph` / 短 `bulletList` / `blockquote` 即可。
5. **不要求**：Key terms 表、Learning objectives 块、`mathBlock`/`mathInline`、HTML 互动 widget、思维导图、`data-gp="explore"`、`data-gp="goal"`、总结练习题。

禁止（父章节里不要出现）：
- 具体知识点讲解、概念定义展开、公式推导、worked example、common mistake 教学内容；
- `igcseQuestion` 历年真题或练习；
- `video` 节点 / HyperFrames 视频；
- 逐条抄写某个子章节的 syllabus outcomes 或复述其术语/例题；
- 把某个子章节的内容缩写成「迷你教程」。

父章节校验（写库前）：
- 顶层节点数 ≤ 10；无 `igcseQuestion`、无 `video`、无 `vue` mindmap、无 `mathBlock`；
- 包含一个列出全部子章节的块，子章节标题数量 = 数据库中 `parent_id = topicId` 的子章节数，且逐个匹配；
- 无 `.gx-lab` / `data-gx-widget` 等互动实验要求。

## 数学内容与公式规范

- 课程正文为英文；使用 IGCSE 术语：HCF、LCM、prime factor、standard form、significant figure、lower/upper bound、reciprocal、recurring decimal、surd、rationalise the denominator 等。
- **`mathInline` / `mathBlock` 节点**（KaTeX 渲染）：
  ```json
  { "type": "mathInline", "attrs": { "latex": "\\frac{3}{4}" } }
  { "type": "mathBlock", "attrs": { "latex": "\\text{HCF}(a,b)\\times\\text{LCM}(a,b)=ab" } }
  ```
  段落中可混排 `text` 与 `mathInline`；在生成脚本里建议写 `$...$` 解析器，自动拆成 `text` + `mathInline`。
- **`htmlBlock` 内的数理化公式和代码必须用专业 JS 库渲染，禁止纯文本/Unicode 近似**（iframe `srcdoc` 沙箱不允许外部 CDN，所以必须构建期预渲染并内联所需资源）：
  - **数学/物理/化学公式**：用 **KaTeX**（`katex.renderToString(tex, { throwOnError: true, strict: 'ignore', output: 'html' })`）在构建期生成标准 KaTeX HTML，包成 `<span class="math-inline">...</span>`；把 KaTeX CSS 与所需 woff2 字体以 base64 内联到该 `htmlBlock` 的 `<style id="katex-inline-style">`（**不要依赖 `/vendor/katex` 外部字体**：无 `allow-same-origin` 的 srcdoc iframe 会因字体 CORS 加载失败）。化学式用 KaTeX mhchem `\ce{}` 或 `mathjax-full` SVG；禁止手写 `√`、`∛`、`x<sup>2</sup>`、`.gx-frac`、`a/b`、`0.333…` 等纯文本/近似排版作为公式。
  - **动态 JS 生成的公式**（例如 HCF/LCM 探索器输出、反馈文字）：预先在构建期把每种状态渲染成 KaTeX HTML 字符串再嵌入 JS，或在该 `htmlBlock` 内联 KaTeX 运行时后调用 `katex.render`；禁止在 `innerHTML` 里拼 `<sup>` 或纯文本算式。
  - **代码/算法/终端**：用 `highlight.js`（`hljs.highlight(code, { language }).value`）生成带 `.hljs-*` 的 HTML，并内联主题 CSS；不要用灰色纯文本 `<pre>`。
  - **表格里的公式**：Tiptap `table` 的单元格段落同样必须用 `mathInline` 节点，不能写 `72 = 2³ × 3²`、`a/b`、`√15`、`1/x` 这类纯文本。
  - **动态文字里的运算符**：HTML 中仅允许用 Unicode 作为普通文字标点（如 `−` 负号）；一旦是数学表达式，必须走 KaTeX/highlight.js 等库渲染并验证 `.katex` / `.hljs-*` 节点存在且浏览器字体加载成功。
  - 数轴、坐标图、Venn 图、条形图等几何图示仍可用内联 SVG（`viewBox` + `width=100%`）。
  - 如果复用 GESP 的 `calcLab` / `stepWidget`，生成后要把其中中文 UI 标签替换成英文（Predict first / Check the answer / Correct! / Next / Reset / Calculate 等），否则英文课程里会混入中文按钮与自评文字。
  - 在字符串里写 `$...$` 时要注意与货币 `$` 冲突：内容里表示美元请直接写 “400 dollars” 或 `\$`，并确保数学 `$...$` 内的 `<` 在 HTML 中写成 `&lt;`（自动转换器会处理）。
- IGCSE 约定必须准确：
  - Standard form：`A × 10^n`，其中 `1 ≤ A < 10`，`n` 为整数；
  - Rounding：看清是 nearest 10/100/…、decimal places 还是 significant figures；不要过早四舍五入中间结果；
  - Limits of accuracy：rounded to nearest unit `u` 时，upper bound = value + `u/2`，lower bound = value − `u/2`；边界写 `<` / `≤` 要区分；
  - Percentages：percentage change 的基数是原值；reverse percentage 用除以 `(1 ± r)`；
  - Ratio：化简为最简整数比；`1 : n` 比例尺；
  - Rates：`speed = distance ÷ time`；`density = mass ÷ volume`；`pressure = force ÷ area`；单位必须一致（如 2 h 15 min = 2.25 h）；
  - Recurring decimals：`0.\\dot{2}\\dot{7}` 转分数用 `27/99`；
  - Surds：`√(ab)=√a√b`，分母有理化乘共轭/根号本身；
  - Exponential growth/decay：`value = initial × multiplier^n`，增长率 `r%` 的 multiplier 是 `1 + r/100` 或 `1 − r/100`。
- 所有数值示例先在本地用 Python 核算（Decimal/Fraction 均可），不要把未验证的计算写进教程。
- 每个知识点至少一个正确的 worked example 与一个常见错误提醒；错误提醒按「现象 → 原因 → 正确做法」写。

## 一屏原则与教师讲解 meta

- **一屏原则（强制）**：每个 H2 或 H3 标题下方内容高度尽量控制在一屏内（1440×900 阅读区约 800px）；长内容拆成多个 H3；**每个 `htmlBlock`、`igcseQuestion` 前必须有独立 H3**，综合练习每道题前也放 H3（如 `### Practice 1 · Paper 2 · June 2024`）。
- **禁止横向滚动（强制）**：不要在一行里用 `\qquad` / `\quad` / 逗号串联多个公式；多个公式或独立结论必须拆成多个 `mathBlock`（每行一个短公式），长数列按每行 3–4 项换行；每个 `mathBlock` 在 390px 移动端宽度下也不应横向溢出；避免超长行内公式。表格/HTML 卡片/网格需响应式（`max-width:100%`、`minmax(0,1fr)`、可换行），表格单元格保持简短，不能依赖 `overflow-x:auto` 才能阅读；代码块短行优先，必要时允许 `white-space: pre-wrap`。验收时在 1440、1024、390 宽度检查 `.doc-article` 与 `.katex-display` 的 `scrollWidth <= clientWidth`。
- **禁止连续标题 / 空标题页（强制）**：任意两个标题节点之间必须有至少一个内容块，不能出现 H2 紧接 H3 的“裸标题”，例如 `🎯 Learning objectives` 紧接 `Learning goals and study path`、`📜 Syllabus requirements` 紧接 `Official syllabus outcomes`、`📖 Key terms` 紧接 `Term list`、`🎬 Video overview` 紧接 `Overview video`。教师 Play 模式下每个标题独立成页，连续标题会让前一页只有标题没有内容。规则：
  - 若 H3 只是重复 H2 的标签（如上述情况），**直接删除该 H3**，让 `htmlBlock`/`table`/视频等内容紧跟 H2；
  - 若知识点 H2 下确实需要 H3 拆小节，先在 H2 下写 1–2 句有意义的引导段落，再放第一个 H3（H2 页有内容，后续 H3 各自成页）；
  - 每写完一节用脚本检查：任意 `heading` 的下一个顶层节点不能仍是 `heading`；每个标题到下一个同级/更高级标题之间至少有一个内容块（paragraph / list / table / mathBlock / htmlBlock / igcseQuestion / video / mindmap 等）。
- **教师讲解（TOC Play）**：讲解语言随整节统一（0580 全部英文，单一音色）；讲解稿是教师式解释，不逐字朗读网页/表格/题目选项/按钮/原始 LaTeX；公式按英文口语读出。
- **公共设置（所有 section 共用）**：`configs` 表 key `doc.play.narration`（JSON：`language`、`voiceEn`、`voiceZh`、`rate`、`pitch`、`volume`、`style`、`autoScroll`、`showCursor`），由 `GET /api/doc-play/settings` 返回。
- **Section 个性化（随 section 入库）**：`doc_sections.meta.narration`（JSONB）字段可选：`language`、`voice`、`rate`、`pitch`、`volume`、`style`、`intro`、`outro`、`keyPoints[]`、`headings{标题文本: 自定义讲解稿}`、`autoScroll`、`showCursor`。每个 subtopic 写 `content` 时同步写 `meta`；topic 导览页 `meta` 可为 `{}`。
- **讲解验收**：`GET /api/doc/doc/44/<sectionId>` 返回 `section.meta.narration`；Play 时 `/api/tts` 的 voice/rate/pitch 与生效配置一致；`/api/doc-play/narration` 请求带 `personalization.style/keyPoints`；`intro/outro/headings` 覆盖项锁定且不被 AI 改写；长内容自动跟随滚动、鼠标连续移动。
- **讲解动作时间线（`meta.narration.script`，可选）**：播放器按句子级 `speak / spotlight / laser / annotate / click / wait_for_user / play_video / wait` 动作执行；未提供 script 时会按扫描到的标题/段落/互动块自动编译时间线。自定义 script 的 `scenes[].heading` 匹配标题文本，`target` 使用相对 `.doc-article` 的 CSS 选择器（如 `#heading-3`、`[data-play-id="..."]`、`.tiptap-math-block`）。
- **检查点状态机**：互动 `htmlBlock` 与 `igcseQuestion` 在讲完提示后进入 `waiting` 状态，先等待学习者在页面上操作或点击 HUD「Continue」，超时时间由 `meta.narration.checkpointTimeoutMs` 控制（默认 15s）；用户未操作超时后才自动演示互动，题目在用户作答/继续后给出简短口语反馈。
- **舞台叠加层**：讲解时自动显示 spotlight 聚光灯、激光笔光点与公式/标题标注层；暂停或等待操作时隐藏叠加层，允许自由滚动和交互。

## HyperFrames 视频规范

每个 subtopic 固定制作 **1 个** HyperFrames 总览视频。**制作前必须先加载并遵循 `.trae/skills/hyperframes-science-video/SKILL.md`**（`Skill: hyperframes-science-video`）理解分镜、TTS、背景音乐、HyperFrames/GSAP 合成、公式/代码/图表/3D 的 JS 库渲染（§4.1）与单文件播放器打包；**制作完成后必须按该 skill 做检查**（HyperFrames `check` 0 errors、snapshot 抽帧 + Playwright 按场景与关键时间段逐帧检查，发现问题必须修复并重检）。本课程覆盖以下差异：

- **语言**：视频旁白与字幕全部为 **English**（不跟随该 skill 示例中的中文配音/中文字幕）。配音使用 Edge Neural TTS 英语音色，推荐 `en-GB-SoniaNeural`（女声）或 `en-GB-RyanNeural`（男声）；语速 `+0%`～`-5%`。字幕、封面、播放器按钮文案也改为英文（Play / Pause / CC / Speed / Replay 等）。
- **时长与节奏**：60～100 秒，6 个场景、每场景 2 句旁白；每句 12～28 个英文单词，适合 TTS 朗读；按旁白实测时长反推场景时长（LEAD 1.0～1.2s、GAP 1.2～1.4s、HOLD 1.8～2.0s）。
- **内容**：场景建议覆盖：概念引入 → 核心定义/读法 → 图形或过程演示 → 关键规则 → 易错点 → 快速例题与总结。公式/符号在旁白里读成英文口语（如 "three squared equals nine"、"x to the power of negative two"），避免 TTS 直接读乱符号。
- **画面**：1920×1080，浅色渐变 + 网格 + 光斑，与 0580 数学课程视觉一致；字号 ≥28px；底部字幕浮层不挡主内容。
- **公式/代码/图表渲染**：视频里所有根号（`\sqrt` / `\sqrt[3]`）、分数、指数、π、循环小数等公式必须用 **KaTeX 预渲染为 HTML**（`katex.renderToString`）并把 KaTeX CSS 与 woff2 字体以 base64 内联进单文件播放器；禁止 `√`、`∛`、`<sup>` 等纯文本近似；代码用 highlight.js，图表用 ECharts/SVG，3D/物理按 `hyperframes-science-video` §4.1 用 Three.js/cannon-es/matter-js。
- **制作后检查（强制）**：视频完成后必须按 `hyperframes-science-video` 执行 HyperFrames `check`（0 errors）、snapshot 抽帧与 Playwright 分段截图检查；**不能只看开头**，要检查每个场景动画中后段（第二句字幕、卡片/公式出现时，以及 31–35s 这类边界时间段），确认无溢出、遮挡、换行、重叠、乱码；验证 `.katex` 字体加载成功、字幕/音频同步和封面/播放/进度/倍速/CC 正常、单文件无外部 CDN。发现视觉问题必须修复并重检。CSS 不要用 `.card span` 这类后代选择器（会命中 KaTeX 内部嵌套 span 导致巨大药丸/溢出），改用 `.card > span` 或专用 class。
- **输出与嵌入**：
  - 输出 **仓库根目录** `public/videos/0580-<code-slug>.html`（如 `0580-c1-1-types-of-number.html`），页面路径 `/videos/0580-<code-slug>.html`；
  - 单文件播放器：GSAP 内联、MP3 base64 内联、封面点击播放（不自动播放）、进度/时间/倍速（0.75×–2×）/重播/CC 字幕/全屏；音频与 `gsap.timeline` 同步；
  - 章节内在 `🎬 Video overview` H2 后插入一个 `video` 节点：
    ```json
    {
      "type": "video",
      "attrs": {
        "src": "/videos/0580-c1-1-types-of-number.html",
        "previewType": "hyperframes",
        "kind": "hyperframes",
        "name": "C1.1 Types of number — overview",
        "width": 1280,
        "height": 720,
        "uploaded": true
      }
    }
    ```
    节点格式与 `app/components/base/ueditor/render/nodes/video.vue` 的渲染契约一致；同一 section 不重复插相同 src；
  - 先跑 HyperFrames `check`（0 errors）并 snapshot 目视检查，再写入；视频 HTML 200 可访问。
- **质量要求**：视频不能只念 PPT；至少包含一个动态图形/步骤动画和一个快速例题；封面展示章节标题；若视频内容与章节文字不一致，以章节最终内容为准重录。

## HTML 讲解块与互动组件规范

沿用 GESP 教程的 `gx-` 样式与 P0/P1/P2 互动模型。**所有 `htmlBlock` 自包含**：最外层 `<div class="gx">`，内部第一个元素是 `<style>`（复制基础 `.gx` CSS），类名统一 `gx-` 前缀。`data-gp` 可取 `syllabus`、`goal`、`explore`、`practice` 等，便于校验与检索。

### 基础样式（复制到每个 htmlBlock）

```css
.gx{border:1px solid #dbe3ef;border-radius:16px;background:linear-gradient(180deg,#f8fbff,#fff);padding:18px;margin:14px 0;color:#172033;font-size:14px;line-height:1.75}
.gx *{box-sizing:border-box}
.gx-h{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:700;color:#1e40af;margin:0 0 8px}
.gx-sub{color:#475569;font-size:13px;margin:0 0 12px}
.gx-grid{display:grid;gap:10px}
.gx-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px}
.gx-k{font-weight:700;color:#1e3a8a;margin-bottom:2px}
.gx-d{color:#475569;font-size:13px}
.gx-tip,.gx-ok,.gx-warn,.gx-note,.gx-change{border-left:4px solid #3b82f6;background:#eff6ff;border-radius:8px;padding:10px 12px;margin-top:12px;font-size:13px;color:#1e3a8a}
.gx-ok{border-left-color:#10b981;background:#ecfdf5;color:#065f46}
.gx-warn{border-left-color:#ef4444;background:#fef2f2;color:#991b1b}
.gx-note{border-left-color:#f59e0b;background:#fffbeb;color:#78350f}
.gx-change{border-left-color:#8b5cf6;background:#f5f3ff;color:#5b21b6}
.gx-predict{border-left:4px solid #0ea5e9;background:#f0f9ff;border-radius:8px;padding:10px 12px;margin-top:12px;font-size:13px;color:#075985}
.gx-table-wrap{overflow-x:auto;border:1px solid #dbe3ef;border-radius:12px;background:#fff;margin-top:10px}
.gx table{width:100%;border-collapse:collapse;font-size:13px;line-height:1.7}
.gx th{background:#eff6ff;color:#1e3a8a;text-align:left;padding:8px 12px;border-bottom:2px solid #bfdbfe;font-weight:700}
.gx td{padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#334155;vertical-align:top}
.gx details{margin-top:10px;background:#fff;border:1px dashed #cbd5e1;border-radius:10px;padding:8px 12px}
.gx summary{cursor:pointer;font-weight:600;color:#334155;font-size:13px}
.gx-flow{display:flex;align-items:stretch;justify-content:center;gap:6px;flex-wrap:wrap;margin:12px 0}
.gx-flow-step{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:104px;padding:8px 10px;border-radius:10px;border:1px solid #e2e8f0;background:#fff;font-size:12px;text-align:center}
.gx-check-list{display:grid;gap:6px;margin-top:8px}
.gx-check-list label{display:flex;gap:8px;align-items:flex-start;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:7px 10px;font-size:13px;color:#334155}
```
> 禁止使用 `.gx-frac`、`√`、`x<sup>2</sup>` 等纯文本数学排版；htmlBlock 内公式统一用构建期 KaTeX 预渲染 HTML + 内联 KaTeX CSS/字体（`.math-inline .katex`），代码用 highlight.js，见「数学内容与公式规范」。

### 互动形式矩阵（数学课优先用真实计算型 widget / 非传统互动）

**硬性要求：`htmlBlock` 里不要出现传统选择题（A/B/C/D 选项按钮）和传统填空题（输入格 / 下拉选择）。** 复习巩固应改为非传统互动实验（点击图形区域、涂格子、配对、排序、点选符合条件的卡片、数轴取区间、计算器/步进器），真题则用正文的 `igcseQuestion` 嵌入，并优先选 `venn` / `grid` / `numberline` / `transform` / `dial` / `hotspot` 等已有互动题型。

| 场景 | 推荐形式 |
|---|---|
| 集合关系 | 可点击的 Venn 图区域（点区域着色后 Check，对比目标区域集合） |
| 分数/百分数/面积模型 | 可点击的方格网（格子着色，Check 数量/比例） |
| 概念配对（公式↔结果、单位换算、12/24 小时、百分比↔乘数等） | 左右卡片点击配对（Match） |
| 排序（大小顺序、BIDMAS 步骤、学习顺序等） | 点击令牌按顺序排列（Order） |
| 找出符合条件的一组数（质数、平方数、标准形式写法等） | 令牌网格点击选择后 Check（Pick） |
| 数轴区间 / 边界 | 点击数轴设定区间与开闭端点（Number line） |
| 计算与规律观察 | `calcLab` 实时计算器、`stepWidget` 步进器；仅改参数看结果，不做选择/填空 |
| 运算/换算/取整/比例 | `calcLab` 输入框 + 计算按钮 + 重置 + 示范值；结果必须显示中间步骤 |
| 分步推理（order of operations、bounds、indices、standard form） | `stepWidget` 下一步/重置，高亮当前步骤 + 状态变量 |
| 先预测再核对 | `.gx-predict` + 紧随其后的 `<details>`（P2 自动增强） |
| 自测清单/考前检查 | `<details>` 折叠或 `.gx-check-list`（P2 自动统计） |
| 图形/图表/数轴/Venn | 内联 SVG + 可点击/可输入控件改变高亮区域 |

数学主题互动示例（至少每节 1 个 `.gx-lab`）：
- C1.1：number classifier（natural / integer / prime / square / cube / rational / irrational）、prime factor tree。
- C1.2：Venn diagram toggle（点击区域切换 shaded/unshaded，并显示 `A ∩ B` 等表达式）、set notation converter。
- C1.3：squares/cubes/roots calculator（含 `√`、`∛`、`n²`、`n³`）。
- C1.4：fraction ↔ decimal ↔ percentage 转换实验台，含 recurring decimal 展示。
- C1.5：ordering number line 拖拽/排序 + rounding 练习。
- C1.6：order of operations 步进器（brackets → indices → ×/÷ → +/−），负数运算。
- C1.7：indices rule calculator（`a^m × a^n`、`a^m ÷ a^n`、`(a^m)^n`、`a^0`、`a^-n`）。
- C1.8：standard form converter（ordinary ↔ standard form，系数范围检查）。
- C1.9：rounding to dp/sf 实验台 + estimation（1 sf 近似）演示。
- C1.10：bounds calculator（输入 rounded value 与 accuracy，输出 UB/LB）。
- C1.11：ratio simplifier / divide in ratio / scale converter。
- C1.12：speed–distance–time / density / pressure 计算器（单位换算提示）。
- C1.13：percentage of amount / percentage change / reverse percentage 实验台。
- C1.14：calculator entry/display 练习（如把 2 h 30 min 输入为 2.5，把 3.25 h 解读为 3 h 15 min）。
- C1.15：12/24-hour clock 转换、时间加减、timetable 读取器。
- C1.16：货币兑换计算器（双向汇率）。
- E1.17：compound interest / exponential growth & decay 模拟器（初始值、增长率、期数，显示每期值）。
- E1.18：surd simplifier（`√n` 化为 `a√b`）与分母有理化演示。

### 互动实现约定（沿用 GESP）

1. `htmlBlock` 在 `iframe srcdoc` + `sandbox="allow-scripts"` 中渲染：**不能使用 localStorage / sessionStorage、父页面 DOM、外部 CDN**；状态保存在当前 iframe 内存。
2. 每个 widget 使用唯一 `data-gx-widget="w-c1x-..."`，脚本 IIFE 并在 `root` 内查询；不要重复 key；不要写 `</script>` 字符串。
3. 反馈同时用颜色 + `✓`/`✗` 文字；按钮有 hover/disabled 状态；提供「Reset」或可反复切换的示例。
4. 需要 P2 增强（`.gx-predict`、`<details>`、`.gx-check-list`）时，在 HTML 末尾注入同一个 P2 CSS/JS（用 `/*GX_P2*/` 标记幂等），或使用已有 `injectP2()` helper。
5. 正文公式用 `mathInline` / `mathBlock` 节点（宿主 KaTeX 渲染）；htmlBlock 内公式也用 KaTeX，但必须构建期 `katex.renderToString` 预渲染为 HTML 并内联 KaTeX CSS/woff2 字体到 `<style id="katex-inline-style">`（或内联本地 KaTeX 运行时处理动态输出）；代码用 highlight.js；禁止在 htmlBlock 中保留纯文本/Unicode 公式（`√`、`<sup>`、`a/b`、`1/x` 等）或纯 `<pre>` 代码。写完后必须验收 `.katex` / `.hljs-*` 存在、字体 `loaded`、无 `√` 纯文本残留。

## 题目嵌入规范

- 题目节点：
  ```json
  { "type": "igcseQuestion", "attrs": { "code": "0580-m25-32-q4@(c)", "note": "Pick the largest prime number from the list." } }
  ```
  `note` 可选，用一句英文说明学生要做什么（尤其是 `@(b)(i)` 这种脱离主干的子题）；综合练习可写 `Paper 2 · June 2024`。
- 每个题码必须先用 SQL 验证：
  - 基础码 `code.split('@')[0]` 存在于 `igclass_items`（subject 81, category question）；
  - 若含 `@`，从基础题的 `payload.options.questions` 中确认对应 `label` 存在；
  - 用 `payload.meta.syllabusCodes` 与题型确认它与当前知识点相关；
  - 同一 section 内码字符串不重复。
- 每节题量建议：
  - 知识 H2 内的历年真题 2～4 道（每个 H2 视需要 1～2 道，不强制每个 H2 都有）；
  - 结尾 `✍️ Exam-style practice` 综合历年真题 **5～8 道**；
  - 可穿插自编练习题/非传统互动实验，不要求全部是历年真题；自编题明确标为 Practice。
  - **topic 导览页不放 `igcseQuestion`**。
- 选择真题时优先用 `venn` / `grid` / `numberline` / `transform` / `dial` / `hotspot` 等特殊互动题型；没有特殊题型时仍保留真实 past-paper 填空题，但**不要**在 `htmlBlock` 里再做一道传统选择题/填空题。
- 综合练习 5～8 题应覆盖本节主要考法，尽量包含 Core 与 Extended（如适用），并避免与知识 H2 中已用的题码重复；不要为凑题量重复堆砌同质题。
- 不要改题目 payload/解析；题目解析规范遵循题库既有约定（单字段 `explanation`，不出现 A/B/C/D 选项序号）。
- 题目渲染行为（代码契约，不是内容编辑）：任何人点击 Submit 后结果显示 **Correct answer** 和 **Explanation**；课程老师及以上角色（`admin` / `course_teacher` / `course_editor`）在章节里额外看到 **Show answer**，点击后会在不向服务器提交答题记录的情况下填充正确答案、显示判定与答案/解析（调用 `GET /api/igclass/scheme?code=...`）。

## 自动化生成与校验流程

推荐在 `/tmp/<task>/` 下写 Node 脚本，复用：

1. Tiptap 基础节点 builder：`heading`、`paragraph`（支持 `$...$` 转 `mathInline`）、`bulletList`、`blockquote`、`mathBlock`、`igcseQuestion`、`video`、`table`（Key terms 两列）、`vue`（mindmap）、`htmlBlock`。
2. 考纲抽取 helper：用 PyMuPDF 读 `public/syllabus/0580_syllabus_2028-2030.pdf`，按 subtopic code 定位 `Candidates should be able to:` 段落，返回原文条目与页码；抽取结果人工核对后再写入。
3. HTML 工具：`gx` 基础 CSS、`PRED(q, answer)`、`TIP/NOTE/WARN/OK/CHANGE`、`TBL`、`CARDS`、`FLOW`、`CHECK`、`EXPLORE`、`stepWidget`、`calcLab`、`injectP2`；**非传统互动实验**用 `labs.mjs` 的五类：`vennClickLab`（点击 Venn 区域）、`gridShadeLab`（点格子着色）、`matchLab`（左右配对点击）、`orderLab`（按序点击令牌）、`pickLab`（点选符合条件的一组令牌），以及 `numberLineLab`（数轴点击取区间）；`htmlBlock` 内不使用传统选择题/填空题。若临时 helper 不存在，先从同仓库/现有脚本或 GESP 教程里提取后放进任务目录，不依赖易失的 `/tmp/gesp_l38`。
4. `assembleLesson({...})` 固定顺序组装：
   导语 → blockquote → `📜 Syllabus requirements` → `🎯 Learning objectives`（goal 块）→ `📖 Key terms` + table → `🎬 Video overview`（video 节点）→ 知识 H2（文字 + htmlBlock + math + questions/互动）→ `📝 Summary and exam practice`（mindmap + explore htmlBlock + summary htmlBlock + `✍️ Exam-style practice` 5～8 题）。扫描所有 htmlBlock 并调用 `injectP2`。
5. 写库前运行结构校验：
   - 数据库标题与目标 section 一致；
   - 前四个 H2 依次为 `📜 Syllabus requirements`、`🎯 Learning objectives`、`📖 Key terms`、`🎬 Video overview`；
   - `📜 Syllabus requirements` 有官方原文/要点与来源版本，并含 Core/Extended 标注；
   - 最后一个 H2 为 `📝 Summary and exam practice`；其内有 mindmap、`data-gp="explore"`、总结 HTML、`✍️ Exam-style practice`；
   - subtopic 知识 H2 数量 3～6（topic 导览页 3～4），每个知识 H2 至少 1 个 htmlBlock 与 1 个学习活动（真题、自编练习块、互动实验或自测之一即可）；
   - 综合练习历年真题 5～8 道；全节题码不重复（知识 H2 与 summary 不重复）；
   - 至少 1 个 `.gx-lab` / `data-gx-widget`，且 htmlBlock 内无传统选择题/填空题 markup；
   - 至少 1 个 `.gx-predict` + 紧跟的 `<details>`（P2）；
   - subtopic 至少 1 个 `mathBlock` 或 `mathInline`；topic 导览页可无数学块；
   - subtopic 有且仅有 1 个 `video` 节点，`attrs.src` 指向 `/videos/0580-*.html` 且文件存在；
   - topic 导览页：每个导览 H2 至少 1 个 htmlBlock，**不要求题目/不要求视频**；
   - 所有题码基础码存在、子题标签存在、同节不重复；
   - 无占位文字（TODO、still being written、待补充等）；
   - 无 `analysis`/`analysisEn` 等旧题目字段（不改题库，仅检查引用题目）。
6. 备份目标 section 原 content 到临时 JSON；事务写库。
7. 浏览器验收（Playwright，`${BASE_URL:-http://127.0.0.1:3000}/doc/44/<sectionId>`）：
   - HTTP 200；页面无 `pageerror` / console error / iframe 错误；
   - H2 序列正确：`Syllabus requirements` → `Learning objectives` → `Key terms` → `Video overview` → 知识点 → `Summary and exam practice`；
   - `.igclass-question` 题目卡片数量与预期一致且无“加载失败”（topic 导览页可为 0）；
   - 视频验收：`iframe[src*="/videos/0580-"]` 存在、`.html` 资源 200、`window.__timelines['...'].duration()` 等于 total、封面显示、音频默认 `paused=true`；点击封面后 `timeline.time()` 前进且 `audio.paused=false`；倍速按钮切换后 `audio.playbackRate` 变化；暂停生效；
   - 抽查一道题点击 Submit 后结果区同时出现 **Correct answer** 与 **Explanation**；管理员/课程教师登录后可见 **Show answer** 按钮，点击后答案框被填入正确值、显示判定与解析，且不产生 `/api/igclass/answer` 请求；
   - `.mindmap-card` 存在；
   - 遍历所有 iframe：统计 `[data-gx-widget]`、`.gx-predict`、`details`、`.gx-check-list`；点击 widget 的主按钮/答对选项/计算按钮，断言 DOM 变化与输出无 `NaN`/`undefined`/`输入有误`；
   - 点击 `.gx-p2-btn` 后 details 展开；点“我猜对了/猜错了”后 `.gx-p2-score` 更新；勾选 `.gx-check-list` 后 `.gx-check-progress` 数字变化；
   - 页面文本无 `<div class="gx"`、`<style>` 原始标签泄漏。
8. 写后校验数据库：`doc_sections.content` 中结构计数、题码校验、视频节点校验、无占位词。

## Tiptap 节点速查

- 标题：`{ "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "1 · Types of number" }] }`
- 段落（含行内数学）：`content` 中混排 `{ "type": "text", "text": "..." }` 与 `{ "type": "mathInline", "attrs": { "latex": "..." } }`
- 加粗段落：text 加 `marks: [{ "type": "bold" }]`
- 数学块：`{ "type": "mathBlock", "attrs": { "latex": "..." } }`
- 真题：`{ "type": "igcseQuestion", "attrs": { "code": "0580-m25-12-q4@(a)", "note": null } }`
- HTML 块：`{ "type": "htmlBlock", "attrs": { "html": "<div class=\"gx\">\n<style>...</style>\n...</div>" } }`
- 视频节点：
  ```json
  { "type": "video", "attrs": { "src": "/videos/0580-c1-1-types-of-number.html", "previewType": "hyperframes", "kind": "hyperframes", "name": "C1.1 Types of number — overview", "width": 1280, "height": 720, "uploaded": true } }
  ```
- 思维导图：`{ "type": "vue", "attrs": { "type": "mindmap", "title": "...", "height": 480, "expandLevel": 2, "content": "# ...\n## ...\n- ..." } }`
- 表格（Key terms）：普通 Tiptap `table`（`tableRow` + `tableHeader`/`tableCell` + `paragraph`），表头固定 `Term` / `Meaning`。

## 验证清单（写库后必须逐项检查）

- [ ] 目标 section 标题与数据库完全一致
- [ ] 导语 + blockquote 学习提示
- [ ] 第一个 H2 `📜 Syllabus requirements`：官方考纲原文、`[Core]`/`[Extended]` 标注、来源版本/页码
- [ ] 第二个 H2 `🎯 Learning objectives`：`data-gp="goal"` 块（3～5 条可检验目标 + 学习路径）
- [ ] 第三个 H2 `📖 Key terms` + 两列表格 `Term` / `Meaning`（8～14 条）
- [ ] 第四个 H2 `🎬 Video overview`：1 个英文旁白 + 英文字幕的 HyperFrames 视频（60～100s），`/videos/0580-*.html` 可访问，播放/倍速/CC/不自动播放验收通过
- [ ] 视频按 `hyperframes-science-video` 完成制作后检查：`check` 0 errors、snapshot + Playwright 逐场景（含动画中后段/31–35s 这类时间段）检查无溢出、遮挡、重叠、乱码；公式为 KaTeX/MathJax，代码为 highlight.js，无外部 CDN
- [ ] subtopic：3～6 个知识点 H2，每个至少 1 个 htmlBlock 与 1 个学习活动（真题/自编练习/互动/自测可混合）；不强制每个 H2 都是 `igcseQuestion`
- [ ] 父章节（topic 导览页）：只做子章节统领目录，≤ 8 个顶层块、正文简短；完整列出数据库全部子章节标题（代码 + 标题 + 一句话范围）；无知识点讲解、无 `igcseQuestion`、无 `video`、无 `mathBlock`、无互动实验、无思维导图
- [ ] subtopic 至少 1 个 `mathBlock` / `mathInline`，KaTeX 渲染正常；topic 导览页可为 0
- [ ] 表格单元格内公式使用 `mathInline` 节点（DOM 存在 `.katex`），不是 `2³ × 3²`、`a/b`、`√15` 等纯文本
- [ ] `htmlBlock` 内公式均用构建期 KaTeX 预渲染 HTML + 内联 KaTeX CSS/字体（DOM 存在 `.katex`，字体 `loaded`，无纯文本 `√`、`<sup>`、`a/b`、`.gx-frac` 残留）；代码用 highlight.js（`.hljs-*`）
- [ ] `htmlBlock` 中没有传统选择题/填空题；每题至少 1 个非传统互动（点击 Venn / 方格 / 配对 / 排序 / 令牌点选 / 数轴 / 计算器 / 步进器），点击/输入有反馈且无 JS 错误
- [ ] 每个 H2/H3 标题下内容尽量一屏内；每个 `htmlBlock` / `igcseQuestion` 前均有独立 H3
- [ ] 无连续标题/空标题页：任意 heading 的下一个顶层节点不是 heading；每个标题到下一个同级/更高级标题间至少有一个内容块；Play 模式下每个标题页都有内容（不是只有标题）
- [ ] 无需要左右滚动的内容：多个公式拆成独立 `mathBlock` 行；在 1440/1024/390 宽度下 `.doc-article` 与 `.katex-display` 无横向溢出（`scrollWidth <= clientWidth`）
- [ ] 公共设置 `configs.doc.play.narration` 存在；subtopic `doc_sections.meta.narration` 已入库且 Play 生效；topic 导览页 meta 可为 `{}`
- [ ] `.gx-predict` + 紧随 `<details>`，P2 自动增强生效
- [ ] 最后 H2 `📝 Summary and exam practice`：mindmap + explore + summary HTML + `✍️ Exam-style practice` 综合历年真题 **5～8 道**
- [ ] 题码存在、子题 label 存在、同节不重复（知识 H2 与 summary 不重复）；题目卡片正常加载
- [ ] 无 `still being written` / TODO / 占位文字；无原始 HTML 泄漏
- [ ] 页面无控制台错误；iframe 自适应高度
- [ ] 写前已备份原 section；`01 · Number` 旧版章节如需迁移，逐节按新结构重写并验收（本次只更新 skill，不批量改现有章节）
