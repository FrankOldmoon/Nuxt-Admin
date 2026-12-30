# Web 端逐卷验收与审计（全学科适用）

适用：真题转换完成后，对照原始 QP/MS 验证**真实页面渲染、学生作答与回填、教师 Show Answer、自动判分（规则 + AI）**。组件级审计通过、`validate_cs.py` 0 problems 都不能替代本流程。

## 0. 环境与账号（先做，避免白跑）

- 先确认服务真的在监听：`curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/`。长时间批量跑页面后 Nuxt dev 进程可能还活着但端口已断（`ps` 有进程、`lsof -iTCP:3000 -sTCP:LISTEN` 无监听），后续请求全是 `ERR_CONNECTION_REFUSED`。在后台另起一个端口隔离：`node_modules/.bin/nuxt dev --port 3001 --host 127.0.0.1`，所有 QA 脚本传 `QA_BASE=http://127.0.0.1:3001`。不要依赖 3000 上用户自己的终端进程。
- 本项目没有固定测试账号：本地库 `configs` 允许注册且关闭验证码（`site.allowRegistration=true`、`security.captchaEnabled=false`），可用 `POST /api/auth/register` 注册两个 QA 账号：
  - 教师/管理员：用 `node` + `pg` 直连把 `users.role_id` 设为 1；登录后导出 Netscape cookie 到 `/tmp/qa<SUBJECT>.cookie`。
  - 学生：`role_id` 默认普通用户；cookie 到 `/tmp/qa<SUBJECT>-student.cookie`。
  - 系统无 `psql` 时用 `node` + `pg` 查询；`app_config` 不存在，表名是 `configs`。
- 学生接口测试不要污染进度：`POST /api/igclass/answer` 加 `practice: true` 不写 progress/attempts。
- 限流：`/api/igclass/grade` 约 300/min，AI 判分 30/min。批量脚本用 `QA_DELAY=240`（毫秒）控速，遇 429 退避 2.5s 重试。
- 学科前缀全部参数化：`QA_SUBJECT=0478`。IGCSE CS 是 0478（64 份）；同一仓库还有 AS/A Level CS 9618（118 份），二者要分别验收，不能把 0478 的结论套到 9618 或其他学科（0580、0625、0620、0610 等）。
- 脚本：
  - `scripts/web_render_audit.mjs`：学生 cookie  crawled 全部卷页面，DOM/文本/图/溢出/控制台错误。
  - `scripts/reveal_audit.mjs`：教师 cookie 逐题点击 Show Answer，校验 `/api/igclass/scheme` 与揭晓文本；再用学生 cookie 抽样检查无 Show Answer。
  - `scripts/grade_api_audit.ts`：真实 `POST /api/igclass/grade` 对确定性小问跑正例 prefill + 反例。
  - 三者都从项目根目录运行；cookie、BASE、SUBJECT 见脚本头部注释。

## 1. 题库文件 ↔ 原始 QP/MS 文本

- 对照 `modules/igclass/scripts/cspapers/work/<paper_id>/qp.json`、`ms.json`、`png/pNN.png`（原页渲染图）与题库 JSON `modules/igclass/server/data/papers/`。PDF 文本乱码时（0478 的 `AllAndNone-Identity-H` 子集字体需按 `parse_mcq.py` 的 `unicode - 29` 偏移）优先看 `work/*` 已解码文本和 PNG 原图。
- 不要盲信 `work/qp.json` 的 `=== Qn ===` 题号标记：OCR/布局会把表格行、选项行误判成题号（如 `m26_12`、`m26_22`、`s26_11`），必须按页码、坐标、原图核对。
- 整卷比分：JSON 各题分值之和应等于封面及分题框之和，并核对 MS 封面 `Maximum Mark`。注意两类假阳性：
  - QP 框线分值正则（`qp-bracket-sum`）在新版版式会漏提取，和 JSON 对不上不一定是数据错误；先核对原卷。
  - `0478_s23_21/22/23` MS 封面是 50，但 QP 封面和 JSON 都是 75（`s23_22` 文本分框之和甚至 110）——原卷/MS 本身配套矛盾或 OCR 问题，列入人工复核，不要自动改分值。
- 文本覆盖低：多数是 OCR 换行/描述改写；须对照原图再定性。已排除的假警报：`0478_w24_22 Q2` 第 4 个选项 `WHILE X <> -1 DO` 在原卷存在（提取坐标拆行导致误报）；`0478_s25_21 Q5` JSON 题干与原卷一致（只有题尾多余 `___`）。
- 题面/旧转换残留分两种，不能混为一谈：
  - **题尾孤立 `___`**：0478 原 JSON 有 1280 处行尾独立 `___`（`\n\s*_{3,}\s*$`）。其中 224 处是 `fill`/`select`/`construction` 的真实输入位（`answerSpec.blanks/select/construction` 存在），必须保留；其余 1056 处在 AI/简答、matching、multipleChoice 等题型里会被 Markdown 渲染成 `<hr>`（内层 `innerText` 不含 `___`，只看文本会漏报，须查页面上 `section hr`）。已批量从 0478 的 62 份 JSON 删除，验证 `m22_12 Q2` 的 5 个 `<hr>` 归零。
  - **正文内嵌 `______`**：0478 现存 81 个非填空小问（48 份卷；73 个 `answerSpec.kind=["ai"]`，8 个 `matching`/`multipleChoice` 的题干表格或代码块）在题干里保留行内衬线空（如 `m23_12 Q3(a)` 的 `8 bytes = ______ nibbles`、`m23_22 Q9(e)` 的 `SELECT ______ FROM ______`、`s22_12 Q1(a)` 的 matching 表格）。这是原卷答题空位在文本题里的等价物（作答控件是一个 textarea），**属于合法提示占位，不是 `<hr>` 残留，不要批量删除或硬转 `fill`**（没有逐空答案与分值会破坏 AI rubric 判分）。`web_render_audit.mjs` 已改为只把“独立成行 `___`”和 `section hr > 0` 记为缺陷，`counts.inlineBlanks` 仅作统计。

## 2. 接口与答案泄露

- 用匿名/学生 cookie 请求 `GET /api/igclass/papers/:id`，比对 `items` 数、子题 `label`、`type`、`point`、`marks` 与题库 JSON；递归扫描返回字段是否包含 `answer`、`officialAnswer`、`explanation`、`example`、`aiRubric`、`rubric`、`answerFigure`、`expected` 等（服务端 `hideIgclassItem`/`hideIgclassScheme` 应已剥离）。
- 0478 结果：64 份卷接口元数据一致、无答案字段泄露。但**接口不泄露 ≠ 页面不泄露**：还要用学生 cookie 在真实 DOM 检查没有 Show Answer 按钮、没有教师示例/解析文本。

## 3. 真实页面渲染（学生态）

用 `web_render_audit.mjs` 抓 `/paper/<id>?mode=test`，逐卷记录：HTTP 状态、section 数、Submit 按钮数是否等于 parts、badge 题数/小问数/总分、输入控件数、img/svg 数、`katex-error`、控制台错误、页面横向溢出。脚本内置原始标记检查：`[FIG:`、`Diagram description`、`not reproduced`、`undefined`、`NaN`、`**` 未渲染、`| --- |` 表格分隔线、原始 HTML 实体、未渲染 LaTeX；并统计 `section hr`（`stray-hr`）与 `counts.inlineBlanks`。

0478 实测（64 卷）：全部 200；无 console/pageerror；**渲染缺陷清单**：

- **`0478_m25_12 Q1(a)`：`select` 题内嵌 Markdown 表格原样显示 `| A | B | ... |` 和 `| --- | ... |`**。根因：`modules/igclass/components/IgclassSelect.vue` 的 `parts = computed(() => inlineAnswerParts(stem.value, blankCount.value, renderIgclassMarkdownInline))` 只有行内渲染；同目录 `IgclassFill.vue` 有 `hasBlockMarkup` 分支（约 282 行，检测 `^\s*(\|.*\|\s*$|[-*+]\s+|\d+\.\s+)`）走 `IgclassRichText` 块级渲染。修复方向：给 Select 增加同样的块级分支，或在转换时把候选表移到 non-stem/图片区。
- **字面 `___`**：旧扫描命中的 67 处 / 46 份卷已定位为题尾孤立 `___`（渲染成 `<hr>`），已清理；现存行内 `______`（81 个小问）是合法占位。审计脚本需区分 `section hr`、独立成行 `___` 与行内 `______`，否则会重复误报。
- **横向溢出**：`m25_22`、`s22_22`、`s22_23`、`s25_21`、`w24_21` 共 5 卷命中 `scrollWidth > clientWidth`。深查都是 `pre.cb-code`（CSS 已有 `overflow:auto`）内部横滚，页面 body 不溢出，属可接受；以后遇到需确认是容器内部滚动还是页面截断。
- 真值表/表格 `fill` 是否真的渲染成边框表格、列是否对齐，需截图核对；`counts.inlineBlanks` 是行内占位（正常），缺陷只看 `stray-hr`（DOM `section hr > 0`）。独立成行的 `______` 会被 Markdown 解析成 `<hr>`：意义不明的作尾标记删除；作为答题空位保留的要转义成 `\_\_\_`。0478 实测 3 处：`s24_23 Q8(c)` SQL 空行、`w23_12 Q2(b)` 单行空位、`w23_21 Q5(b)` 的 `1./2.` 空位（并补回缺失的 `3.`），转义后 `section hr` 归零。
- 组件级 `grading-audit/run.ts` 与 `validate_cs.py` 通过不代表页面正常；页面脚本与它们互补。

## 4. 图形与控件还原

### 4.1 图形只写成文字描述（已修，方法可复用）

旧 0478 扫描有 12 处题干写着 `Figure: ... (refer to the question paper PDF ...)` 或 `Flowchart description ...` 而没有 `figure`/`figureSpec`/`stemFigure`，逐条核对后**只有 4 处是真缺图**，另外 8 处是 LLM 把答题区/答案说明写进了题干，不能一律补图：

- **真缺图 → 从 PDF 裁 SVG 补图（4 处，已落地）**
  - `0478_m25_22 Q7`（计算器流程图）：`work/qp.json` fig `f6_1` p6，挂 `question.stemFigure`（全题多小问共用）。
  - `0478_s25_21 Q10`（成绩流程图）：p10 `f10_1..f10_10` 取矩形并集 `[94.7,83.2,478.4,689.3]`，挂 `question.stemFigure`。
  - `0478_s24_23 Q1`（flowchart symbol 单选）：p2 内联小符号 `[197.5,78.5,293.5,112.5]`，挂 `part.figure`。该符号**不在** `figs[]` 里，要用 `page.get_drawings()` 找文字 `This flowchart symbol` 右侧的线框 bbox。
  - `0478_s26_11 Q6(b)`（SSL 传输图）：p12 `f12_1` + `f12_2` 并集 `[115.3,186.3,524.9,267.6]`，挂 `part.figure`；v1 曾误判成“只有 response 表格无法作答”，实际两个方框可在同一 SVG 内还原。
  - 裁图方法（复用 `gen_paper.py` 同款）：`fitz` 打开原 PDF，`page.get_svg_image(text_as_path=True)` 存页面 SVG 到临时文件，`svgcrop.extract(tmp_svg, tuple(rect), prefix='<pid>_qN_')` 得到内联 SVG（本批 1.6KB～84KB，均远小于 gen_paper 的 300KB 阈值）；把返回值直接写入 JSON 的 `figure` / `stemFigure`，同时删掉题面里那条 `Figure: ...` 描述段。写入前用 Chromium 给内联 SVG 截图目视核对；写入后重启 dev 服务让 seed 重新入库，再打开真实页面确认 `section svg` 出现。
  - 不要用页面文本里的 `Figure:` 一句话直接判断缺图：先看 `answerSpec` 是否已有绘图控件（`computing` 电路画布）、再看 `work/qp.json` 的 `figs[]` 与页面图。
- **假缺图：`Figure:`/`symbol description` 只是 LLM 文案（8 处，已删文案而非补图）**
  - 画逻辑电路但有 `computing` 电路控件：`m24_22 Q7(a)`、`m25_22 Q9(a)`、`w23_22 Q9(a)`、`w23_23 Q6(d)`、`w24_22 Q9(a)`——删掉 `Figure: ... (refer to ...)` 段即可，学生已可在电路控件作答。
  - “Draw the logic gate symbol + truth table”AI 题：`s25_22 Q8(a)`（XOR）、`s25_23 Q7(a)`（NOR）、`w25_21 Q4(d)`（NAND）——题干里的 `... symbol description (refer to ...): an OR gate shape with ...` 其实是**答案描述**（泄题）且无原图可补，删除整段。当前这几题仍无手绘控件，只能文本作答/人工复核，属于已知限制。
- **已有图但残留 `Figure:` 描述（另外 9 份卷，已清理）**：`m24_22 Q8`、`s22_21 Q4(a)`、`s22_23 Q5`、`s24_22 Q2`（仅删括号内 `(refer to ... symbols)`，保留符号编号列表）、`s24_23 Q2(b)`、`w22_13 Q2(a)`、`w22_22 Q6`、`w23_21 Q8(b)`、`w24_23 Q3`。判断方式：`p.figure`/`p.figureSpec`/`q.stemFigure` 已存在、题干仍带 `(refer to the question paper PDF)` 的段落直接删除；删前确认该段不是题干正文（如 `The five standard symbols ... are:` 只删括号）。
- **假警报**：`0478_s24_22 Q2`、`s24_23 Q2(b)`、`w24_23 Q3` 实际有 SVG `figure`；`s23_22/s23_23` 的 `figs-few` 是粗略区域计数。缺图/图形题必须打开原 PDF 页面或 `work/<id>/png/pNN.png` 按坐标核对，跨页大题不要借用邻题图。
- **开放作图无控件**：`0478_m26_12 Q4` 要求“画并标注 data packet 图”，当前为 `short-answer` + `kind:['ai']` 文本作答，无作图控件；保留为人工复核项，不要当成已还原。

## 5. 作答、回填与教师 Show Answer

- 教师端组合题 `IgclassComposite.vue` 每个小问有 Show Answer：`revealSub(i)` 调 `GET /api/igclass/scheme?code=<subCode>`，`applyRevealedSub` 合并 scheme 并用 `buildIgclassPrefillAnswer(type, payload)` 回填答案；`revealAllAnswers()` 用于整题按钮。页面还应可用 Reset 清空。
- **必须等 hydration + scheme 响应再断言**：初版脚本 `goto(networkidle)` 后只等 250ms 就连点所有 Show Answer，出现 6 份卷“no revealed answer text”假警报（`m24_12 Q8`、`m25_12 Q5–Q7`、`m26_12 Q7/Q9`、`s22_13 Q2–Q8` 等），加 `waitForTimeout(1200)` 并在每次点击后 `Promise.all([waitForResponse(/scheme, 200), click()])` 后全部通过。
- 0478 最终结果：64 份卷、570 个 `section#q-*` 全部揭晓文本命中，`/api/igclass/scheme` 200 共 1598 次、0 非 200、0 flags/console 错误。
- 学生端权限：至少抽样 8 份卷（覆盖不同年份/卷别）确认 `Show answer` 按钮数为 0、正文不含 `Show answer`、不出现 `Correct answer/Explanation`；0478 抽样 8/8 通过。
- 逐小问还要手动做“作答 → Submit → 可见判分/回填 → Reset/刷新保留”的交互抽查；组件测试不覆盖登录态、数据库同步和 SSR。

## 6. 真实判分接口

### 规则判分（确定性）

- 用 `grade_api_audit.ts`：从题库经 `paperToSeedItems` + `buildIgclassPrefillAnswer` 生成正例 prefill，再生成反例，逐一请求真实 `POST /api/igclass/grade`（`{itemId, label, answer}`；组合题用子题独立 itemId，不需要 label），要求正例 `rate=1`、`correct=true`、返回非空 `scheme`；反例 `rate < 1`。
- 0478 结果：517 条确定性小问（63 份卷；类型分布 fill 317、single_choice 87、computing 46、select 30、matching 21、multiple_choice 15），正例全部 1 分且带 scheme。原脚本唯一 flag `0478_w22_22 Q2` 是**反例构造问题不是判分 bug**：5 对连线、`perPair: 4`（MS 规定最多 4 分），只改第 1 对仍命中 4 对，按规则仍得满分 4/4；`igclassMatchingRate` 的 `Math.min(1, hits/cap)` 行为正确。新脚本对 `perPair` 反例改为至少改 `pairs - cap + 1` 对，复测该题 `posRate=1, negRate=0.75`。
- **必须区分**：`choice-no-letter`（25 条，如 `0478_m25_12 Q1(c)`）是 MS 文本写作 `1 mark for: ...`、`Low-level language.` 不含 `A — ...` 字母，属官答文本格式，不是选项下标错误。
- 判分缺陷清单里不要放“MS 无字母”“QP 框线分值正则不一致”“OCR `=== Q` 误标”等假警报；每条 flag 先看原卷/代码再定性。

### AI 判分（`aiRubric` / `response`）

- **接口差异（0478 旧问题已修）**：此前 `grade.post.ts` 的 AI 分支被 `/^062[05]-[ms]26-/.test(item.code)` 限制为物理/化学 26 卷，CS 的 `short-answer + aiRubric` 在 `POST /api/igclass/grade` 返回 `rate 0`；真实页面组合题子题走 `POST /api/igclass/answer`（`answer.post.ts` 无此前缀判断）才调 `gradeEssayWithAi`。现已去掉 `grade.post.ts` 的前缀门控，统一按 `aiRubric` 判断；实测 `0478_s26_11 Q7(c)(i)` 用 `/grade` 正例 `rate 1`、反例 `rate 0`，两接口一致。验收 AI 题仍以 `POST /api/igclass/answer`（`practice:true`）为主，因为它是页面实际路径；若发现 `grade` 与 `answer` 结果不一致要查分支条件。
- 0478 样例 `0478_s26_11 Q7(c)(i)`（itemId 894837，1 分）：`POST /api/igclass/answer` `{itemId, answer:["It is programmable."], practice:true}` → `rate 1, correct true`, `ai.matchedPoints` 命中；`"Bananas are yellow fruit."` → `rate 0`；模型 `deepseek/deepseek-flash`，返回 `score/maxScore/matchedPoints/missingPoints/feedback`。
- AI 判分有随机性/模型依赖，只能抽样正反例与边界例，如实写“抽样通过/非确定性”；不要把一次 `rate=1` 当确定性回归。过程分、开放作图、需要人工阅卷的题单列人工复核。
- 判分方案里 `answerSpec.kind:['ai']` 的题仍可能没有作图控件（如 `m26_12 Q4`），AI 只评文本，不能声称还原了原卷作图。

## 7. 报告口径与经验教训

- 输出分栏：`确认缺陷`（文件/题号/证据/复现命令/影响）、`判分正确但测试误报`、`原卷或 MS 本身矛盾待人工`、`未覆盖项`。每条定位用 `paper ID + 题号 + label + type`，不要用数据库流水号。
- 常见假警报清单：整题 label `(whole question)` 被当成缺失；`work/qp.json` 的 `=== Qn ===`；`qp-bracket-sum`；`opt-missing-in-qp`；`figs-few` 区域数；揭晓脚本太早断言；`grade` 对 CS AI 题返回 0；`perPair` 反例只改一对；OCR 换行导致低覆盖率；`choice-no-letter`；行内 `______` 占位（非缺陷）。
- 任何“全绿”都要注明覆盖范围：例如“64 卷页面无 console 错误”不等于“每张图都有”“每个 AI 题都判对”。
- 改了页面/组件或数据后复跑：`web_render_audit.mjs` → `reveal_audit.mjs` → `grade_api_audit.ts` → AI 抽样 → 组件 `grading-audit/run.ts` 与 `validate_cs.py`。页面脚本先确保服务真的在监听。
- 本 skill 的脚本只依赖项目自带 `@playwright/test`，浏览器由 Playwright 提供；临时证据写入 `tmp/qa-<SUBJECT>/`，不要改 `reports/` 下正式产物。

## 8. 交互绘图必须真实点击（2026-12-27 0580_s26_11 教训）

- `grading-audit` 只做程序预填答案判分；`IgclassGridAnswer` 在 `showResult` 且答案等于标准答案时会直接画 `answerFigureSpec` 的密集曲线，所以 **组件审计通过 ≠ 学生能画对**。曾出现 `0580_s26_11 Q18(b)` 抛物线：真实点击表格点只连成 `M…L…` 折线，审计却全绿。
- 每个含绘图/交互控件的卷必须用 Playwright 真实 `page.mouse.click()/drag` 操作一次：`grid`（`curve`/`shape`/`shade`/`net`/`region`/`lines`）、`construction`、`venn`、`slots`、`transform`、`hotspot`、`dial` 等，检查绘制出来的 SVG/控件状态与提交判分。`grid mode:'curve'` 要求 `path[d]` 有平滑 `C` 段（≥3 个不同 x 点），不是纯 `L`。
- `paper-check` 管理员页额外清单：卡片上方不显示 `item.title`（单小问题 title 是整段题干，会漏原始 `$…$`/`**`/`___`）；非填空题型不得有尾部 `___` 引起的 `<hr>`；窄屏长公式容器允许横向滚动；`practice-mode` 要贯通 `IgclassQuestion → IgclassQuestionBody → IgclassComposite`（组合题子题自己调 `/api/igclass/answer`），否则检查页提交仍会写 attempts/progress。`paper-check` 页同时设 `:show-attempt-preview="false"`。
- 验证“练习模式不记录”：拦截 `/api/igclass/answer` 看 `practice:true`，或提交前后对 `igclass_attempts / igclass_progress / igclass_mistakes` 做 `user_id` 计数比对。可用 `../igclass-conversion-audit/scripts/paper_check_audit.mjs` 一键检查以上页面项与 curve 绘图。

## 9. 全量复审后的数据/判分修复（2026-12-27 0580 全量 59 套）

- **移除题目后的种子清理**：`seedPapers()` 以文件 size/mtime 增量入库，重新入库只 upsert 不删旧。JSON 删掉官方撤销题（`0580_w25_33` Q20/Q27）后 `igclass_items` 与页面仍显示旧题。已修：reseed 时按 `code = ANY(新 items codes)` 反查，删除本卷陈旧行（`parent_id` 指向仍存在父行的是拆分出的子行，保留）。改数据/修种子后验证链路：`GET /api/igclass/papers/<pid>` 项数 = JSON 题数 = `/paper-check` `section` 数；必要时 `touch <json>` 触发单卷 reseed。
- **公式判分要覆盖 Unicode 符号**：`igclassLatexToExpr()` 已补 `√`/`∛`（转 `sqrt(...)`/`cbrt(...)`）与 `π → pi`；否则 `kind:['formula']` / `irrationalRange` 题用 `√17`、`π+1` 会被判 0 分（`0580_m26_12 Q9(c)` `teacher-score`, `positive`）。`grading-audit` 出这类 issue 先检查 `example` 与 `officialAnswer` 里的非 ASCII 数学符号是否都被转换，修后同时确认真值判定不变（`√16+0.5` 仍拒、`4.5` 仍拒）。

## 10. 0478 IGCSE CS 全量 64 套复审（2026-12-27）

- **自动裁图会串题**：`attach_figures.py` 把 part span 内任意矢量聚簇裁成 `figure`。连线/勾选题的选项框（单个 `AND` 框、`the height of the fence` 选项框、`control unit (CU)` 框）会被误挂在相邻的 `choice`/`fill` 小题上，学生在题面看到完全无关的图（`0478_s25_22 Q1`、`0478_w25_12 Q3(a)`、`0478_w25_23 Q3`）。已删除这些 `figure`；`0478_w24_23 Q3`（“画线连接 4 个逻辑门与 5 个符号”）原来还是 AI 文本作答且只有 `AND` 框——用 `legacy_trace.py matching(..., reverse=True)` 补成 `matching`（右列 5 个符号 PNG 自动裁自 QP，图序 XOR/OR/NOR/NAND/AND，答案 AND→5、NAND→4、NOR→3、XOR→1）。**验收 CS 卷时把所有带图小题截图过一遍**，尤其 `choice`/`fill` 里只有一个小框的图，基本是串图。
- **matching 题干里的图不会被渲染**：`IgclassMatching.vue` 不消费 `payload.figure`，图只通过 `matching.left/right` 里的 Markdown 图片渲染；所以 matching 题残留的 `figure` 字段是死数据（可删不影响页面），而 `choice`/`fill`/`short-answer` 的 `figure` 会显示。
- **右栏答案 chip 布局**：见 `../igclass-conversion-audit/references/audit-playbook.md` 第 10 节（全 chip 下推 + 纸页增高；`chipOverlaps`/`chipClipped` 断言；点击前居中滚动）。
- **overlay 生成器（0478 专属坑，已修）**：可读卷 Paper 2 代码行号 `01 DECLARE` 被误判题号；混淆卷 Q1 在第 2 页不能 `pno<2` 过滤；混淆卷 marks 标记映射到 ASCII 不能要求非 ASCII；槽位匹配应先带标签再无标签。修后 0478 anchored 1557/1598，`verify_overlay.py` 0 problems。**改完生成器必须回归其他学科的混淆卷**（0580_s26_11、0606_s25_11、0610_m22_12、0625_m24_22）：`pno<1` 让 0625/0610 找回第 2 页的 Q1–Q3（原先错位到第 3 页）；marks 去非 ASCII 让 0606 从 3→19 anchored；但新增 marks 锚点会改变标签学习的 active slot 数导致解码丢项（0580_s26_11 Q3 锚到 Q4 行），且混淆卷孤立题号（无邻行文本）与 `str.strip()` 吞控制字符（`\x1c`=9）会让题号撞 raw 被过滤——已修（先学数字 glyph 集再收孤立题号；core 用 `.strip(' \t\r\n')`），0580_s26_11 47/47 anchored。回归脚本：`build_overlay.py --explanation-dump /tmp/db_expl.json --subjects all-igcse --papers <9 样卷> --no-svg` 后对比备份 answers.json。
- **复现命令**：`python3 modules/igclass/scripts/cspapers/validate_cs.py 0478` → 0 problems；`node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0478`；`ls modules/igclass/server/data/papers/0478_*.json` 逐卷 `QA_COOKIE=/tmp/qa0478.cookie node .agents/skills/igclass-conversion-audit/scripts/paper_check_audit.mjs <pid>`。
