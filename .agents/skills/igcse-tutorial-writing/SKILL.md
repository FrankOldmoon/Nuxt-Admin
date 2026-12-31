---
name: igcse-tutorial-writing
description: 编写、迁移和更新各科 IGCSE 章节教程，按考纲、平台资料与真题设计分页 PPT 课件、Learning goals、三种学习模式、主题、逐步讲解、互动练习、可放大 SVG 教育海报、TOC 进度和 Quiz。适用于 0580、0478 等，验收交给 igclass-chapter-student-audit。
---

## 课程生产交接 v1

按[总控流程](../igclass-course-production/SKILL.md)、[当前验收标准](../igclass-course-production/references/standards.md)与[证据格式](../igclass-course-production/references/evidence.md)交接。旧批次数字、旧版页面结构和抽样经验仅供复现，冲突时采用当前标准。

先核实已审真题和细分能力。选择未见题，再反向设计每项方法、例题、实验、无提示任务和错因。章末唯一 Quiz 恰好 10 题。每道题记录首次教学位置和先修要求。教学型组件须编排预测、自动演示、解释变化、重置换例、学生接管。仅有字幕、光标和框时记为待开发。自动演示不计掌握，不改真实作答。交付 author 清单及未覆盖项。
# IGCSE 分页课件编写

学生正文、图注、字幕与语音用英文。先区分 Topic 导览与 Subtopic 教程。教程参考 doc 44 的 C1.1New（6594），原章 2354 仅作素材参考。样例的知识点数、题数、英语文案、标题、数字人台词均不可照搬。新版 Play 承担日常讲解，无需 Video overview 或每组微视频。确需实拍或维护旧章时才查 [旧媒体实现](references/legacy-media.md)。

## 跨章节试制与交接

参考 /doc/44/6594、/doc/44/6595、/doc/93/6596。试制先复制为独立块，原章只读。新版结构参考 modules/igclass/scripts/tutorial/pilots.cjs、pilot-content.cjs 和 pages.cjs。脚本绑定样章，不可作为全课程重播种命令。旧 one-quiz.cjs 只负责合并，pilots.cjs 可能重建超过 10 道题。不得直接用旧生成结果覆盖已审章节。写入前必须经过 10 题规则检查。复用已有高密度 SVG，只有 WebP 时按教学目的重新绘制纯矢量图，逐个测量文字边界与热区。跨学科核对 Core/Extended、位宽、符号、单位和作答格式。章节目标分组、术语行和练习提示依实际内容配置。

## 练习分层和阅读模式

学生端练习只包含随堂题和一个章末 Quiz。检索全量候选，按考纲相关性分类，记录随堂题、章末题、跳过理由和待复核项。按目标与难度选定恰好 10 道章末题。已确认必选题码写入 `meta.lesson.requiredCodes`。未入选题仅保留在审核记录中。公开自主课允许自由 Scroll，保留非公开逐页解锁。课件使用稳定 ID 作为阅读凭据，实验应让输入产生可见结果。

## 教学顺序与练习梯度

列出先修知识，例题不使用后续才教授的方法。识别、计算、迁移、解释逐步展开，增加反例和验证。按内容选择数轴、因数树、比较表、图解或逐步推导。steps 可设置 thinkMs 留出预测时间。每个实验给出可执行的预测、操作和解释任务，重复组件要有不同的学习目标。按题码、规范化题干和方法去重，近重复题在审核记录中注明取舍理由。

## 分章配置和学习证据

以 doc_sections.meta.lesson 为新版配置入口。course、unit、title、groups[{title,goals}] 按章设定。pages 以稳定 block ID 为键，0 是虚拟目标页。每页用 goals 关联 1-based 目标，实验只关联真实练到的目标。图文用 steps，其他页用 cues[{speech,focus}]，SVG 加 style 百分比矩形。quizGoalMap 逐题按实际认知动作映射。新章禁止在组件硬编码学科台词或按题目标题猜题。为每目标争取两道独立题，证据不足时标记，不降低三星门槛。

## 一、先做页面清单，再组装内容

1. 核对官方考纲版本、层级和页码，按下文的真题与平台资料流程做差距清单。逐行列出目标、页标题、节点、题码、讲解步骤、聚焦对象、完成证据。一个页面只承担一个主要学习动作。
2. Learning goals 由 `meta.learningGoals` 生成虚拟首页（id 0），不要再写正文目标页。接下来依次为 `[H2 📜 Syllabus requirements, igclassSyllabus]` 和 `[H2 📖 Key terms, table]`。考纲保留 Candidates should be able to 下官方原文、Core/Extended、版本及页码。术语表 Term / Meaning 两列，通常 8–14 项，首列加粗、每行 colwidth [100]。为关键词配置悬停释义。
3. 每组按 **图文介绍 → Worked example → 互动组件 → Past-paper practice → SVG 教育海报** 排列。第一张图文用 H2，续页用 H3。H2 只作语义分组和学习目标关联，页边界由 block 决定。组内可有多张概念页、例题或实验。例题标题以 `Worked example · ` 开头，依次呈现题设、推理、结果与检查。互动先预测再操作，至少有一个可直接操作的控件。随堂真题通常 2–4 道，每题一页。
4. `[H2 📝 Summary and exam practice, vue 思维导图]` 后接互动复习、公式与易错点、按需速查表、Exam tips、核心真题 Quiz。仅有需记忆的值或反复使用的规则时加 Quick reference。Must-know values and divisibility tests 属于数论示例。不要给各科强加整除表。全章末尾仅一页 Quiz，精选恰好 10 道独立题按序写入同一个 igcseQuiz，标题为 Quiz，不按题数分组。
5. 生成脚本参考 `modules/igclass/scripts/tutorial/lesson-store.cjs`，旧 c11-new.cjs 为迁移快照，不可覆盖新版。写入前核实目标、块所有权及共享引用，备份 section、meta 与待改 blocks。在事务中按稳定 ID 更新，新增分支用独立块，保留无关字段。回读 API 展开的块，核对顺序、讲解、图片资源、题码和目标映射。将页面清单、差距、备份、变更和未测项交给审核 Skill。

## 二、同一内容支持三种学习模式

- **Scroll** 按内容自然高度纵排，保证全量内容可读。保留 Page view、阅读权限和原有进度。未解锁 Scroll 时用有权限账号核对。
- **Present** 在宽屏左侧放数字人，中间 16∶9 舞台，右侧 TOC。普通图文按语义拆页，长题、表格、互动和 HTML 块允许舞台纵向滚动到底。窄屏隐藏侧栏，使用下拉跳页、单栏重排。禁止缩字、裁切、整页横滚。点击非控件区域或方向键推进，选择文本、关键词、实验、作答、弹窗及图片缩放不得误翻页。
- **Play** 使用相同的页面和主题，逐步显示英文字幕、播放语音并移动模拟光标与方框。支持暂停、重播、前后步和跳页。切页取消上一段音频。语音不可用时仍可跟字幕学习。题目、Quiz、互动只提示方法，讲完停在 Your turn 等待 Continue，不倒计时替答。
- **全局主题** 复用 `modules/igclass/components/tutorial/lessonTheme.css` 的 `--stage/--panel/--paper/--ink/--accent/--highlight/--pointer` 等变量。Ocean、Plum、Forest 经 data-lesson-theme 和 igclass-lesson-theme cookie 同步阅读与全屏。题卡、互动、KaTeX、弹窗、指示框、字幕统一适配。SVG 原图保留设计色，外框与控件跟主题。

## 三、逐页讲解与完成条件

在 `modules/igclass/components/tutorial/` 核对 LessonDeck.vue、IgclassSlide.vue、lessonSpeech.ts、LessonPointer.vue。主节点放在 block.content[1]，普通页使用 `igclassSlide`，attrs 含 title、figure、art、steps、takeaway。每个 step 写 label、text、speech。用组件已有 figure，新增图形先补渲染支持。示例步骤如下。

```json
{"label":"Check the root","text":"$\\sqrt{49}=7$","speech":"Seven times seven is forty nine. The square root is seven, so this value is rational."}
```

- 视觉公式用可渲染的 LaTeX 和正确 JSON 转义，语音写自然英文。按推理顺序揭示，结论最后出现。每个非 slide 页面也要在 lessonCues 中返回有序的 `{focus,speech}`，包括目标、考纲、术语、实验、真题、海报、导图、总结和 Quiz。每步选择器限定在当前舞台，指向实际可见元素，长页自动跟随。逐题检查旁白、图中数字和字幕均不泄题。
- 新章逐一核对课程标题、分组、目标页文案、题目和实验映射。C1.1 的部分台词和分组写在组件中，新增章节先按章节/稳定标识分派，禁止误用数学样章或导图兜底。历史 meta.narration 不能替代新版 cues。
- 以 lessonProgress.ts 与 lessonEvidence.ts 为准。前台且有焦点，每 500ms 只计一个主页面，可见高度至少达到页面与视口较小高度的 55%。普通页累计 10 秒且覆盖十等分采样点，分步页需全部揭示，或前台完整听完全部步骤。悬停、快翻、后台、仅打开页面均不算完成。互动需真实点击实验按钮、输入或 change。随堂题需作答，Quiz 每个题码均需作答。完成与答对、掌握星级分别记录。保留稳定 block ID、两处 TOC 同步和非公开章逐页解锁。
- **SVG 海报** 用独立 `[H3 Visual guide · 主题, image]`，attrs.src 为 `/igclass-assets/tutorial/<file>.svg`，文件在 `modules/igclass/public/tutorial/`。写具体 alt 和 title。保留定义、图解、对照表、例题与易错提醒的高信息量。禁止替换为 htmlBlock、poster slide、缩略截图。阅读和全屏均能点开放大、平移查看、关闭回原页。用 svgPosterCues.ts 按资源路径登记 viewBox 区域和英文讲解，新增路径需扩展匹配。矩形按原图实际内容测量，转换为相对百分比，不能统一套网格。LessonPoster.vue 只显示原图并提供定位与缩放。交付细则见下文。

## 数据位置与写入方式

- 章节内容在 PostgreSQL `doc_sections.content`（Tiptap JSON：`{ "type": "doc", "content": [...] }`），`doc_id = 44`。
- **可复用内容块与现行分页结构（以 C1.1New / section 6594 为准）**：`section.content.content` 顶层全部是 `{ "type": "igcseBlock", "attrs": { "id": 123 } }` 引用；每个 block 的 `content` 是 `{ "type": "doc", "content": [...] }`，并且一个 block 就是一个教师 Play / 分页单元。不要再把 `igcseQuestion`、`igcseQuiz` 或教学内容裸放在 section 顶层，也不要创建“只有标题、题目在下一个顶层节点”的标题块。
  - **常规页面 block** = `[heading, 所属内容节点...]`：标题与它的图文、互动、Worked example、题目或 quiz 必须同块。题目 block 为 `[H3 Past-paper question N · 考点, igcseQuestion]`；quiz block 为 `[H3 Quiz, igcseQuiz]`。
  - 写库时：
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
- 题目在 `igclass_items`：`subject_id = 81`、`category = 'question'`。
  - 题码形如 `0580-m25-12-q1`（年份、月份/session、paper、题号）。
  - 组合题子题用 `基础题码@(标签)`，如 `0580-m25-12-q4@(a)`、`0580-m25-32-q20@(b)(i)`；标签是 `payload.options.questions[].label`。
  - 题目的考纲归属在 `payload.meta.syllabusCodes`（如 `["C1.4"]`），选题时优先用包含当前 subtopic code 的题。
  - 题型有 `fill`、`composite`、`venn`、`grid`、`transform`、`numberline`、`select`、`dial` 等；题干在 `igclass_items.content` 列（原 `title` 列已改名为 `content`），`summary` 是卷别信息（如 `0580/41 · November 2023 · 15 marks · Algebra`）；`composite` 的子题各自成行（`基础题码@(标签)`，题干在该行 `content`），父行 `payload.options.questions[]` 提供 `code`/`label` 与子题 `id`，父题上下文在父行 `payload.stem`。
- 只改写 `doc_sections` 的目标 section；**不要修改题库题目数据**。写前必须：
  - 备份原 `content` 到临时 JSON；
  - 校验每个 section 标题与数据库现有标题完全一致；
  - 校验所有题码的基础码存在；带 `@` 的题码必须能在 `payload.options.questions` 中找到对应 `label`；
  - 同一 section 内题码字符串不重复；
  - 在事务中更新：`update doc_sections set content = $1::jsonb, updated_at = now() where id = $2`。
- 不要重播种整门课程。写库后交 `igclass-chapter-student-audit` 审核（本 skill 只负责写作与入库，不做验收/审计）。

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
   - 新题型/逆向题 → 追加带分步讲解的 `Worked example · …` 课件页（`igclassSlide`）（不要只写一句 tip）；
   - 可操作/可视化规律 → 扩展或新增 `igclassWidget`（若只是小变式，先补文字/worked example，避免为一次性需求堆组件）；
   - 易错点/考试技巧 → 对应 worked example 的 mistake/tip 或 `igclassSummary kind="exam-tips"`；
   - 按需提供必背表 → `igclassSummary kind="must-know"`；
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
  - 仅旧章的每条 goal 需通过关键词匹配到明确的知识 H2（3 星面板按 H2 分组统计阅读/互动/题目），不要把多个互不相关的知识 H2 都塞进一条 goal，也不要用过于泛化的词（如单独 `numbers`、`sets`）导致分组串台；
  - 例：C1.1New 将相关 outcome 拆成 13 条 goals；C1.2 的 1 条综合 outcome 拆成 4 条 goals（set language & notation / union, intersection & complement / Venn diagrams / counting elements with two sets）。
- 新版按稳定 block ID 写入 `meta.lesson.pages[id].goals`，区分阅读和实验。`meta.quizGoalMap` 只映射全部随堂题和章末 Quiz 题码。
- **旧版 3 星判定分组**：goal 文本的关键词需能匹配对应知识 H2 标题（`buildLearningGoals` 按 token 重合分组）；避免用过于泛化的词导致一条 goal 同时命中多个 H2，进而把阅读/互动/题目计数放大。
- **题目归属显式映射 `meta.quizGoalMap`**：当多条 goal 共享同一知识 H2（例如 C1.1 的 natural numbers / integers / words 都落在 H2 1，HCF 与 LCM 都落在 H2 4）时，在 `doc_sections.meta.quizGoalMap` 写 `{ "<question-or-quiz-code>": [goalIndex, ...] }`（1-based）把每道题（正文 `igcseQuestion` 与 `igcseQuiz` 内题目都算）精确分配到目标。**被映射的题目只计入所列 goal，不再按 H2 自动共享**；仅旧章未映射的题目按所在 H2 归组。这样面板的 `Correct x/y` 才能区分共享 H2 的不同 goal（仅旧章阅读/互动按 H2 共享）。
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
| `place-value` | `WidgetPlaceValue` | 1–9 999 999 999 数字 → 分节、英文读法、各位值 |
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

### 2. 旧章节兼容 `igclassWorkedExample` — Worked example 排版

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

### 4. `igclassSummary` — 按需选用总结组件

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

### SVG 交付（强制，海报/信息图入库前必做）

教育海报以纯矢量 `.svg` 为最终成品（16:9，默认 `viewBox="0 0 1600 900"` 或更高清的 3840×2160；常见体积 30–150 KB，复杂总览可到 200 KB）。交付时须满足：

1. **矢量纯净**：仅允许 SVG 原生元素（`svg/g/rect/path/circle/ellipse/line/polyline/polygon/text/tspan/defs/clipPath/mask/marker/pattern/linearGradient/radialGradient/use`）与 MathJax 生成的公式路径；**禁止 `<image>`、`foreignObject`、位图描摹式像素堆叠、`data:` 位图、外链资源（http(s)://、@import）、脚本与事件处理器**。用 `grep -c '<image'`、`grep -c 'foreignObject'` 等命令应为 0。
2. **XML 与排版**：`xmllint --noout <file>.svg` 通过；文字按实测字宽排版，无重叠、裁切、缺字或溢出。
3. **公式与图形**：公式为 MathJax SVG 内嵌，不是普通字符拼写；逐式检查根号横线覆盖、分数线不碰字、上下标与指数位置正确；Venn 图、数轴、坐标图等图形与标签逐一目视核对。
4. **入库更新**：把 `doc_blocks` 中 `image` 节点 `attrs.src` 改为 `.svg`（旧 `.webp` 引用要全部替换），并 `update doc_sections set updated_at = now()` 刷新缓存；写库后复查 `doc_blocks.content::text` 不再出现对应 `.webp`。
5. **资源可达**：文件位于约定路径且能被页面按 `/igclass-assets/tutorial/<file>.svg` 引用；更完整的页面验收由 `igclass-chapter-student-audit` 负责。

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
- **禁止泄题（强制）**：worked example、正文示例、Key terms 示例、summary 示例、mindmap 以及 SVG、Play 字幕与旁白、可选视频画面/checkpoint 中出现的数字、列表、题目，必须与本节「知识 H2 + 末尾 quiz」引用的历年真题不同（换一组数或换一个列表，不能照搬真题题干/答案）。典型泄题：正文/例题直接用了 `7.25 million`、`39 不是质数`、`36 和 54 的 HCF`、`84 和 96 的 LCM`、`化简 63a^5c^2`、真题同款数字列表等。修改 worked example 的数字后，必须同步重录对应的解题微视频与 checkpoint，否则视频仍会泄题且与正文不一致。
- 每节题量建议：
  - 知识 H2 内的历年真题 **每个 H2 2～4 道**（按可用真题分布，优先覆盖不同考法；某一 H2 确实不足 2 道时至少 1 道，由 worked example / 互动补足练习量）。**不要沿用旧教程的题单**：必须重新查询题库中本节标签的全部叶子题，按内容分配到各知识 H2 与末尾 quiz；
  - 每个教学章节只有一个非空核心 Quiz，置于 Summary 后全章最后一个 block，结构为 [H3 Quiz, igcseQuiz]，attrs.title 固定为 Quiz。恰好 10 道题，按 questions 数组中 10 个有效、互异的叶子题码计。禁止拆组、重复、与随堂题重叠或直接截取前十题。
  - 可穿插自编练习题/互动模拟，不要求全部是历年真题；自编题明确标为 Practice；
  - **topic 导览页不放 `igcseQuestion` / `igcseQuiz`**。
- 选择真题时优先用 `venn` / `grid` / `numberline` / `transform` / `dial` / `hotspot` 等特殊互动题型；没有特殊题型时仍保留真实 past-paper 填空题，但**不要**在 `htmlBlock` 里再做一道传统选择题/填空题。
- 真题按目标抽选，检索所有候选并单列核心、扩展、明确跳过与待复核。复合题核对上下文。不得将未复核标签题直接判为真实漏题。
  - **相关性复核（必须）**：按标签筛出叶子题后，逐题看题干确认它属于本节教学内容。有些子题因为父题整体标了本节 code 被连带筛出，但实际考的是其它小节（例如 0478 的 `1.1` 题里混有 packet switching、compression、storage、sensor、embedded system、ASCII、sound sampling 等）——这些**不要硬塞进本节 quiz**，在交接记录中列出题码与跳过原因；同一考法重复出现的题（如不同考季的相同转换题）仍按标签保留，不要因重复自行删除。
  - **题单核对**：选题时统计「题库中带本节标签的叶子题总数 / 已纳入 / 跳过的非本节题（含原因）」，确保不是只沿用旧 section 的题单。在随堂独立练习与章末题合计范围内逐目标核对至少两道独立核心题，再按难度补足薄弱点。同考法重复题记录跳过理由。
  - 旧章按能力覆盖、难度和考法去重选 10 题，保留入选题相对顺序、note、题目上下文与 quizGoalMap。未入选题的来源与备注保留在审核记录中，更新 requiredCodes、目标映射和讲解，核查无重复、无随堂重叠。复用首块 ID，清理废弃引用、讲解配置和分组文案。
  - `igcseQuiz.questions[].note` 支持 inline Markdown + `$...$` LaTeX，必须写 `$63 = 3^2 \times 7$` 这类 LaTeX，不要写 Unicode 上标 `3²` 或 `√15`。
- 不要改题目 payload/解析；题目解析规范遵循题库既有约定（单字段 `explanation`，不出现 A/B/C/D 选项序号）。
- 题目渲染行为（代码契约，不是内容编辑）：任何人点击 Submit 后结果显示 **Correct answer** 和 **Explanation**；课程老师及以上角色（`admin` / `course_teacher` / `course_editor`）在章节里额外看到 **Show answer**，点击后会在不向服务器提交答题记录的情况下填充正确答案、显示判定与答案/解析（调用 `GET /api/igclass/scheme?code=...`）。

## Tiptap 节点速查

- 标题：`{ "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "1 · Types of number" }] }`
- 段落（含行内数学）：`content` 中混排 `{ "type": "text", "text": "..." }` 与 `{ "type": "mathInline", "attrs": { "latex": "..." } }`
- 加粗段落：text 加 `marks: [{ "type": "bold" }]`
- 数学块：`{ "type": "mathBlock", "attrs": { "latex": "..." } }`
- 真题：`{ "type": "igcseQuestion", "attrs": { "code": "0580-m25-12-q4@(a)", "note": null } }`
- 唯一章末 Quiz 写入前检查。题源不足时回查漏标和其他考季，仍缺则记录缺口，禁止凑数或放行。目标多于十个时以真实综合题及随堂无提示题补充证据，禁止虚挂目标。依赖前问的题必须保留条件，整组无法放入时换题。
  ```js
  // 仓库根目录。selected 是经审题的 {code,note} 数组。
  const {quizError} = require('./.agents/skills/igclass-course-production/scripts/quiz.cjs')
  const issue = quizError(selected.map(q=>q.code))
  if (issue) throw Error(issue)
  const quiz = {type:'igcseQuiz', attrs:{title:'Quiz',note:'Chapter practice.',timeLimit:0,questions:selected}}
  ```
- 教程 Vue 节点（优先）：
  ```json
  { "type": "igclassWidget", "attrs": { "kind": "factor-explorer", "widgetId": "w-0580-c11-factors", "title": "Factor and multiple explorer", "subtitle": "...", "initial": 28, "presets": [12, 28, 84, 96] } }
  { "type": "igclassWorkedExample", "attrs": { "title": "📝 Worked example · ...", "prompt": "...", "marks": "2 marks", "steps": ["..."], "answer": "...", "cards": [{ "type": "table", "title": "...", "headers": ["Step", "Calculation"], "rows": [["1", "$84 \\div 2 = 42$"]] }], "mistake": "...", "tip": "..." } }
  { "type": "igclassSyllabus", "attrs": { "title": "📜 C1.1 / E1.1 · Types of number", "subtitle": "...", "sections": [{ "heading": "Candidates should be able to — identify and use:", "tone": "ok", "items": ["natural numbers", "..."] }], "source": "..." } }
  { "type": "igclassSummary", "attrs": { "kind": "formula-recap", "title": "📌 Formula recap and common mistakes", "subtitle": "...", "headers": ["Skill", "Key fact"], "rows": [["HCF", "Shared prime factors, lowest powers. Example: $\\text{HCF}(84, 96) = 2^2 \\times 3 = 12$."]], "mistake": "..." } }
  ```
  8 个 `igclassWidget.kind`：`place-value`、`next-prime`、`factor-explorer`、`square-cube-roots`、`hcf-lcm`、`number-inspector`、`reciprocal`、`number-detective`；`igclassSummary.kind`：`formula-recap`、`exam-tips`、`must-know`。
- HTML 块（仅自定义/历史）：`{ "type": "htmlBlock", "attrs": { "html": "<div class=\"gx\">\n<style>...</style>\n...<div class=\"gx-lab\" id=\"w-0580-c11-...\" data-gx-widget=\"w-0580-c11-...\">...</div>\n</div>" } }`
- 思维导图：`{ "type": "vue", "attrs": { "type": "mindmap", "title": "...", "height": 480, "expandLevel": 2, "content": "# ...\n## ...\n- ..." } }`
- 表格（Key terms）：普通 Tiptap `table`（`tableRow` + `tableHeader`/`tableCell` + `paragraph`），表头固定 `Term` / `Meaning`；第一列所有 cell 的 `attrs` 设 `{ "colspan": 1, "rowspan": 1, "colwidth": [100] }`，其中文本节点加 `marks: [{ "type": "bold" }]`；第二列 `colwidth: null`。

