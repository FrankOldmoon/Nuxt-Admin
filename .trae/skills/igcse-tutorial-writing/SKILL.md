---
name: igcse-tutorial-writing
description: IGCSE 通用课程章节教程写法（适用于 IGCSE Mathematics 0580、Computer Science 0478 等全部 IGCSE 学科，doc 44 / doc 93 等）：开头官方 Syllabus 要求 + Learning goals（顶部 1–3 星量化面板）+ Key terms；每个知识点严格按 video（1 个）→ 图文介绍 → 互动体验 → Worked examples → Past-paper practice 排序，标准互动 widget / Worked example / Summary / Syllabus 优先使用结构化的 igclass Vue 节点（共享外壳与 CSS，禁止复制重复 htmlBlock 样式与预渲染 KaTeX 状态表），并配 HyperFrames 英文分步讲解视频与互动模拟组件；结尾思维导图 + 互动复习 + 整合剩余真题的 igcseQuiz（标题只写 Quiz N (Qx–y)）。用于 IGCSE 各课程章节教程的编写、重写、互动升级与验收。
---

# IGCSE 通用课程章节教程写法

把任意 IGCSE 学科（如 0580 Mathematics、0478 Computer Science 等）的每一节写成「Syllabus 要求 → Learning goals（与考纲逐条对齐，页面顶部 1–3 星面板）→ Key terms → 知识点逐个讲解（video → 图文介绍 → html 互动体验 → Worked examples → Past-paper practice）→ 思维导图 + 互动复习 + 章节末尾 Quiz」的交互式教程。课程正文使用 **英文**（与 IGCSE 试卷、现有章节一致）；本 skill 的说明使用中文。

> 正文**不再设置独立的 `🎯 Learning objectives` H2 栏目**；学习目标改存在 section 的 `meta.learningGoals` 数组（见下文），由顶部 `IgclassLearningObjectives` 面板呈现为 1–3 星量化目标，分页阅读时作为首页。

> **新版教程组件（优先）**：标准互动 widget、Worked example、Syllabus requirements 与 Summary 块使用结构化 Vue 节点（`igclassWidget` / `igclassWorkedExample` / `igclassSyllabus` / `igclassSummary`），直接在主文档 SSR 渲染，共用 `modules/igclass/assets/css/igclass-tutorial.css` 与 `modules/igclass/components/tutorial/*`。`htmlBlock` 仅保留给暂未组件化的自定义互动或历史内容。

适用范围：所有 IGCSE 学科的 doc / section 章节教程（不限于数学）。现成样例：`doc 44`（`IGCSE 0580 · Mathematics`）的 `C1.1 · Types of number`（section 2354：`meta.learningGoals` 11 条、6 个知识点微视频、9 个 Vue 互动 widget、10 个 Vue Worked example、3 个 Vue Summary、1 个 Vue Syllabus，末尾按每 10 题拆分的 `igcseQuiz` 组；H2 4 已拆为「Prime factorisation, HCF and LCM」与「HCF and LCM from index form and algebra」）与 `doc 93`（`IGCSE 0478 · Computer Science`）的 `1.1 Number Systems`（section 6232）；参考章节：`0580 C1.2 · Sets`（section 2355）、`C7.1 · Transformations`（section 2418）。新结构以本文件为准。

## 数据位置与写入方式

- 章节内容在 PostgreSQL `doc_sections.content`（Tiptap JSON：`{ "type": "doc", "content": [...] }`），`doc_id = 44`。
- **可复用内容块结构**：正文通常由 `doc_blocks` 组成，section 的顶层节点用 `{ "type": "igcseBlock", "attrs": { "id": 123 } }` 引用；每个 block 的 `content` 也是 `{ "type": "doc", "content": [...] }`。题目 `igcseQuestion` 与综合练习 `igcseQuiz` 直接放在 section 顶层，不放进 block。写库时：
  - 内容改动用 `update doc_blocks set content = $1::jsonb, updated_at = now() where id = $2`；
  - 删除栏目/题目引用改 `doc_sections.content`；
  - 同时 `update doc_sections set updated_at = now() where id = <sectionId>` 刷新缓存；
  - 不再使用的 block 才软删除 `deleted_at = now()`（先确认没有其他 section 引用）。
- 目录结构是两层：
  - topic 页：`parent_id IS NULL`，如 `2353 01 · Number`；
  - subtopic 页：`parent_id = topic id`，如 `2354 C1.1 · Types of number` …… `2371 E1.18 · Surds`。
- 数据库连接：`postgres://postgres:postgres@localhost:5432/nuxt_igclass`。
- 本地开发地址：`BASE_URL` 默认 `http://127.0.0.1:3000`（不要写死 3010；需要时可用环境变量覆盖）。
- 官方考纲 PDF 在 `modules/igclass/public/syllabus/`：
  - `0580_syllabus_2028-2030.pdf` / `0580_syllabus_2028-2030_update.pdf`（优先使用最新版）
  - `0580_syllabus_2025-2027.pdf` / `0580_syllabus_2025-2027_update.pdf`
  - 用 PyMuPDF 只读抽取当前 section 对应 code（如 `C1.1`、`E1.18`）的官方 learning outcomes 与 notes/examples，**不要凭记忆编造考纲原文**。
- 视频产物在 **仓库根目录** `public/videos/`（不是 `modules/igclass/public`），页面路径 `/videos/...`：
  - 每节总览视频：`public/videos/0580-<code-slug>.html`（如 `0580-c1-1-types-of-number.html`）；
  - 知识点解题微视频：`public/videos/0580-<code>-<kpIndex>-<slug>.html`（如 `0580-c1-1-4-hcf-lcm.html`）。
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

## 平台学习资料 JSON 参考与查漏补缺（强制）

写新章节或重写/评估现有章节前，**先读官方考纲，再读本章对应的其它学习平台资料 JSON**，用它们做「结构 / 内容 / 互动 / 易错点」对标，而不是闭门造车。考纲是唯一权威；平台资料只用于查漏补缺和优化教学法，不能替代考纲，也不能把其他考试局/旧考纲内容直接搬进来。

### 资料位置与 JSON 结构

- 根目录：`modules/igclass/papers/<subject>/notes/<chapter-folder>/<platform>.json`
  - 0580 Mathematics：`modules/igclass/papers/igcse_0580/notes/c1.1-types-of-number/`（74 章）
  - 0478 Computer Science：`modules/igclass/papers/igcse_0478/notes/`
  - 0610 Biology、0455、0460、0509、0510、0606、0620、0625、alevel_9709/9700/9701/9702/9708/9696/9868/9231 等同理；索引见各 `notes/index.json`。
- 常用平台文件：`savemyexams.json`、`seneca.json`、`pmt.json`、`znotes.json`；另有 `cognito/drfrost/kognity/snaprevise/uplearn/tutorchase.json`。
- JSON 关键字段：`platform`、`available`、`access`、`exam_board`、`material_type`、`source_urls`、`notes`、`items[]`（每项 `title`/`url`/`blocks[]`，block 类型常见 `heading`、`paragraph`、`text`、`list_item`、`table`）。
- 先看 `available` 与 `notes`：`available:false` 通常表示订阅/JS 渲染/不提供 CIE 该科，**不要引用或臆造**。`exam_board` 必须核对——例如 0580 的 `seneca.json` 实际是 Edexcel IGCSE Higher 近似映射，只能参考与 CIE 0580 考纲重合的部分。

### 各平台可用性（实测，按参考优先级）

| 平台 | 0580 覆盖 | 参考价值 / 使用方式 |
|---|---|---|
| **SaveMyExams** | 73/74 章，平均约 15 KB，C1.1 5 篇约 11k 字符 | **首选主参考**：定义措辞、替代方法、Examiner Tips、典型 Worked Example、必背值/易错点最完整 |
| **Seneca** | 49/74 章，平均约 7 KB | 次选辅助：简短定义与例子；注意其 0580 文件由 Edexcel 近似映射，先核对考纲与术语 |
| **PMT** | 0580 无 CIE notes（仅 past papers）；0610 61/61、0478 34/42 有较全 notes | 非 0580 的理科/CS 章节可作主参考；0580 不引用 PMT notes |
| **ZNotes** | 39/74 章，平均仅约 1.6 KB（C1.1 仅 1 条 227 字符，2020–22 旧版 PDF，章节编号近似映射） | **只能当速记/必背清单的 sanity check**（如 HCF×LCM 关系、平方/立方表），信息严重不全且偏旧，不能作为主参考或唯一来源；0610/0478/ZNotes 平均 3–3.5 KB 也仍明显弱于 SaveMyExams |
| Cognito / Kognity / DrFrost / SnapRevise / TutorChase / UpLearn | 多数 `available:false` 或订阅/JS 页面 | 只读 `notes` 了解定位，不据此写内容 |

### 先做真题反推与归属判断（避免「别的平台有就硬补」）

平台资料只是候选池，不是任务清单；一个知识点是否要补，按以下顺序判定：

1. **真题反推（核心）**：读取 `igclass_items` 中 `subject_id=81, category='question'` 且 `payload.meta.syllabusCodes` 含本节 code 的叶子题（含 composite 子题），统计「每道题真正需要的知识/方法」，建立 `真题 → 所需方法 → 当前教程是否讲清/练到` 映射。只有 **本节 syllabus 明确要求** 且 **近年真题实际要求** 的知识/方法，才列为「必补缺口」。
2. **前置/后续章节归属**：候选方法若依赖后续章节概念，不要塞进本节，最多一句 bridge，并记到对应章节 TODO。示例：HCF/LCM 的 **Venn diagram 方法依赖集合记号与 Venn 术语（C1.2 Sets）**，应补在 C1.2，不放 C1.1；surd 化简与分母有理化系统在 **E1.18 Surds**；代数式与指数律在 C2/C1.7；recurring decimal 转分数属 **C1.4 Fractions, decimals and percentages**。
3. **标签噪声排查**：题库 `syllabusCodes` 可能混入跨章节题（例如 `0.2\dot{6}` 转分数被标 C1.1 但实际考 C1.4；`13 < P < 19` 同时考 C2.6 不等式）；按题目主要考点与 syllabus 判断归属，不盲从单个 tag。
4. **区分缺口级别**：
   - **必补**：本节 syllabus 内 + 近年真题反复考（≥2–3 题或独立方法）+ 当前教程正文/worked example 没讲清；
   - **小修**：术语一致性、定义精度（1–2 句或 Key terms 一条）；
   - **可选增强**：其他考试局/教材拓展、逆向挑战（当前真题不要求），可不写；
   - **不补**：后续章节知识、无关 board 内容、旧版/残缺资料（如 ZNotes 旧摘要）。
5. **先输出必补缺口清单，再动手补齐**；不要把平台有的内容机械搬进本节。

### 查漏补缺流程（写库前）

1. **考纲先行**：从 syllabus PDF 抽 outcomes/notes，确定 Core/Extended 边界；平台资料只补教学法。
2. **读取本章全部 `available:true` JSON**（至少 SaveMyExams；有 Seneca/PMT 也读），整理出五类清单：
   - 定义/术语（含易漏词：composite、surd、odd/even、0 既非正也非负等）；
   - 方法/变式（如列表法、factor pairs/divisibility、factor tree/division ladder、Venn diagram、lowest/highest powers）；
   - 典型 Worked Example 题型（正向计算 + 逆向/补全题，如“求最小 A 使 AN 为平方/立方数”）；
   - Examiner Tips / 常见错误；
   - 必背值与速算表。
3. **做差距矩阵**：逐项标记「已有 / 缺失 / 位置不合适」，并映射到我们的 3～6 个知识 H2 与互动 widget + worked examples + summary + quizzes。
4. **补齐到最合适的位置**：
   - 概念/术语/方法变式 → 知识点 H2 图文介绍或 Key terms；
   - 新题型/逆向题 → 追加 `igclassWorkedExample`（不要只写一句 tip）；
   - 可操作/可视化规律 → 扩展或新增 `igclassWidget`（若只是小变式，先补文字/worked example，避免为一次性需求堆组件）；
   - 易错点/考试技巧 → 对应 worked example 的 mistake/tip 或 `igclassSummary kind="exam-tips"`；
   - 必背表 → `igclassSummary kind="must-know"`；
   - 仅属于后续章节的知识（如 0580 C1.1 接触 surds，系统学习在 E1.18）→ 用一句 "bridge" 提示，不越界展开。
5. **去重与原创改写**：不要把平台英文原句复制进教程；用我们自己的英文重写，核对计算与 CIE 用语，保留平台资料的深度但压缩到一屏。
6. **不要泄漏参考来源给学生**：正文不出现“SaveMyExams/Seneca/ZNotes 说…”；需要审计痕迹时写在任务临时文件或报告里（不写进 section 正文）。
7. **参考对标实例（0580 C1.1 / section 2354，按 94 条本节标签真题反推）**：
   - **必补（3 项）**：
     1) **指数形式 / 代数形式的 HCF/LCM**：真题 `0580-s26-22-q9@(c)`（`63a^5c^2` 与 `42a^2c^5` 的 HCF = `21a^2c^2`）、`0580-w24-41-q1@(a)(iii)`（`70x^4y^2` 与 `112x^3y^5` 的 LCM = `560x^4y^5`），以及 `0580-s26-21-q10@(a)` / `0580-s25-11-q22` / `0580-s26-13-q19@(b)(c)` 等已给指数形式的题；当前教程只讲数字的 lowest/highest powers，需补「系数 + 字母指数同样用 min/max，缺某变量按指数 0 处理，先分解系数再套公式」。
     2) **LCM 实际应用题**：`0580-m26-32-q23`（两车 34/30 分钟，16:30）、`0580-s26-23-q6`（红蓝灯 20/35 分钟，12:20）、`0580-w25-31-q22@(a)`（两车 11:50）；当前没有 word problem，需补「何时用 LCM（再次同时/下一个共同时刻）vs 何时用 HCF（平均分/最大分组）」+ 1 个 worked example + 时间换算提醒。
     3) **因数/公因数的系统列举 + 附加条件筛选**：真题 `0580-m25-12-q3`/`0580-w25-11-q4@(a)`/`0580-w25-33-q1`（列出 18/24/26 的全部因数）、`0580-w25-22-q2`（8 和 12 的所有公因数）、`0580-w25-23-q2`（90 和 120 的最大奇数公因数）、`0580-w25-12-q8`（是 144 的因数又是 9 的倍数）；当前 Factor explorer 给结果但正文未教「成对列因数到 √n → 取交集 → 按 odd/multiple 过滤」的方法，需补正文步骤 + worked example/tip。
   - **术语小修（1 项）**：Key terms 补 **Composite number**；`Multiple` 定义改为正整倍数；正文补一句 **0 既不是正数也不是负数**，并明确 odd/even 定义（0 是偶数）。
   - **明确不补 / 不放在 C1.1（依据归属判断）**：
     - HCF/LCM 的 **Venn diagram 方法**（SaveMyExams 有）→ 依赖集合记号，补在 **C1.2 Sets**，C1.1 最多不提或一句 bridge；
     - SaveMyExams 的 **PFD 精确开根 / surd 化简** → 系统学习在 **E1.18 Surds**，C1.1 只保留「非平方整数根 → irrational」；
     - SaveMyExams 的 **逆向补全题**（`N=2^3×3^2×5^7` 求最小 A 使 AN 为平方数）→ 当前 94 条 C1.1 真题未要求，列为可选增强，不列为必补；
     - 代数倍数 `3n`/连续整数 `2n+1` → 属代数章节拓展，当前 C1.1 真题不要求；
     - `0.2\dot{6}` 转分数 → 实为 **C1.4**，属标签噪声，不补进 C1.1；
     - 质数区间/求和题（`13<P<19`、primes <16 求和等）→ 质数识别与 Next-prime machine 已覆盖知识点；只需在 exam tips 补一句「按顺序列质数、注意 `<` 与 `≤` 边界、2 是唯一偶质数」的审题技巧，不算内容缺口。
   - ZNotes 仅有 HCF/LCM、prime factorisation 片段，无法提供上述深度；再次说明 ZNotes 只作速记参考。

## 章节整体结构（固定顺序）

### A. Subtopic 教程（C1.1～C1.16、E1.17、E1.18 等）

每节 `content` 数组按以下顺序，**H2 标题固定**以便校验：

1. **导语段落**（1～2 句，点明本节考纲范围与核心问题）+ **学习提示 blockquote**（常见考法 / 易错点）。
   - 可选**全局配图**：在 blockquote 之后、第一个 H2 之前放 1 张全章信息图，格式固定为 **H3 标题 + `image` 节点**（见「章节配图与图片位预留」）。
2. **`📜 Syllabus requirements`（二级标题）**
   - 第一个 H2，紧接导语之后。
   - 放官方考纲对本节的要求：从对应 syllabus PDF 抽取 `Candidates should be able to:` 下的原文条目；**优先用 `igclassSyllabus` Vue 节点**（结构化 sections/source，见「Tutorial Vue 组件节点」），旧写法可用 `bulletList` 或 `data-gp="syllabus"` 的 `htmlBlock`。
   - 每条标注 `[Core]` 或 `[Extended]`；同一 code 同时包含 Core 与 Extended 时都要列出，不合并改写；可附一句英文说明 notes/examples。
   - 末尾注明来源版本，如 `Source: Cambridge IGCSE Mathematics 0580 syllabus 2028–2030, p. 18`。
   - 不要在这一节展开讲解或放题目，只呈现考纲要求。
3. **`📖 Key terms`（二级标题）**
   - 第二个 H2（**不再设置 `🎯 Learning objectives` H2 栏目**；顶部 1–3 星 Learning goals 面板从 `doc_sections.meta.learningGoals` 读取，见下方「Learning goals 规范」）。
   - 保留 Tiptap 术语表（普通 `table` 节点），两列表头固定 `Term` / `Meaning`；
   - 收录 8～14 条本节核心术语，用一句可背诵的英文结论式解释；
   - **第一列格式固定**：所有关键词加粗（第一列文本节点加 `marks: [{ "type": "bold" }]`），第一列宽度 100px（首行与每行第一列 `attrs.colwidth: [100]`，第二列 `colwidth: null`；渲染器会生成 `<col style="width:100px">`）；
   - 表格放在第一个知识点 H2 之前。
4. **`🎬 Video overview`（二级标题）**
   - 第三个 H2（每个 subtopic 固定一个总览视频；各知识点的解题微视频放在对应知识 H2 下，不放在这里）。
   - 嵌入 `video` 节点（见下方「HyperFrames 视频规范」），视频文件为 `/videos/0580-<code-slug>.html`。
   - 视频为 **English narration + English captions**，60～100 秒，用 6 个场景/12 句旁白覆盖本节的核心概念、常见错误和一个快速例题。
   - 视频下方用一两句英文说明视频覆盖的知识点范围（视频不替代文字和互动）。
5. **3～6 个知识点 H2**（命名如 `1 · Types of number`、`2 · Prime factors, HCF and LCM`；一个 H2 一个核心概念）
   - **每个知识 H2 下必须严格按以下固定顺序组织（可有多个块）：**
     1. **video（1 个）**：H2 后紧跟该知识点的 `video` 节点（40～90 秒分步讲解视频），视频前不要再放导语段落；视频必须动态呈现步骤（高亮当前步、逐步写出/变换公式、最后核对答案），详见「HyperFrames 视频规范」。
     2. **图文介绍（可有多个块）**：用 H3 拆分概念，配 `paragraph`、`bulletList`/`orderedList`、对比 `table`；关键公式用 **`mathBlock`**，行内数学用 **`mathInline`**；讲述简洁，避免大段纯阅读。如本知识点有信息图/图解，放在该 H2 的导语段落之后、第一个小节 H3（如 `1.1 ...`）之前，格式固定为 **H3 标题 + `image` 节点**（见「章节配图与图片位预留」）。
     3. **互动体验（可有多个块）**：每个知识 H2 **至少 1 个真实互动模拟**（`igclassWidget` Vue 节点，或自定义 `htmlBlock` 的 `data-gx-widget` / `.gx-lab`），点击/输入/拖动后实时更新输出；禁止静态阅读卡片、传统选择题/填空题/匹配/排序判分。
     4. **Worked examples（可有多个块，必须结构化排版）**：例题解法**不要只用纯文本 paragraph / orderedList**；**优先用 `igclassWorkedExample` Vue 节点**（题目卡 + 分值 + 编号步骤 + 答案核对 + cards/tree/table/chips + Exam tip / Common mistake），旧内容可用 `htmlBlock`；一个知识点可拆成多个 worked example；每个例题必须完整、核算过。
     5. **Past-paper practice（可有多个题目）**：放在知识 H2 最后，用 H3 标注 + 一个或多个 `igcseQuestion`（**每个知识 H2 推荐 2～4 道**，优先互动题型/子题；该知识点确实不足 2 道时至少 1 道，由前面的 worked example / 互动承担其余练习，不要硬凑无关题）；每道题前放独立的 `Past-paper question N` H3（可追加简短考点避免重名，例如 `Past-paper question 1 · Place value`；仍以 `Past-paper question N` 开头，便于分页/TOC 区分同一知识 H2 下的多道题）。
   - **拆分已有知识 H2（3～6 个上限内）**：当某个知识 H2 内容过重（如 C1.1 的 HCF/LCM 同时含基础 prime factorisation、index form、algebraic terms、word problem）时，拆成两个知识 H2（如「4 · Prime factorisation, HCF and LCM」+「5 · HCF and LCM from index form and algebra」），后半 H2 按 `igclassWidget` 新 `widgetId`、独立微视频、`Worked example` 与 2～4 道 direct past-paper 题补齐；同步重排后续 H2 编号与微视频序号（如原 5 号视频改为 6 号并同步 comp id）、`learningGoals` 新增一条匹配新 H2 的目标、并把移入 direct 的题从末尾 quiz 中删除后按每 10 题重排 quiz（总数 49 → 4×10 + 9，删除多余的 quiz 节点与孤立 heading block 并软删除 block）。
   - 标题与栏目清理：
     - H2 / H3 不要重复堆叠同一个关键词（例如 `Why computers use binary · Denary, binary and hexadecimal` 中 `binary` 重复，应改写为 `Why computers use binary · The three number systems`）；
     - `📜 Syllabus requirements` 的每条考纲要求只写一次，不要每条重复 `[Syllabus]` 前缀；
     - Common mistake / Exam tip 可写在 worked-example `htmlBlock` 内；如用表格呈现「Common mistake / Correct approach」，单元格必须用清晰实线边框（≥1.5px、对比色、首列/次列浅色底区分），不能只靠很浅的 bottom border。
6. **最后一节固定为 `📝 Summary and exam practice`**，内部顺序固定：
   - `vue` 思维导图节点（`attrs: { type: "mindmap", title: "... · Knowledge map", height: 480, expandLevel: 2, content: markdown }`）；
   - `data-gp="explore"` 的「Interactive explore」互动模拟复习：优先 `igclassWidget`（`kind: "number-detective"`，输入数字查看 prime/composite、odd/even、square/cube、factors、prime factorisation、multiples），旧内容可用 `htmlBlock`；不要用会被阅读器隐藏的 `.gx-check-list` 自测清单；
   - 知识点总结：优先 `igclassSummary`（`kind: "formula-recap"` / `"exam-tips"` / `"must-know"`，结构化 rows/cards/chips/table，保持简短，避免大段纯阅读）；旧内容可用 `htmlBlock`；
   - **章节末尾的一组 `igcseQuiz` 节点（每 10 题整合为一个 quiz）**：把**本节最后原本散放的 Exam-style 题**和**前面知识 H2 中没有出现过的、带本节考纲标签（如 `C1.1`）且经相关性复核属于本节的历年真题**全部整合，按原有顺序**每 10 题打包成一个 `igcseQuiz`**，依次放到章节最后；若总题数不是 10 的倍数，**最后的余数（1–9 题）单独作为最后一个 quiz**（如 53 题 → 5 个 10 题 quiz + 最后 3 题 quiz，共 6 个；56 题 → 5 个 10 题 quiz + 最后一个 6 题 quiz；52 题 → 5 个 10 题 quiz + 最后一个 2 题 quiz）。要求：
     - 用 `igclass_items` 中叶子题（非 `composite` 父题，含子题时用 `基础码@(子题标签)`）的 `payload.meta.syllabusCodes` 是否包含本节 code 来筛选，并逐题复核题干相关性（跳过父题连带标签但属于其它小节的子题，见下文）；
     - 排除前面知识 H2 已经用过的题码，不能重复；所有 quiz 合起来恰好覆盖全部剩余且经审计相关的真题，同一题码在所有 quiz 中只出现一次；
     - 每个 quiz 的 `questions` 为 10 项（最后一个可为 1–9 项）；每项 `{ "code": "...", "note": "..." }`，`note` 可沿用原提示，其余可留空；
     - 每个 `igcseQuiz` 都必须直接放在 section 顶层，并在它前面放一个独立的 H3 标题，标题只写 `Quiz 1 (Q1–10)`、`Quiz 2 (Q11–20)`……最后一个如 `Quiz 6 (Q51–56)`（不要加 emoji、课程码或 `past-paper quiz` 前缀）；`igcseQuiz.attrs.title` 使用相同的简短标题；标题可以放在 summary block 末尾或独立小 heading block 中；
     - 不再在 summary 后逐题散放 `igcseQuestion` 与 “Exam-style question N” 标题 block；原有问题标题 block 一并清理/软删除；不再保留 `📄 Past Paper Practice` 等额外 H2 栏目（最后一个 H2 固定为 `📝 Summary and exam practice`）；
     - 示例（56 道剩余题 → 6 个 quiz）：
       ```json
       {
         "type": "igcseQuiz",
         "attrs": {
           "title": "Quiz 1 (Q1–10)",
           "note": "Remaining C1.1 past-paper questions, part 1 of 6.",
           "timeLimit": 0,
           "questions": [{ "code": "0580-m25-12-q3", "note": "List all the factors of 18." }]
         }
       }
       ```
       紧随其后再放 quiz 2～quiz 6（各自前面有 H3 标题），最后一个 quiz 的题量为余数。
     - 综合练习以历年真题为主；同节所有题码（知识 H2 的 `igcseQuestion` + 所有 quiz）不得重复；全部 quiz 合计覆盖 Core 与 Extended（若本节有 Extended content）。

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
5. **不要求**：Key terms 表、`mathBlock`/`mathInline`、HTML 互动 widget、思维导图、`data-gp="explore"`、总结练习题。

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

## Learning goals 规范（顶部 1–3 星量化面板）

- **存放位置**：学习目标写在 `doc_sections.meta.learningGoals`（JSON 数组，元素为英文字符串，或 `{ text/html }`）；**正文不再放 `🎯 Learning objectives` H2 或 `data-gp="goal"` htmlBlock**。页面渲染由 `IgclassLearningObjectives`（`readerHeader`）读取 `meta.learningGoals` 展示 1–3 星面板；滚动模式在正文顶部，分页模式作为第 1 页（首页）。
- **覆盖考纲，允许合理拆分（灵活对应）**：
  - 所有官方 outcome 都必须被学习目标覆盖，不遗漏、不引入考纲之外的要求；官方有多条 outcome 时按原有术语逐条体现；
  - **当官方只有一条概括性 outcome 时，必须按知识点/能力拆成多条可量化目标（通常 3～6 条），不要把整个章节压缩成 1 条 goal**。例如 C1.2 只有 `Understand and use set language, notation and Venn diagrams to describe sets.` 一条，应拆成 set language & notation / union, intersection & complement / two-set Venn diagrams / counting elements with two sets 等 4 条左右目标，并与对应知识 H2 一一匹配；
  - 使用考纲原有术语（如 natural numbers、integers (positive, zero and negative)、prime/square/cube numbers、common factors、common multiples、rational and irrational numbers、reciprocals）；notes/examples 可用于把概括性 outcome 拆成可操作的学习目标（如 set-builder notation、n(A)、HCF/LCM using prime factorisation），但不能创造考纲没有的新要求；
  - 每条 goal 应能通过关键词匹配到明确的知识 H2（3 星面板按 H2 分组统计阅读/互动/题目），不要把多个互不相关的知识 H2 都塞进一条 goal，也不要用过于泛化的词（如单独 `numbers`、`sets`）导致分组串台；
  - 例：C1.1/E1.1 的 9 个 outcome 对应 9 条 goals；C1.2 的 1 条综合 outcome 拆成 4 条 goals（set language & notation / union, intersection & complement / Venn diagrams / counting elements with two sets）。
- **3 星判定分组**：goal 文本的关键词需能匹配对应知识 H2 标题（`buildLearningGoals` 按 token 重合分组）；避免用过于泛化的词导致一条 goal 同时命中多个 H2，进而把阅读/互动/题目计数放大。
- **题目归属显式映射 `meta.quizGoalMap`**：当多条 goal 共享同一知识 H2（例如 C1.1 的 natural numbers / integers / words 都落在 H2 1，HCF 与 LCM 都落在 H2 4）时，在 `doc_sections.meta.quizGoalMap` 写 `{ "<question-or-quiz-code>": [goalIndex, ...] }`（1-based）把每道题（正文 `igcseQuestion` 与 `igcseQuiz` 内题目都算）精确分配到目标。**被映射的题目只计入所列 goal，不再按 H2 自动共享**；未映射的题目仍按所在 H2 归组。这样面板的 `Correct x/y` 才能区分共享 H2 的不同 goal（阅读/互动仍按 H2 共享）。
- 写库后检查：`GET /api/doc/doc/44/<sectionId>` 的 `section.meta.learningGoals` 覆盖官方全部 outcome 且多条目标分组合理（通常 3～6 条）；页面 `.igclass-learning-goals li` 数量一致、每条都能匹配到对应知识 H2；分页模式第 1 页为 Learning goals、后续页不再重复；如填写 `meta.quizGoalMap`，其 code 必须与正文 `igcseQuestion`/`igcseQuiz` 中的 code 完全一致且不遗漏。

## Tutorial Vue 组件节点（优先，替代重复 htmlBlock）

标准教程块优先用结构化 Vue 节点，直接在主文档做 SSR 渲染；它们共享一个外壳与一份全局样式，避免每个 `htmlBlock` 重复拷贝 `.gx` / `.we` / `.et` / `ttree` CSS、内联 `.gx-predict` 脚本以及预渲染 KaTeX 状态表。

- **位置**：
  - 组件：`modules/igclass/components/tutorial/`（`IgclassWidgetShell`、`IgclassWidget` + 8 个 `Widget*.vue`、`IgclassWorkedExample`、`FactorTreeNode`、`IgclassSyllabus`、`IgclassSummary`、`IgRichText`）。
  - 共享 CSS：`modules/igclass/assets/css/igclass-tutorial.css`（由 `modules/igclass/index.ts` 全局引入一次）。
  - 注册：`modules/igclass/plugins/docReader.ts` 通过 `registerUeditorNodeRenderer` 与 `registerDocNodeView` 注册；编辑器 schema 在 `app/components/base/ueditor/extensions/nodes/doc-nodes.js`。
  - 静态投影：`modules/igclass/server/utils/tutorialNodes.ts` 供 Notes API 与 PDF 导出使用（`igclass-tutorial.css` 另有 PDF 精简样式）。
- **实测收益（0580 C1.1 / section 2354，19 个 htmlBlock 全部迁移）**：
  - DB blocks JSON：1.33 MB → 31.7 KB（-97.6%）；`htmlBlock` 19 → 0；
  - `/api/doc/doc/44/2354` 响应：1,055 KB → 133 KB（-87.4%）；
  - 页面 SSR HTML：1.27 MB → 235 KB（-81.5%）；
  - 删除本节内联 CSS 481 KB / 内联脚本 534 KB（含 237 KB / 120 KB / 94 KB 预渲染 KaTeX `DATA` 表），共享 CSS 只加载一份。
- **公式与富文本规则**：
  - 新节点所有字符串字段（`prompt`、`steps`、`answer`、`mistake`、`tip`、表格单元格、chips、summary 文案等）支持 **Markdown + `$...$` 行内 LaTeX**；由 `IgRichText`（`renderIgclassMarkdownInline` + `BaseKeyTermHtml`）渲染并自动挂接 Key terms hover。
  - **禁止再存构建期预渲染的整段 KaTeX HTML 状态表**（如 `DATA[n]` = 数十 KB `<span class="katex">` 字符串）；只存数字/LaTeX 表达式，组件用 `computed` 动态生成再用 KaTeX 渲染。
  - 组件代码中不要出现 `n²`、`√`、`<sup>` 等纯文本公式；写成 `$n^2$`、`$\\sqrt{n}$`。

### 1. `igclassWidget` — 8 个标准互动模拟

```json
{
  "type": "igclassWidget",
  "attrs": {
    "kind": "factor-explorer",
    "widgetId": "w-0580-c11-factors",
    "title": "Factor and multiple explorer",
    "subtitle": "Enter a whole number from 2 to 100 ...",
    "initial": 28,
    "presets": [12, 28, 84, 96],
    "gp": "explore"
  }
}
```

支持 `kind`（8 个内置 Vue 组件，共享 `IgclassWidgetShell`）：

| kind | 组件 | 作用 / 交互 |
|---|---|---|
| `place-value` | `WidgetPlaceValue` | 1–999 999 数字 → 分节、英文读法、各位值 |
| `next-prime` | `WidgetNextPrime` | Next prime / Reset 逐个揭示质数 |
| `factor-explorer` | `WidgetFactorExplorer` | 输入 2–100 → factors、factor pairs、prime factorisation、前 10 multiples；点击 factor 看其 multiples |
| `square-cube-roots` | `WidgetSquareCubeRoots` | n=1–20 的 n×n 方格、n²/n³、√/∛ 公式 |
| `hcf-lcm` | `WidgetHcfLcm` | 点击数字对 → 质因数分解、HCF、LCM 与 HCF×LCM=a×b 校验 |
| `number-inspector` | `WidgetNumberInspector` | 点击 9 个数 → 有理/无理判定、分数/小数说明 |
| `reciprocal` | `WidgetReciprocal` | 点击 8 个数 → 倒数与 x×1/x=1；0 无倒数 |
| `number-detective` | `WidgetNumberDetective` | 综合复习：prime/composite、odd/even、square/cube、factors、prime factorisation、multiples；`gp: "explore"` |
| `set-builder-roster` | `WidgetSetBuilder` | C1.2：切换 A 的规则（2/3/5 的倍数）→ set-builder、roster、n(A)；点 1–12 显示 ∈/∉ |
| `set-operations` | `WidgetSetOperations` | C1.2：点击 A∪B、A∩B、A′、B′、A∩B′、A′∩B、(A∪B)′ 高亮两集合 Venn 区域 |
| `venn-regions` | `WidgetVennRegions` | C1.2 / E1.2：两集合 4 区与三集合 8 区切换 shading，列出区域表达式 |
| `inclusion-exclusion` | `WidgetInclusionExclusion` | C1.2：3 个情景切换，实时更新 n(A∪B)、neither、only A/B 与 Venn 图 |
| `venn-detective` | `WidgetVennDetective` | Summary explore：点击 1–12，判 even / multiple of 3 的归属区域与 membership；`gp: "explore"` |
| `binary-data-types` | `WidgetBinaryDataTypes` | 0478 1.1：点击 Text / Image / Sound / Video，看对应二进制模式 |
| `base-converter` | `WidgetBaseConverter` | 0478 1.1：8/12/16-bit 切换，denary / binary bits / hex 三向同步，nibble 分解与最大值 |
| `hex-real-world` | `WidgetHexRealWorld` | 0478 1.1：HTML 颜色、MAC 地址、URL %编码的 hex ↔ binary 对照 |
| `binary-addition` | `WidgetBinaryAddition` | 0478 1.1：点击 A/B 每一位，显示 carry、sum、carry-out 与 overflow 解释 |
| `logical-shift` | `WidgetLogicalShift` | 0478 1.1：left/right、1–4 位 logical shift，显示移出位、补 0、数值变化与精确性 |
| `twos-complement` | `WidgetTwosComplement` | 0478 1.1：denary −128..127 ↔ 8-bit 双向，点击 bit、正数取反加 1 步骤 |
| `four-views` | `WidgetFourViews` | 0478 1.1 Summary explore：denary / binary / hex / signed 四视图，shift 与 negate；`gp: "explore"` |

约定：`widgetId` 必须唯一（渲染为 `.gx-lab#<id>[data-gx-widget]`）；`gp: "explore"` 渲染在 `.ig-tutorial.gx[data-gp="explore"]`；组件自带默认示例状态、可点击的 preset/步进按钮与 Reset。需要新增互动类型时，写一个 `Widget*.vue` 并加入 `IgclassWidget.vue` 的 `WIDGETS` 映射与 `doc-nodes`、`tutorialNodes.ts` 静态投影，不要复制 htmlBlock。

### 2. `igclassWorkedExample` — Worked example 排版

```json
{
  "type": "igclassWorkedExample",
  "attrs": {
    "title": "📝 Worked example · Squares, cubes and roots",
    "prompt": "Work out $\\sqrt{49}$ and $\\sqrt[3]{125}$...",
    "marks": "3 marks",
    "steps": ["$\\sqrt{49} = 7$ because $7^2 = 49$.", "..."],
    "answer": "$\\sqrt{49} = 7$, ...",
    "cards": [
      { "type": "chips", "title": "Learn these exact values", "rows": [["$1^2 = 1$", "..."], ["$1^3 = 1$", "..."]] },
      { "type": "table", "title": "Division ladder · 84", "headers": ["Step", "Calculation"], "rows": [["1", "$84 \\div 2 = 42$"]], "chips": ["$84 = 2^2 \\times 3 \\times 7$"], "note": "..." },
      { "type": "list", "title": "Prime-test checklist", "items": ["..."] },
      { "type": "tree", "title": "Factor tree · one valid route", "tree": { "value": 432, "children": [{ "value": 2, "prime": true }, { "value": 216, "children": [] }] }, "note": "**How to read it:** ..." }
    ],
    "mistake": "confusing powers with multiplication ...",
    "tip": "Learn the squares from $1^2$ to $15^2$ ..."
  }
}
```

- 固定结构：`.we-q` 题干（含 `.mk` 分值）→ `.we-grid`（步骤卡 + 1 张或多张 `cards` 卡）→ `.we-tips`（Common mistake / Exam tip）。
- `cards[].type`：`chips` / `table` / `list` / `tree`；表格用 `.we-table` 完整实线边框；因子树用递归 `FactorTreeNode`（`{ value, prime?, children? }`）。
- 步骤/答案/tips 均写 LaTeX 字符串；不要把 KaTeX HTML 直接存进字段。

### 3. `igclassSyllabus` — 考纲要求卡

```json
{
  "type": "igclassSyllabus",
  "attrs": {
    "title": "📜 C1.1 / E1.1 · Types of number",
    "subtitle": "Official syllabus outcomes — Core and Extended have the same list for Types of number.",
    "sections": [
      { "heading": "Candidates should be able to — identify and use:", "tone": "ok", "items": ["natural numbers", "..."] },
      { "heading": "Notes and examples (official): Example tasks include:", "tone": "note", "items": ["..."] }
    ],
    "source": "Source: Cambridge IGCSE Mathematics 0580 syllabus 2028–2030 — Core C1.1 (p. 12) and Extended E1.1 (p. 32)."
  }
}
```

- `tone` 取 `ok` / `note` / `tip` / `warn` / `change`，对应 `.gx-ok` 等提示盒；列表渲染为 `.syl-list`（真实项目符号）。
- 根节点渲染为 `.ig-tutorial.gx[data-gp="syllabus"]`，可含 `[Core]` / `[Extended]` 标注与来源行。

### 4. `igclassSummary` — 章节总结三件套

```json
{ "type": "igclassSummary", "attrs": { "kind": "formula-recap", "title": "📌 Formula recap and common mistakes", "subtitle": "...", "headers": ["Skill", "Key fact"], "rows": [["Prime", "..."], ["HCF", "Shared prime factors, lowest powers. Example: $\\text{HCF}(84, 96) = 2^2 \\times 3 = 12$."]], "mistake": "saying 1 is prime; ..." } }
{ "type": "igclassSummary", "attrs": { "kind": "exam-tips", "title": "💡 Exam tips: marks, traps and calculator checks", "subtitle": "...", "cards": [{ "title": "HCF or LCM can be one of the numbers", "body": "..." }, { "title": "...", "body": "...", "wide": true }] } }
{ "type": "igclassSummary", "attrs": { "kind": "must-know", "title": "📌 Must-know values and divisibility tests", "subtitle": "...", "cards": [{ "title": "Squares from $1^2$ to $15^2$", "chips": ["$1^2 = 1$", "..."] }, { "title": "Cubes from $1^3$ to $5^3$ — plus a special case", "chips": ["$1^3 = 1$", { "text": "$64 = 8^2 = 4^3$", "hl": true }] }, { "title": "Divisibility tests", "table": { "headers": ["Divisible by", "Test", "Example"], "rows": [["2", "Last digit is even", "$134$ ends in $4$, so it is even"]] } }], "note": "**Testing for primes:** test prime divisors only up to $\\sqrt{n}$. ..." } }
```

- `formula-recap`：`.gx-table-wrap` + `.et-tbl` 清晰实线表格 + `.gx-warn` 常见错误。
- `exam-tips`：`.et-grid` 卡片（`wide: true` 跨两列），移动端单列。
- `must-know`：`.et-stack` 卡片堆叠，`chips`（字符串或 `{ text, hl }` 高亮）、可选 `table`、底部 `.gx-note`。

## 数学内容与公式规范

- 课程正文为英文；使用 IGCSE 术语：HCF、LCM、prime factor、standard form、significant figure、lower/upper bound、reciprocal、recurring decimal、surd、rationalise the denominator 等。
- **`mathInline` / `mathBlock` 节点**（KaTeX 渲染）：
  ```json
  { "type": "mathInline", "attrs": { "latex": "\\frac{3}{4}" } }
  { "type": "mathBlock", "attrs": { "latex": "\\text{HCF}(a,b)\\times\\text{LCM}(a,b)=ab" } }
  ```
  段落中可混排 `text` 与 `mathInline`；在生成脚本里建议写 `$...$` 解析器，自动拆成 `text` + `mathInline`。
- **Vue 教程节点（`igclassWidget` / `igclassWorkedExample` / `igclassSyllabus` / `igclassSummary`）**：字符串字段直接写 Markdown + `$...$` 行内 LaTeX（如 `$\\sqrt{49} = 7$`），由 `IgRichText` 在 SSR/客户端统一用 KaTeX 渲染；**不要**预渲染 KaTeX HTML 或内嵌 `<style>`/`<script>`。
- **`htmlBlock` 内的数理化公式和代码必须用专业 JS 库渲染，禁止纯文本/Unicode 近似**（仅历史/自定义 htmlBlock；iframe `srcdoc` 沙箱不允许外部 CDN，所以必须构建期预渲染并内联所需资源）：
  - **数学/物理/化学公式**：用 **KaTeX**（`katex.renderToString(tex, { throwOnError: true, strict: 'ignore', output: 'html' })`）在构建期生成标准 KaTeX HTML，包成 `<span class="math-inline">...</span>`；把 KaTeX CSS 与所需 woff2 字体以 base64 内联到该 `htmlBlock` 的 `<style id="katex-inline-style">`（**不要依赖 `/vendor/katex` 外部字体**：无 `allow-same-origin` 的 srcdoc iframe 会因字体 CORS 加载失败）。化学式用 KaTeX mhchem `\ce{}` 或 `mathjax-full` SVG；禁止手写 `√`、`∛`、`x<sup>2</sup>`、`.gx-frac`、`a/b`、`0.333…` 等纯文本/近似排版作为公式。
  - **动态 JS 生成的公式**（例如因子对、质因数分解、HCF/LCM 探索器输出、反馈文字）：预先在构建期把每种状态渲染成 KaTeX HTML 字符串再嵌入 JS 状态表（有限选项/输入范围可预渲染成 `DATA[n]`），或在该 `htmlBlock` 内联 KaTeX 运行时后调用 `katex.render`；禁止在 `innerHTML` 里拼 `<sup>` 或纯文本算式。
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
- **英文大数读法（英国约定）**：`1007` = `one thousand and seven`，`304 070` = `three hundred and four thousand and seventy`，`23 679` = `twenty-three thousand, six hundred and seventy-nine`；千位后余数 `< 100` 用 `and`，`>= 100` 用逗号；`place-value` widget 必须支持到 `9 999 999 999`（billions），输入框配可点击步进/预设按钮，示例数字不要与本节真题重合。

## 一屏原则与教师讲解 meta

- **一屏原则（强制）**：每个 H2 或 H3 标题下方内容高度尽量控制在一屏内（1440×900 阅读区约 800px）；长内容拆成多个 H3；**每个 `htmlBlock`、`igcseQuestion` 前必须有独立 H3**，综合练习每道题前也放 H3（如 `### Practice 1 · Paper 2 · June 2024`）。
- **禁止横向滚动（强制）**：不要在一行里用 `\qquad` / `\quad` / 逗号串联多个公式；多个公式或独立结论必须拆成多个 `mathBlock`（每行一个短公式），长数列按每行 3–4 项换行；每个 `mathBlock` 在 390px 移动端宽度下也不应横向溢出；避免超长行内公式。表格/HTML 卡片/网格需响应式（`max-width:100%`、`minmax(0,1fr)`、可换行），表格单元格保持简短，不能依赖 `overflow-x:auto` 才能阅读；代码块短行优先，必要时允许 `white-space: pre-wrap`。验收时在 1440、1024、390 宽度检查 `.doc-article` 与 `.katex-display` 的 `scrollWidth <= clientWidth`。
- **禁止连续标题 / 空标题页（强制）**：任意两个标题节点之间必须有至少一个内容块，不能出现 H2 紧接 H3 的“裸标题”，例如 `📜 Syllabus requirements` 紧接 `Official syllabus outcomes`、`📖 Key terms` 紧接 `Term list`、`🎬 Video overview` 紧接 `Overview video`。教师 Play 模式下每个标题独立成页，连续标题会让前一页只有标题没有内容。规则：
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

## 章节配图与图片位预留（强制）

信息图/图解是章节教学的一部分，必须占位规范、可检索、可替换。

制作数理化海报时，按 academic-poster 的公式规范执行。正文、表格、坐标轴和页脚中的公式均用 TeX 经 MathJax SVG 或 KaTeX 渲染，化学式使用 mhchem。禁止用普通根号字符拼数字或直接采用模型生成的公式。导出前核对公式数量和布局，导出后逐式检查压缩成图的原尺寸局部，确认根号横线覆盖完整被开方数、分数线和上下标清晰、无缺字和裁切。失败则修复并重新导出，检查通过再入库。

### 配图位置与格式

- **资源目录**：图片放 `modules/igclass/public/tutorial/`，页面路径 `/igclass-assets/tutorial/<file>`（如 `/igclass-assets/tutorial/0580-c1-1-types-of-number.webp`）；命名 `0580-<code-slug>-<topic>.webp`。**入库前必须压缩（见下「配图压缩」）**。不要塞进 `htmlBlock`，也不要用外链图片。
- **节点格式**：每张图前必须有独立 **H3 标题**（英文，如 `Visual overview · Types of number`、`Visual guide · Natural numbers, integers and place value`），紧接着是 Tiptap `image` 节点：
  ```json
  {
    "type": "image",
    "attrs": {
      "src": "/igclass-assets/tutorial/0580-c1-1-types-of-number.webp",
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
- 渲染约定：`image` 节点由 `image.vue` 渲染为 `.umo-node-image img`（`width:100%; max-width:100%`），并在图片右下角叠加前端 logo 水印（`public/logo-watermark.svg`，inline 小图除外）；点击图片打开全屏预览（`imageModal.vue`），底部缩略图列表**默认 50% 透明**、hover 完全不透明，支持左右切换、计数、键盘与触屏滑动。文档里无需额外写弹层或水印节点。验收时检查图片 HTTP 200、`naturalWidth > 0`、1440/1024/390 宽度无横向溢出。

### 配图压缩（强制，海报/信息图入库前必做）

原始 PNG/JPG 信息图（海报）通常 1–2 MB，**禁止直接入库**；必须先用 `sharp` 压缩为 WebP 并替换：

```js
const sharp = (await import('sharp')).default
await sharp('source-poster.png')
  .webp({ quality: 88, effort: 6 })
  .toFile('modules/igclass/public/tutorial/0580-c1-1-types-of-number.webp')
```

- 保持 16:9 原比例与原始分辨率（信息图文字不能缩糊；若超过 2048px 宽再缩到 ≤ 2048px）；质量 82–88，单张目标 ≤ 300 KB；
- 同时删除旧 `.png`，更新 DB 中 `image` 节点 `attrs.src` 为 `.webp`，并 `update doc_sections set updated_at = now()` 刷新缓存；
- 实测参考（C1.1 两张海报）：`1.89 MB → 241 KB`、`1.76 MB → 214 KB`（quality 88）；
- 验收：`/igclass-assets/tutorial/<file>.webp` 返回 200、页面 `naturalWidth > 0`、全屏预览与导出 PDF 中图片均正常。

### 上传链路双端压缩（平台已实现，直接复用）

- **前端**：`app/utils/image.ts` 的 `compressImageToWebp`（browser-image-compression，同源 Worker `public/browser-image-compression.js`，不访问 CDN；GIF/SVG 原样返回；失败或体积未变小自动回退原图）。
- **后端**：`server/api/files/upload` 调用 `server/utils/imageCompress.ts`（sharp：光栅图最长边 2048 + WebP q82；GIF → 动态 WebP；SVG/非图片不动；失败回退原图）。
- 通过编辑器或 `/api/files/upload` 上传的图片前后端各压一次，文档配图优先走该链路或按上方 `sharp` 预压缩后放 `public/tutorial/`。

### 无图片生成能力时：先预留图片位（强制）

大模型没有生成图片能力时，**不能跳过配图，也不能留空标题或裸 TODO**；必须先按最终路径预留图片位，保证页面可读、不破图，后续只需替换文件：

1. 按最终资源路径写 **H3 标题**（如 `Visual guide · Natural numbers and integers`）；
2. 放 `image` 节点：`attrs.src` 指向预留路径（占位阶段用 `.svg`，如 `/igclass-assets/tutorial/0580-c1-1-natural-numbers-integers.svg`），`attrs.alt` 与 `attrs.title` 写清**需要生成的图：主题、要出现的模块/公式/示例、版式（建议 16:9，如 1672×941）**；
3. 在 `modules/igclass/public/tutorial/` 生成同路径的**占位 SVG**（纯文本即可：虚线边框、`Illustration reserved` 标题、`alt` 中的生成要求、预留尺寸 `viewBox="0 0 1672 941"`），确保页面不出现破图；占位文件用 `data-image-slot="pending"` 标记（或文件名以 `-slot.svg` 结尾），便于批量检索；
4. 后续拿到真实图片后：按「配图压缩」先压成 `.webp`，按原路径（或改为 `.webp` 并更新 `attrs.src`）放入 `modules/igclass/public/tutorial/`，更新 `alt`/`title` 并删除占位 SVG；节点结构不用改；写库后 `doc_sections.updated_at = now()` 刷新缓存；
5. 已知未补图的任务在验收记录中列出「预留图片位清单」（section、H3 标题、路径、生成要求），不要用占位文字冒充正文。

## HyperFrames 视频规范

每个 subtopic 固定制作 **1 个** HyperFrames 总览视频；**每个需要解题过程的知识点再各制作 1 个分步讲解微视频**（见下方「知识点解题微视频」）。**制作前必须先加载并遵循 `.trae/skills/hyperframes-science-video/SKILL.md`**（`Skill: hyperframes-science-video`）理解分镜、TTS、背景音乐、HyperFrames/GSAP 合成、公式/代码/图表/3D 的 JS 库渲染（§4.1）与单文件播放器打包；**制作完成后必须按该 skill 做检查**（HyperFrames `check` 0 errors、snapshot 抽帧 + Playwright 按场景与关键时间段逐帧检查，发现问题必须修复并重检）。本课程覆盖以下差异：

- **语言**：视频旁白与字幕全部为 **English**（不跟随该 skill 示例中的中文配音/中文字幕）。配音使用 Edge Neural TTS 英语音色，推荐 `en-GB-SoniaNeural`（女声）或 `en-GB-RyanNeural`（男声）；语速 `+0%`～`-5%`。字幕、封面、播放器按钮文案也改为英文（Play / Pause / CC / Speed / Replay 等）。
- **时长与节奏**：60～100 秒，6 个场景、每场景 2 句旁白；每句 12～28 个英文单词，适合 TTS 朗读；按旁白实测时长反推场景时长（LEAD 1.0～1.2s、GAP 1.2～1.4s、HOLD 1.8～2.0s）。
- **内容**：场景建议覆盖：概念引入 → 核心定义/读法 → 图形或过程演示 → 关键规则 → 易错点 → 快速例题与总结。公式/符号在旁白里读成英文口语（如 "three squared equals nine"、"x to the power of negative two"），避免 TTS 直接读乱符号。
- **画面**：1920×1080，浅色渐变 + 网格 + 光斑，与 0580 数学课程视觉一致；字号 ≥28px；底部字幕浮层不挡主内容。
- **每页结尾选择题门禁（强制）**：每个 scene/page 播完后在视频**右下角**出现一个**一直闪烁的英文按钮**（如 `? Question`）提示点击；用户点击后才弹出本页**英文单选题（2–4 个选项、唯一正确）**；用户选择后，**无论答对或答错都显示解释**（`explanation` 必填）并显示 **Close** 按钮，等用户自己关闭（不自动关闭/不自动跳页）。Close 后：
  - **答对**：原右下角按钮变成 **Next** 按钮（`→ Next`），用户点击 Next 才进入下一页视频并继续播放；最后一页答对 Close 后变为 Replay/完成态；
  - **答错**：原按钮变成 **Replay（刷新/重播）** 按钮（`↻ Replay`），点击从本页开头重新播放本页视频；播完再次出现闪烁按钮，点击后同一题再次出现，直到答对。
  - 题目只考本页旁白与画面讲过的内容，正确选项位置轮换；总览视频和知识点微视频都适用。数据结构、闪动按钮、弹层与状态转换实现严格遵循 `hyperframes-science-video` §5.1（`window.__HF_CHECKPOINTS` / 按钮与弹层放在 `#root` 内；进度条不得跳过未通过页）。注意：本规则针对**视频播放器内**的门禁选择题，不违反 `htmlBlock` 内禁止传统选择题的规则。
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
- **验收**：`window.__timelines[compId].duration()` 等于 `data-duration`；封面点击播放、不自动播放；画面无文字/字幕/卡片重叠（注意底部 note 与字幕浮层间距）；检查中间时刻与每句第二段字幕时刻；`.katex` 字体加载成功；无控制台错误；每个 scene 的 checkpoint 完整且 2–4 个选项、唯一正确、explanation 非空；实测页尾出现闪烁按钮而不自动弹题；点击后答题；答对/答错都显示解释与 Close 且不自动关闭；答对 Close 后按钮变 Next、点 Next 才进入下一页；答错 Close 后按钮变 Replay、点 Replay 重播本页，播完再次出现闪烁按钮；进度条不能跳过未通过页。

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
6. **验收**：必须对每个 htmlBlock 做 2x 截图检查——按钮高度一致、圆角/配色统一、无默认样式、无文字挤压/换行歪斜、无横向溢出；发现样式丑陋必须重做 CSS 后再入库（旧 `.tt` 风格 widget 也要升级为统一现代样式）。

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
5. 正文公式用 `mathInline` / `mathBlock` 节点（宿主 KaTeX 渲染）；htmlBlock 内公式也用 KaTeX，但必须构建期 `katex.renderToString` 预渲染为 HTML 并内联 KaTeX CSS/woff2 字体到 `<style id="katex-inline-style">`（或在有限状态表中嵌入预渲染 HTML；或内联本地 KaTeX 运行时处理动态输出）；代码用 highlight.js；禁止在 htmlBlock 中保留纯文本/Unicode 公式（`√`、`<sup>`、`a/b`、`1/x` 等）或纯 `<pre>` 代码。写完后必须验收 `.katex` / `.hljs-*` 存在、字体 `loaded`、无 `√` 纯文本残留。
6. 新块的基础 `.gx` CSS 必须与现有共享基础样式变体一致（便于 API 端压缩为 `<!--GX_BASE:n-->`），自定义的 `.gx-sim*` 等样式放在额外的 `<style>` 中；不要重复大段基础 CSS。`scripts/generate-html-block-assets.mjs` 可从全部文档重新生成共享常量。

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
- **复合题子题顺序**：如果子题题干引用前序小题（如 `Use your answers to 19(a) and 19(b)…`），相关子题必须放在同一处连续排列（同在知识 H2 的 direct 题中按 a→b→c 排序，或整组留在 quiz），不要把 a/b 留在 quiz 而把 c 放到 direct 造成上下文缺失。
- **禁止泄题（强制，写库 + 浏览器验收都检查）**：worked example、正文示例、Key terms 示例、summary 示例、mindmap 以及视频旁白/画面/checkpoint 中出现的数字、列表、题目，必须与本节「知识 H2 + 末尾 quiz」引用的历年真题不同（换一组数或换一个列表，不能照搬真题题干/答案）。典型泄题：正文/例题直接用了 `7.25 million`、`39 不是质数`、`36 和 54 的 HCF`、`84 和 96 的 LCM`、`化简 63a^5c^2`、真题同款数字列表等。修改 worked example 的数字后，必须同步重录对应的解题微视频与 checkpoint，否则视频仍会泄题且与正文不一致。
- 每节题量建议：
  - 知识 H2 内的历年真题 **每个 H2 2～4 道**（按可用真题分布，优先覆盖不同考法；某一 H2 确实不足 2 道时至少 1 道，由 worked example / 互动补足练习量）。**不要沿用旧教程的题单**：必须重新查询题库中本节标签的全部叶子题，按内容分配到各知识 H2 与末尾 quiz；
  - **章节末尾统一一组 `igcseQuiz`（每 10 题整合为一个 quiz，余数 1–9 题作为最后一个 quiz）**：把本节最后原本散放的 Exam-style 题 + 前面知识 H2 没有出现过的、带本节考纲标签（如 `C1.1`）且经相关性复核属于本节的历年真题全部整合，按原有顺序每 10 题打包成一个 `igcseQuiz`，依次放到章节最末尾；不再逐题散放 `igcseQuestion` 与 “Exam-style question N” 标题 block；
  - 可穿插自编练习题/互动模拟，不要求全部是历年真题；自编题明确标为 Practice；
  - **topic 导览页不放 `igcseQuestion` / `igcseQuiz`**。
- 选择真题时优先用 `venn` / `grid` / `numberline` / `transform` / `dial` / `hotspot` 等特殊互动题型；没有特殊题型时仍保留真实 past-paper 填空题，但**不要**在 `htmlBlock` 里再做一道传统选择题/填空题。
- 综合 `igcseQuiz` 组应覆盖本节主要考法、尽量包含 Core 与 Extended（如适用），并避免与知识 H2 中已用的题码重复；用 `igclass_items.payload.meta.syllabusCodes` 是否包含本节 code 筛选叶子题（非 `composite` 父题；子题用 `基础码@标签`），同一 section 内题码不得重复，所有 quiz 合起来必须覆盖全部剩余、经相关性复核属于本节的标签真题。
  - **相关性复核（必须）**：按标签筛出叶子题后，逐题看题干确认它属于本节教学内容。有些子题因为父题整体标了本节 code 被连带筛出，但实际考的是其它小节（例如 0478 的 `1.1` 题里混有 packet switching、compression、storage、sensor、embedded system、ASCII、sound sampling 等）——这些**不要硬塞进本节 quiz**，在审计记录中列出题码与跳过原因；同一考法重复出现的题（如不同考季的相同转换题）仍按标签保留，不要因重复自行删除。
  - **全量审计**：写库前统计「题库中带本节标签的叶子题总数 / 已纳入 / 跳过的非本节题（含原因）」，确保不是只沿用旧 section 的题单。旧教程可能只挑了部分题，必须重新分配：先补各知识 H2 到 2～4 道，再把其余相关叶子题全部放进末尾 quiz。
  - 移除标签噪声题后若 quiz 总题量变化，必须按每 10 题重新打包，并同步所有 quiz 前的 `Quiz N (Qx–y)` H3 标题、`igcseQuiz.attrs.title` 与 `note`（51 题 → 5 个 10 题 quiz + `Quiz 6 (Q51)`）。
  - `igcseQuiz.questions[].note` 支持 inline Markdown + `$...$` LaTeX，必须写 `$63 = 3^2 \times 7$` 这类 LaTeX，不要写 Unicode 上标 `3²` 或 `√15`。
- 不要改题目 payload/解析；题目解析规范遵循题库既有约定（单字段 `explanation`，不出现 A/B/C/D 选项序号）。
- 题目渲染行为（代码契约，不是内容编辑）：任何人点击 Submit 后结果显示 **Correct answer** 和 **Explanation**；课程老师及以上角色（`admin` / `course_teacher` / `course_editor`）在章节里额外看到 **Show answer**，点击后会在不向服务器提交答题记录的情况下填充正确答案、显示判定与答案/解析（调用 `GET /api/igclass/scheme?code=...`）。

## 自动化生成与校验流程

推荐在 `/tmp/<task>/` 下写 Node 脚本，复用：

1. Tiptap 基础节点 builder：`heading`、`paragraph`（支持 `$...$` 转 `mathInline`）、`bulletList`、`blockquote`、`mathBlock`、`igcseQuestion`、`video`、`table`（Key terms 两列）、`vue`（mindmap）、`htmlBlock`；以及教程 Vue 节点 builder：`igclassWidget`、`igclassWorkedExample`、`igclassSyllabus`、`igclassSummary`（字段见「Tutorial Vue 组件节点」）。
2. 考纲抽取 helper：用 PyMuPDF 读 `public/syllabus/0580_syllabus_2028-2030.pdf`，按 subtopic code 定位 `Candidates should be able to:` 段落，返回原文条目与页码；抽取结果人工核对后再写入。**同时读取 `modules/igclass/papers/<subject>/notes/<chapter-folder>/` 下 `available:true` 的平台 JSON（优先 `savemyexams`，其次 `seneca`/`pmt`，`znotes` 仅作速记参考），按「平台学习资料 JSON 参考与查漏补缺」输出差距清单并补入教程。**
3. HTML 工具（仅自定义/历史 htmlBlock）：`gx` 基础 CSS、`PRED(q, answer)`、`TIP/NOTE/WARN/OK/CHANGE`、`TBL`、`CARDS`、`FLOW`、`CHECK`、`EXPLORE`、`stepWidget`、`calcLab`、`injectP2`；**互动模拟**优先写 Vue `igclassWidget` 节点（`kind` 见上表，字符串中直接写 `$...$` LaTeX，组件 `computed` 生成结果），不要再生成预渲染 KaTeX `DATA` 状态表或复制 `.gx` CSS；自定义 htmlBlock 仍按 `gx-sim` 规范（`data-gx-widget` 唯一 id，输入/点击实时更新输出）；不再用传统 picker/match/order 选择作答作为主体；`htmlBlock` 内不使用传统选择题/填空题。若临时 helper 不存在，先从同仓库现有脚本或 `C1.1` 最新样例中提取后放进任务目录，不依赖易失的 `/tmp/gesp_l38`。
4. `assembleLesson({...})` 固定顺序组装：
   导语 → blockquote → `📜 Syllabus requirements`（`igclassSyllabus` 优先）→ `📖 Key terms` + table（第一列加粗、`colwidth: [100]`）→ `🎬 Video overview`（总览 video 节点）→ 知识 H2（文字 + `igclassWidget` / `igclassWorkedExample` 优先，旧 htmlBlock 兼容 + 解题微视频 H3/`video` + math + questions）→ `📝 Summary and exam practice`（mindmap + `igclassWidget kind="number-detective" gp="explore"` + `igclassSummary`）→ 章节末尾一组 `igcseQuiz`（每 10 题 1 个，剩余 1–9 题作为最后 1 个；每个 quiz 前有独立 H3 标题）；`doc_sections.meta.learningGoals` 写入覆盖考纲的学习目标数组（概括性 outcome 拆成 3～6 条对应知识 H2，不写正文 goal 块）。仍有 htmlBlock 时扫描并调用 `injectP2`（如使用 P2）。
5. 写库前运行结构校验：
   - 数据库标题与目标 section 一致；
   - 前三个 H2 依次为 `📜 Syllabus requirements`、`📖 Key terms`、`🎬 Video overview`（正文不设置 `🎯 Learning objectives`，不出现 `data-gp="goal"` 块）；
   - `doc_sections.meta.learningGoals` 存在，覆盖官方全部 outcome；综合型 outcome 须拆成 3～6 条可量化目标（如 C1.2 拆成 4 条），每条能匹配对应知识 H2；
   - `📜 Syllabus requirements` 有官方原文/要点与来源版本，并含 Core/Extended 标注；
   - `📖 Key terms` 第一列所有关键词加粗、`colwidth: [100]`（DOM 中 `<b>` 权重 ≥700 且首列宽 100px），表格 8～14 条术语；
   - 最后一个 H2 为 `📝 Summary and exam practice`；其内有 mindmap、互动模拟复习（`igclassWidget kind="number-detective" gp="explore"` 或 `data-gp="explore"` htmlBlock）、总结块（`igclassSummary` 或 htmlBlock）；
   - **章节最末尾是一组 `igcseQuiz`（每 10 题 1 个；剩余 1–9 题作为最后一个）**，紧跟在 `📝 Summary and exam practice` 之后，每个 quiz 前有独立 H3 标题；所有前面知识 H2 未用过的、经审计属于本节的标签（如 `C1.1`）叶子真题（含原本 Exam-style 题）必须**全部且仅一次**出现在这组 quiz 中，题量依次为 10、10、…、余数（1–9）；没有残留散落 `igcseQuestion` / “Exam-style question N” 标题（知识 H2 内的 `igcseQuestion` 除外）；
   - 知识 H2 的 `igcseQuestion` 分布：每个知识 H2 2～4 道（确实不足时至少 1 道并说明原因）；与题库全量审计一致（本节标签叶子题总数 = 已纳入 + 审计跳过的非本节题），不沿用旧 section 题单；
   - subtopic 知识 H2 数量 3～6（topic 导览页 3～4），每个知识 H2 至少 1 个互动模拟（`igclassWidget` Vue 节点或 `htmlBlock` 的 `data-gx-widget` / `.gx-lab`），且至少 1 个学习活动（真题、自编练习块或互动模拟之一即可）；
   - 全节题码不重复（知识 H2 的 `igcseQuestion` 与末尾所有 `igcseQuiz` 不重复，quiz 之间也不重复）；quiz 子题标签/基础码存在；
   - 至少 1 个互动模拟节点（`igclassWidget` 或 `.gx-lab`），且 htmlBlock 内无传统选择题/填空题 markup、无 picker/match/order 选择作答块；
   - **优先 Vue 教程节点**：标准块使用 `igclassWidget`（kind 必须在上文 widget kind 表内且 `widgetId` 唯一）、`igclassWorkedExample`（`steps`/`cards`/`mistake`/`tip` 结构完整，`cards[].type` 合法）、`igclassSyllabus`（`sections` + `source`）、`igclassSummary`（`kind` 为 `formula-recap`/`exam-tips`/`must-know`）；字符串中不得含预渲染 `<span class="katex">` HTML；仅自定义/历史互动继续使用 `htmlBlock`；
   - subtopic 至少 1 个 `mathBlock` 或 `mathInline`；topic 导览页可无数学块；
   - subtopic 至少有 1 个总览 `video` 节点，且每个含 worked example / 解题过程的知识 H2 都有紧跟 H2 的 `video` 节点（无 H3 wrapper）；`attrs.src` 指向 `/videos/0580-*.html` 且文件存在；同一 section src 不重复；
   - topic 导览页：每个导览 H2 至少 1 个 htmlBlock，**不要求题目/不要求视频**；
   - 所有题码基础码存在、子题标签存在、同节不重复；
   - 无占位文字（TODO、still being written、待补充等）；
   - 无 `analysis`/`analysisEn` 等旧题目字段（不改题库，仅检查引用题目）；
   - **KaTeX 全链路渲染审计（强制）**：用真实的 `renderIgclassMarkdownInline` / `renderIgclassMarkdown`（不是直接对 `$...$` 片段调用 `katex.renderToString`）渲染本节所有知识题与末尾 quiz 题目：包括 `title`、`explanation`、`payload.stem/stemEn`，以及 composite 题折叠后的“父题 stem/stemEn + 子题 title”并按 `___` 拆分后的每一段；断言输出不含 `.katex-error`、无残留 `$}` / `{$` / 裸 `$x` 或未渲染 TeX（如 `\frac`、`\sqrt`）。像集合符号 `$E = \{$even numbers$\}$`、填空 `$x = $ ___`、`\text{___}`、`___$^{\circ}$` 这类边界写法必须走真实渲染链路检查，不能只测原始片段。
6. 备份目标 section 原 content 到临时 JSON；事务写库。
7. 浏览器验收（Playwright，`${BASE_URL:-http://127.0.0.1:3000}/doc/44/<sectionId>`）：
   - HTTP 200；页面无 `pageerror` / console error / iframe 错误；
   - H2 序列正确：`Syllabus requirements` → `Key terms` → `Video overview` → 知识点 → `Summary and exam practice`；页面文本中不出现 `Learning objectives` 栏目；顶部 Learning goals 面板条数与 `meta.learningGoals` 一致（分页模式第 1 页为 Learning goals，后续页不重复）；
   - Key terms 第一列首列宽 100px、关键词 `<b>` 加粗（计算样式 font-weight ≥ 700）；
   - `.igclass-question` 题目卡片数量与预期一致且无“加载失败”（topic 导览页可为 0）；
   - 视频验收：总览 + 各知识点解题微视频的 `/videos/0580-*.html` 全部 200；每个视频 iframe 内 `window.__timelines[compId].duration()` 等于 `data-duration`、封面显示、音频默认 `paused=true`；点击封面后 `timeline.time()` 前进且 `audio.paused=false`；倍速按钮切换后 `audio.playbackRate` 变化；暂停生效；画面无文字/字幕重叠；
   - 视频门禁验收：检查每个视频的 `window.__HF_CHECKPOINTS`（或内联 checkpoint 数据）覆盖全部 scene、每页 2–4 个选项且唯一正确、explanation 非空；页尾只出现右下角闪烁按钮（不自动弹题、不自动翻页）；点击按钮弹题；选错/选对都显示解释与 Close，等待 >1.5s 不自动关闭；用户点 Close 后：答对按钮变 Next（点 Next 才进入下一页并播放；最后一页变 Replay/完成态），答错按钮变 Replay（点 Replay 从本页开头重播，播完再次出现闪烁按钮）；进度条/跳页不能绕过未通过页；
   - 门禁弹层在视频 iframe 内可正常点击、不超出画面、不影响 `.katex`/字幕/倍速；无控制台错误；
   - 抽查一道题点击 Submit 后结果区同时出现 **Correct answer** 与 **Explanation**；管理员/课程教师登录后可见 **Show answer** 按钮，点击后答案框被填入正确值、显示判定与解析，且不产生 `/api/igclass/answer` 请求；
   - `.mindmap-card` 存在；
   - **Vue 教程组件验收**：滚动模式下 `.ig-tutorial` 数量与预期一致（widget + worked + summary + syllabus）；每个 `.gx-lab[data-gx-widget]` 做一次输入/点击，断言输出 DOM 变化且无 `NaN`/`undefined`；`.we-q` 数量与 worked example 数一致、`.summary-formula-recap` / `.summary-exam-tips` / `.summary-must-know` 存在、`.ttree .tnum.prime` 等结构存在；`.ig-tutorial` 内 0 处残留 `$...$` 原始文本、`.katex` 正常渲染、无控制台/hydration 错误；关闭 JS 或用 SSR HTML 抽查 `doc_sections.meta.learningGoals` 与 Learning goals 文本在首屏 HTML 中（`IgclassLearningObjectives` 不能只在客户端出现）；
   - 遍历所有 iframe（仅 htmlBlock）：每个知识 H2 至少有 1 个 `[data-gx-widget]` 互动模拟；对每个模拟做一次输入/点击，断言输出 DOM 变化且无 `NaN`/`undefined`；确认 htmlBlock 内没有传统选择题/填空题/选择作答 markup；
   - 章节末尾的 `igcseQuiz` 组：每个 `igcseQuiz` 渲染出 `.doc-embed-quiz`，其 `data-question-codes` 题量依次为 10、10、…、余数（1–9）；所有 quiz 题码无重复，并集恰好等于全部已纳入的本节标签叶子真题（不含知识 H2 已用题与审计跳过的非本节题）；summary 后不再有散落 `igcseQuestion` / “Exam-style question N”；
   - 题目全量审计：重新查询题库中带本节标签的叶子题总数，核对每道知识 H2 的 direct 题为 2～4 道（确实不足时至少 1 道并说明原因），已纳入 + 审计跳过（含原因）= 题库总数，不能只照搬旧 section 题单；
   - 页面文本无 `<div class="gx"`、`<style>` 原始标签泄漏。
8. 写后校验数据库：`doc_sections.content` 中结构计数、题码校验、视频节点校验、无占位词。

## Tiptap 节点速查

- 标题：`{ "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "1 · Types of number" }] }`
- 段落（含行内数学）：`content` 中混排 `{ "type": "text", "text": "..." }` 与 `{ "type": "mathInline", "attrs": { "latex": "..." } }`
- 加粗段落：text 加 `marks: [{ "type": "bold" }]`
- 数学块：`{ "type": "mathBlock", "attrs": { "latex": "..." } }`
- 真题：`{ "type": "igcseQuestion", "attrs": { "code": "0580-m25-12-q4@(a)", "note": null } }`
- 综合练习 quiz 组（每 10 题一个，最后一个为余数）：
  ```json
  { "type": "igcseQuiz", "attrs": { "title": "Quiz 1 (Q1–10)", "note": "Remaining C1.1 past-paper questions, part 1 of 6.", "timeLimit": 0, "questions": [{ "code": "0580-m25-12-q3", "note": "List all the factors of 18." }] } }
  ```
  紧随其后放第 2～n 个 `igcseQuiz`，每个 quiz 前放独立 H3 标题（如 `Quiz 2 (Q11–20)`）；53 题时拆成 5 个 10 题 quiz + 最后 3 题 quiz。
- 教程 Vue 节点（优先）：
  ```json
  { "type": "igclassWidget", "attrs": { "kind": "factor-explorer", "widgetId": "w-0580-c11-factors", "title": "Factor and multiple explorer", "subtitle": "...", "initial": 28, "presets": [12, 28, 84, 96] } }
  { "type": "igclassWorkedExample", "attrs": { "title": "📝 Worked example · ...", "prompt": "...", "marks": "2 marks", "steps": ["..."], "answer": "...", "cards": [{ "type": "table", "title": "...", "headers": ["Step", "Calculation"], "rows": [["1", "$84 \\div 2 = 42$"]] }], "mistake": "...", "tip": "..." } }
  { "type": "igclassSyllabus", "attrs": { "title": "📜 C1.1 / E1.1 · Types of number", "subtitle": "...", "sections": [{ "heading": "Candidates should be able to — identify and use:", "tone": "ok", "items": ["natural numbers", "..."] }], "source": "..." } }
  { "type": "igclassSummary", "attrs": { "kind": "formula-recap", "title": "📌 Formula recap and common mistakes", "subtitle": "...", "headers": ["Skill", "Key fact"], "rows": [["HCF", "Shared prime factors, lowest powers. Example: $\\text{HCF}(84, 96) = 2^2 \\times 3 = 12$."]], "mistake": "..." } }
  ```
  8 个 `igclassWidget.kind`：`place-value`、`next-prime`、`factor-explorer`、`square-cube-roots`、`hcf-lcm`、`number-inspector`、`reciprocal`、`number-detective`；`igclassSummary.kind`：`formula-recap`、`exam-tips`、`must-know`。
- HTML 块（仅自定义/历史）：`{ "type": "htmlBlock", "attrs": { "html": "<div class=\"gx\">\n<style>...</style>\n...<div class=\"gx-lab\" id=\"w-0580-c11-...\" data-gx-widget=\"w-0580-c11-...\">...</div>\n</div>" } }`
- 视频节点：
  ```json
  { "type": "video", "attrs": { "src": "/videos/0580-c1-1-types-of-number.html", "previewType": "hyperframes", "kind": "hyperframes", "name": "C1.1 Types of number — overview", "width": 1280, "height": 720, "uploaded": true } }
  ```
  知识点解题微视频使用同结构，`src` 为 `/videos/0580-c1-1-4-hcf-lcm.html` 这类路径，直接放在对应知识 H2 之后（H2 → video，不加 H3 wrapper）。
- 思维导图：`{ "type": "vue", "attrs": { "type": "mindmap", "title": "...", "height": 480, "expandLevel": 2, "content": "# ...\n## ...\n- ..." } }`
- 表格（Key terms）：普通 Tiptap `table`（`tableRow` + `tableHeader`/`tableCell` + `paragraph`），表头固定 `Term` / `Meaning`；第一列所有 cell 的 `attrs` 设 `{ "colspan": 1, "rowspan": 1, "colwidth": [100] }`，其中文本节点加 `marks: [{ "type": "bold" }]`；第二列 `colwidth: null`。

## 验证清单（写库后必须逐项检查）

- [ ] 目标 section 标题与数据库完全一致
- [ ] **禁止泄题审计**：worked example、正文、Key terms、summary、mindmap 与视频旁白/画面/checkpoint 中不存在与本节引用真题（知识 H2 + quiz）相同的数字/列表/题干答案；改例题数字后对应微视频与 checkpoint 已同步重录；
- [ ] **平台资料查漏补缺完成 + 真题反推归属判断**：写前已读取本章 `modules/igclass/papers/<subject>/notes/<chapter-folder>/` 的可用 JSON（SaveMyExams 为主；Seneca/PMT 辅助；ZNotes 仅作速记且注明旧版/残缺）；并读取 `igclass_items` 中本节标签的可用真题，按「真题需要的方法」反推必补缺口；**候选方法先检查依赖章节归属**（如 Venn→C1.2、surds→E1.18、recurring decimal→C1.4，不硬塞进本节，最多 bridge）；只把「本节 syllabus 内 + 真题反复需要 + 当前没讲清」的列为必补并补入正文 / `igclassWorkedExample` / `igclassWidget` / `igclassSummary`；术语小修单列；不添加考纲外/其他章节内容
- [ ] 导语 + blockquote 学习提示
- [ ] 第一个 H2 `📜 Syllabus requirements`：官方考纲原文、`[Core]`/`[Extended]` 标注、来源版本/页码；每条要求只出现一次，不重复 `[Syllabus]` 前缀
- [ ] 不设置 `🎯 Learning objectives` 正文栏目，无 `data-gp="goal"` 块；`doc_sections.meta.learningGoals` 覆盖考纲全部 outcome，概括性 outcome 已拆成 3～6 条可量化目标（不出现只有 1 条 goal 的情况），每条匹配对应知识 H2，顶部 1–3 星 Learning goals 面板显示正常，分页第 1 页为 Learning goals；**Learning goals 文本必须在 SSR HTML 中直接可见**（关闭 JS 检查 `.igclass-learning-goals li`）
- [ ] 第二个 H2 `📖 Key terms` + 两列表格 `Term` / `Meaning`（8～14 条）；第一列全部加粗（`<b>`，font-weight ≥700），首列宽 100px（`colwidth: [100]`）
- [ ] 第三个 H2 `🎬 Video overview`：1 个英文旁白 + 英文字幕的 HyperFrames 总览视频（60～100s），`/videos/0580-*.html` 可访问，播放/倍速/CC/不自动播放验收通过
- [ ] 每个含 worked example / 解题过程的知识 H2 都有一个紧跟 H2 的分步讲解微视频 `video` 节点（40～90s，无 H3 wrapper），文件存在且 200；视频动态呈现解题步骤与核对过程
- [ ] 每个视频的每个 scene/page 都有 1 道本页相关英文简单单选（2–4 个选项、唯一正确、explanation 非空）；页尾先在右下角出现持续闪烁按钮，点击才弹题；对错都显示解释与 Close，用户手动 Close；答对 Close 后按钮变 Next（点 Next 才进入下一页/最后一页 Replay 完成态）；答错 Close 后按钮变 Replay（点 Replay 重播本页，播完再次出现闪烁按钮）；进度条不可绕过未通过页
- [ ] 视频按 `hyperframes-science-video` 完成制作后检查：`check` 0 errors、snapshot + Playwright 逐场景（含动画中后段/31–35s 这类时间段）检查无溢出、遮挡、重叠、乱码；公式为 KaTeX/MathJax，代码为 highlight.js，无外部 CDN
- [ ] subtopic：3～6 个知识点 H2；每个知识 H2 严格按 **video（1 个）→ 图文介绍 → 互动体验 → Worked examples（结构化排版，不是纯文本）→ Past-paper practice（推荐 2～4 道，至少 1 道）** 排序；标题不复述重复关键词
- [ ] 每个知识 H2 至少 1 个互动模拟（`igclassWidget` Vue 节点或 htmlBlock `data-gx-widget` / `.gx-lab`）；每个需要输入的互动组件都配有可点击按钮（增减/预设/选择/随机），不输入也能互动
- [ ] 父章节（topic 导览页）：只做子章节统领目录，≤ 8 个顶层块、正文简短；完整列出数据库全部子章节标题（代码 + 标题 + 一句话范围）；无知识点讲解、无 `igcseQuestion`、无 `video`、无 `mathBlock`、无互动实验、无思维导图
- [ ] subtopic 至少 1 个 `mathBlock` / `mathInline`，KaTeX 渲染正常；topic 导览页可为 0
- [ ] 表格单元格内公式使用 `mathInline` 节点（DOM 存在 `.katex`），不是 `2³ × 3²`、`a/b`、`√15` 等纯文本
- [ ] Vue 教程节点字段中的公式以 `$...$` LaTeX 存储并由 `IgRichText` 渲染（DOM 存在 `.katex`，无残留 `$...$` 文本，无预渲染 `.katex` HTML 字符串入库）；`htmlBlock`（仅自定义/历史）内公式仍用构建期 KaTeX 预渲染 HTML + 内联 KaTeX CSS/字体，代码用 highlight.js（`.hljs-*`）
- [ ] `htmlBlock` 与 `igclassWidget` 中都没有传统选择题/填空题/匹配/排序判分（picker/match/order 等）；每个知识 H2 的互动模拟真实响应点击/输入、实时更新输出、无 JS 错误/`NaN`/`undefined`
- [ ] Common mistake / recap 等表格有清晰可见的内部 box line（实线边框 + 对比底色），不是只有很浅的底线
- [ ] 视觉验收：Vue 组件与 htmlBlock 按钮/输入框均套用统一控件样式（min-height ≥36px、圆角/配色统一、hover/active/focus 状态齐全，无浏览器默认灰按钮）；2x 截图无挤压、错位、溢出或丑控件；`.syl-list` / `.we-list` 有真实项目符号
- [ ] 每个 H2/H3 标题下内容尽量一屏内；每个结构化内容块（`htmlBlock`、`igclassWidget`、`igclassWorkedExample`、`igclassSummary`、`igclassSyllabus`、`igcseQuestion`）前均有独立 H3（知识 H2 后紧跟的 `video` 节点除外）
- [ ] 无连续标题/空标题页：任意 heading 的下一个顶层节点不是 heading；每个标题到下一个同级/更高级标题间至少有一个内容块；Play 模式下每个标题页都有内容（不是只有标题）
- [ ] 无需要左右滚动的内容：多个公式拆成独立 `mathBlock` 行；在 1440/1024/390 宽度下 `.doc-article` 与 `.katex-display` 无横向溢出（`scrollWidth <= clientWidth`），iframe 内 widget 无横向溢出
- [ ] 公共设置 `configs.doc.play.narration` 存在；subtopic `doc_sections.meta.narration` 已入库且 Play 生效；topic 导览页 meta 可为 `{}`；如删除了栏目，同步清理 narration 对应 headings key
- [ ] 最后 H2 `📝 Summary and exam practice`：mindmap + 互动 explore（`igclassWidget kind="number-detective" gp="explore"` 或 htmlBlock）+ summary 块（`igclassSummary` 或 htmlBlock）；**章节最末尾是一组 `igcseQuiz`（每 10 题 1 个；余数 1–9 题作为最后一个）**，全部 quiz 合计且仅一次覆盖所有前面知识 H2 未使用的、经审计属于本节标签的真题 + 原本 Exam-style 题；每个 quiz 前的 H3 与 `attrs.title` 仅为 `Quiz 1 (Q1–10)` 这种格式（无 emoji、无课程码、无 past-paper 前缀）
- [ ] 题量审计：每个知识 H2 的 direct past-paper 题 2～4 道（确实不足时至少 1 道）；题库中带本节标签的叶子题已全量复核，无关的父题连带子题已记录跳过原因；不能只沿用旧 section 的题单
- [ ] 题码存在、子题 label 存在、同节不重复（知识 H2 与末尾 quiz 不重复）；题目卡片与 quiz 正常加载
- [ ] 配图合规：全局/知识点配图均为「H3 标题 + `image` 节点」，资源位于 `modules/igclass/public/tutorial/` 且已压缩为 `.webp`（单张 ≤ 300 KB，旧 `.png` 已删除、DB `src` 同步更新）、`/igclass-assets/tutorial/...` 200 可访问；`alt` 非空且无泄题数字；图片在 1440/1024/390 无横向溢出；点击图片可全屏预览、底部缩略图列表默认 50% 透明且可切换、正文与预览均显示 logo 水印；暂无图片生成能力时已按「章节配图与图片位预留」放置同路径占位 SVG 并登记预留图片位清单
- [ ] 无 `still being written` / TODO / 占位文字（已登记的图片位占位 SVG 除外）；无原始 HTML 泄漏
- [ ] 页面无控制台错误；iframe 自适应高度
- [ ] 题目 KaTeX 全链路审计通过：本节与 quiz 所有题（含折叠父题 stem + 子题 title、按 `___` 拆分后的片段）经 `renderIgclassMarkdownInline` / `renderIgclassMarkdown` 渲染后 0 个 `.katex-error`、无残留 `$}`/`{$`/裸 TeX
- [ ] 写前已备份原 section；改 block 后同步 `doc_sections.updated_at`；不再使用的 block 确认无其他 section 引用后软删除；旧版 htmlBlock 章节按新 Vue 节点迁移时逐节验证（参考 C1.1 / section 2354 的迁移：19 个 htmlBlock → 8 widget + 7 worked + 3 summary + 1 syllabus，并在 Notes/PDF 投影中保持可读）
