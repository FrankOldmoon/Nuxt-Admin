---
name: igclass-chapter-student-audit
description: 以学生视角审核 IGClass 章节和分页 PPT 课件，检查 Scroll、Present、Play、全局主题、分步讲解、SVG 海报放大、TOC 完成条件、目标、真题与 Quiz 覆盖，输出分级证据和回归报告。旧版兼查视频。
agent_created: true
---

## 课程生产交接 v1

按[总控流程](../igclass-course-production/SKILL.md)、[当前验收标准](../igclass-course-production/references/standards.md)与[证据格式](../igclass-course-production/references/evidence.md)交接。旧批次数字、旧版页面结构和抽样经验仅供复现，冲突时采用当前标准。

逐题追溯解题所需能力、已学页面和先修知识。隔离未学页、隐藏答案与 MS，先无提示完成唯一 Quiz 的 10 题，再查看解析。标记首次作答、所用提示、错因、缺失教学和迁移表现。测试演示自动运行、暂停、退出、接管、重播，演示不加学生进度。结构脚本与游客冒烟不能代替教学验收。交付 student 证据及修复后的复测。真实学习效果另需试学数据。

# IGClass 章节学生视角审核

## 跨章节试制与交接

以 6595 Sets 和 6596 Number Systems 验证跨章通用性。分别核对集合符号、三集合中心区、进位和溢出、有符号数与逻辑移位。查 SVG 内文字框是否越界，海报 src、讲解焦点和台词匹配。运行 node .agents/skills/igclass-chapter-student-audit/scripts/deck-play.cjs 44/6594 44/6595 93/6596，使用隔离账号，记录实际 TTS 响应、字幕回退和等待。该脚本会产生测试学习进度，不提交练习。统计页数与目标数只作样章基线。

## 章末 Quiz 验收

运行 `node .agents/skills/igclass-chapter-student-audit/scripts/quiz-end.cjs 44/6594 44/6595 93/6596`，按需替换章节。对照 API 题码顺序、题号按钮数量，打开最后一题，游客测试不交卷。只允许全章最后一个 Quiz，恰好 10 个有效且互异的叶子题码。多组、非 10 题、分卷文案、题组后存在其他内容均报错。

## 练习分层和阅读模式

分开报告内容、教学、功能和题库覆盖。候选池 = 命中标签的随堂 + 章末 Quiz + 明确跳过 + 待复核。待复核单列 NEEDS-REVIEW，--strict 将其升级为缺陷。确认必选题缺失始终报 BUG。1440/1024/768/390 各运行 deck-audit，核对分组计数、长页末尾、前后台、下拉控件和页面完成条件。读完与掌握分开验收。检查关闭放大层后普通海报能累计阅读时间，放大层可见时暂停。桌面图文页展开所有步骤后检查纵向溢出，长页需能滚到底。点击当前 TOC 分组标题仅折叠或展开，页码与讲解位置保持不变。

## 教学顺序与练习梯度

逐组核对先修知识、推导、错因和练习梯度。核对实验输入的有效范围、输出和任务一致。检查题码与规范化题干重复，跨标签题审题后记录归属，核对真题原题、题干与前序上下文。不要用总题数替代目标分布。

## 分章配置和学习证据

运行 node .agents/skills/igclass-chapter-student-audit/scripts/deck-audit.cjs 44 6594 1440（替换 doc、section 和宽度，--static 仅查 API）。核对 goals × Learn/Explore/Practise 证据矩阵，检查题意和目标是否一致。新版三星至少两道独立题且全部关联题正确率 ≥80%。逐页检查真实可见的焦点，整卡回退不算命中。下拉框、表格正文和图片热点单独核对。解释题、多解题、等价式和复合题对照评分说明测标准、等价、错误和边界输入。

## 分页课件实测（新版必查）

API 展开 igcseBlock 后含 igclassSlide 即走新版。对照 igcse-tutorial-writing，先记录账号权限、原进度和模式。旧章保留视频检查。数据库脚本不能代替以下浏览器实测。

- **页清单** 对齐 API、阅读目录、Present 下拉与 TOC。总页数等于有效块数加 Learning goals 虚拟首页。每页同块有标题和主体，ID 稳定。首三页为目标、官方考纲、术语。每组图文介绍 → Worked example → 互动 → 随堂真题 → SVG 教育海报。末尾思维导图、互动复习、公式与易错点、可选速查、考试建议、Quiz。无强制视频或整除表。/doc/44/6594 仅作迁移前参考。页数按实时内容计算，唯一 Quiz 必须恰好 10 题。
- **Scroll** 逐块滚动，观察自然高度、图片懒加载、关键词 hover、公式、交互与页面末尾。Page view 另测首尾和返回。学生未解锁 Scroll 时记录门禁，用有权限账号补测，不能将仅渲染一页误判为全章缺题。
- **Present** 在 1440、1024、768、390 宽度检查普通页 16∶9、长页纵滚到底、窄屏重排、宽屏左数字人右 TOC 与小屏选页。点击空白和方向键推进。点击输入、题卡、实验、关键词、缩放、弹窗不得误翻页。切 Ocean、Plum、Forest 后查阅读与全屏、弹窗及刷新后的主题一致性和对比度。
- **Play** 每页核对英文语音、字幕、每步焦点、顺序和结论。检查 lessonSpeech.ts 和 slide.steps 的选择器命中可见目标。抽测 TTS 成功、不可用时字幕降级、暂停、重播、跳页停止旧音频。模拟光标与方框跟随滚动，不能遮挡操作。互动、题目、Quiz 讲方法后等待 Continue，不能代答、泄题或靠听完算作答。
- **SVG** 逐张核对 image 的 src、alt、title 与原图，拒绝 htmlBlock、figure=poster 或低信息量替代。查纯矢量、XML、HTTP、naturalWidth 和实际排版。阅读与全屏点击放大后可查看边角，关闭或 Esc 返回同一页。核对 svgPosterCues.ts 每个区域与图中数字、旁白和框的位置，尤其非标准网格。主题只改外围控件。
- **TOC 正反例** 用未完成页对照。悬停、快翻、后台、未看完长页、未揭示完、只听题目不计。普通页前台聚焦、主页面可见至少 55%（分母取页高与视口较小值）、累计 10 秒且覆盖十个采样点，或前台完整播放全部步骤才计。实验需真实按钮、输入或 change，随堂题需作答，Quiz 要求每题已答。答错的完成状态与掌握率分开。查阅读和全屏两处勾选、刷新持久化、公开跳页和非公开顺序解锁。
- 隔离测试账号。仅查展示时跳过提交并记录未测项。真实作答会写入学生进度。输出页码、block ID、步骤、视口、预期与实际、截图或网络证据。分别报告课件功能和全量题库覆盖结论。

## 原则

- **只审核、不顺手改**：审核过程中只做只读查询、浏览器走查、截图与报告写入；不要 `update` 章节内容，不改共享 CSS/组件/视频文件/题库。除非用户明确要求“连同修复”，否则审核结束即交付报告。
- **用干净账号**：`test01`~`test30` 密码 `Test@123`；`test03` 等老账号已有大量 attempt，章节内题目会按设计锁定为“预览已答（preview only, not resubmitted）”，看不到 Submit，容易误报。优先选 0 attempt 的账号（如 `test05`/`test06`…，脚本 `--user` 指定），一次走查一个账号。
- **先基线再复审**：任何修改前先跑一次脚本留下基线输出；修复后换**另一个干净账号**复跑，避免把预览锁定当成新缺陷。
- **末尾 Quiz 不足 10 题报 BUG，先查覆盖审计，不要盲补**：按写作规范先筛 `payload.meta.syllabusCodes` 叶子题、再逐题复核相关性；标签噪声（如 C1.5 里混入写数词/四舍五入）记入审计记录 `references/quiz-coverage-skips.json`，不是漏题。参见 `references/playbook.md`“末尾 Quiz 覆盖审计与标签噪声”。
- **只报有证据的真实缺陷**：区分页面真 bug、脚本误报与平台既定行为（见“常见误报与已知行为”）；每条发现写清复现步骤、证据（DOM/接口/脚本输出/截图）与归属。
- **区分缺陷归属**：内容/结构/题单/KaTeX/泄题/视觉规范 → 写作侧；渲染/交互/组件样式 → 前端组件；视频封面/时长/检查点/海报 → 视频资源；题码/标签/题库数据 → 题库数据。报告写清归属与建议修法，不在审核中代改。
## 前置

1. 本地 dev 服务在 `http://127.0.0.1:3000`（`pnpm dev`；大章节建议 `NODE_OPTIONS=--max-old-space-size=8192`）。**若 3000 已被占，Nuxt 会自动落到 3001**：先 `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/doc/44/2358` 确认，不是 200 就找实际端口（看启动日志 `Using alternative port 3001`），跑浏览器脚本时加 `--base http://127.0.0.1:3001`。首次请求可能编译较慢，脚本网页加载超时 120s。
2. 仓库根目录运行（脚本依赖根目录 `@playwright/test` 与 `pg`）。Postgres 库 `postgres://postgres:postgres@localhost:5432/nuxt_igclass`；章节内容在 `doc_sections.content`（`igcseBlock` 引用 `doc_blocks`）：新版分页课件每个 block 是 `[heading, 单内容节点]`（`igclassSlide` / `igclassWidget` / `igcseQuestion` / `image` / `igcseQuiz` 等），旧版把题目 `igcseQuestion` 与综合练习 `igcseQuiz` 裸放在 section 顶层；`doc_sections.meta` 含 `learningGoals` / `quizGoalMap` / `narration`，新版另有 `meta.lesson`（`pages` / `groups` / `requiredCodes` / `syllabusCodes`）。
3. 知道要审的 `docId` 和 `sectionId`（如 `doc=44`，`sections=2357,2358`）。
4. 写作规范以 `.agents/skills/igcse-tutorial-writing/SKILL.md` 为准；审核清单见本技能 `references/audit-checklist.md`；考纲原文在 `modules/igclass/public/syllabus/0580_syllabus_*.pdf`。

## 审核步骤

### 0. 先判定章节类型（决定后面跑哪套脚本）

看 API 展开后的结构（`curl -s http://127.0.0.1:3000/api/doc/doc/44/<sid>`，或首步脚本输出的 `top-level nodes ... blocks`）：

- **新版分页课件**：`section.meta.lesson.pages` 存在，或展开后含 `igclassSlide` / 逐页 `igcseQuestion` 块（例如 6594、6595、6596）。**不要**用 `chapter-walk.cjs`（按旧版 `.doc-embed-question`、`Page x / y` 与视频写死）。按以下顺序：
  1. `node .agents/skills/igclass-chapter-student-audit/scripts/quiz-coverage-audit.cjs --doc 44 --sections <sid> --out /tmp/<task>/quiz`
  2. `node .agents/skills/igclass-chapter-student-audit/scripts/deck-audit.cjs 44 <sid> 1440 --static`
  3. `node .agents/skills/igclass-chapter-student-audit/scripts/deck-audit.cjs 44 <sid> <1440|1024|768|390>`（四档各跑一次）
  4. `TEST_USER=testXX TEST_PASSWORD='Test@123' node .agents/skills/igclass-chapter-student-audit/scripts/deck-play.cjs 44/<sid>`（会写学习进度；每章换一个 0 attempt 干净账号）
  5. `node .agents/skills/igclass-chapter-student-audit/scripts/quiz-end.cjs 44/<sid>`（游客，不交卷）
  6. 再按 `references/audit-checklist.md` 人工核对新版适用项（泄题、考纲原文、复合题上下文、旁白/提示与题面一致、SVG 目视等）。
- **旧版章节**：无 `igclassSlide`、以知识 H2 下直接 `video` 开头（例如 2357、2358）。沿用原流程：`quiz-coverage-audit.cjs` → `video-poster-scan.mjs`（有视频时）→ `chapter-walk.cjs --out /tmp/...` → 清单人工项。

> 新版 `quiz-coverage-audit.cjs` 的「全量 tagged 必须入章或登记跳过」口径不适用精选抽样：新版会列出大量 NEEDS-REVIEW（如 6594 tagged 255 / 入章 33 → 223 条），按第 0 步与「审核通过判据」说明为候选池，不要逐条升级为漏题；确认必选题缺失（`requiredCodes`）仍报 BUG，`learningGoals > 6` 为 NOTE。

### 1. DB 侧结构、写作规范与末尾 Quiz 覆盖审计（只读）

```sh
node .agents/skills/igclass-chapter-student-audit/scripts/quiz-coverage-audit.cjs \
  --doc 44 --sections 6594
# 可加 --strict（未复核的缺失题也判 BUG）、--out tmp/quiz-coverage、--skips <json>
```

检查项（对照 `igcse-tutorial-writing`）：
- Summary 之后仅一个非空章末 igcseQuiz，最后一块为 [H3 Quiz, igcseQuiz]，标题一致，不分组、恰好 10 题。检查合并前后题码、顺序、上下文、讲解与目标映射。
- 题码：全节不重复；基础码与 `基础码@(子题标签)` 在 `igclass_items` 存在；`meta.learningGoals` ≥3；`meta.quizGoalMap`键集合 == 全节题码且目标索引在 1..goals 范围内。
- 真题按目标抽选，检索所有候选并单列核心、扩展、明确跳过与待复核。复合题核对上下文。不得将未复核标签题直接判为真实漏题。

输出每节 `tagged / direct / quiz / skipped / needsReview` 统计与 `SKIP`/`NEEDS-REVIEW` 明细；写 `<out>/<sid>-quiz-audit.txt`，有 BUG 退出码 1。

### 2. 仅旧版或存在视频时扫描视频封面

无视频的分页课件跳过该步骤，仍须独立审核 SVG 资源。

```sh
node .agents/skills/igclass-chapter-student-audit/scripts/video-poster-scan.mjs
# 默认扫 public/videos，可加 --dir public/videos
```

- 检查每个 `public/videos/*.html` 的 `.hf-poster-kicker/.hf-poster-title/.hf-poster-sub`：缺失、为空、含 `undefined/null`、kicker 学科代码与文件名前缀（如 `0580-`）不一致都算 bad。
- 输出 `bad N` 与每条原因；退出码 1 表示有缺陷。典型根因与写法见 `references/playbook.md`“视频海报”。

### 3. 写作质量与资源专项审核（对照 `references/audit-checklist.md`）

以下项目超出自动化脚本覆盖范围，需逐项核对并把命令/证据写进报告（**只读**，发现问题只记录不修改）：

- **禁止泄题**：worked example、正文、Key terms、summary、mindmap 与 SVG、Play 字幕、可选视频旁白/画面/checkpoint 中不得出现与本节引用真题（知识 H2 + quiz）相同的数字/列表/题干答案；改题后同步检查分步讲解及可选视频。
- **KaTeX 全链路**：用真实的 `renderIgclassMarkdownInline` / `renderIgclassMarkdown` 渲染所有题（`title`、`explanation`、`payload.stem/stemEn`、composite 折叠父题 + 子题 `title`、按 `___` 拆分的片段），查 `.katex-error`、残留 `$}`/`{$`/裸 TeX；Vue 字段公式由 `IgRichText` 渲染，DOM 无残留 `$...$`；表格公式为 `mathInline`；无 `√`/`²` 纯文本。
- **教程组件与互动**：`.ig-tutorial` 数量与预期一致；`igclassWidget`/`igclassWorkedExample`/`igclassSyllabus`/`igclassSummary` 字段完整、`kind` 合法、`widgetId` 唯一；`.gx-lab[data-gx-widget]` 输入/点击后有真实响应、无 `NaN`/`undefined`；`.we-q` 数量、`.summary-*`、`.ttree` 结构；`htmlBlock` 无传统选择题/填空/选择作答 markup；iframe `sandbox` 内无 storage/CDN 依赖。
- **SVG 教育海报**：`image` 节点前有独立 H3；资源在 `modules/igclass/public/tutorial/` 且为纯矢量 `.svg`（无 `<image>`/`foreignObject`/`data:`/外链；`xmllint --noout` 通过）；公式 MathJax 内嵌、文字/图形无重叠裁切；`alt` 具体且无泄题数字；DB `src` 与磁盘文件一致、`/igclass-assets/tutorial/...svg` 可访问、页面 `naturalWidth > 0`、点击全屏预览/缩略图/水印正常；占位 SVG 只允许已登记的 `data-image-slot="pending"`。
- **视觉与一屏/响应式**：每标题下内容尽量一屏；无连续标题/空标题页（heading 后必须紧跟内容）；Play 模式每个标题页都有内容；1440/1024/768/390 下 `.doc-article`、`.katex-display`、表格、图片、widget iframe 无横向溢出；Vue 组件与 htmlBlock 控件样式统一（min-height ≥36、圆角/配色/hover/focus），2x 截图无挤压/错位/溢出；`.syl-list`/`.we-list` 有真实项目符号；表格有清晰内部边框/底色。
- **页面健康度**：无 `TODO`/`still being written`/占位词（已登记图片位除外）；无原始 HTML 泄漏（`<div class="gx"`、`<style>`）；无真实 console error / pageerror / HTTP ≥400（过滤 iframe `allow/sandbox` 提示与偶发 hydration warning）。

### 4. 浏览器完整走查一章

```sh
node .agents/skills/igclass-chapter-student-audit/scripts/chapter-walk.cjs \
  --doc 44 --sections 6594 --skip-video --skip-questions --skip-quiz --user test08 --out /tmp/student-walk-skill
```

> **`--out` 请指到项目外（`/tmp/...`）**：走查期间往项目 `tmp/` 写截图/JSON 会触发 Vite 文件监听整页 reload，造成一批假 BUG（图片 `naturalWidth=0`、视频 `frame.evaluate: Execution context was destroyed`、390 宽瞬时溢出）。写完再拷回 `tmp/`。另：`pnpm dev` 端口不是 3000 时加 `--base`。作答测试会产生测试记录。

脚本依次做（每段失败只记 BUG 不中断整章）：
1. 登录测试账号；强制 cookie `doc_reader_mode=scroll`，打开章节并滚动整个 `.doc-article`（桌面端 `.doc-article` 是内部滚动盒，滚动它才会触发懒加载图片）。
2. **结构/文本 + 写作规范**：`GET /api/doc/doc/44/<sid>` 取 `section`，与 DOM 对照——Learning goals 面板 `.igclass-learning-goals li` 条数 == `meta.learningGoals`；每个 `.doc-embed-quiz` 的 `data-question-codes` == 对应 `igcseQuiz.attrs.questions`（唯一非空、无重复、不与 direct 题重复、quiz 组之后不再有 `.doc-embed-question`、`Quiz` H3 与 title 一致、`quizGoalMap` 覆盖全部题码）；KaTeX 错误、原始 `$...$`、泄漏 HTML、`undefined/NaN` 文本、图片加载、`.we-q`/`[data-gx-widget]` 数量。
3. **响应式**：1440 / 1024 / 768 / 390 下文档/正文横向溢出与逐块 `scrollWidth > clientWidth` 检查（覆盖 `.ig-tutorial`、表格、`.we-table`、`.et-tbl`、图片、KaTeX、视频、题卡、Quiz）；1024 与 390 截图到 `<out>/`。
5. **内嵌题**：跳过 preview-locked，找第一个有 Submit 的 `.doc-embed-question`，填输入/点选项，等 Submit 可用后提交，断言出现 `Correct answer` + `Explanation`。
6. **Quiz**：遍历全部 `.doc-embed-quiz`——点 Start 后断言题号导航按钮数 == 10 且等于期望题量（`data-question-codes`）；冒烟流程只验收导航和交卷，正式验收需独立完成全部 10 题。冒烟时答第一题 → `Submit` → 确认弹窗 `Submit quiz` → 断言 `Quiz result` / `Try again`，无 `undefined/NaN`，截图 `<sid>-quiz-result.png`。
7. **分页模式**：切 cookie 为 `paged` 打开，断言 `Page x / y`；点 `Next page` 页码 +1，`Previous page` 回到原页；点 `Scroll view` 退出分页。恢复 `scroll`。
8. 汇总 console error / pageerror / HTTP ≥400（过滤 iframe `allow/sandbox` 提示与偶发 hydration warning）。

可用开关：`--skip-video`（只查海报不点播）、`--skip-quiz`、`--skip-questions`、`--skip-paged`、`--skip-responsive`。

### 5. 缺陷分级与归属（不直接修改）

输出统一按三级分类，每条附：复现步骤、期望 vs 实际、证据（脚本行号/DOM/接口/截图路径）、影响范围、归属（写作 / 前端组件 / 视频资源 / 图片资源 / 题库标签）、建议修复方向与回归点。

- **BUG**：明确违反写作规范或运行时契约，或学生可见的内容 / 渲染 / 交互 / 响应式 / Quiz 错误。按 `references/playbook.md` 定位根因并写进报告（不要直接改文件）。
- **NOTE**：不影响学习但值得记录（平台既定行为、轻微风格、需要产品确认项）。
- **NEEDS-REVIEW**：脚本无法自动判定相关性的题（如标签噪声）或疑似缺陷，须人工复核、给出结论与依据；不得直接当 BUG 或忽略。

> 修复不是本 skill 的职责。若用户要求“审核并修复”，修复工作交回 `igcse-tutorial-writing`（内容/题单/KaTeX/海报）或开发流程（组件/CSS/视频构建）；修完回到步骤 6 复审。不要在本技能里编写修复脚本或修改数据库。

### 6. 复审（修复后）
按原命令复跑，视频扫描仅用于有视频的章节。

- 复审必须用**另一个干净账号**，并与基线结果逐项比对；修复了共享 CSS/组件时，抽查至少一章其它学科/章节的同组件（如另一条 tutorial 的 `.we-table`）确认无回归。
- 有历史章节脚本（`tmp/tutorialNNNN/verify.cjs`）时也可跑，但它们写死 `test03`，题目已做过的会被预览锁定而超时；要么换全新账号跑本技能脚本，要么确认失败原因仅此。
- 复审后若仍有缺陷，更新报告中的状态（已修复/仍存在/新引入），不要覆盖原始证据。

### 7. 输出审核报告

- 报告写入任务目录（如 `tmp/<task>/audit-report.md`）或用户指定路径；**不写进章节正文**。
- 报告至少包含：
  - 范围：`docId`、section 列表、账号、`BASE_URL`、日期/时间、代码/数据版本；
  - 执行记录：每条命令、退出码、关键统计（`tagged / direct / quiz / skipped / needsReview`、`video-poster-scan` 的 `bad N`、`chapter-walk` findings 数）；
  - 缺陷清单：按 BUG / NOTE / NEEDS-REVIEW 分级，含证据路径、归属与建议回归点；
  - 跳过题码及原因（与 `references/quiz-coverage-skips.json` 一致）；
  - 未覆盖项 / 残余风险 / 结论（通过 / 不通过 / 有条件通过）。
- 审计记录沉淀：把本轮新发现的可复用经验补到 `references/playbook.md`，把跳过题码与案例补到 `references/quiz-coverage-skips.json` / `references/case-*.md`；在 `.workbuddy/memory/YYYY-MM-DD.md` 追加：审核章节、命令、BUG/NOTE 数、结论、遗留问题。

## 审核通过判据

先按第 0 步判定章节类型，只套用对应一套判据。

### 新版分页课件（推荐主流程）

- `quiz-coverage-audit.cjs` 退出码 0（0 BUG）：结构、唯一 10 题章末 Quiz、题码唯一且存在于题库、`meta.learningGoals`（≥3；官方多条 outcome 时可超过 6，如 C1.1New 13 条）与 `meta.quizGoalMap` 键集合 == 全节题码且索引合法、`meta.lesson.requiredCodes` 全部入章。
- 覆盖口径：新版按目标与难度精选（随堂 + Quiz 合计），报告写明「全量候选池 / 已用 / 仅代表抽样未入章」统计即可，不要求 `needsReview = 0`；逐目标证据以 `deck-audit` 的 `Goal learn/lab/questions` 为准（每目标争取 ≥2 道独立题；不足 1 道的报 BUG，恰 1 道报 NOTE 并在报告说明原因）。
- `deck-audit.cjs 44 <sid> 1440 --static` 退出码 0（Findings 0）：页清单 = Learning goals + 全部 blocks、每页 `[heading, 单内容体]`、slide 步骤/字幕/焦点、SVG 纯矢量、Quiz 10 题、目标三星判定。
- `deck-audit.cjs 44 <sid> <1440|1024|768|390>` 四档均 `Findings 0`：逐页焦点可见、无横向溢出、长页纵向到底、无 `.katex-error` / Unknown widget、三主题切换、Scroll 块数一致且无 KaTeX 错误。
- `deck-play.cjs 44/<sid>` 退出码 0（干净账号；记录 poster 页 TTS 状态码与字幕、模拟 503 时 `Captions only`、暂停/放大/Esc 回原页、实验点击不翻页、Continue 推进）。
- `quiz-end.cjs 44/<sid>` 退出码 0：章节末尾唯一 Quiz、`data-question-codes` == 10 个有效叶子题码、题号按钮 10、最后一题可见。
- 人工项按 `references/audit-checklist.md` 新版适用项逐条有证据；关键截图人工确认（Poster 可读、题卡/答题区完整、390 无横向滚动、Quiz 页正常）；无真实 console error / pageerror / HTTP ≥400。
- 真实学习效果（无提示首答、掌握率、试学）需独立学生数据，脚本通过只代表结构/交互/资源验收通过。

### 旧版章节（视频 / 旧 htmlBlock）

- `quiz-coverage-audit.cjs` 退出码 0（0 BUG）；每节的 `tagged = taggedDirect + taggedQuiz + skipped + needsReview`，`needsReview = 0` 或有明确说明。
- `chapter-walk.cjs` 退出码 0，`findings.txt` 无 `BUG`；或剩余 `NOTE` 有明确“既定行为/已知遗留”说明。
- 有视频时 `video-poster-scan.mjs` 输出 `bad 0`。
- `references/audit-checklist.md` 中适用项均已核对（自动或人工），报告写明证据与未覆盖项。
- 关键截图人工确认：1024 网格表格可读不竖排、390 手机无横向滚动、SVG 可放大且讲解框对齐、quiz 结果页正常。
- 无真实 console error / HTTP 4xx-5xx。

## 常见误报与已知行为

- **“末尾 quiz 只有 3 题是不是漏题了？”**：先看 `quiz-coverage-audit.cjs` 的 `tagged/direct/quiz/skipped`。2358 C1.5 即典型：题库带 C1.5 标签 19 道，真正考排序/符号 9 道已全部使用（6 direct + 3 quiz），其余 10 道是写数词（C1.1）与四舍五入（C1.9）标签噪声，按写作规范“相关性复核”记录跳过，不是漏题。
- **preview 锁定**：`IgclassQuestion.vue` 的 `showAttemptPreview` 是设计行为（章节页展示已作答记录并锁定），不是 bug；换干净账号即可正常作答。
- **懒加载图片“未加载”**：桌面端正文在 `.doc-article` 内部滚动，只滚 window 不会触发懒加载；脚本已改滚内部滚动盒。
- **视频没有检查点**：只有总览视频带 `__HF_CHECKPOINTS`；知识点讲解视频是纯播放，脚本只对其查封面。
- **拖进度条不弹检查点**：需拖到 `sceneEnd - 0.05s` 附近；拖到片尾更早的位置不会触发 gate。
- **paged 模式**：用 `Next page`/`Previous page` 按钮翻页（不是方向键；方向键属于教师讲解 play 模式）。
- **偶发 `Hydration completed but contains mismatches.`**：dev 下首次登录跳转偶现、复现困难，脚本默认过滤；若稳定复现再按 SSR/客户端状态差异排查。
- **KaTeX/公式题**：公式输入框是 `mathfield`（MathLive），不是普通 input；脚本会点选项或填普通输入框。
- **`tocLinks: 0`**：TOC 可能是按钮/自绘列表，选择器不全，仅作信息输出不作 BUG。
- **`/tmp` 写入触发 reload**：走查产物写进项目 `tmp/` 会被 Vite 监听触发整页刷新，造成 `naturalWidth=0`、execution context destroyed、瞬时溢出等假 BUG；审核脚本 `--out` 必须指到项目外，或确认没有并发写入项目目录。
- **新章出现大量 NEEDS-REVIEW 不是漏题**：`quiz-coverage-audit.cjs` 仍按全量标签池统计；新版分页课件是精选抽样（如 6594：tagged 255 / 入章 33；6595：tagged 140 / 入章 18），按新版判据只核对 `requiredCodes`、题码存在与目标证据，候选池在报告说明即可。
- **`igclass_items` 无 `title` 列**：题干列已改名为 `content`（`summary` 为卷别信息）；脚本已同步为 `content as title`，不要再写 `select ... title from igclass_items`。
- **`.deck-entry` 不再渲染 plan.title**：新版 deck 入口只显示主题名与 Present 按钮；`deck-audit.cjs` 改为等待 Present 按钮再点击。
- **点击 Scroll view 偶发无响应**：模式切换时按钮会 detach，`deck-audit.cjs` 改用 `article button[aria-label="Switch reading mode"]` + DOM `el.click()` + 重试（hydration/关闭动画未完成时首次点击可能被忽略）。
- **复合题上下文重复/指令冲突**：新版把子题拆成独立页时前端会前置父题 `payload.stem`；若叶子 `content` 本身已是完整题干（如 0580-s25-43-q3@(b) 自带列表且父题写 natural number、叶子写 irrational number），会重复列表并冲突。自动脚本不报，需看题卡渲染文本或按题干与父 stem 对比。
- **提示条/旁白与题面不一致**：`igcseQuestion.attrs.note` 与 `meta.lesson.pages[id].cues[].speech` 可能提到题面不存在的名词（如 p28 的 volume）；需逐页对照题面与 `note`/旁白。

## 参考

- 完整审核清单（写作规范 / 公式 / 泄题 / 组件 / 视频 / 响应式 / 海报）：`references/audit-checklist.md`
- 详细根因、建议修法与样例输出：`references/playbook.md`
- 案例（2357 / 2358：9 个视频封面 undefined、1024 下 `.we-table` 溢出、C1.5 / C1.4 Quiz 覆盖审计、C1.6 扫描遗留）：`references/case-2357-2358.md`
- 审计跳过记录（题码 → 原因，按 section 分组）：`references/quiz-coverage-skips.json`
- 脚本（新版分页课件）：`scripts/quiz-coverage-audit.cjs`（DB 结构与 Quiz 覆盖审计）、`scripts/deck-audit.cjs`（静态 + 浏览器逐页/四档宽度/主题/Scroll）、`scripts/deck-play.cjs`（Play 讲解/TTS/降级/放大/实验等待）、`scripts/quiz-end.cjs`（游客章末 Quiz 冒烟）
- 脚本（旧版章节）：`scripts/chapter-walk.cjs`（浏览器走查）、`scripts/video-poster-scan.mjs`（海报静态扫描）
- 写作规范（只读参考，本技能不负责改写）：`.agents/skills/igcse-tutorial-writing/SKILL.md`
- 相关技能：`igclass-conversion-audit`（题库转换审计）
- 审核发现题目有缺陷时，可把问题挂到题上供管理员在题卡右上角看到（仅管理员可见、修复后删除）：`node .agents/skills/igclass-conversion-audit/scripts/item_issue.mjs add <code|itemId> "问题描述"`；修复并复测后 `item_issue.mjs fix <issueId>` / `clear <code|itemId>` 删除记录，图标随之消失。

