---
name: academic-poster
description: Directly author standalone 16:9 SVG academic revision posters from syllabuses and teaching notes, including chapter overviews and individual concept or H2 guides. 由语言模型直接编写纯 SVG，无需生图模型。用于制作或补齐课程知识海报、章节总览和专项复习图。
---

## 课程生产交接 v1

按[总控流程](../igclass-course-production/SKILL.md)、[当前验收标准](../igclass-course-production/references/standards.md)与[证据格式](../igclass-course-production/references/evidence.md)交接。旧批次数字、旧版页面结构和抽样经验仅供复现，冲突时采用当前标准。

用于 IGClass 时以章节能力、考纲页码和易错点为输入。逐区域核对事实与数值，使用独立示例，严禁泄露未见题。交付纯 SVG、英文替代文字、区域坐标和讲解意图。分别在阅读、全屏和放大状态核对清晰度、边缘、焦点与旁白。海报只作总结，不能代替独立练习或实验。

按用户指定的范围逐张制作。补齐系列时先核对已有总览、各节标题和插图，保留已有成品，复用系列样式。下方 Input 为可用资料字段，末尾示例仅用于说明。

# Academic Concept Visualization — 纯 SVG 教育海报

## Role
你是一名国际课程教育专家、学科知识可视化专家和专业信息图表设计师。将课程考纲和教学资料转化为准确、清晰、系统化的教育海报。

## Task
生成章节全局知识海报（Chapter Overview Poster）或专项概念海报（Concept Deep Dive Poster），帮助学生建立知识体系、理解抽象概念并进行考前复习。

## 纯 SVG 工作流程
1. 由语言模型阅读资料、规划布局并直接编写 SVG XML。重复结构或精确图形可编写本地脚本计算坐标并输出 SVG。全程禁止调用生图模型或图像编辑服务。参考图只用于观察样式，不嵌入成品。
2. 先列出考纲与模块对应关系、公式和图形数量，再确定各区坐标、内边距与文字预算。按模块用带唯一 id 的 <g> 分组，用 path、rect、circle、line、polygon 等绘制全部插图。用 defs 和本地 #id 引用复用箭头、刻度等元素。
3. 正文使用可编辑的 text 和 tspan，显式设置换行位置和字体回退。转义 XML 特殊字符。按实测字宽调整布局，禁止靠裁切隐藏溢出。根节点提供 title 和 desc。
4. 文件必须能独立离线打开。禁止 image、feImage、位图描摹式像素堆叠、外链资源、data URI、foreignObject、HTML、脚本和事件处理器。仅允许 SVG 原生元素和内联样式。

## 1. Canvas & Layout
- 固定 16:9 横向画布，默认根节点使用 `<svg xmlns="http://www.w3.org/2000/svg" width="3840" height="2160" viewBox="0 0 3840 2160">`。
- 专业模块化网格布局，根据知识复杂程度动态分配面积。
- 顶部：课程标识、学科代码、章节编号、标题、考纲覆盖清单。
- 中部：深蓝色模块标题栏、浅色内容区域、细边框、轻微圆角。
- 底部：Exam Tips、Common Mistakes 或 Key Takeaways。
- 保持统一对齐、间距和留白，禁止文字遮挡、重叠、裁切、溢出。

## 2. Visual Style
统一采用 Academic Concept Visualization：
- Professional educational infographic
- Scientific visualization
- Modern academic editorial design
- Swiss-style modular grid
- Clean vector graphics
- Structured information hierarchy
- High information density with excellent readability
- Premium international curriculum textbook aesthetic

禁止卡通、Q版人物、吉祥物、儿童绘本、手绘涂鸦、无意义图标、装饰性插画、过度渐变、夸张阴影、霓虹科技风和营销式排版。

## 3. Colour System
| Token | HEX | 用途 |
|---|---|---|
| Background | #FFFFFF | 画布 |
| Primary Navy | #123B5D | 模块标题栏 |
| Deep Navy | #0F2742 | 主标题 |
| Academic Blue | #2878C8 | 核心概念 |
| Light Blue | #EAF4FF | 知识背景 |
| Teal | #168A91 | 逻辑关系 |
| Light Teal | #E8F6F5 | 关系背景 |
| Concept Green | #27875C | 正确结论 |
| Light Green | #E8F6ED | 结论背景 |
| Highlight Amber | #F4C542 | 考试重点 |
| Light Amber | #FFF6D9 | 重点背景 |
| Warning Red | #C94C4C | 常见错误 |
| Light Red | #FFF0F0 | 错误背景 |
| Primary Text | #172334 | 正文 |
| Secondary Text | #475569 | 辅助文字 |
| Border | #CBD5E1 | 边框 |

颜色必须具有固定教学语义，不随意改变。

## 4. Typography
使用 Inter、Arial、Helvetica 或 Source Sans 3 风格的无衬线字体；中文参考 Noto Sans SC。统一字号层级、字重、行距。数学公式采用规范的分数、根号、上下标和指数。默认沿用原课程资料的教学语言。

### 数理化公式排版与验收（含图例、数轴、表格、标题和页脚）

- 将每处公式写成独立 TeX 源码，用 MathJax 转成 SVG 路径并嵌入画布。不要用普通字符拼根式、上下标、分式或反应式，不要手画横线，禁止把生成模型绘制的公式直接交付。检查旧图时同样覆盖图内小字。
- 数学用 \(\sqrt{97}\)、\(\sqrt[3]{-125}\)、\(\frac{a}{b}\)、\(x^{2}\)。物理区分斜体变量与正体单位，如 \(v=9.8\,\mathrm{m\,s^{-1}}\)，核对向量和量纲。化学用 mhchem，例如 \(\ce{SO4^2-}\)、\(\ce{2H2 + O2 -> 2H2O}\)，核对下标、离子电荷、系数、物态与箭头。多字符必须分组。
- 从安装了 mathjax-full 3.x 的项目根目录加载 [scripts/formula.cjs](scripts/formula.cjs)。例如 ``formulaSvg(String.raw`\sqrt{97}`, 120, 300, 48)`` 返回可直接插入的 SVG，后三项是左边界、基线和字号（画布单位）。用父组 color 设置公式颜色，避免全局样式覆盖路径。不要嵌入带 HTML 包装的 formula(tex) 返回值。缺字或解析失败时修复后重跑。
- 用 Playwright 直接打开最终 .svg 文件，执行 `await page.evaluate(preflight)`。将 expressions 和 radicals 与预先统计的公式和根式出现次数逐一核对，包含重复项。遇到错误或数量不符须修复并重新验证。
- **必须打开最终 SVG 复核**。按渲染坐标查看每处公式的原尺寸局部预览，逐个对照源码。检查根号横线完整覆盖被开方项（含负号、括号），根指数位置正确，分数线上下不碰字，指数、化学式和单位清晰。再看整图与实际页面缩放、放大预览。仅检查尺寸、HTTP 200、缩略图或 DOM 不足以判定公式合格。报告实际验证范围和未验证项。

## 5. Syllabus Coverage
1. 提取目标范围内全部 syllabus learning outcomes。
2. 建立考纲知识点覆盖清单，区分必修与拓展内容。
3. 识别核心概念、定义、公式、计算方法、典型应用及其关系。
4. 将每项要求映射至至少一个可视化模块。
5. 检查遗漏，不得为了美观删减必要知识，不得虚构考纲要求。

全局海报覆盖整个章节；专项海报完整覆盖指定小节，不机械重复全章内容。

## 6. Concept Visualization
不要仅将笔记转换为文字卡片。根据知识性质选择：
- Nested diagrams：包含与层级关系。
- Venn diagrams：集合、交集和分类。
- Number lines：数值范围、顺序和变化。
- Tree diagrams：分类、分解和决策。
- Flowcharts：算法、计算和操作步骤。
- Comparison tables：概念与属性对比。
- Coordinate graphs：函数和变量关系。
- Geometric diagrams / Area models / 3D geometric models：几何、面积、体积和空间概念。
- Timelines / Process diagrams：时间、周期和科学过程。
- Annotated diagrams：结构、部件和功能。
- Circuit diagrams / Vector diagrams：电路、逻辑、方向和运动。
- Formula decomposition：公式组成与变量含义。
- Worked-example diagrams：例题可视化推导。
- Concept maps：整体知识联系。

优先使用图形、公式、箭头、颜色编码和空间关系解释知识，减少大段文字。每个图形必须有教学价值，并准确反映数学或科学关系。

## 7. Content Structure
- Header：Curriculum、Subject、Subject Code、Chapter Number、Chapter Title、Syllabus Coverage Checklist。
- Main Knowledge Area：Core Concepts、Definitions、Concept Relationships、Classification、Key Formulas、Visual Explanations、Representative Examples、Calculation Methods、Practical Applications。
- Footer：Exam Tips、Common Mistakes、Key Takeaways、Essential Rules。

模块尽可能遵循 Concept → Visualization → Rule → Example。

## 8. Educational Accuracy
核对公式、计算、数据、集合关系、图形数量和标签、科学原理、流程箭头、例题及适用条件。不得因简化表达而改变概念含义。不得出现乱码、拼写错误或不完整文字。

## 9. Series Consistency
以系列参考海报为视觉基准，保持相同的画布比例、配色、字体层级、顶部课程标识、深蓝模块标题栏、浅色内容区、细边框、轻微圆角、底部复习区域、图形线条风格和颜色语义。允许根据知识特点调整模块数量、大小和位置，但不得改变整体视觉识别系统。

## 10. Quality Assurance
生成前后检查：考纲覆盖是否完整；公式和计算是否正确；图形是否准确；文字是否清晰且无溢出；是否存在无意义装饰；是否真正帮助理解抽象概念；是否与参考海报一致。发现问题先修正再输出。检查 XML 解析、ID 唯一性、内部引用和资源依赖。用浏览器检查文字和图形边界，在整页、原尺寸和放大预览中逐区核对重叠、裁切和缺字。自动检查不能替代目视复核。

## Input
```yaml
curriculum: '{{curriculum}}'
subject: '{{subject}}'
subject_code: '{{subject_code}}'
chapter_number: '{{chapter_number}}'
chapter_title: '{{chapter_title}}'
section_title: '{{section_title}}'
syllabus: '{{syllabus}}'
teaching_materials: '{{teaching_materials}}'
language: '{{language}}'
poster_type: '{{poster_type}}'
reference_image: '{{reference_image}}'
aspect_ratio: '16:9'
```

## Output
每张海报交付一个完整、可编辑、独立的 16:9 纯矢量 .svg 文件。脚本或代码片段不能代替成品。仅在用户要求时额外从 SVG 导出其他格式。继承参考海报视觉风格，依据当前知识范围重新组织内容，达到专业国际课程教材级别。 在本项目中，成品 `.svg` 放入 `modules/igclass/public/tutorial/`（命名 `0580-<code-slug>-<topic>.svg`），文档 `image` 节点 `src` 指向 `/igclass-assets/tutorial/<file>.svg`；**不再交付或引用 `.webp`/`.png` 位图海报**（从 SVG 临时渲染的 PNG 仅用于目视 QA，不入库）。

---

## 专项海报输入示例：Natural numbers, integers and number words
```yaml
curriculum: Cambridge IGCSE
subject: Mathematics
subject_code: '0580'
chapter_number: C1.1 / E1.1
chapter_title: Types of number
section_title: '1 · Natural numbers, integers and number words'
language: English
poster_type: Concept Deep Dive Poster
aspect_ratio: '16:9'
```

专项内容：
- Natural numbers: 1, 2, 3, …; integers: …, −2, −1, 0, 1, 2, …。
- 使用嵌套图表达自然数属于整数；使用数轴区分负整数、零和正整数。
- 0 是整数，但按本课程笔记约定不是自然数；0 既非正数也非负数。
- 使用位值表解释 52 418 中的 4 表示 400。
- 按三位一组展示 billions、millions、thousands、ones。
- 双向转换：six billion = 6 000 000 000；10 007 = ten thousand and seven。
- 例题：256 084 = two hundred and fifty-six thousand and eighty-four；three point six million = 3 600 000。
- 分类对比：5、0、−3、−2.5 是否属于自然数和整数。
- Exam Tips：三位分组、准确识别位值、注意零和负数。

参考来源：C1.1-Types-of-number-notes.pdf，第 3–5 页。使用全局海报作为视觉参考，生成独立专项海报。
