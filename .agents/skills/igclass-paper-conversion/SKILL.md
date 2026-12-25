---
name: igclass-paper-conversion
description: 将 Cambridge IGCSE 或 A Level 的 QP、MS 真题 PDF 转成 igclass 电子题，修复图表、交互、自动判分、教师 Show Answer 或逐题复核已有题库时使用。
---

# 真题转换与逐题验收

从项目根目录执行。先读对应科目的导入脚本和样本，检查 git 状态。保留已有人工校订，先跑差异清单，按 paper ID、number 和 label 定位，禁止按数据库流水号推算题号。

## 建立证据

1. 在 modules/igclass/papers 下配对同一课程、年份、场次、卷别的 QP 和 MS。区分只有 MS 的变体、撤题和漏题。对照封面总分、各小问分值、续页、附页和共用材料。
2. 用 PyMuPDF 渲染原页。乱码、上下标、分式、角度、μ、Ω、负号、表格行列和图中标签须看图确认。记录逐小问证据表，列出 ID、小问、QP 页、MS 页、原指令、控件、评分点、教师示例、网页截图和未决问题。没看过原图的行保持待复核。
3. 先看命令动词再选控件。逐个检查 draw、complete、shade、measure、show、explain。禁止把画线换成条数、夹角、性质填空。计量题核查屏幕缩放与标尺。需要过程分时记录依赖与可接受方法，证据不足保留人工复核。

## 录入和判分

- 题库在 modules/igclass/server/data/papers，入口 server/utils/paperImport.ts。完整复原题干、共享材料和分题依赖，单独练习时仍要看到所需图。figureFrom 只能引用同题已有 label。题干图、作答层、答案图分别核查，保留 SVG 的 viewBox 和宽高比。
- 列表保留空行，检查实际 li 和圆点。表格后留空行，数学竖线用 TeX 的 \vert。___ 按阅读顺序放到目标单元格或正文，避免放进 KaTeX。图上填空使用 slots。检查原题预印单位，不在教师示例里重复。
- 在原图画轴用 figureSpec.overlay 和 grid.lines，坐标为 SVG 横坐标和取负的纵坐标。检查方向、允许位置、跨度、穿过指定点、重复线、逆序和公差。展开图用 grid.net 校验折叠。开放作图必须提供一个完整可画的示例，接受等价结果。
- 共用判分在 types/content.ts 和 types/grading.ts。数值须检查完整输入、单位大小写、量纲和 MS 精度。验证端点、负号、等价单位、错单位、数量级和多余文本。正则须锚定，含义复杂时提供 answerSpec.example。示例和评分依据经 server/utils/hideAnswers.ts 隐藏，教师揭示后才合并。
- 无 MS、提取乱码、实验自测值、证明与自由作图先标待复核。不得把非空、模型响应或从正则反推的例子算作独立正确性证据。保留脚本修正以便再次导入。

## 验收

在仓库根执行以下命令。数学网页脚本仅覆盖已入库 0580，其他科目先检查类型适配。

```sh
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/regression.ts
IG_AUDIT_SCREENSHOTS=1 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0580_s26_11
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts
```

逐小问对照 /tmp 下截图、QP 与 MS。以 0580_s26_11 第 4、9 题核对圆点，第 11 题核对长方体和展开图，第 12 题核对表外 key，第 18 题核对表内输入和曲线。用 0580_s22_42 第 5(a) 题核对两条对称轴。

在真实页面另验学生首次加载无答案、答错与重试、老师 Show Answer 后回填与绘图、关闭后无残留、刷新和移动端。隔离组件测试无法证实登录、权限、数据库同步或原卷一致性。报告分列原卷复核、组件验证、线上验证、待人工题与缺失卷，附复现命令。

## 物理与逐页对照

0625 生成后先执行 `python3 modules/igclass/scripts/igcse0625/refine.py --audit reports/0625-review.csv`。核对差异后用 `--write` 更新。再次运行应无变更。用 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0625` 复跑。检查独立题数、重复 label、跨页串题、图中空格和撤题。0625_s25_52 原有总分 40 但缺第 3、4 大题，分值相同仍须逐题比对。

- 不把分数、序号、correct、owtte、给分条件或整段 MS 作为学生答案。分别处理单独的单位分、方法分和容差。转换 qC、Pg、OCR 错字等都要有本题的原图依据。
- 连线题在同一坐标系保留两个栏和全部干扰项，核对两端的可点击区域。参考 0625_w25_33 第 10(a) 题。表格按整行给分时，例见同卷第 9(a) 题。相对定位必须把无关图片移出作答层。
- 调用本技能的 scripts/compare.py 生成单文件对照页。先用带截图的命令生成指定试卷，再从项目根目录运行 `python3 .agents/skills/igclass-paper-conversion/scripts/compare.py 0580_s26_11 reports/0580_s26_11-pages.json`。页码从 1 开始。其他试卷自行填写从题号到原卷页、评分表页数组及复核意见的映射。含答案文件仅在本地用于复核。

## 从给定列表选择

优先还原学生要做的动作。遇到 “From this list, write down the number that is …”“choose from the following” 等，先核对原卷的列表和 MS。即使纸面只有横线，只要答案必须从有限的已给候选中选出，单选就用 select 或 choice。多个并列小问各放一个下拉框。要求选出若干项则用 multipleChoice，核对数量与是否允许重复。

- 保留全体候选、顺序、干扰项、负号、分数和单位。值相同但位置有意义时用位置索引。按 MS 收录所有可接受答案，学生端不能预选正确项。
- 列表只是计算材料、要写出列表外的新值、必须展示推导或作图时，保留相应输入或画布，不能靠缩小选项降低难度。
- 回归例为 0580_m25_32 第 4 题。五个下拉都包含 30 至 39，依次接受 39、35、37、32、38。检查每个控件的正例、错误候选、空值和 Show Answer。用卷号和小问定位，数据库编号仅作线索。

## 计算机 0478 和 9618

在 modules/igclass 下用 `../../node_modules/.bin/tsx scripts/cspapers/interactive.ts` 和 `python3 scripts/cspapers/structured.py` 预览变更。核对后分别追加 `--write`，再跑 `python3 scripts/cspapers/validate_cs.py`。从项目根目录执行 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0478`，再换为 9618。

- 真值表按原始行序保留全部输入，输出和需评分的中间列单独设框。按 MS 分组或分档给分。独立枚举输入核对输出。0478_s23_23 第 8(b) 题的 101 输出为 0。9618_w22_13 第 5(b) 题需在 P Q R 后另加 Y，禁止覆盖 R。
- 画电路时提供可编辑的门与连线，给图写表达式时保留 QP 电路。禁止化简时检查拓扑。反馈电路不可套无环求值器。流程图按图形、分支、循环和终止路径测试。教师端应能重建图，不能只显示文字。
- 伪代码只使用受限解释器。测试边界、重复、负数、哨兵、空输入和循环上限。学生载荷只给操作配置。示例、测试和评分配置随答案隐藏。功能测试不证明算法等价，过程分、开放方案与不支持的语言特性保留复核。

课程独立题也要验收。旧库会把一条横线写成六个下划线，不能按每三个字符切出一个框。每个连续下划线段只对应一个位置，控件总数由答案数量决定，学生端用隐藏答案后的 blanks。检查题库源文件、数据库、单题、组合题和教师预填。用 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts cs-slots` 检查当前题干与旧格式。igcse-0478-cs-q-299、290、289 分别只显示 1、2、3 个框。课程组合题使用独立 ID，按卷号、题号、小问和分值与真题卷核对，保留历史作答关联。

### 0478_s26_11 样卷回归

- 扫描所有 CS 卷前运行 `python3 modules/igclass/scripts/cspapers/review_controls.py`。查看 `reports/cs-control-review.csv`，按卷号、题号、小问回查 QP 与 MS。一个小问可能多次出现。命中是排查线索，零命中也不能替代逐页核对。跨页大题可在 compare.py 映射第一项填写页码数组，参考 `reports/0478_s26_11-pages.json`。
- 1(a)、1(c) 要核对四个选项的原文、顺序和正确下标。2(b) 没有图，不能把第 12 页 browser 框贴在处理器题下。图形抽取以试卷页码和小问范围为准，遇到同页多个框时保留端点之间的关系。
- 3(f) 的 binarySum 保留两个操作数，宽度为 n 时收集 n−1 个内部进位、一个溢出位及 n 个结果位。按本题 MS 将各组位置写入 rubric.groups。只给出正确结果且漏写进位应得 3/4。不要照抄分组到其他卷。
- 4(d)、8(b)(i) 使用 response.rows，固定题面为字符串，可编辑单元格为 null。5(c) 用 choices 将错误字母与改正语句成对提交。6(a) 的 select.unique 保留 12 个候选和五个位置。6(b) 的 sequence 配置端点、方向、端点操作和可增行标注。方向含义依次是左向右、右向左、左侧操作、右侧操作。文字和图意仍需评阅。示例仅放在隐藏的 example 中，表格按行用换行、按列用空格竖线空格分隔，保留固定格。
- MS 的 TV 表示太笼统，NE 表示不足。不能从备注抽取为正例。7(a) 用 acoustic sensor 作正例，用 sound sensor、noise sensor、microphone 作反例。多项列举用 rubric.concepts 按概念去重。给出例子的开放集合可能还有合法答案，保留人工复核渠道。
- 同步后逐项检查真题和课程入口的题干、类型、作答配置及教师示例。学生态真实输入、教师态回填、打乱顺序和局部错误均要验证。分开统计组件测试与实际 AI 评分。

### 0478_s26_21 样卷回归

- 对照第一个小问上方的共用说明。数据库题必须保留表名、字段、语义和示例值。9(c) 保留 SELECT、FROM、WHERE 固定前缀，在同行填余下内容，测试 1500 的等号边界。
- 2 的无序任选同时开启 unique 和 unordered。4 的代码原位填空用 codeTask.lines 保留缩进。7 的纠错只渲染一套行号，按行号和改法成对评分，测试打乱、错配和重复。
- 8(b) 用 workingColumn 标识从零开始的草稿列，草稿不占答案位。检查八个输出与原卷输入行的对应，按 MS 分档。10(a) 同时验证负数、并列最大值、不同位置和终止条件。功能测试无法覆盖所有过程分。
- 11 将函数定义和调用分开。12 教师示例应提供完整注释代码，按题设的闰年规则验证 28/29 天、0 和 1440 分钟及非法输入重试。局部试跑不能代替 AO2、AO3 分档。
