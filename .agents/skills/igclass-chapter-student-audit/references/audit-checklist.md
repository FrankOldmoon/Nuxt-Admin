# IGClass 章节审核清单

本清单供 `igclass-chapter-student-audit` 使用，覆盖 `quiz-coverage-audit.cjs` / `chapter-walk.cjs` / `video-poster-scan.mjs` 之外的写作规范、公式、泄题、资源与视觉核对项。[ ] 表示**审核项**（人工或只读查询复核），不是修复指令；发现问题按 BUG / NOTE / NEEDS-REVIEW 记录进审核报告并写明证据与归属。写作标准见 `.agents/skills/igcse-tutorial-writing/SKILL.md`。

## A. 数据与改动范围

- [ ] `docId`、`sectionId` 与目标标题和数据库一致；审核范围与用户要求一致。
- [ ] 若本次包含修复后复审：原 `doc_sections.content` 有备份；写库使用事务；`doc_sections.updated_at` 已刷新；不再使用的 block 已确认无其他 section 引用后才软删除。
- [ ] `doc_sections.content.content` 顶层全部为 `igcseBlock` 引用；每个引用 block 存在且未删除；每个 block 为完整分页单元 `[heading, 内容]`（导语 block 可按 `[paragraph, blockquote, H3, image]`）；无 heading-only block；section 顶层无裸 `igcseQuestion` / `igcseQuiz` / 裸教学节点。
- [ ] 只引用/修改目标 section；未改动题库题目 payload/解析（题库数据缺陷只记 NOTE/建议并注明归属）。

## B. 章节结构与写作规范

- [ ] 新版以 Skill 主文的分页课件实测为准，Learning goals → Syllabus requirements → Key terms。首个知识 H2 从图文页开始。无强制视频。
- [ ] `📜 Syllabus requirements`：含官方考纲原文、`[Core]`/`[Extended]` 标注、来源版本/页码；每条要求只出现一次，不重复 `[Syllabus]` 前缀；覆盖官方全部 outcome。
- [ ] `doc_sections.meta.learningGoals` 存在，覆盖官方全部 outcome；综合型 outcome 拆成 3～6 条可量化目标并匹配对应知识 H2；顶部 `IgclassLearningObjectives` 面板条数一致；关闭 JS 时 LoS 文本在 SSR HTML 可见；分页模式第 1 页显示 Learning goals 且后续页不重复。
- [ ] `📖 Key terms`：两列表格 `Term` / `Meaning`，8～14 条；第一列所有关键词加粗（`<b>`，计算样式 font-weight ≥ 700）；首列 `colwidth: [100]`（渲染首列宽约 100px）。
- [ ] 每组图文、例题、实验、真题、原版 SVG 顺序正确，单页单块。速查页按需提供。
- [ ] 每个知识 H2 至少 1 个互动模拟（`igclassWidget` 或 `htmlBlock` 的 `data-gx-widget` / `.gx-lab`）；每个需要输入的互动组件都有可点击按钮（增减/预设/选择/随机），不输入也能互动；至少 1 个学习活动（真题、自编练习块或互动模拟）。
- [ ] 每个知识 H2 的 direct `igcseQuestion` 2～4 道（确实不足时至少 1 道并在报告注明原因）；每道题前有独立 H3；`widgetId` 全节唯一。
- [ ] 最后 H2 `📝 Summary and exam practice` 内含 mindmap + 互动复习（`igclassWidget kind="number-detective" gp="explore"` 或 `data-gp="explore"` htmlBlock）+ summary 块（`igclassSummary` 或 htmlBlock）。
- [ ] Summary 后全章末尾仅一个非空 igcseQuiz，恰好 10 个互异的有效叶子题码。不含多余标题、分组文案或散题。
- [ ] 最后一块为 [H3 Quiz, igcseQuiz]，标题与 attrs.title 均为 Quiz。
- [ ] 全节题码不重复（知识 H2 direct 与末尾 quiz 之间、quiz 之间都不重复）；基础码与 `基础码@(子题标签)` 在 `igclass_items` 存在；`meta.quizGoalMap`（若填）键集合 == 全节题码且目标索引在 `1..goals` 范围。
- 真题按目标抽选，检索所有候选并单列核心、扩展、明确跳过与待复核。复合题核对上下文。不得将未复核标签题直接判为真实漏题。
- [ ] 复合题子题顺序：引用前序小题的相关子题连续排列（同在知识 H2 direct 中按 a→b→c，或整组留在 quiz），不拆散上下文。
- [ ] topic 导览页：≤ 8 个顶层块、正文简短；完整列出数据库全部子章节标题（代码 + 标题 + 一句话范围）；无知识点讲解、无 `igcseQuestion` / `igcseQuiz`、无 `video`、无 `mathBlock`、无互动实验、无思维导图，不要求题目/视频。
- [ ] 无 `still being written` / `TODO` / 待补充等占位文字（已登记图片位占位 SVG 除外）；无原始 HTML 泄漏（`<div class="gx"`、`<style>`、原始 `<script>` 文本）。
- [ ] 正文语言英文（与课程一致）；术语/拼写/数值示例准确；示例数字先经计算核对。

## C. 禁止泄题审计

- [ ] worked example、正文示例、Key terms 示例、summary 示例、mindmap 与 SVG、Play 字幕、可选视频旁白/画面/checkpoint 中出现的数字、列表、题目，不得与本节引用的真题（知识 H2 + 末尾 quiz）相同；更换一组数或换一个列表，不照搬真题题干/答案。
- [ ] 抽查典型泄题模式（如 `7.25 million`、`39`、`36 和 54`、`84 和 96`、`63a^5c^2` 等本题库常见数字）在本节内无重复照搬。
- [ ] 若正文例题数字被修改：对应解题微视频与 checkpoint 是否同步重录（否则视频仍泄题且与正文不一致）；在报告中标注“需复核视频同步”。
- [ ] 视频 checkpoint 题干/选项与场景旁白只考本页内容且不照抄本节真题。

## D. 公式与 KaTeX 全链路

- [ ] 正文公式使用 `mathInline` / `mathBlock` 节点；表格单元格内公式使用 `mathInline`（DOM 存在 `.katex`），不是 `2³ × 3²`、`a/b`、`√15` 等纯文本/近似排版。
- [ ] Vue 教程节点字段中的公式以 `$...$` LaTeX 存储并由 `IgRichText` 渲染（DOM 存在 `.katex`，无残留 `$...$` 文本，无预渲染 `.katex` HTML 字符串入库）。
- [ ] `htmlBlock`（仅自定义/历史）内公式仍用构建期 KaTeX 预渲染 HTML + 内联 KaTeX CSS/字体（或内联本地 KaTeX 运行时），代码用 highlight.js；DOM 无 `√`/`<sup>`/纯文本公式残留。
- [ ] **KaTeX 全链路审计**：用真实的 `renderIgclassMarkdownInline` / `renderIgclassMarkdown`（不是直接对 `$...$` 片段调用 `katex.renderToString`）渲染本节所有知识题与末尾 quiz：`title`、`explanation`、`payload.stem/stemEn`，以及 composite 题折叠后的“父题 stem/stemEn + 子题 title”并按 `___` 拆分后的每一段；输出 0 个 `.katex-error`、无残留 `$}` / `{$` / 裸 `$x` / 未渲染 TeX（`\frac`、`\sqrt`）。集合符号、填空、`\text{___}`、`___$^{\circ}$` 等边界写法必须走真实渲染链路检查，不能只测原始片段。
- [ ] 页面内无 `.katex-error`；公式在小屏不横向溢出；多个长公式拆成多个 `mathBlock` 行，不靠 `\qquad` 串在一行。

## E. 教程 Vue 组件与互动

- [ ] 标准块优先使用 `igclassWidget`（`kind` 必须在白名单：`place-value`、`next-prime`、`factor-explorer`、`square-cube-roots`、`hcf-lcm`、`number-inspector`、`reciprocal`、`number-detective`）、`igclassWorkedExample`（`steps`/`cards`/`mistake`/`tip` 完整，`cards[].type` 合法）、`igclassSyllabus`（`sections` + `source`）、`igclassSummary`（`kind` 为 `formula-recap`/`exam-tips`/`must-know`）。
- [ ] `htmlBlock` 仅用于自定义/历史互动；每个自定义块有唯一 `data-gx-widget` / `.gx-lab` id；脚本 IIFE、作用域在 root 内，不依赖 `localStorage`/`sessionStorage`、父子页面 DOM、外部 CDN。
- [ ] `htmlBlock` 与 `igclassWidget` 中都没有传统选择题/填空题/匹配/排序判分（picker/match/order 等）；`htmlBlock` 内无传统选择题/填空题 markup。
- [ ] 每个 `.gx-lab[data-gx-widget]` 做一次输入/点击：输出 DOM 变化、实时更新、无 JS 错误 / `NaN` / `undefined`；Reset/预设按钮可用。
- [ ] 滚动模式下 `.ig-tutorial` 数量与预期一致（widget + worked + summary + syllabus）；`.we-q` 数量 == worked example 数；`.summary-formula-recap` / `.summary-exam-tips` / `.summary-must-know` 存在；`.ttree .tnum.prime` 等结构存在；`.mindmap-card` 存在。
- [ ] `.ig-tutorial` 内 0 处残留 `$...$` 原始文本、`.katex` 正常渲染、无 console/hydration 错误。
- [ ] 视觉统一：Vue 组件与 htmlBlock 按钮/输入框使用统一控件样式（min-height ≥36px、圆角/配色统一、hover/active/focus 状态齐全，无浏览器默认灰按钮）；默认/输入/选中/输出状态截图（2x）无挤压、错位、溢出或丑控件；`.syl-list` / `.we-list` 有真实项目符号；Common mistake / recap 等表格有清晰内部 box line（实线边框 + 对比底色），不是只有很浅底线。

## F. 仅旧版或有视频时检查视频封面与门禁

- [ ] 全部视频 iframe 的 `src` 指向存在的 `/videos/0580-*.html` 且 HTTP 200；同 section src 不重复；总览 60～100s、知识点 40～90s；直接放在知识 H2 后（H2 → video，无 H3 wrapper）。
- [ ] `video-poster-scan.mjs` 0 bad：`.hf-poster-kicker/.hf-poster-title/.hf-poster-sub` 存在、非空、无 `undefined/null`、kicker 学科代码与文件名前缀一致。
- [ ] 封面点击播放、不自动播放；`window.__timelines[compId].duration()` == `data-duration`；音频默认 `paused=true`；点击封面后 `timeline.time()` 前进且 `audio.paused=false`；倍速切换后 `audio.playbackRate` 变化；暂停生效，CC 字幕可用；`.katex` 字体加载成功。
- [ ] 画面与字幕/卡片/说明无重叠、溢出、遮挡、乱码；抽检中间时刻与每句第二段字幕时刻；无 console error / pageerror。
- [ ] 每个 scene 的 checkpoint 完整且 2～4 个选项、唯一正确、explanation 非空（`window.__HF_CHECKPOINTS` 或内联数据），覆盖全部 scene。
- [ ] 门禁行为：页尾只在右下角出现闪烁按钮（不自动弹题、不自动翻页）；点击才弹题；答错/答对都显示解释与 Close 且等待 >1.5s 不自动关闭；答对 Close 后按钮变 Next（点 Next 才进入下一页并播放，最后一页变 Replay/完成态）；答错 Close 后变 Replay（点 Replay 从本页开头重播，播完再次出现闪烁按钮）；进度条/跳页不能绕过未通过页。
- [ ] 弹层在 iframe 内可点击、不超出画面、不影响 `.katex`/字幕/倍速。
- [ ] 视频旁白/画面/checkpoint 无泄题；公式按 `hyperframes-science-video` 用 KaTeX/MathJax，代码用 highlight.js，无外部 CDN；HyperFrames `check` 0 errors、snapshot 抽帧 + Playwright 逐场景无溢出/遮挡/重叠/乱码。

## G. 题目、Quiz 与权限行为

- [ ] `.igclass-question` 题卡数量与预期一致且无“加载失败”（topic 导览页可为 0）；`.doc-embed-quiz` 数量与预期一致。
- [ ] 每个 `.doc-embed-quiz` 的 `data-question-codes` == 对应 `igcseQuiz.attrs.questions` 的完整有序题码。正文只有一个章末 Quiz。随堂、核心和选做题码互斥。
- [ ] 内嵌题提交：非 preview 锁定的题作答并 Submit 后结果区同时出现 **Correct answer** 与 **Explanation**。
- [ ] Quiz 全流程：Start 后题号导航按钮数 == 期望题量；答第一题 → Submit → 确认弹窗 `Submit quiz` → `Quiz result` / `Try again` 正常出现，无 `undefined`/`NaN`；截图 `<sid>-quiz-result.png`。
- [ ] 管理员/课程教师（`admin` / `course_teacher` / `course_editor`）额外可见 **Show answer**，点击后答案框填入正确值、显示判定与解析，且不产生 `/api/igclass/answer` 请求（`GET /api/igclass/scheme` 不提交）。
- [ ] `Show answer` / Submit / 结果展示符合平台契约；preview 锁定不算 bug。
- [ ] `section.meta.narration` 与页面 Play 契约：见下节。

## H. 视觉、一屏与响应式

- [ ] 每个 H2/H3 标题下方内容尽量一屏内；长内容拆 H3；每个结构化内容块（`htmlBlock`、`igclassWidget`、`igclassWorkedExample`、`igclassSummary`、`igclassSyllabus`、`igcseQuestion`）前均有独立 H3（知识 H2 后紧跟的 `video` 节点除外）。
- [ ] 无连续标题/空标题页：任意 heading 的下一个顶层节点不是 heading；每个标题到下一个同级/更高级标题间至少有一个内容块；Play 模式下每个标题页都有内容（不是只有标题）。
- [ ] 无需要左右滚动的内容：多个公式拆成独立 `mathBlock` 行；在 1440 / 1024 / 768 / 390 宽度下 `.doc-article` 与 `.katex-display` 满足 `scrollWidth <= clientWidth`；表格、图片、`.we-table`、`.et-tbl`、视频、题卡、Quiz、widget iframe 无横向溢出；390 手机无横向滚动。
- [ ] 1024 中等宽度下网格/表格可读不竖排、不逐字母换行。
- [ ] 页面无控制台错误；iframe 自适应高度；快速上下滚动无布局抖动/错位。

## I. SVG 教育海报与图片资源

- [ ] 全局/知识点配图均为「H3 标题 + `image` 节点」；资源在 `modules/igclass/public/tutorial/`，命名 `0580-<code-slug>-<topic>.svg`；DB `attrs.src` 指向 `/igclass-assets/tutorial/<file>.svg`。
- [ ] 文件为纯矢量 `.svg`（无 `<image>` / `foreignObject` / `data:` 位图 / 外链资源 / 脚本）；`xmllint --noout` 通过；公式以 MathJax SVG 内嵌；无文字重叠、裁切或缺字；公式根号横线/分数线/上下标清晰；Venn/数轴/坐标图等图形与标签经目视复核。
- [ ] `attrs.alt` 具体描述图中内容且无泄题数字；`attrs.title` 为图名；`heading → image` 之间不夹其他标题。
- [ ] `/igclass-assets/tutorial/<file>.svg` 返回 200、`naturalWidth > 0`，1440/1024/390 宽度无横向溢出；点击图片全屏预览、关闭返回同一页、导出 PDF 正常。
- [ ] 未完成的图片位只允许同路径占位 SVG，并带 `data-image-slot="pending"` 且登记在交接/报告中，不得用占位文字冒充正文。

## J. 新版讲解、进度、主题与全屏

- [ ] 逐项执行 SKILL.md 的分页课件实测，记录每页讲解、光标与方框、真实操作及等待、TOC 正反例和持久化。
- [ ] Scroll / Present / Play 分别验证三个主题，SVG 保留原色，缩放与返回不误翻页。长题可滚到底，所有控件可用。旧版才检查 meta.narration。

## K. 分页 / 滚动模式与页面健康度

- [ ] 滚动模式（cookie `doc_reader_mode=scroll`）：桌面端 `.doc-article` 内部滚动触发懒加载图片；整页与 `.katex` 正常。
- [ ] 分页模式（`paged`）：断言 `Page x / y`；点 `Next page` 页码 +1、`Previous page` 返回；点 `Scroll view` 在权限允许时退出分页；分页第 1 页为 Learning goals；后续页不重复 Learning goals。
- [ ] 无 `still being written` / `TODO` / 占位文字（已登记图片位除外）；页面文本无 `undefined`/`NaN`、无原始 HTML 标签泄漏。
- [ ] 无真实 console error / pageerror / HTTP ≥400（过滤 iframe `allow/sandbox` 提示与偶发 hydration warning 后统计）；`tocLinks: 0` 仅作信息输出，不作 BUG。

## L. 审核结论

- [ ] `quiz-coverage-audit.cjs` 退出码 0（0 BUG）；每节 `tagged = taggedDirect + taggedQuiz + extra + skipped + needsReview`，`needsReview = 0` 或有明确说明。
- [ ] `chapter-walk.cjs` 退出码 0，`findings.txt` 无 `BUG`；剩余 `NOTE` 均说明为既定行为/已知遗留。
- [ ] 存在视频时检查视频封面。无视频时记录不适用。
- [ ] 本清单适用项已逐项核对；报告含范围、命令/退出码、统计、BUG/NOTE/NEEDS-REVIEW 明细与证据、跳过题码原因、未覆盖项/残余风险与结论。

