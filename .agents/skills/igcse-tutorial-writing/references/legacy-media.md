# 旧章节维护资料

仅修订既有视频、旧播放器或特殊 HTML 时按需参考。以下历史顺序、必做视频、占位规则与独立 CSS 不适用于分页课件。

## 一屏原则与教师讲解 meta

- **一屏原则（强制）**：每个 H2 或 H3 标题下方内容高度尽量控制在一屏内（1440×900 阅读区约 800px）；长内容拆成多个 H3；**每个 `htmlBlock`、`igcseQuestion` 前必须有独立 H3**，综合练习每道题前也放 H3（如 `### Practice 1 · Paper 2 · June 2024`）。
- **禁止横向滚动（强制）**：不要在一行里用 `\qquad` / `\quad` / 逗号串联多个公式；多个公式或独立结论必须拆成多个 `mathBlock`（每行一个短公式），长数列按每行 3–4 项换行；每个 `mathBlock` 在 390px 移动端宽度下也不应横向溢出；避免超长行内公式。表格/HTML 卡片/网格需响应式（`max-width:100%`、`minmax(0,1fr)`、可换行），表格单元格保持简短，不能依赖 `overflow-x:auto` 才能阅读；代码块短行优先，必要时允许 `white-space: pre-wrap`。正文在 1440、1024、390 宽度下应满足 `.doc-article` 与 `.katex-display` 的 `scrollWidth <= clientWidth`。
- **禁止连续标题 / 空标题页（强制）**：任意两个标题节点之间必须有至少一个内容块，不能出现 H2 紧接 H3 的“裸标题”，例如 `📜 Syllabus requirements` 紧接 `Official syllabus outcomes`、`📖 Key terms` 紧接 `Term list`、`🎬 Video overview` 紧接 `Overview video`。现行一页一 block 的布局下，除导语 block 外，每个 `igclassBlock` 都应从 H2/H3 开始，并在同一 block 内紧跟其内容；禁止一个 block 只有 heading 而把表格、widget、worked example、题目或 quiz 放到下一个顶层节点。规则：
  - 若 H3 只是重复 H2 的标签（如上述情况），**直接删除该 H3**，让 `htmlBlock`/`table`/视频等内容紧跟 H2；
  - 若知识点 H2 下确实需要 H3 拆小节，先在 H2 下写 1–2 句有意义的引导段落，再放第一个 H3（H2 页有内容，后续 H3 各自成页）；
  - 每写完一节用脚本检查：任意 `heading` 的下一个顶层节点不能仍是 `heading`；每个标题到下一个同级/更高级标题之间至少有一个内容块（paragraph / list / table / mathBlock / htmlBlock / igcseQuestion / video / mindmap 等）。
- **教师讲解（TOC Play）**：讲解语言随整节统一（0580 全部英文，单一音色）；讲解稿是教师式解释，不逐字朗读网页/表格/题目选项/按钮/原始 LaTeX；公式按英文口语读出。
- **公共设置（所有 section 共用）**：`configs` 表 key `doc.play.narration`（JSON：`language`、`voiceEn`、`voiceZh`、`rate`、`pitch`、`volume`、`style`、`autoScroll`、`showCursor`），由 `GET /api/doc-play/settings` 返回。
- **Section 个性化（随 section 入库）**：`doc_sections.meta.narration`（JSONB）字段可选：`language`、`voice`、`rate`、`pitch`、`volume`、`style`、`intro`、`outro`、`keyPoints[]`、`headings{标题文本: 自定义讲解稿}`、`autoScroll`、`showCursor`。每个 subtopic 写 `content` 时同步写 `meta`；topic 导览页 `meta` 可为 `{}`。
- **讲解运行时契约**：`GET /api/doc/doc/44/<sectionId>` 返回 `section.meta.narration`；Play 时 `/api/tts` 的 voice/rate/pitch 与生效配置一致；`/api/doc-play/narration` 请求带 `personalization.style/keyPoints`；`intro/outro/headings` 覆盖项锁定且不被 AI 改写；长内容自动跟随滚动、鼠标连续移动。
- **讲解动作时间线（`meta.narration.script`，可选）**：播放器按句子级 `speak / spotlight / laser / annotate / click / wait_for_user / play_video / wait` 动作执行；未提供 script 时会按扫描到的标题/段落/互动块自动编译时间线。自定义 script 的 `scenes[].heading` 匹配标题文本，`target` 使用相对 `.doc-article` 的 CSS 选择器（如 `#heading-3`、`[data-play-id="..."]`、`.tiptap-math-block`）。
- **检查点状态机**：互动 `htmlBlock` 与 `igcseQuestion` 在讲完提示后进入 `waiting` 状态，先等待学习者在页面上操作或点击 HUD「Continue」，超时时间由 `meta.narration.checkpointTimeoutMs` 控制（默认 15s）；用户未操作超时后才自动演示互动，题目在用户作答/继续后给出简短口语反馈。
- **舞台叠加层**：讲解时自动显示 spotlight 聚光灯、激光笔光点与公式/标题标注层；暂停或等待操作时隐藏叠加层，允许自由滚动和交互。

## 章节配图与图片位预留（强制）

信息图/图解是章节教学的一部分，必须占位规范、可检索、可替换。

教育海报（章节总览、知识总览、概念专项复习图）统一交付**纯矢量 `.svg`**：按 `academic-poster` skill 的纯 SVG 工作流直接编写 SVG XML，**禁止调用生图模型，禁止把 PNG/WebP 位图嵌入 SVG**。制作数理化海报时，按 academic-poster 的公式规范执行：正文、表格、坐标轴和页脚中的公式均用 TeX 经 MathJax SVG 或 KaTeX 渲染，化学式使用 mhchem；禁止用普通根号字符拼数字或直接采用模型生成的公式。导出前核对公式数量和布局，导出后逐式检查原尺寸局部，确认根号横线覆盖完整被开方数、分数线和上下标清晰、无缺字和裁切，并检查 XML 合法、无 `<image>`/`foreignObject`/外链、无文字重叠或溢出。失败则修复并重新导出，检查通过再入库。

### 配图位置与格式

- **资源目录**：海报一律放 `modules/igclass/public/tutorial/`，页面路径 `/igclass-assets/tutorial/<file>.svg`（如 `/igclass-assets/tutorial/0580-c1-1-types-of-number.svg`）；命名 `0580-<code-slug>-<topic>.svg`。**以后教育海报只交付 `.svg`，不再交付/引用 `.webp` 位图海报。** 不要塞进 `htmlBlock`，也不要用外链图片。
- **节点格式**：每张图前必须有独立 **H3 标题**（英文，如 `Visual overview · Types of number`、`Visual guide · Natural numbers, integers and place value`），紧接着是 Tiptap `image` 节点：
  ```json
  {
    "type": "image",
    "attrs": {
      "src": "/igclass-assets/tutorial/0580-c1-1-types-of-number.svg",
      "alt": "Infographic summarising C1.1 / E1.1 Types of number: number families, primes, factors and multiples, squares and cubes, prime factorisation, HCF and LCM, reciprocals and number words.",
      "title": "C1.1 · Types of number — visual overview"
    }
  }
  ```
  `alt` 必须具体描述图中内容（无障碍 + 可检索），`title` 写图名；`heading → image` 之间不得夹其他标题。
- **允许的位置（两种）**：
  1. **全局配图（1 张，可选）**：章节导语 blockquote 之后、`📜 Syllabus requirements` 之前，概括整节考纲内容；
  2. **知识点配图（每个知识 H2 最多 1 张）**：该知识 H2 的 `video` 与导语段落之后、第一个小节 H3（如 `1.1 ...`）之前。
- 图片内容必须与本节考纲/真题考点一致，且**不得照搬真题数字/列表**（禁止泄题，同 worked example 规则）；图中文字使用英文。
- 渲染约定：`image` 节点由 `image.vue` 渲染为 `.umo-node-image img`（`width:100%; max-width:100%`），并在图片右下角叠加前端 logo 水印（`public/logo-watermark.svg`，inline 小图除外）；点击图片打开全屏预览（`imageModal.vue`），底部缩略图列表**默认 50% 透明**、hover 完全不透明，支持左右切换、计数、键盘与触屏滑动。文档里无需额外写弹层或水印节点。图片在 1440/1024/390 宽度下应正常显示、无横向溢出。
- 目视检查时可临时把 SVG 渲染成 PNG 看局部/整页，预览 PNG 只作为 QA 临时文件，不写入文档 `src`、不交付入库。

### 上传链路双端压缩（位图照片，平台已实现，直接复用）

- 本条仅适用于编辑器/`/api/files/upload` 上传的位图照片，**不用于 academic-poster 生成的教育海报**（SVG 原样保留，不做 WebP 压缩/转码）。
- **前端**：`app/utils/image.ts` 的 `compressImageToWebp`（browser-image-compression，同源 Worker `public/browser-image-compression.js`，不访问 CDN；GIF/SVG 原样返回；失败或体积未变小自动回退原图）。
- **后端**：`server/api/files/upload` 调用 `server/utils/imageCompress.ts`（sharp：光栅图最长边 2048 + WebP q82；GIF → 动态 WebP；SVG/非图片不动；失败回退原图）。

### 尚未完成时：先预留图片位（强制）

纯 SVG 海报不依赖生图能力，原则上直接完成成品；若本轮只能先排版、尚未完成图形与公式校对，则按最终路径预留占位 SVG：

1. 按最终资源路径写 **H3 标题**（如 `Visual guide · Natural numbers and integers`）；
2. 放 `image` 节点：`attrs.src` 指向最终 `.svg` 路径（如 `/igclass-assets/tutorial/0580-c1-1-natural-numbers-integers.svg`），`attrs.alt` 与 `attrs.title` 写清**需要完成的海报：主题、要出现的模块/公式/示例、版式（建议 16:9）**；
3. 在 `modules/igclass/public/tutorial/` 生成同路径的**占位 SVG**（纯文本即可：虚线边框、`Illustration reserved` 标题、`alt` 中的内容要求、预留尺寸 `viewBox="0 0 1600 900"`），确保页面不出现破图；占位文件用 `data-image-slot="pending"` 标记（或文件名以 `-slot.svg` 结尾），便于批量检索；
4. 后续补成真实海报时：替换为同名**纯 SVG 成品**（不要改成 `.webp`），删除 `data-image-slot="pending"`，更新 `alt`/`title` 并 `update doc_sections set updated_at = now()`；节点结构与资源路径不变；
5. 已知未完成的任务在交接记录中列出「预留图片位清单」（section、H3 标题、路径、内容要求），不要用占位文字冒充正文。

## HyperFrames 视频规范

每个 subtopic 固定制作 **1 个** HyperFrames 总览视频；**每个需要解题过程的知识点再各制作 1 个分步讲解微视频**（见下方「知识点解题微视频」）。**制作前必须先加载并遵循 `.trae/skills/hyperframes-science-video/SKILL.md`**（`Skill: hyperframes-science-video`）理解分镜、TTS、背景音乐、HyperFrames/GSAP 合成、公式/代码/图表/3D 的 JS 库渲染（`4.1）与单文件播放器打包；**制作完成后必须按该 skill 做检查**（HyperFrames `check` 0 errors、snapshot 抽帧 + Playwright 按场景与关键时间段逐帧检查，发现问题必须修复并重检）。本课程覆盖以下差异：

- **语言**：视频旁白与字幕全部为 **English**（不跟随该 skill 示例中的中文配音/中文字幕）。配音使用 Edge Neural TTS 英语音色，推荐 `en-GB-SoniaNeural`（女声）或 `en-GB-RyanNeural`（男声）；语速 `+0%`～`-5%`。字幕、封面、播放器按钮文案也改为英文（Play / Pause / CC / Speed / Replay 等）。
- **时长与节奏**：60～100 秒，6 个场景、每场景 2 句旁白；每句 12～28 个英文单词，适合 TTS 朗读；按旁白实测时长反推场景时长（LEAD 1.0～1.2s、GAP 1.2～1.4s、HOLD 1.8～2.0s）。
- **内容**：场景建议覆盖：概念引入 → 核心定义/读法 → 图形或过程演示 → 关键规则 → 易错点 → 快速例题与总结。公式/符号在旁白里读成英文口语（如 "three squared equals nine"、"x to the power of negative two"），避免 TTS 直接读乱符号。
- **画面**：1920×1080，浅色渐变 + 网格 + 光斑，与 0580 数学课程视觉一致；字号 ≥28px；底部字幕浮层不挡主内容。
- **每页结尾选择题门禁（强制）**：每个 scene/page 播完后在视频**右下角**出现一个**一直闪烁的英文按钮**（如 `? Question`）提示点击；用户点击后才弹出本页**英文单选题（2–4 个选项、唯一正确）**；用户选择后，**无论答对或答错都显示解释**（`explanation` 必填）并显示 **Close** 按钮，等用户自己关闭（不自动关闭/不自动跳页）。Close 后：
  - **答对**：原右下角按钮变成 **Next** 按钮（`→ Next`），用户点击 Next 才进入下一页视频并继续播放；最后一页答对 Close 后变为 Replay/完成态；
  - **答错**：原按钮变成 **Replay（刷新/重播）** 按钮（`↻ Replay`），点击从本页开头重新播放本页视频；播完再次出现闪烁按钮，点击后同一题再次出现，直到答对。
  - 题目只考本页旁白与画面讲过的内容，正确选项位置轮换；总览视频和知识点微视频都适用。数据结构、闪动按钮、弹层与状态转换实现严格遵循 `hyperframes-science-video` `5.1（`window.__HF_CHECKPOINTS` / 按钮与弹层放在 `#root` 内；进度条不得跳过未通过页）。注意：本规则针对**视频播放器内**的门禁选择题，不违反 `htmlBlock` 内禁止传统选择题的规则。
- **公式/代码/图表渲染**：视频里所有根号（`\sqrt` / `\sqrt[3]`）、分数、指数、π、循环小数等公式必须用 **KaTeX 预渲染为 HTML**（`katex.renderToString`）并把 KaTeX CSS 与 woff2 字体以 base64 内联进单文件播放器；禁止 `√`、`∛`、`<sup>` 等纯文本近似；代码用 highlight.js，图表用 ECharts/SVG，3D/物理按 `hyperframes-science-video` `4.1 用 Three.js/cannon-es/matter-js。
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

### 知识点解题微视频（强制，for 解题过程类知识点）

- **触发条件**：知识 H2 含有 worked example、计算/推导/化简/分类/作图等**解题过程**，就必须配 1 个分步讲解视频（通常每个含 Worked example 的知识 H2；C1.1 的 6 个知识 H2 全部需要）。
- **结构与时长**：4 个场景 × 2 句旁白，总时长约 **45～90 秒**（过长会拖慢学习）；每个场景都要配 1 道本页结尾选择题门禁（页尾闪烁按钮 → 点击出题 → 对错都显示解释并手动 Close → 答对变 Next / 答错变 Replay）：
  1. 标题/场景：本节编号 + 知识点标题 + 要解决的例题；
  2. 步骤 1：读题 / 列式 / 分组 / 列因子等；
  3. 步骤 2：核心变形或第二步计算；
  4. 结果与核对：写出最终答案并检查（如 HCF × LCM = a × b）。
- **动态呈现要求**：必须用 GSAP 分步动画高亮当前步骤、逐步写出公式变形与计算结果（KaTeX 构建期预渲染），口头讲解与画面步骤同步；不能只是静态文字卡片。旁白把符号读成英文口语，避免 TTS 读乱符号。
- **文件与命名**：`public/videos/0580-<code>-<kpIndex>-<slug>.html`（如 `0580-c1-1-4-hcf-lcm.html`），composition id 同文件 slug（如 `c1-1-4-hcf-lcm`）。KaTeX 字体只内联所需子集（8 个常用 woff2），音频 64k mp3，单文件尽量 ≤ 1.3 MB；iframe `loading="lazy"`。
- **章节嵌入**：在对应知识 H2 之后紧跟 `video` 节点（与 section 2354 样例一致：H2 → video，**不加** `Video walkthrough` H3 包装，避免连续标题/空标题页；同一 section 不同 src 不重复）：
  ```json
  {
    "type": "video",
    "attrs": {
      "src": "/videos/0580-c1-1-4-hcf-lcm.html",
      "previewType": "hyperframes",
      "kind": "hyperframes",
      "name": "C1.1 · HCF and LCM — worked example",
      "width": 1280,
      "height": 720,
      "uploaded": true
    }
  }
  ```
- **checkpoint 公式**：`window.__HF_CHECKPOINTS` 的 `question` / `options` / `explanation` 如需公式，使用构建期 KaTeX 预渲染 HTML（播放器 `renderCheckpoint` 对 q/options 用 `innerHTML`），禁止 Unicode `²`、`³`、`√`、`∛`、`<sup>`；scene 的 tags/badge 公式同样用 `.math-inline` KaTeX。视频旁白/画面示例数字也必须与本节真题不同（防止视频泄题）。
- **成片要求**：视频由 `hyperframes-science-video` 构建并按该 skill 完成录制自检；成片支持封面点击播放、不自动播放、倍速/CC/暂停、公式 KaTeX 渲染、逐 scene checkpoint 门禁与答对 Next / 答错 Replay 流转。详细验收项统一由 `igclass-chapter-student-audit` 覆盖。

## HTML 讲解块与互动组件规范

> **优先使用上方「Tutorial Vue 组件节点」**：8 个标准互动 widget、Worked example、Syllabus requirements 与 Summary 已组件化，不要再把它们写成重复的 htmlBlock。本节规范仅适用于暂未组件化的自定义互动 / 历史 htmlBlock。

**核心原则：互动模拟优先，减少纯阅读与选择作答。** 所有 `htmlBlock` 自包含：最外层 `<div class="gx">`，内部第一个元素是 `<style>`（复用共享 `.gx` 基础 CSS 变体），类名统一 `gx-` 前缀。`data-gp` 可取 `syllabus`、`explore`、`practice` 等（不再使用 `goal`），便于校验与检索。

### 制作标准（强制）

1. **每个知识 H2 至少 1 个真实互动模拟 `htmlBlock`**：根节点带 `class="gx-lab"` 与唯一 `data-gx-widget="w-0580-c1x-..."`，用户点击/输入/拖动后**立即重新计算并更新 DOM 输出**（生成器、步进器、参数探索器、可视化构建器、检查器）。模拟不需要判分，但不能只是点击展开答案。
2. **大幅减少纯阅读块**：不要再用大段静态解释卡片/纯表格/“Predict first” 取代互动；`htmlBlock` 的文字只保留 1～2 句引导 + 输出区。`.gx-predict` + `<details>` 可作为可选的轻量提示，但不得作为知识 H2 唯一的 htmlBlock 内容。
3. **禁止传统选择题/填空题/选择作答型互动**：`htmlBlock` 内不要出现 A/B/C/D 选项、`<select>`、答案输入框、radio/checkbox 判题，也不再用 pick-one/set 点击判分、match 配对判分、order 排序判分作为主要互动（这些会退化成“选择类作答块”）；自测清单 `.gx-check-list` 在阅读器里会被隐藏，不要依赖它。
4. **每个输入框都必须配可点击控件（强制）**：凡需要用户输入/填写数字或文本的互动组件，都必须同时提供可点击按钮——如 `−1 / +1` 增减按钮、预设值/选择按钮、随机按钮等；用户**不输入**也能通过点击完成互动，并看到输出实时变化。不能只放 `<input>` 让用户必须打字。
5. **模拟对象示例**（按主题灵活设计，不限于此）：
   - 质数/因数/倍数：**Next-prime generator**（每次点击出现下一个素数，1 不是素数、2 是唯一偶素数）+ **Factor & multiple explorer**（输入 2～100 的整数，显示全部 factors、factor pairs、prime factorisation、前 10 个 multiples；点击任一 factor 查看其 multiples）；
   - 位值/大数读写：输入 1～999 999 的数字 → 显示分节、英文读法、各数位 place value（如 `Place-value and number-word machine`）；
   - 平方/立方/根：改变 n → n×n 方格可视化、n²、n³、√、∛ 的 KaTeX 公式（如 `Square, cube and root machine`）；
   - HCF/LCM：点击数字对/输入参数 → 质因数分解、HCF、LCM 与 `HCF × LCM = a × b` 校验；
   - 有理/无理数与倒数：点击数卡 → 显示分数/小数形式、判定理由、倒数与 `x × 1/x = 1`（如 `Number inspector`、`Reciprocal machine`）；
   - 综合复习：Number detective（输入整数 → prime/composite、odd/even、square/cube、factors、prime factorisation、multiples）。
6. **输出可验证**：默认加载一个示例状态；按钮/输入变化后输出区必须有可见变化且无 `NaN`/`undefined`；提供 Reset 或可反复切换；公式输出必须是构建期 KaTeX 预渲染 HTML（或内联运行时），禁止纯文本公式与 `<sup>`。
7. **表格边框清晰**：htmlBlock 中的对比表/错题表（如 `Common mistake` / `Correct approach`）必须有清晰可见的单元格 box line（建议 `border:1.5px solid #94a3b8; border-collapse:collapse`，首列浅红底、次列浅绿底），不要使用过浅的 `border-bottom` 导致表格内部线条看不清。
8. **关键词 hover 术语提示**：`useHtmlRender` 会自动把本章 `Key terms` 表里的术语注入 htmlBlock iframe，并在正文关键词上加 dotted underline + 悬浮释义（与主文档共用 tooltip）；制作 htmlBlock 时把重难点词写进 `📖 Key terms` 即可自动生效，无需在 html 块内重复写释义。不要在 `<button>`、`<input>`、`code`、`pre` 或带 `data-keyterm-skip` 的元素里要求 hover tip（这些区域默认跳过）。

### 视觉与控件美感规范（强制）

htmlBlock 不是“能点就行”，必须和站点 `.gx` 设计语言保持一致；**禁止只套浏览器默认按钮/输入框样式**（默认灰底、小字号、小圆角、无 hover/focus、按钮高度参差都算不合格）。

1. **统一控件皮肤**：按钮和输入框必须显式定义 `font / min-height / padding / border-radius / border / background / color / cursor / transition`；同一节（最好全站）使用一致视觉。
2. **按钮规范**：
   - 最小点击高度 `36px`，`padding: 8px 15px`，`border-radius: 999px`，`font-size: 13px; font-weight: 700; white-space: nowrap`；
   - 必须有 `hover`（浅蓝底/蓝边）、`active`（轻微下沉）、`focus-visible`（外圈焦点环）、`disabled`（降低透明度）状态；
   - 区分用途变体：`btn-step`（−1/+1 等浅蓝步进）、`btn-preset`（白底描边预设值）、`btn-random`（浅紫随机）、`btn-primary` / `.on`（蓝色渐变主操作或选中态）；
   - 不要在 `<button>` 里只放符号导致含义不明；文字优先，emoji 只能作辅助。
3. **输入框规范**：`padding: 7px 10px`、`border-radius: 10px`、`border: 1.5px solid #cbd5e1`、`font-size: 13.5px`、`font-weight: 600`，聚焦时 `border-color: #2563eb + 3px 蓝色 focus ring`，避免与按钮高度不一致。
4. **布局与排版**：
   - 标题 `15–16px / 800`（蓝 `#1e40af`），说明 `12.5–13px`（slate）；输出 `13.5px`，结果数值加粗蓝色；
   - 卡片/面板圆角 `12–16px`、1px–1.5px 浅色描边、轻阴影；模块间距 `8–12px`；控件行 `display:flex; gap:8px; flex-wrap:wrap; align-items:center`；
   - 配色统一：主色蓝 `#2563eb/#1d4ed8`、成功绿 `#15803d/#dcfce7`、错误红 `#dc2626/#fee2e2`、提示紫 `#5b21b6/#f5f3ff`、文本 `#172033/#334155/#64748b`；不要出现荧光色或深色区块混搭。
5. **状态反馈**：输入/点击后输出区域立即变化；bit/选项选中态有明确颜色 + 边框变化；表格表头浅蓝底、内部边框清晰；不要让按钮变成纯文字链接或未对齐的裸方块。
6. **交付标准**：按钮高度一致、圆角/配色统一、无默认样式、无文字挤压/换行歪斜、无横向溢出；旧 `.tt` 风格 widget 也要升级为统一现代样式。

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
/* 控件统一样式：所有 htmlBlock 的按钮/输入框至少达到这个完成度 */
.gx input[type=text],.gx input[type=number]{font:inherit;font-size:13.5px;font-weight:600;padding:7px 10px;border:1.5px solid #cbd5e1;border-radius:10px;background:#fff;color:#172033}
.gx input[type=text]:focus,.gx input[type=number]:focus{outline:none;border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.18)}
.gx button{display:inline-flex;align-items:center;justify-content:center;gap:5px;font:inherit;font-size:13px;font-weight:700;line-height:1.2;min-height:36px;padding:8px 15px;white-space:nowrap;border:1.5px solid #cbd5e1;border-radius:999px;background:#fff;color:#334155;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.05);transition:background .15s ease,border-color .15s ease,color .15s ease,box-shadow .15s ease,transform .05s ease}
.gx button:hover{background:#eff6ff;border-color:#93c5fd;color:#1d4ed8;box-shadow:0 3px 8px rgba(37,99,235,.12)}
.gx button:active{transform:translateY(1px);box-shadow:none}
.gx button:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(37,99,235,.25)}
.gx button:disabled{opacity:.5;cursor:not-allowed}
.gx button.btn-primary,.gx button.on{background:linear-gradient(135deg,#2563eb,#1d4ed8);border-color:#1d4ed8;color:#fff}
.gx button.btn-step{background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8}
.gx button.btn-random{background:#f5f3ff;border-color:#ddd6fe;color:#5b21b6}
```
> 禁止使用 `.gx-frac`、`√`、`x<sup>2</sup>` 等纯文本数学排版；htmlBlock 内公式统一用构建期 KaTeX 预渲染 HTML + 内联 KaTeX CSS/字体（`.math-inline .katex`），代码用 highlight.js，见「数学内容与公式规范」。

### 互动场景 → 模拟形式

| 场景 | 优先的互动模拟 |
|---|---|
| 质数、因数、倍数 | Next-prime generator；输入 n 的 Factor & multiple explorer（factors / factor pairs / prime factorisation / multiples / 点击 factor 看 multiples） |
| 位值、读写法 | Place-value & number-word machine（输入数字 → 分节 / 读法 / 各位值） |
| 平方、立方、根 | Square / cube / root machine（n×n 网格 + KaTeX 公式） |
| 质因数分解、HCF、LCM | 质因数 / HCF-LCM explorer，切换数字对或输入参数 |
| 有理/无理数、倒数 | Number inspector；Reciprocal machine |
| 分数/百分数/面积模型 | 可点击或拖动的方格网/滑块，实时显示数量或比例 |
| 计算与规律观察 | 参数输入 + 实时计算 / 步进器；只改参数看结果，不做选择/填空判分 |
| 综合复习 | 可输入任意数字的 Number detective / mixed explorer |

数学主题互动示例（至少每节 1 个 `.gx-lab`）：
- C1.1：place-value & number-word machine、next-prime generator、factor & multiple explorer、square/cube/root machine、HCF/LCM explorer、number inspector、reciprocal machine、number detective。
- C1.2：Venn diagram toggle（点击区域切换 shaded/unshaded，并显示 `A ∩ B` 等表达式）、set notation converter。
- C1.3：squares/cubes/roots calculator（含 `√`、`∛`、`n²`、`n³`）。
- C1.4：fraction ↔ decimal ↔ percentage 转换实验台，含 recurring decimal 展示。
- C1.5：ordering number line 拖拽/滑块 + rounding simulator。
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
2. 每个 widget 使用唯一 `data-gx-widget="w-c1x-..."`，脚本 IIFE 并在 `root` 内查询；不要重复 key；不要写 `</script>` 字符串；输入/按钮要有默认状态与 Reset。
3. 交互要有明确反馈：颜色 + 文字（如当前选中、输出结果）；按钮有 hover/disabled 状态；参数改变时实时更新；无判分也可以。
4. 需要 P2 增强（`.gx-predict`、`<details>`）时，在 HTML 末尾注入同一个 P2 CSS/JS（用 `/*GX_P2*/` 标记幂等），或使用已有 `injectP2()` helper；P2 不能代替互动模拟。
5. 正文公式用 `mathInline` / `mathBlock` 节点（宿主 KaTeX 渲染）；htmlBlock 内公式也用 KaTeX，但必须构建期 `katex.renderToString` 预渲染为 HTML 并内联 KaTeX CSS/woff2 字体到 `<style id="katex-inline-style">`（或在有限状态表中嵌入预渲染 HTML；或内联本地 KaTeX 运行时处理动态输出）；代码用 highlight.js；禁止在 htmlBlock 中保留纯文本/Unicode 公式（`√`、`<sup>`、`a/b`、`1/x` 等）或纯 `<pre>` 代码。交付时 `.katex` / `.hljs-*` 必须正常渲染、字体加载成功，无 `√` 纯文本残留。
6. 新块的基础 `.gx` CSS 必须与现有共享基础样式变体一致（便于 API 端压缩为 `<!--GX_BASE:n-->`），自定义的 `.gx-sim*` 等样式放在额外的 `<style>` 中；不要重复大段基础 CSS。`scripts/generate-html-block-assets.mjs` 可从全部文档重新生成共享常量。

