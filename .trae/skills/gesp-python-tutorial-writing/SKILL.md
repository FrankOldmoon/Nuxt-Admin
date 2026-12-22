---
name: gesp-python-tutorial-writing
description: 编写或重写 GESP Python 课程章节教程（知识点二级标题 + HTML 讲解块/内联 JS 互动组件 + 代码块 + 精选真题 + 术语表 + 本节总结与思维导图），并遵循单字段 explanation 解析规范与 P0/P1/P2 互动规范。当用户要求编写、重写、补充 GESP Python 教程章节、增加互动组件或调整章节结构时使用。不用于修改题库数据或仅做题。
---

# GESP Python 章节教程写法

把教程写成「考纲知识块 → 小知识点 H2 + HTML 讲解/互动组件 + 代码示例 + 精选真题」的结构，并统一加上术语表和总结章节。适用于 `doc 47`（GESP Python 一至八级）各章节，一级 `1.1`（section 2557）是完整参考样例，`1.2`～`1.9`（section 2558～2565）为同风格实现；二级 `2.1`～`2.9`（section 2567～2575）也已完成，并加入了内联 JS 互动组件。

## 数据位置与写入方式

- 章节内容在 PostgreSQL `doc_sections.content`（Tiptap JSON：`{ "type": "doc", "content": [...] }`），文档 ID 为 `47`；一级各节 parent 为 `2556`。
- 题库题目在 `igclass_items`，题码形如 `gesp-py-l01-2024-12-q22`；题码映射参考 `modules/igclass/server/data/courses/gespPythonQuestions.ts` 与 `gespSyllabus.ts`。
- 更新章节直接写库：`update doc_sections set content = $1::jsonb, updated_at = now() where id = $2`。写前校验：
  - 所有题码在 `igclass_items` 中存在；
  - 同一章节内 `igcseQuestion.attrs.code` 不重复；
  - 章节标题与目标 section 匹配，避免写错节。
- 不要为了改一章重播种整个课程；直接读写目标 section 即可。

## 章节整体结构（固定顺序）

每节的 `content` 数组按以下顺序组织：

1. **导语段落** + 1 条 blockquote 学习提示（对应考纲知识块名称与学习重点）。
   - 随后插入 `data-gp="goal"` 的「🎯 本节目标与学习路径」`htmlBlock`：3 条可检验目标 + 学习路径提示（想一想 → 看图解 → 跑代码 → 改一改 → 做真题 → 看总结）。
2. **`📖 术语表`（二级标题）** + 普通 Tiptap `table` 节点（不是 HTML 表格）
   - 两列表头固定为 `关键词` / `解释`；
   - 收录 12～20 条本节核心术语，放在第一个知识点 H2 之前；
   - 表格节点结构：
     ```json
     {
       "type": "table",
       "content": [{
         "type": "tableRow",
         "content": [
           { "type": "tableHeader", "attrs": { "colspan": 1, "rowspan": 1, "colwidth": null }, "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "关键词" }] }] },
           { "type": "tableHeader", "attrs": { "colspan": 1, "rowspan": 1, "colwidth": null }, "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "解释" }] }] }
         ]
       }, ...]
     }
     ```
3. **每个小知识点一个二级标题**（`一、...`、`二、...`；必要时加三级标题 `1. ...`）。
   - 每个 H2 下**至少一个 `htmlBlock` 讲解块**；
   - 需要演示语法/执行过程时穿插真实 `codeBlock`（`language: "python"`）；
   - 每个 H2 末尾放 `✍️ 真题练习` 加粗段落 + 若干 `igcseQuestion` 节点；
   - 每个 H2 至少配 1 道精选题，通常 2～6 道，不要堆全部题。
4. **最后一节统一命名 `「序号、本节总结与综合练习」`**（如 `九、本节总结与综合练习`、`五、本节总结与综合练习`），内部顺序固定：
   - `vue` 思维导图节点（`attrs: { type: "mindmap", title: "1.x 章节名 · 本章知识点思维导图", height: 480, expandLevel: 2, content: markdown }`）；
   - `data-gp="explore"` 的「🧪 互动探究」`htmlBlock`（先预测、改一改、轨迹表 / 自查清单 / 考试怎么考 / 错题回看；各知识点优先放 `.gx-lab` 互动实验，并配合 P2 通用增强）；
   - 知识点总结 `htmlBlock`（速记卡 / 自查清单 / 易错提醒 / 自测 details）；
   - 加粗段落 `✍️ 综合真题练习` + 3～5 道综合题（从本节未用过的题目中精选）。

## 互动教程设计原则（教学微循环）

每个小知识点按同一个微循环组织，避免把教程写成“大段讲解 + 一堆题”：

1. **本节目标**：章节导语后、术语表前放一个 `data-gp="goal"` 的 HTML 块，列出 3 条可检验的学习目标 + 学习路径。
2. **想一想 / 先预测**：在讲解或代码前提出 1～3 个具体预测问题（输出、报错、判断），答案折叠在 `details` 里。
3. **图解讲解**：HTML 图解/表格/流程图，保持一个知识点一个核心结论。
4. **试一试**：用真实可运行 `codeBlock` 验证预测，代码必须有明确输出或明确说明无输出。
5. **改一改**：给出 2～3 个实验任务（改缩进、改边界、改运算符/参数），让学生观察变化而不是只看答案。
6. **真题迁移**：2～4 道题，按“基础判断 → 代码阅读 → 综合应用”排序。
7. **错题回看**：提示答错后回到哪个知识点或图解重看，并先预测再运行验证。

章节最后一节（`X、本节总结与综合练习`）在思维导图之后、总结 HTML 之前，放一个 `data-gp="explore"` 的互动探究块：

- 1.1～1.4、1.7 偏“先预测 + 改一改 + 考试怎么考”；
- 1.5、1.6 必须有逐轮/分步执行轨迹表；
- 1.8 必须有可修改参数的速度、方向、circle、填充实验；
- 1.9 使用可勾选的自查清单 + 全真模拟策略 + 错题回看路径。

## 互动形式选择矩阵

| 场景 | 推荐形式 | 注意 |
|---|---|---|
| 概念分类、对比、规则卡 | `htmlBlock` 卡片/表格；可加 `.gx-lab` 点击分类题 | 纯静态 HTML/CSS 即可；需要点击判定时用内联 JS + `data-why` 显示理由 |
| 语法演示、运行结果 | `codeBlock` | 自带运行、可编辑代码、行号、语法高亮、输出；`input()` 用 `window.prompt`；turtle 带动画 |
| 先预测再验证 | `.gx-predict` + 紧随其后的 `details` | 运行时 P2 增强自动加「点击核对答案」+「我猜对了/猜错了」自评 + 解析 |
| 改参数实验 | `.gx-lab` 内联 JS（如 Turtle SVG 绘图、单位换算、类型转换实验台）+ 可运行 `codeBlock` | 输入控件变化即重绘或重算，必须带明确输出与重置/示范值 |
| 执行过程跟踪 | 内联 JS 步进器（下一步/重置、高亮当前代码行、变量卡片或轨迹表） | 循环、表达式求值、分支命中优先做步进器；确保每次点击后高度可自动调整 |
| 章节结构 | `vue` 节点 `type: "mindmap"` | 初始只展开到知识点分支 |
| 自测/清单 | `<details>` 折叠或 `.gx-check-list` checkbox 清单 | P2 自动给 `.gx-check-list` 加「已勾选 x / y 项」实时统计 |
| 知识地图/筛选 | 内联 JS 按钮筛选 `.gx-mock-card` 等卡片 | 筛选结果实时显示数量 |

**重要技术边界（已更新）**：`htmlBlock` 现由 `iframe srcdoc` 渲染，iframe 设置 `sandbox="allow-scripts"`，因此内联 `<script>`、按钮点击、输入事件和 SVG 重绘都会正常执行；CSS/DOM 与主页面隔离。但 sandbox 没有 `allow-same-origin`，**不能依赖 `localStorage`、`sessionStorage`、访问父页面 DOM 或外部 CDN**，状态只保存在当前 iframe 的内存里；高度由 `useHtmlRender.ts` 自动监听 DOM 变化上报，新增/展开内容会自动撑开，折叠会收缩。简单自包含互动直接写成 `htmlBlock` 内联脚本；需要跨章节复用、复杂状态共享时再封装 Vue 组件并通过 `vue` 节点注册（参照 `mindmap`）。

## HTML 组件题型规范（重要）

- `htmlBlock` 内尽量不要出现传统选择题（A/B/C/D 选项按钮）和传统填空题（输入框/下拉选择）；需要练习时优先做**非传统交互**：点击图形/区域、数轴、方格着色、左右配对、按序点击、令牌点选、计算器/步进器、展开对照等。
- 需要自动判分的真题请用正文题目节点（如 `igcseQuestion`）嵌入，不要把题目再塞进 `htmlBlock` 里用 `quizWidget` 重做。
- 页面/卡片提交后应展示 `Correct answer` 与 `Explanation`；课程老师及以上角色在章节渲染中可看到 `Show answer`（仅本地填充并显示答案，不写服务器记录）。

## 互动组件规范（P0 / P1 / P2）

GESP 一级、二级教程已经按三层互动模型升级，后续新增或重写章节也要至少覆盖对应互动：

- **P0 核心互动**：变量名合法性检测器（1.3）、for 循环逐轮步进器（1.5）、表达式分步求值器（1.6）、ASCII/Unicode 转换器（2.4）、数学函数计算器（2.8）。
- **P1 工具型互动**：硬件/网络/流程图符号点击分类（1.1、2.1、2.3）、存储单位换算器（1.1、2.1）、缩进找错（1.2）、类型转换实验台（1.4、2.5）、`input()/print()` 模拟器（1.7）、Turtle 参数绘图器（1.8）、`//` 与 `%` 计算器（1.6）、IPv4 合法性检查、编译/解释流程演示（2.2）、过程步进器（2.3）、多分支运行器 + 德摩根定律对照（2.6）、`range()` 生成器、嵌套循环跟踪、continue/break 开关（2.7）、知识地图筛选（2.9）。
- **P2 通用增强**：所有 `.gx-predict` 预测块自动升级为「点击核对答案 → 我猜对了/猜错了自评 + 解析 + 猜对 x / x 统计」；所有 `details` 变成统一可点击展开样式；所有 `.gx-check-list` 清单自动显示「已勾选 x / y 项」。注入时用 `/*GX_P2*/` 标记保证幂等，并由全局脚本处理 `.gx-predict` 紧随其后的 `details`。

互动组件实现约定：

1. **追加进现有 `htmlBlock`，不要为互动单独插入新的顶层节点**：顶层节点索引 `b:index` 被 TOC 阅读完成状态引用，插入新节点会让后续块的已读状态错位；把互动 HTML 追加到目标讲解块末尾即可，原有节点结构和索引保持不变。
2. 每个互动 widget 使用唯一 `data-gx-widget="w-xxx"`，脚本用 IIFE 限定在 `root` 内查询，避免多个 widget 同块时互相干扰；重复执行增强脚本前检查该 key 是否已存在，或先备份/恢复后重建。
3. 风格统一复用 `.gx` 基础样式 + `.gx-lab` 实验区样式，反馈同时使用颜色 + ✓/✗ 文字，按钮要有 hover/disabled 状态，提供「重置」或可反复切换的示例。
4. 不写 `</script>` 在 JS 字符串里；不用模板字符串反引号（生成脚本里麻烦）时用普通字符串拼接；不要在 iframe 中使用 `localStorage`。
5. 分类题使用 `.gx-lab-item[data-correct][data-why]` + 类别按钮 `button[data-cat]`；步进器使用「下一步/重置 + 当前高亮行 + 变量/输出区」；计算器类组件加示例按钮，保证学生知道怎么试。

## 题目数据与解析（explanation）规范

- 题目只需要 **单一的 `explanation`**，不再保留 `analysis` / `analysisEn` / `explanationEn` 等重复或英文镜像字段；题目 title、options、content、explanation 均为单语言，不需要多语言支持。
- `explanation` 必须解释「为什么选这个答案 / 为什么其他选项不对」，不要只重复答案选项内容；尤其**不要出现 A/B/C/D 选项序号**，因为题目选项可能随机排列。可以用选项内容、概念或计算过程来说明。
- 编辑表单只有「解析」字段，占位提示要提醒上述要求；服务端保存题目时自动剔除 `analysis`、`analysisEn`、`explanationEn`、`stemEn`、`titleEn`、`summaryEn` 等旧字段（见 `modules/igclass/components/IgclassQuestionEditForm.vue`、`modules/igclass/server/api/igclass/admin/questions/index.put.ts`）。
- 如果历史题目存在 `analysis`：优先把其中实质解释合并进 `explanation`，去掉开头的 `答案：X。`、`原卷答案：X。`、`A.`、`**A** —` 等答案/选项前缀；若旧 `analysis` 只有答案没有推理，迁移后只保留去序号后的选项内容，并标记这些题需要在编辑器里补充真正依据。

## 内容取舍与考试导向

- 一个 H2 只讲一个核心概念；每节控制为 3～7 个知识点 H2，避免信息过载。
- 每个知识点至少包含一个正确示例与一个易错反面示例，易错提醒按“现象 → 原因 → 正确写法”写。
- 代码示例必须先在本地运行验证，尤其是缩进、中文标点、边界值、`range` 终点、`int()` 截断；不要收录未验证的代码。
- 题目按难度递进，每个知识点 2～4 道，整节 20～30 道左右；不把映射题全部塞入，误映射题明确排除。
- 题目解析不要只给答案，要说明“为什么错、下次怎么判断”；相关主题附一句“答错回看哪个知识点”。解析只能写入单一 `explanation`，具体要求见「题目数据与解析（explanation）规范」。
- 每个知识点/章节可加“🧭 考试怎么考”提示，说明常考题型与高频陷阱（如 `print` 不是关键字、`10/2` 是浮点数、`int("3.14")` 报错、`**` 优先于负号）。
- 术语表保持普通 Tiptap table，两列“关键词 / 解释”，放在第一个知识点 H2 之前；术语解释用一句可背诵的结论式语言。
- 互动组件不能替代真题：每个知识点仍保留 2～6 道精选题，互动实验用来讲清规则和过程，题目用来迁移判断。

## 自动化生成与校验流程

更新章节时优先使用可复用脚本（而不是一次性手写大段 JSON）：

1. 读取 `doc_sections.content`，保留已有节点结构。
2. 校验题码在 `igclass_items` 存在、同节题码不重复、目标 section 标题匹配。
3. 用固定顺序组装：导语 → 学习提示 → Goal 块 → 术语表 → 知识点 H2（HTML + codeBlock + 题目）→ 最后一个 H2（Mindmap + Explore 块 + 总结 HTML + 综合题）。
4. 幂等更新：通过 `data-gp="goal"` / `data-gp="explore"` 等标记识别并替换旧块，重复运行不产生重复内容。
5. **追加互动组件**：在已有目标 `htmlBlock` 的 HTML 末尾追加 `.gx-lab` widget；按标题/唯一文本匹配目标块并 dry-run 校验每个规则恰好命中 1 个块，写前备份 sections JSON，事务内更新；不要新增顶层节点。
6. **注入 P2 通用增强**：对包含 `<details`、`.gx-predict` 或 `.gx-check-list` 的 `htmlBlock`，在 HTML 末尾追加 P2 的 `<style>`/`<script>`，用 `/*GX_P2*/` 标记避免重复注入；注入后检查总块数和每个预测块是否都有紧随的 `details`。
7. 写库后运行校验：H2/HTML/代码块/题目/思维导图数量、题码去重、无原始 HTML 泄漏、浏览器控制台无错误；互动组件的每个 widget key 都能在 iframe 中找到并完成点击断言。

## 验证清单

写入数据库后必须用浏览器（如 Playwright）检查目标页面 `http://localhost:3010/doc/47/<sectionId>`：

- 第一个 H2 为 `📖 术语表`，表格为两列且表头是 `关键词` / `解释`；
- 导语后有 `data-gp="goal"` 的本节目标块，包含 3 条学习目标与学习路径；
- 每个知识点 H2 下有 `.tiptap-html-block .gx`、代码块与题目卡片；
- 最后一个 H2 名称以「本节总结与综合练习」结尾，含 `.mindmap-card` 思维导图、`data-gp="explore"` 互动探究块、总结 HTML、综合题；
- 代码块可展开运行面板：行号、语法高亮、输出正常；`input()` 触发 `window.prompt`；turtle 代码显示绘图 SVG 并有逐步动画与缩小后的箭头；
- **互动组件验收**：用 Playwright 遍历所有 `iframe` frame，确认 `[data-gx-widget]` 数量与预期一致、无重复 key；逐类操作至少一次（分类点击、输入检测、步进器下一步/重置、计算器输入、Turtle 参数修改、分支/编码/地址换算等），断言页面文字/状态变化且无 frame JS 报错；
- **P2 验收**：点击 `.gx-p2-btn` 后对应 `details` 展开、点击「我猜对了/猜错了」后 `.gx-p2-score` 更新且反馈显示；勾选 `.gx-check-list` 后 `.gx-check-progress` 数字变化；所有 iframe 仍能自适应高度；
- **数据验收**：题目 payload 不存在 `analysis`/`analysisEn`/`explanationEn` 等旧字段；`explanation` 不以 `答案：X` 或 `A.`/`**A**` 等选项序号开头，且确实解释了原因而不是简单重复答案；
- 所有 HTML 块样式为 `gx-` 前缀，无 `<div class="gx">` 原始标签泄漏；
- 页面无控制台错误；移动端表格/代码块可横向滚动；颜色不是唯一的信息区分方式；互动提示同时使用文字 ✓/✗。

## Tiptap 节点写法

- 标题：`{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "一、..." }] }`
- 段落：`{ type: "paragraph", content: [{ type: "text", text: "..." }] }`；加粗段落给 text 加 `marks: [{ type: "bold" }]`。
- 代码块：
  ```json
  { "type": "codeBlock", "attrs": { "language": "python" }, "content": [{ "type": "text", "text": "print(1)" }] }
  ```
- HTML 讲解块：
  ```json
  { "type": "htmlBlock", "attrs": { "html": "<div class=\"gx\">\n<style>...</style>\n...</div>" } }
  ```
- 真题：`{ type: "igcseQuestion", attrs: { code: "gesp-py-l01-2024-12-q22", note: null } }`
- 列表：`bulletList` + `listItem` + `paragraph`；提示段落可用 `blockquote`。

## HTML 讲解块规范

`htmlBlock` 内容自包含：最外层 `div.gx`，内部第一个元素必须是 `<style>`，把基础 CSS 和本节专用 CSS 一并放进去（类名统一 `gx-` 前缀，避免污染全局）。代码块不要塞进 HTML 块里做样式，代码示例用独立 `codeBlock` 节点，HTML 块负责图解、对比表、规则卡、流程、易错提醒。

基础样式核心（每次写入时复制到 `htmlBlock` 的 `<style>` 中）：

```css
.gx{border:1px solid #dbe3ef;border-radius:16px;background:linear-gradient(180deg,#f8fbff,#fff);padding:18px;margin:14px 0;color:#172033;font-size:14px;line-height:1.75}
.gx *{box-sizing:border-box}
.gx-h{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:700;color:#1e40af;margin:0 0 8px}
.gx-sub{color:#475569;font-size:13px;margin:0 0 12px}
.gx-grid{display:grid;gap:10px}
.gx-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px}
.gx-k{font-weight:700;color:#1e3a8a;margin-bottom:2px}
.gx-d{color:#475569;font-size:13px}
.gx-tip,.gx-ok,.gx-warn,.gx-note{border-left:4px solid #3b82f6;background:#eff6ff;border-radius:8px;padding:10px 12px;margin-top:12px;font-size:13px;color:#1e3a8a}
.gx-ok{border-left-color:#10b981;background:#ecfdf5;color:#065f46}
.gx-warn{border-left-color:#ef4444;background:#fef2f2;color:#991b1b}
.gx-note{border-left-color:#f59e0b;background:#fffbeb;color:#78350f}
.gx-table-wrap{overflow-x:auto;border:1px solid #dbe3ef;border-radius:12px;background:#fff;margin-top:10px}
.gx table{width:100%;border-collapse:collapse;font-size:13px;line-height:1.7}
.gx th{background:#eff6ff;color:#1e3a8a;text-align:left;padding:8px 12px;border-bottom:2px solid #bfdbfe}
.gx td{padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#334155;vertical-align:top}
.gx code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:4px;padding:1px 5px}
.gx-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
.gx details{margin-top:10px;background:#fff;border:1px dashed #cbd5e1;border-radius:10px;padding:8px 12px}
```

常用版式（按知识点选用，每种配对应 `extraCss`）：
- 规则编号卡：`.gx-rule` 网格，适合命名规则、缩进规范；
- 对照双栏：`.gx-two` + `.gx-good` / `.gx-bad` 或 `.gx-card`，适合正确/错误写法；
- 表格：`.gx-table-wrap`，适合运算符、存储单位、指令速查；
- 流程/步骤：flex 箭头 `.gx-flow` / `.gx-mod-flow`，适合输入→处理→输出、程序结构；
- 易错提醒：`gx-tip`（口诀）、`gx-ok`（正确结论）、`gx-warn`（高频错误）、`gx-note`（补充）；
- 自测：`<details><summary>点击自测</summary><p>...</p></details>`。所有带 `details` / `.gx-predict` / `.gx-check-list` 的块在加入时还要补充 P2 注入（见上）。

互动 widget 骨架（追加在已有 `htmlBlock` 内容末尾，`data-gx-widget` 全局唯一）：

```html
<div class="gx gx-lab" data-gx-widget="w-example">
  <style>/* .gx 基础样式 + .gx-lab 实验区样式 */</style>
  <div class="gx-h">🎮 互动标题</div>
  <p class="gx-sub">操作说明：点击 / 输入 / 下一步</p>
  <!-- 控件、输出区域 -->
  <div class="gx-lab-out" data-out></div>
  <script>
  (function () {
    var root = document.querySelector('[data-gx-widget="w-example"]');
    if (!root) return;
    var out = root.querySelector('[data-out]');
    // 仅使用内存状态与 DOM 事件；不要使用 localStorage / 父页面 DOM
  })();
  </script>
</div>
```

## 选题与内容要求

- 依据考纲知识块（见 `modules/igclass/server/data/courses/gespSyllabus.ts`）确定小知识点，标题直接写知识点名称。
- 不把映射题全部放进教程：每个 H2 按需精选，只放与当前知识点直接相关的题；误映射题（如把循环题放进 1.1）不要收录。
- 每节可用题池来自 `gespPythonQuestions.ts` 对应知识块的题码，加上题库中其他直接相关的同级别题；通过数据库查询标题与选项确认内容后再选。
- 概念讲解用 HTML 图解，语法/运行过程用真实 `codeBlock` 示例；代码块支持右上角「运行」按钮（首点展开可编辑代码区、行号、语法高亮、输出结果；`input()` 用 `window.prompt`；turtle 代码在下方显示 SVG 绘图结果），因此示例代码应可直接运行。
- 易错提醒写清「是什么、为什么、怎么改」；判断题强调绝对化表述与精确说法（如 `print` 不是关键字、`int()` 截断不是四舍五入、`10/2` 是浮点数）。

## 参考实现位置

- 渲染器：`app/components/base/ueditor/render/useNodeDispatcher.ts`（支持 `htmlBlock`、`codeBlock`、`igcseQuestion`、`vue`）。
- `htmlBlock` 渲染：`app/components/base/ueditor/render/nodes/html-block.vue`（iframe `srcdoc` + `sandbox="allow-scripts"`），高度与 hover 上报逻辑在 `app/components/base/ueditor/extensions/nodes/vue/html/useHtmlRender.ts`；编辑器内预览/节点视图在 `app/components/base/ueditor/extensions/nodes/html-block-node-view.vue`。
- 思维导图组件：`app/components/base/mindmap.vue`，节点渲染器 `app/components/base/ueditor/extensions/nodes/vue/mindmap/render.vue`；`vue` 节点 `attrs.type = "mindmap"`。
- 代码块运行：`app/components/base/ueditor/render/nodes/useCodeBlock.ts`（Pyodide 本地资源在 `public/vendor/pyodide/`，内置 turtle 模拟器）。
- 题目编辑与解析清洗：`modules/igclass/components/IgclassQuestionEditForm.vue`、`modules/igclass/server/api/igclass/admin/questions/index.put.ts`、`modules/igclass/server/utils/hideAnswers.ts`。
- 完整样例：section `2557`（1.1）、`2558`～`2564`（1.2～1.8）、`2565`（1.9 综合练习，含自查清单 P2）、`2567`～`2575`（二级 2.1～2.9，含内联 JS 互动组件与 P2 统计）；其中 `2557` 有设备分类/单位换算，`2561` 有循环步进器，`2562` 有表达式分步求值，`2564` 有 Turtle 参数绘图，`2567` 有 4 个网络/存储互动，`2573` 有 range/嵌套循环/break-continue 互动，`2575` 有知识地图筛选。
