---
name: igcse-0580-math-tutorial-writing
description: 编写或重写 IGCSE 0580 Mathematics（doc 44）课程章节教程：考纲知识点二级标题 + HTML 图解/内联 JS 互动 + 多种讲解块与题型（不限于历年真题）+ KaTeX 公式 + Key terms 术语表 + 思维导图与综合练习。用于该课程各 topic / subtopic 章节的教程编写、互动升级与验收。
---

# IGCSE 0580 Mathematics 章节教程写法

把 IGCSE 0580 的每一节写成「考纲知识点 → 小知识点 H2 + HTML 图解/内联 JS 互动 + KaTeX 公式 + 精选真题 → 总结与综合练习」的交互式教程。课程正文使用 **英文**（与 IGCSE 试卷、现有章节一致）；本 skill 的说明使用中文。

适用范围：`doc 44`（`IGCSE 0580 · Mathematics`）所有 topic 与 subtopic。参考已写章节：`C1.2 · Sets`（section 2355）、`C7.1 · Transformations`（section 2418）；试验样例为 `01 · Number`（section 2353）及其 18 个子章节（2354～2371）。

## 数据位置与写入方式

- 章节内容在 PostgreSQL `doc_sections.content`（Tiptap JSON：`{ "type": "doc", "content": [...] }`），`doc_id = 44`。
- 目录结构是两层：
  - topic 页：`parent_id IS NULL`，如 `2353 01 · Number`；
  - subtopic 页：`parent_id = topic id`，如 `2354 C1.1 · Types of number` …… `2371 E1.18 · Surds`。
- 数据库连接：`postgres://postgres:postgres@localhost:5432/nuxt_igclass`。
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

每节 `content` 数组按以下顺序：

1. **导语段落**（1～2 句，点明本节考纲范围与核心问题）+ **学习提示 blockquote**（常见考法 / 易错点）。
   - 随后是 `data-gp="goal"` 的「🎯 本节目标与学习路径」`htmlBlock`：3 条可检验目标 + 学习路径（Try it → Read the visual → Worked example → Practice → Summary）。
2. **`📖 Key terms`（二级标题）+ Tiptap 术语表**（普通 `table` 节点）
   - 两列表头固定 `Term` / `Meaning`；
   - 收录 8～14 条本节核心术语，用一句可背诵的英文结论式解释；
   - 表格放在第一个知识点 H2 之前。
3. **3～6 个知识点 H2**（命名如 `1 · Types of number`、`2 · Prime factors, HCF and LCM`，一个 H2 一个核心概念）
   - 每个 H2 下**至少一个 `htmlBlock`**（`gx-` 样式图解 / 规则卡 / 对比表 / 步骤流程 / worked example / 预测或互动）；
   - **不限于 htmlBlock**：按知识点需要可组合其它块类型，例如 `mathBlock` 公式块、worked-example 段落（`paragraph`）、步骤/要点列表（`bulletList`/`orderedList`）、小结或对比表格（`table`）、exam-tip 引用（`blockquote`）、`details` 自测/例题解析；排版服务于讲解，不必每个 H2 都长成同一种模板；
   - 关键公式用真实 **`mathBlock`** 节点（KaTeX），行内数学用 **`mathInline`** 节点（段落、列表内均可）；
   - **题目来源与形式可以多样，不要只堆历年真题**：
     - 历年真题：`igcseQuestion` 节点（精选题 1～2 个即可，优先用有互动作答的题型/子题）；题目前后用文字说明考点或步骤；
     - 自编例题 / 变式练习 / 概念检查：可作为讲解块中的 worked example、`data-gp="practice"` 的练习块（含 `<details>` 答案与解析）、或 `.gx-lab` 内的非传统互动（点击图形区域、配对、排序、令牌点选、数轴、计算实验等）；自编题要明确标为 Practice/Practice question，不能伪装成 past-paper 题；
     - 可以某个 H2 只用自编互动/例题而不放 `igcseQuestion`，也可以某个 H2 只有真题；整体一节建议至少 2～4 道真题 + 若干自编练习/互动，按考纲需要灵活组合；
   - 每个知识点尽量有「Common mistake（现象 → 原因 → 正确写法）」和「Exam tip」。
4. **最后一节固定为 `📝 Summary and exam practice`**，内部顺序固定：
   - `vue` 思维导图节点（`attrs: { type: "mindmap", title: "... · Knowledge map", height: 480, expandLevel: 2, content: markdown }`）；
   - `data-gp="explore"` 的「🧪 Interactive explore」`htmlBlock`：小型自测/实验/checklist（含 `.gx-lab` 或 `.gx-predict` + `<details>`、`.gx-check-list`）；
   - 知识点总结 `htmlBlock`（formula recap / common mistakes / self-test `<details>`）；
   - 加粗段落 `✍️ Exam-style practice` + 综合练习：3～5 道真题为主，可按需要补充自编综合题/变式题（`data-gp="practice"` 或非传统互动），不要为凑题量重复堆砌同质题。

### B. Topic 导览页（如 `2353 01 · Number`）

topic 页不是空目录列表，也**不是把第一个 subtopic 再讲一遍**；它是整个主题的导览中心（hub），不重复具体知识点、公式推导或解题套路（例如 `2353 01 · Number` 不应再讲 C1.1 的质数、HCF 等知识点）：

1. 导语 + blockquote（本页是 overview/hub，具体方法放在各 subtopic 课里）。
2. `data-gp="goal"` 目标块（只写主题层面的目标：看懂地图、了解考试形式、选择学习路线）。
3. `📖 Key terms` + 两列术语表：收**导览/考试术语**（Core、Extended、Paper 1–4、command word、method mark、accuracy mark、degree of accuracy、calculator paper 等），不要重复 paraphrase 第一个 subtopic 的学科术语。
4. 3～4 个导览 H2：
   - `1 · Topic map`：表格/卡片列出全部 subtopic 的代码、标题、Core/Extended 与覆盖范围（一句话），不展开讲解；
   - `2 · How … is examined`：Paper 1/2/3/4 差异、常用 command words、计算器与取整要求；可放一个交互式 command words explorer（点击查看要求，不是题目）；
   - `3 · Choose your study route`：按学生情况（新学/薄弱环节/Extended/考前）给出推荐学习顺序，可放点击式 route chooser；
   - `4 · How to use each subtopic lesson`：学习方法与 lesson 结构说明（key terms → explanation → labs → past-paper practice → summary）。
5. 最后一个 H2 `📝 Summary and exam practice`：思维导图（主题地图）+ `data-gp="explore"`（学习计划/自查清单等非传统互动）+ 总结 HTML；**topic 页不放 `igcseQuestion` 真题**，把真题留给各 subtopic；不强制 `mathBlock`。

## 数学内容与公式规范

- 课程正文为英文；使用 IGCSE 术语：HCF、LCM、prime factor、standard form、significant figure、lower/upper bound、reciprocal、recurring decimal、surd、rationalise the denominator 等。
- **`mathInline` / `mathBlock` 节点**（KaTeX 渲染）：
  ```json
  { "type": "mathInline", "attrs": { "latex": "\\frac{3}{4}" } }
  { "type": "mathBlock", "attrs": { "latex": "\\text{HCF}(a,b)\\times\\text{LCM}(a,b)=ab" } }
  ```
  段落中可混排 `text` 与 `mathInline`；在生成脚本里建议写 `$...$` 解析器，自动拆成 `text` + `mathInline`。
- **`htmlBlock` 位于 iframe `srcdoc` 沙箱，不能加载 KaTeX / CDN**：HTML 块里不要写 LaTeX 或依赖外部库。用 HTML/CSS/Unicode 表达数学：
  - 分数：`.gx-frac`（上下两行 + 横线）；指数：`x<sup>2</sup>`、`10<sup>-3</sup>`；根号：`√`；符号：`× ÷ − ± ≤ ≥ ≠ ≈ π ° ² ³ ¼ ½`；
  - 数轴、坐标图、Venn 图、条形图等用内联 SVG（`viewBox` + `width=100%`）。
  - 如果复用 GESP 的 `quizWidget` / `calcLab` / `stepWidget`，生成后要把其中中文 UI 标签替换成英文（Predict first / Check the answer / Correct! / Next / Reset / Calculate 等），否则英文课程里会混入中文按钮与自评文字。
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

## HTML 讲解块与互动组件规范

沿用 GESP 教程的 `gx-` 样式与 P0/P1/P2 互动模型。**所有 `htmlBlock` 自包含**：最外层 `<div class="gx">`，内部第一个元素是 `<style>`（复制基础 `.gx` CSS），类名统一 `gx-` 前缀。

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
.gx-frac{display:inline-flex;flex-direction:column;vertical-align:middle;text-align:center;line-height:1.15;margin:0 .15em;font-size:.95em}
.gx-frac > span:first-child{border-bottom:1.5px solid currentColor;padding:0 .2em}
.gx-frac > span:last-child{padding:0 .2em}
```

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
| 概念分类、真假判断、术语匹配 | `quizWidget` 点击选项，立即 ✓/✗ + why |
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
5. 静态公式用 `mathInline` / `mathBlock`；**不要**把 LaTeX 放进 htmlBlock（iframe 内没有 KaTeX）。

## 题目嵌入规范

- 题目节点：
  ```json
  { "type": "igcseQuestion", "attrs": { "code": "0580-m25-32-q4@(c)", "note": "Pick the largest prime number from the list." } }
  ```
  `note` 可选，用一句英文说明学生要做什么（尤其是 `@(b)(i)` 这种脱离主干的子题）。
- 每个题码必须先用 SQL 验证：
  - 基础码 `code.split('@')[0]` 存在于 `igclass_items`（subject 81, category question）；
  - 若含 `@`，从基础题的 `payload.options.questions` 中确认对应 `label` 存在；
  - 用 `payload.meta.syllabusCodes` 与题型确认它与当前知识点相关；
  - 同一 section 内码字符串不重复。
- 每节题量建议：历年真题总量 3～10 个左右（summary 3～5 个，其余分布在需要的知识点），另外可按需穿插自编练习题/互动实验；不要求每个 H2 都有 `igcseQuestion`，也不要把所有题都换成历年真题。**topic 导览页不放 `igcseQuestion`**。
- 选择真题时优先用 `venn` / `grid` / `numberline` / `transform` / `dial` / `hotspot` 等特殊互动题型；没有特殊题型时仍保留真实 past-paper 填空题，但**不要**在 `htmlBlock` 里用 `quizWidget` 再做一道传统选择题/填空题。
- 不要改题目 payload/解析；题目解析规范遵循题库既有约定（单字段 `explanation`，不出现 A/B/C/D 选项序号）。
- 题目渲染行为（代码契约，不是内容编辑）：任何人点击 Submit 后结果显示 **Correct answer** 和 **Explanation**；课程老师及以上角色（`admin` / `course_teacher` / `course_editor`）在章节里额外看到 **Show answer**，点击后会在不向服务器提交答题记录的情况下填充正确答案、显示判定与答案/解析（调用 `GET /api/igclass/scheme?code=...`）。

## 自动化生成与校验流程

推荐在 `/tmp/<task>/` 下写 Node 脚本，复用：

1. Tiptap 基础节点 builder：`heading`、`paragraph`（支持 `$...$` 转 `mathInline`）、`bulletList`、`blockquote`、`mathBlock`、`igcseQuestion`、`table`（Key terms 两列）、`vue`（mindmap）、`htmlBlock`。
2. HTML 工具：`gx` 基础 CSS、`PRED(q, answer)`、`TIP/NOTE/WARN/OK/CHANGE`、`TBL`、`CARDS`、`FLOW`、`CHECK`、`EXPLORE`、`stepWidget`、`calcLab`、`injectP2`（可从 `/tmp/gesp_l38/common.mjs` 与 `ui.mjs` 复制/复用）。**非传统互动实验**用 `labs.mjs` 的五类：`vennClickLab`（点击 Venn 区域）、`gridShadeLab`（点格子着色）、`matchLab`（左右配对点击）、`orderLab`（按序点击令牌）、`pickLab`（点选符合条件的一组令牌），以及 `numberLineLab`（数轴点击取区间）；`htmlBlock` 内不使用 `quizWidget` 传统选择题。
3. `assembleLesson({...})` 固定顺序组装：导语 → blockquote → goal → `📖 Key terms` + table → 知识 H2（htmlBlock + mathBlock + questions）→ `📝 Summary and exam practice`（mindmap + explore htmlBlock + summary htmlBlock + questions）。扫描所有 htmlBlock 并调用 `injectP2`。
4. 写库前运行结构校验：
   - 数据库标题与目标 section 一致；
   - 第一个 H2 为 `📖 Key terms`，最后一个 H2 为 `📝 Summary and exam practice`；
   - 知识 H2 数量 3～6（topic 导览页 3～4）；
   - subtopic：每个知识 H2 至少 1 个 htmlBlock，并有至少 1 个学习活动（真题、自编练习块、互动实验或自测之一即可）；topic 导览页：每个 H2 至少 1 个 htmlBlock，**不要求题目**；
   - 至少 1 个 `.gx-lab` / `data-gx-widget`，且 htmlBlock 内无传统选择题/填空题 markup；
   - 至少 1 个 `.gx-predict` + 紧跟的 `<details>`（P2）；
   - 至少 1 个 `data-gp="explore"` 块；
   - subtopic 至少 1 个 `mathBlock` 或 `mathInline`；topic 导览页可无数学块；
   - 所有题码基础码存在、子题标签存在、同节不重复；
   - 无占位文字（TODO、still being written、待补充等）；
   - 无 `analysis`/`analysisEn` 等旧题目字段（不改题库，仅检查引用题目）。
5. 备份目标 section 原 content 到临时 JSON；事务写库。
6. 浏览器验收（Playwright，`http://localhost:3010/doc/44/<sectionId>`）：
   - HTTP 200；页面无 `pageerror` / console error / iframe 错误；
   - 第一个 H2 含 `Key terms`，最后一个 H2 含 `Summary and exam practice`；
   - `.katex` 数量 > 0（mathInline/mathBlock 正常渲染；topic 导览页允许为 0）；
   - `.igclass-question` 题目卡片数量与预期一致且无“加载失败”（topic 导览页可为 0）；
   - 抽查一道题点击 Submit 后结果区同时出现 **Correct answer** 与 **Explanation**；管理员/课程教师登录后可见 **Show answer** 按钮，点击后答案框被填入正确值、显示判定与解析，且不产生 `/api/igclass/answer` 请求；
   - `.mindmap-card` 存在；
   - 遍历所有 iframe：统计 `[data-gx-widget]`、`.gx-predict`、`details`、`.gx-check-list`；点击 widget 的主按钮/答对选项/计算按钮，断言 DOM 变化与输出无 `NaN`/`undefined`/`输入有误`；
   - 点击 `.gx-p2-btn` 后 details 展开；点“我猜对了/猜错了”后 `.gx-p2-score` 更新；勾选 `.gx-check-list` 后 `.gx-check-progress` 数字变化；
   - 页面文本无 `<div class="gx"`、`<style>` 原始标签泄漏。
7. 写后校验数据库：`doc_sections.content` 中 45 类结构计数、题码校验、无占位词。

## Tiptap 节点速查

- 标题：`{ "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "1 · Types of number" }] }`
- 段落（含行内数学）：`content` 中混排 `{ "type": "text", "text": "..." }` 与 `{ "type": "mathInline", "attrs": { "latex": "..." } }`
- 加粗段落：text 加 `marks: [{ "type": "bold" }]`
- 数学块：`{ "type": "mathBlock", "attrs": { "latex": "..." } }`
- 真题：`{ "type": "igcseQuestion", "attrs": { "code": "0580-m25-12-q4@(a)", "note": null } }`
- HTML 块：`{ "type": "htmlBlock", "attrs": { "html": "<div class=\"gx\">\n<style>...</style>\n...</div>" } }`
- 思维导图：`{ "type": "vue", "attrs": { "type": "mindmap", "title": "...", "height": 480, "expandLevel": 2, "content": "# ...\n## ...\n- ..." } }`
- 表格（Key terms）：普通 Tiptap `table`（`tableRow` + `tableHeader`/`tableCell` + `paragraph`），表头固定 `Term` / `Meaning`。

## 验证清单（写库后必须逐项检查）

- [ ] 目标 section 标题与数据库完全一致
- [ ] 导语 + blockquote 学习提示
- [ ] `data-gp="goal"` 目标块（3 条可检验目标 + 学习路径）
- [ ] 第一个 H2 `📖 Key terms` + 两列表格 `Term` / `Meaning`（8～14 条）
- [ ] subtopic：3～6 个知识点 H2，每个至少 1 个 htmlBlock 与 1 个学习活动（真题/自编练习/互动/自测可混合）；不强制每个 H2 都是 `igcseQuestion`；topic 导览页：3～4 个导览 H2，不重复 subtopic 知识点、不放真题
- [ ] subtopic 至少 1 个 `mathBlock` / `mathInline`，KaTeX 渲染正常；topic 导览页可为 0
- [ ] `htmlBlock` 中没有传统选择题/填空题；每题至少 1 个非传统互动（点击 Venn / 方格 / 配对 / 排序 / 令牌点选 / 数轴 / 计算器 / 步进器），点击/输入有反馈且无 JS 错误
- [ ] `.gx-predict` + 紧随 `<details>`，P2 自动增强生效
- [ ] 最后 H2 `📝 Summary and exam practice`：mindmap + explore + summary HTML + 综合题
- [ ] 题码存在、子题 label 存在、同节不重复；题目卡片正常加载
- [ ] 无 `still being written` / TODO / 占位文字；无原始 HTML 泄漏
- [ ] 页面无控制台错误；iframe 自适应高度
- [ ] 写前已备份原 section；`01 · Number` 试验覆盖 2353 及 2354～2371 共 19 节
