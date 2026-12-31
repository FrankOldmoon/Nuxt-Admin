# 转换情况检查手册（playbook）

## 0. 快速命令

```sh
# 只读盘点 + 缺陷扫描 + AI 分诊
python3 .agents/skills/igclass-conversion-audit/scripts/audit_subject.py --subject <SUBJECT>

# 组件级全量审计（Vite + Playwright，写 reports/<SUBJECT>-web-audit.json）
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts <SUBJECT>

# 结果浏览
python3 - <<'EOF'
import json,collections
d=json.load(open('reports/<SUBJECT>-web-audit.json'))
print(len(d), collections.Counter(r['type'] for r in d))
print('issues', collections.Counter(tuple(r['issues']) for r in d if r.get('issues')))
print('review', collections.Counter(tuple(r['review']) for r in d if r.get('review')))
EOF
```

`audit_subject.py` 输出：

- `reports/<SUBJECT>-inventory.json`：卷数/题数/小问/分值、按年与卷型、`specTypes`（`ai`、`choice`、`fill-regex`、`fill-multi`、`fill-numeric`、`matching`、`select`、`computing`、`chemistry:*` 等）、配图格式、`explanationCoverage`（`parts`/`withExplanation`/`missingExplanation`/`withMarkscheme`/`explanationEnResidualParts`）、`issues`、`aiCategories`、`shortCleanOneMark`。
- `reports/<SUBJECT>-issue-list.csv`：`paper,question,label,marks,issue,detail`，含文本缺陷、结构/图/选项问题、超长 MS、explanation 缺陷（`missing-explanation`、`explanation-too-short`、`explanation-too-long`、`explanation-control-char`、`explanation-unbalanced-dollar`、`explanation-bracket-math`、`explanation-self-correction`、`explanationEn-residual`）。
- `reports/<SUBJECT>-ai-triage.csv`：每条 AI 小问一行，含通用初筛 `category`、`official_len`、`short_clean_1mark`、`text_flags`、`official_preview`。

## 1. 覆盖与结构

- 源卷目录约定：`modules/igclass/papers/igcse_<code>|alevel_<code>/<年份>/<MonthYear>/*_qp.pdf` 与同名 `_ms.pdf`。JSON 在 `modules/igclass/server/data/papers/<code>_<session><yy>_<paper>.json`（`m`=March，`s`=June，`w`=November）。
- 先核对源 `_qp.pdf` 数 = JSON 数；再按年/场次/卷别核对。已见合法缺口：`0620` 2023–2025 11 月场各 17 卷（源目录没有 51 卷 PDF）；`0478` 2026 年 3 月只有 12/22、6 月为 11–13/21–23；`0625` 2026 年 3 月仅 62。不要按“完整考试日历”补卷。
- 每卷核对：`questions[].number` 不重复；同一题 `parts[].label` 不重复；卷总分与 QP 封面/MS 一致。`0620` 参考值：选择题 40；理论 80（`0620_m26_32` 为 79，因 3(d)(iv) 撤题）；实验 40。其他学科以原卷为准。
- 小问级结构：0 个空 `answerSpec`；选择/多选选项数与 `choice.answer` 范围合法；非选择题 `officialAnswer` 不空；`needsDiagram=true` 必有图——**2026-12-30 图文混排后“有图”= content（`part.text` / `question.stem`）里的 `<svg>` / `<img>` / `![alt](url)`，或交互答题画布 `figureSpec` / `part.figure`**（旧 `figure/stemFigure` 只作历史数据核对）；以 `Option A–D` 占位的选择题必须有图（图可能承载选项文字）。
- 配图格式：content 内嵌 inline `<svg>`、外链 `<img src="/igclass-assets/...">`、Markdown `![alt](url)`（块级独占一行 / 内联与文字同行）；`<div>…<svg>` 旧式；检查外部 `/igclass-assets/...` 路径在 `public/` 下存在。静态存在不代表视觉正确，需按需截图/抽检。

## 2. 组件级审计口径

`grading-audit/run.ts <SUBJECT>`：

- 遍历 `server/data/papers` 下以 `<SUBJECT>` 开头的 JSON，经 `paperToSeedItems()` 转为种子项，在 Vite 渲染页里逐项预填/判分。
- 每条记录：`{paper,id,type,marks,rate,numericCheck,review,issues,...}`。`rate` 是确定性判分正例的得分率；`short-answer` 且 `options.aiRubric || options.selfAssess` 时 `rate=null`、`review=['ai-not-tested']`——**这只是未做 AI 实测，不是通过**。
- 常见 `issues`：`overflow`（页面横向溢出）、`teacher-score`、`positive`、`negative`、`incomplete`、`diagram-review`、`leak`（学生态泄露答案）、`printed-number`（正则数字与印刷答案不一致）。
- 常见 `review`：`ai-not-tested`、`method`（题面含 show that/prove/compasses 等过程分线索）、`pattern`（正则未锚定）、`single-input-multiple-marks`、`duplicate-label-in-composite`。
- 退出码：`records.some(r=>r.issues.length)` 时为 1；这是有检出，不是脚本坏了。记录数应为该科 JSON 的全部 parts 数（对比 inventory）。
- 对 0 issue 的卷也不能说“全学科验收完成”：`ai-not-tested` 仍需后续 AI 抽样/真实模型，且组件审计不覆盖登录、数据库 seed、权限和真实接口。

## 3. 文本/评分缺陷扫描：模式与误报

`audit_subject.py` 内置模式属于“高信号线索”，报告前至少抽 2–3 条回查原 PDF：

| 类型 | 典型命中 | 说明 |
|---|---|---|
| 连字丢失 | `rst`=first、`ve`=five、`conical ask`=flask、`uorine/uoride`=fluorine/fluoride、`ltration/ltered/lter`=filtration/filter、`uid`=fluid、`ammable`=flammable、`di erent/a ect/di usion` | 源 PDF 抽取常把 `fi/ff/fl` 字形变成 `¿` 或被丢弃；需确认原词。 |
| 温度度数丢失 | `at 200 C`、`melting point of … –185 C` | 源抽取把 `°` 变 `q` 后再丢弃；用上下文限定，避免方程 `3 C + O₂` 误报。 |
| 百分号丢失 | `78 of clean, dry air`、`over 30 of clean, dry air` | 源 PDF 为 `78%` 的控制字符编码。 |
| 点线/题首重复 | 连续 ≥8 个 `.`，常伴随题首段落重复 | 实验卷规划题常见；同时会触发 `overflow`。 |
| AI 题尾 `___` | AI part 的 text 以 `___`/`______` 结尾 | 9618 旧格式曾有 2630 处，被 Markdown 渲染为 `<hr>`；新生成器/清理应降到 0。 |
| 超长 MS | `officialAnswer` >500 字符 | 多分题可合法偏长，但整段 MS/多小问串入会妨碍确定性转换和展示；报告写清长度和样例。 |
| 评分术语 | `accept/allow/award/mark/marks/ecf/ignore/reject/ort/e.g./alternative/credit/correct` | 作为 AI 参考可接受，作为确定性答案必须先解析；不要用包含 `or/and` 的宽正则，会把正常答案算成 rubric 词而虚高。 |

**源 PDF 抽检（PyMuPDF）**：

```python
import fitz
doc = fitz.open('modules/igclass/papers/igcse_0620/2022/March2022/062032_2022_March2022_qp.pdf')
for pg in doc:
    t = pg.get_text()
    if 've atoms' in t or '¿ve' in t or 'qC' in t:
        print(pg.number + 1, repr(t[:200]))
```

已确认实例：`2022 March 32` 源抽取是 `¿ve atoms`（`five`）、`200 qC`（`200 °C`）、`78` 带 `\x1a8\x08`（`78%`）；`2024 March 62 Q4` 含整段 `Any 6 from: MP1…` MS 与 3000+ 字符长答案。不要把源 PDF 的 `¿`/`q` 或 JSON 缺字直接当原题错误。

**explanation 专项扫描（2026-12-27 全量补齐后必查）**：

| issue | 判据 | 说明 |
|---|---|---|
| `missing-explanation` | `explanation` 缺失/空串 | 学生提交后无解析可看；0580 已 5475/5475 全覆盖 |
| `explanation-too-short` / `-too-long` | 长度 <8 / >1100 字符 | 太短多为回退 `officialAnswer` 占位；过长多为独白或整段 MS |
| `explanation-control-char` | 含 `\x00-\x08\x0b-\x1f` 或 `\ufffd` | 常见 `\frac`/`\times` 被 JSON 误解析成 formfeed/tab（显示成 `rac`） |
| `explanation-unbalanced-dollar` | 未转义 `$` 个数为奇数 | 货币 `$700` 未写成 `\$700`，数学定界符错位 |
| `explanation-bracket-math` | 含 `\(` 或 `\[` | 统一要求 `$...$`，不允许 bracket 定界符 |
| `explanation-self-correction` | `wait`/`recheck`/`correcting`/`correctly,`/`instead use`/`instead,`/`instead the`/`instead keep`/`is not the answer`/`but the mark scheme`/`as stated in the mark scheme`/`is impossible;`/`? This equals`/`? Checking`/`not consistent`/`not matching`/`rechecking` | LLM 自纠独白/前后矛盾，必须重生成后人工复读 |
| `explanationEn-residual` | 任一层含废弃键 `explanationEn` | 该字段已从源码与 DB 清理，出现即回退/旧数据残留 |

- 误报（不算缺陷）：`Alternatively, ...`（另解）、`Multiply out each bracket carefully`、`Checking the list: 97 is ...`（枚举验证）、`more precisely 70.16`、`Triangle B does not match these measurements`、小数省略号 `0.7986...`。正则刻意不收 `careful`/`more precisely`/`does not match`/`checking the`，避免误杀。
- 0580 基线（2026-12-27）：5475/5475 有 `explanation`（25–816 字符，均值约 230），`missing` 0，`explanationEn` 0，`issues` 全 0；`0580_s24_41` 已于 2026-12-27 晚迁移为 `server/data/papers/0580_s24_41.json`（48 小问、`codeBase: "s24-41"`），全 127 套现均为 JSON（5523 小问）。
- 生成/修复走 `../igclass-paper-conversion/SKILL.md` 的 `fill_explanations_0580.py`（独立小问缓存 `tmp/0580-explanations/<pid>_q<n>.json`，`--force` 忽略缓存），改完 JSON 需重启 dev 触发 `seedPapers()` 再跑页面检查。

**不应算缺陷的误报（已核对）**：

- `raw-bold` 命中 `********` 密码掩码、`4**4` 图案、`"****"` 字符串；
- `raw-heading` 命中代码块里的 `# denotes a denary number`；
- `undefined` 是题干正常技术词；
- `label-missing` 命中 synthetic label（`Answer`/`(a)`/`(1)` 未在 section innerText 独立出现），不影响判分；
- `hydration mismatch` 是 console 告警，页面和揭晓可正常；
- `overflow` 要区分真正的题目横向溢出与 `pre.cb-code` 的 `overflow:auto` 内部滚动。

## 4. 判分类型与 AI 分诊

- 读 `paperImport.ts` 的映射：`answerSpec.choice` → `single_choice`；`kind:['ai']` → `short_answer` + `aiRubric`；`blanks` + `kind:['regex']` → `fill`；`exact` → 真值表 `fill`；**`answerSpec.drawing`（mode=grid/venn/numberline/hotspot/dial）→ `type='drawing'`**（grid 的 payload 带 `options.kind='grid'` 与 grid 交互 mode；旧顶层 `answerSpec.grid/venn/...` 也已迁移）；`computing`/`matching`/`select`/`construction`/`numeric` 等按各自代码路径；化学 `rubric.chemistry.kind` 见 `types/chemistry.ts`。
- 覆盖率用两个口径：**小问数**与**分值**；不要只报小问占比（化学中 AI 题多为 2–6 分，分值占比如实更高）。
- AI 分诊优先复用学科脚本/分类器：`modules/igclass/scripts/cspapers/triage_9618.py`（13 类 CS 阻塞）、`modules/igclass/scripts/igcse0620/review2026.py`（列表/方程式/点叉/结构/图线/计算/表格/解释等）、`igcse0610`、`igcse0625` 等；新学科可先用 `audit_subject.py` 的通用类别，再按指令关键词定制。
- 报告表格至少列：类别、小问数、分值、建议控件、备注。区分“已配置规则”和“仅有候选”。
- “短净候选”定义：1 分、`officialAnswer` ≤40 字符、≤6 词、不含评分术语、不是 `1/2/3/4`；还要人工排除 draw/explain/describe/开放方案等。候选绝不等于可自动转。
- 现有控件审计：`IgclassChemistry.vue` / `types/chemistry.ts` 支持 `dots`（点叉）、`model`（结构模型）、`lead/haber/ethanol`（部分方程式）、`table`、`mass`、`profile` 等；先确认目标 `paperImport.ts` 分支和试卷 JSON 是否已有使用，别假定“代码里有就能转换”。
- 化学学科注意：`types/chemistry.ts` 的 `profile`、`dots`、`model` 等是 `0620_s26_42` 试点新增，逐题按原卷与 MS 配置；未配置的 24 套以外卷仍是 AI。当前 `0620` 快照（以脚本重跑为准）：189 卷、7183 小问、10119 分；大部分卷无确定性规则，2026 试点 36 个小问/54 分在 `0620_s26_42`；大量 `officialAnswer` 为整段 MS 文本。

## 5. Web 与真实接口验收（需要时）

当检查要求覆盖线上页面、教师揭晓或判分接口时，按 `../igclass-paper-conversion/references/web-acceptance-audit.md` 执行。要点：

- 启动服务：`NODE_OPTIONS=--max-old-space-size=8192 node_modules/.bin/nuxt dev --port 3001 --host 127.0.0.1 > tmp/nuxt-dev.log 2>&1`；默认 4GB 堆在连续 Playwright 下会 OOM（`Reached heap limit`、`ECONNRESET`、假超时）。健康检查 `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/api/igclass/papers/<pid>`。
- 页面读 DB `igclass_items`，`paperSeed.ts` 的 `seedPapers()` 仅在 JSON 文件 size/mtime 与 `igclass_seed_state` 不同时增量入库；改完 JSON 必须重启 dev（或 `IGCLASS_RESEED=all`），否则网页仍是旧数据。`validate_cs.py`、`grading-audit` 只读磁盘 JSON，不能代替页面验证。
- 脚本（在 `../igclass-paper-conversion/scripts/`）：`web_render_audit.mjs`（`QA_SUBJECT`/`QA_BASE`/`QA_OUT_DIR`）、`reveal_audit.mjs`（教师 cookie + 学生防泄漏，必须等 hydration 且 `/api/igclass/scheme` 200）、`grade_api_audit.ts`（`QA_DELAY=260` 避开 300/min 限流）。多卷时用文件 + `xargs`，不要把 zsh 变量当列表；并发 3 分片会压崩 dev，串行或低并发。
- 结果分层：页面 HTTP/console、`stray-hr`/`raw-table-sep`/`label-missing`/`not-reproduced`、揭晓（section 数/成功数/scheme 状态）、学生态、判分正反例（`rate=1` / `<1`）。AI 题正反例只作接口可用性抽样，不是判分正确性证明。
- 真实接口限流：`/api/igclass/grade` 300/min；`/api/igclass/answer`（页面实际路径，`practice:true`）AI 30/min。遇到 429 单卷低速复验，不混入逻辑错误。

## 6. 输出与写作

- 报告路径：`reports/<SUBJECT>-conversion-status.md`（或批次 `*-batch-acceptance-report.md`），模板见 `assets/report-template.md`。
- 必备表：
  1. 覆盖：年份、卷数、题数、小问、分值；
  2. 判分现状：类型 × 小问 × 分值 × 验证方式；
  3. 问题：缺陷类型、小问数、卷数、样例（`paper Qn label`）、证据；
  4. 分诊：类别、小问、分值、下一步控件；
  5. 产物与复现命令。
- 统一口径：百分比同时给“小问/分值”；“已转”只指 JSON 真有确定性 `answerSpec` 且经验证，“候选”单独注明；“AI 未测”不能写成“AI 正常”。
- 产物命名：`<SUBJECT>-inventory.json`、`<SUBJECT>-issue-list.csv`、`<SUBJECT>-ai-triage.csv`、`<SUBJECT>-web-audit.json`；报告引用路径。
- 报告后更新 `.workbuddy/memory/YYYY-MM-DD.md`（简短记录：范围、关键数字、确认缺陷、产物、复跑命令）。

## 7. 已有对照基线

- 0478（IGCSE CS，64 卷）：Web 端逐卷验收与历史缺陷见 `reports/0478-web-audit.json`、`reports/0478-legacy-*`；组件审计 + web/reveal/grade 脚本来自该轮。
- 9618（A Level CS，118 卷 / 3133 小问 / 8850 分）：原始 137 条确定性 → 两轮转换后 422 条（13.5%），AI 2711；报告 `reports/9618-batch-acceptance-report.md`，清单 `reports/9618-triage.csv`、`9618-ai-not-converted.csv`、`9618-converted-review.csv`，脚本 `modules/igclass/scripts/cspapers/{convert_9618*.py,triage_9618.py}`；揭晓数据 `reports/9618-reveal-audit.json`。
- 0620（IGCSE Chemistry，189 卷 / 3224 题 / 7183 小问 / 10119 分）：初始体检 `reports/0620-conversion-status.md`（2560 choice + 4623 AI，385 小问文本缺陷，61 条实验卷 overflow）；之后 `0620_s26_42` 试点已配置 36 个确定性小问/54 分（见 `reports/0620-2026-pilot-acceptance.md` 与 `igclass-paper-conversion/references/chemistry-0620.md`）；其余卷需重跑 `audit_subject.py` 得到当前值。
- 0610/0625/0580：先看 `references/biology-0610.md` / `physics-0625.md` 与对应脚本；0610 有 `modules/igclass/scripts/igcse0610/audit.py`，0625 有 `modules/igclass/scripts/igcse0625/refine.py`。
- 新学科/新缺陷类型：先加模式或脚本 → 在样例卷上校验 → 把可复现命令和误报说明写回本文件与报告。

## 8. 页面级 / 交互控件验收（必做，2026-12-27 0580_s26_11 复盘）

### 为什么组件审计全绿仍会漏（真实教训）

- `grading-audit/run.ts` 对每道题调用 `buildIgclassPrefillAnswer()` 用**标准答案程序回填**后判分；`IgclassGridAnswer` 在 `showResult && points === expected` 时还会直接绘制 `answerFigureSpec` 里的密集 `polyline` 曲线。因此：
  - `0580_s26_11 Q18(b)`（网格 `mode:'curve'` 画抛物线 `y=x²+x−3`）组件审计 `rate=1, issues=[]`，但**学生在页面真实点击 9 个点时，旧 `curvePoints` 只输出 `M…L…` 直线折线，根本画不出抛物线**。`answerFigureSpec` 的密集曲线只在 Show Answer / 预填标准答案时出现，掩盖了学生态缺陷。
  - 之前只测了 DOM/Show answer/文本题提交（Q13/Q23 等），没对绘图控件发真实指针事件，所以漏检。
- 结论：**没有真实点击交互题 = 页面验收未完成**。每份抽查卷至少对题内出现的每种交互控件（`grid` 各 mode、`construction`、`venn`、`slots`、`transform`、`hotspot`、`dial`、`matching` 等）做一次“点击/拖动 → 看画面 → 提交判分”的完整链路。

### paper-check 页面检查清单（`scripts/paper_check_audit.mjs` 已自动化）

1. 等 hydration 再操作：`await page.waitForFunction(() => { const app = document.querySelector('#__nuxt')?.__vue_app__; return app && !app.config.globalProperties.$nuxt?.isHydrating })`；不等会出现“点了跳题/切换/Show answer 没反应”的假失败。
2. **卡片上方不得显示 `item.title`**：`paperImport.ts` 单小问的 `title` 是整段题干（含 `$...$`/`**`/`___`），`paper-check/[subject]/[paperId].vue` 直接插值会变成原始 Markdown 明文（0580_s26_11 曾 12/23 题命中）；组合题则冗余成 `Question 1 Q1`。已改为不显示 title。
3. **非填空题型尾部 `___` 会变 `<hr>`**：venn 等题走富文本 Markdown，`text` 末尾残留 `___` 会被解析成横线（0580_s26_11 Q15(b)）。删数据里的尾部 `___`（改 JSON 后需重启 Nitro / 触发重建让 `seedPapers()` reseed，再验证接口与页面）。select 题型有专门处理不会出 hr。
4. **窄屏不得裁切**：`IgclassQuestion` 根卡片 `overflow-hidden`，长单行公式（如一串数的 `$...\quad...$` 列表）在 ≤1024px 会超出并被裁掉。修法：`paper-check` 页给 `.igclass-rich` 加 `overflow-x:auto`（`@media` 同页已有堆叠规则）；检查要断言 `scrollWidth > clientWidth` 的元素 `overflow-x` 为 auto 且 `scrollLeft` 能移动，而不能只看 `body.scrollWidth`。
5. **练习模式要贯通组合题**：`IgclassQuestion.practiceMode` 原来只传给它自己的 `submit()`；组合题子题由 `IgclassComposite.vue` 直接 `api.submitAnswer(...)`，不会带 `practice`。必须 `IgclassQuestion → IgclassQuestionBody → IgclassComposite` 逐层传 prop，并在 `IgclassComposite` 的两个 `submitAnswer` 调用加 `practice`（legacy fallback 在 practice 模式下跳过）。`paper-check` 页同时传 `:practice-mode="true"` 与 `:show-attempt-preview="false"`（避免 hover 回填管理员历史答案）。
   - 验证：拦截 `POST /api/igclass/answer` 断言请求体 `practice:true` / 响应 `recorded:false`（或者先查 DB 再提交再查 `igclass_attempts`、`igclass_progress` 行数不变）；至少覆盖一个单题 + 一个组合题子题。
6. **真实点击 grid curve**：按 `answerSpec.grid.expected` 与 `figureSpec` 算像素坐标（`igclassGridFrame`：MARGIN `{top:18,right:28,bottom:36,left:38}`，`height` 为 plotH，viewBox 高度 = top+plotH+bottom），用 `page.mouse.click()` 逐点描点；读 `.igclass-grid__layer path[d]`，≥3 个不同 x 点必须出现 `C`（三次 Hermite/贝塞尔平滑段），不能只有 `L`。修复见 `modules/igclass/components/IgclassGridAnswer.vue` 的 `curvePoints`（单调三次 Hermite，`breakAtZero` 仍分段）。`0580_s26_11 Q18(b)` 修复后实测 9 点 → `C×8, L×0`，提交 `rate=1`，截图曲线通过 `(±4,9)(±3,3)(±2,-1)(±1,-3)(0,-3)(4,17)`。

### 复跑顺序

```sh
# 1) 静态 JSON 检查（改了 JSON 后必跑）
python3 - <<'PY'
import json
d=json.load(open('modules/igclass/server/data/papers/<pid>.json'))
print(sum(p['marks'] for q in d['questions'] for p in q['parts']), len(d['questions']), sum(len(q['parts']) for q in d['questions']))
PY
# 2) 组件级审计
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts <SUBJECT>
# 3) 页面级 + 交互（真实点击，拦截提交不写库）
QA_COOKIE=/tmp/qa<SUBJECT>.cookie node .agents/skills/igclass-conversion-audit/scripts/paper_check_audit.mjs <paperId>
# 4) 真实提交一次（practice 模式）核对 DB 行数不变
```

## 9. 全量历年卷复审补充（2026-12-27 0580 全部 59 套）

- **JSON 删题后必须查 DB 残留**：`seedPapers()` 在 JSON 变更时是 upsert，旧实现不会删除已被移出 JSON 的题行。`0580_w25_33` JSON 已删掉官方撤销的 Q20、Q27（27 题 / 74 分），但 `igclass_items` 仍保留旧的 `q20`、`q27` 父子行，`GET /api/igclass/papers/0580_w25_33` 返回 29 项、paper-check 页面渲染 29 个 section。已修 `paperSeed.ts`：重入库时删除 `tags->>0 = 本卷` 且 `code` 不在新 `paperToSeedItems()` 结果中的陈旧行（保留保留题的 split 子行，避免误删 `qN@(label)` 导致进度级联丢失）。改完 JSON 后 `touch` 该 JSON 触发 reseed，复核 `API items.length = JSON questions.length = 页面 section 数`。
  - 注意 `GET /api/igclass/admin/paper-check` 的 `questionCount` 是原卷印刷题数（撤销题仍计入，如 `0580_w25_33` 为 29），`totalMarks: 74` 才反映撤销后的有效分；不要把它和 JSON 题数不等直接判成缺陷。
- **Unicode 数学符号要能判分**：`answerSpec.kind: ['formula']` / `irrationalRange` 题的 `example` 常写 `√17`、`π+1`。`igclassLatexToExpr()` 原来只认 LaTeX 的 `\sqrt{}` / `\pi`，不认 Unicode `√`、`π`，导致 `grading-audit` 报 `teacher-score` + `positive`（`0580_m26_12 Q9(c)`：标准答案 `√17` 被判 0 分）。已补 `replaceUnicodeRoots()`（`√17`/`√(x+1)`/`√x`/`∛8` → `sqrt(...)`/`cbrt(...)`）与 `π → pi`。凡 `example`/`officialAnswer` 出现 Unicode 符号，必须用 `grading-audit` 的 `rate=1` 验证；修完补测 `igclassIrrationalInRange('π+1',[4,5]) === true`、`√16+0.5` 仍为 `false`。
- **审计脚本多 grid 索引**：同一题含多个 `.igclass-grid` 时，DOM 中 grid 顺序对应所有 `answerSpec.grid` 小问（不只是 `mode:'curve'`）。`paper_check_audit.mjs` 旧版按 curve 子集下标取 `.igclass-grid`，在 `0580_m24_42 Q8(b)`、`0580_s25_22 Q13(b)(i)` 点到前一个小问的 grid（直线/直方图），误报 `curve-straight`。已改为按 `q.parts.filter(p => p.answerSpec?.grid).indexOf(part)` 定位。复跑这两卷：`circles=11/cubic=10`、`circles=13/cubic=12`，全部 `C` 段。

- **右栏 SVG 叠加查看器也要查**：paper-check 右栏已是 `paper-viewer.js`（`/api/igclass/admin/paper-answers/<pid>` + `/api/igclass/admin/paper-svg/<pid>/<n>`，SVG `<img>` + 答案 chip + 解析弹窗），不再是 PDF iframe；不要只扫 `paper-pdf`。`paper_check_audit.mjs` 已加第 7 项：answers.json 200、`.pcv-page` 数 = `pageCount`、`.pcv-chip` 数 = answers 的 `parts` 数、滚动触发 lazy 加载后所有 `.pcv-page-img` `complete && naturalWidth>0`、点首个 `.pcv-explain-btn` 打开 `[role="dialog"]` 且 Escape 可关。API 全量扫 0580 的 127 套：2076 个 SVG 页全 200、5523 个 part 的 page/anchor 合法、0 issue（`tmp/qa-0580/viewer_sweep.mjs`）。

- 批量跑法：58 套 JSON 用 `xargs -P 3` 约 6 分钟；结果写 `tmp/qa-0580/paper-check/<pid>-audit.json`；`0580_s24_41` 现已为 JSON（`codeBase:"s24-41"`），与其他卷同一路径检查。另用 API 扫 `/api/igclass/scheme?code=`（全量 2684 小问 200 且 scheme 非空）与 `paper-pdf?kind=qp|ms`（118 个 PDF 全 200 `application/pdf`）。

## 10. 0478（IGCSE CS）全量 64 套复审补充（2026-12-27）

- **右栏 chip 互相遮挡是真实缺陷，不只是“看着挤”**：`paper-viewer.js` 所有 chip 都按 anchor 绝对定位，15 分整题的 MS 文本（几百字，chip 高 300–500px）远超 anchor 高度。bottom 定位的 marks/line chip 向上生长会盖住同页上方 chip；float chip 按 12pt 步进更会大面积重叠（`0478_m23_12` 首个解析按钮被同页 485px 高的另一个 marks chip 盖住，`0478_w25_22` 等 25 卷 chip 被 `overflow:hidden` 裁出页面）。已修 `paper-viewer.js`：`relayout()` 对**每页所有 chip** 按原始 anchor 计算期望 top、排序后逐个下推 4px；超出页面底部时把 `.pcv-sheet` 放进 `.pcv-page` 并给它 `padding-bottom`，chip 显示在纸页下方空白处而不是被裁切（不要 `maxTop` clamp，会重新重叠）。`paper_check_audit.mjs` 已加 `viewer.chipOverlaps`（同页任意两 chip 重叠 >2px 计一次）与 `viewer.chipClipped`（chip 超出 `.pcv-page` 包围盒）两项断言。
- **Playwright 点 chip 前要居中滚动**：`locator.click()` 自带的 scrollIntoView 会把按钮滚到页面 sticky header 下（`<header sticky top-0 z-50>`），报 `… intercepts pointer events` 假失败（s26_11 曾全是这个报错）。改为先 `el.scrollIntoView({ block: 'center' })` 再 `click()`。
- **静态 PASS 不等于图正确**：0478 的 `attach_figures.py` 会按 part span 里的矢量聚簇自动裁图，把“画线连线”题的单个选项框（如只裁到 `AND` 框、`the height of the fence` 选项框）误当图挂在 `choice`/`fill` 小题上，页面上出现完全无关的图片（`0478_s25_22 Q1`、`0478_w25_12 Q3(a)`、`0478_w25_23 Q3`；`0478_w24_23 Q3` 只裁到左侧 `AND` 框且整题仍为 AI 文本作答）。已删除这 3 处 `figure`，并把 `w24_23 Q3` 用 `legacy_trace.py matching(..., reverse=True)` 转成 `matching`（5 个符号 PNG 裁自 QP 第 2 页，答案 AND→Symbol5 / NAND→4 / NOR→3 / XOR→1）。审计时把所有带 `figure`/`stemFigure` 的小题拼成一张联系表（或逐题截图）人工过一遍——只看 `validate_cs.py` / `grading-audit` 发现不了串图。
- **`review_controls.py` 的图形线索要分类**：判“图形操作”的线索多是“画流程图/画并标注示意图”的 AI 自由作图题（0478 无通用画图控件，保留文字+AI/教师评阅，属已知限制，不是转换漏项）；“核对图形所属题号和页码”的线索反而抓到了上面 4 处串图，应逐条打开原卷图核对。
- **锚点 `marks` 与 part `marks` 不一致未必是错**：表格/跟踪表题的 QP 上只有逐格 `[1]` 标记，`choose_anchor` 会取第一个 `[1]` 作为锚点（如 `0478_s23_22 Q9(a)` 5 分、`0478_s24_21 Q6(a)` 7 分、`0478_s24_22 Q9(a)` 5 分），chip 仍落在表格首格附近，属预期。
- **批量页面审计的 `ECONNREFUSED` / `ERR_ABORTED` 不是论文缺陷**：同时有其他会话/进程在重启同一端口 3000 的 dev 时，批量 `paper_check_audit.mjs` 会出现连接被拒或 `page.goto: net::ERR_ABORTED`；这是服务端断连，不是答案或页面问题。先 `curl -s -o /dev/null -w '%{http_code}' -b <cookie> http://127.0.0.1:3000/paper-check/...` 确认 200 再重跑失败卷；审计结果 JSON 若缺 `chipOverlaps`/`chipClipped` 字段说明是旧脚本产物，需重跑。另外 `pgrep -fl "关键字"` 可能输出整条 sandbox 包装命令（把日志撑爆），看监听用 `lsof -nP -iTCP:3000 -sTCP:LISTEN` 即可。
- **改 overlay 生成器后必须跨学科回归混淆卷**：0478 的修复（`pno<1`、marks 去非 ASCII、槽位匹配顺序）会波及 0580/0606/0610/0625 的混淆卷。2026-12-27 实测：0580_s26_11 的 Q3 被错绑到 Q4 锚点（不是 pno 问题，而是 marks 锚点让某 slot 变 active 打乱标签学习 + Q1/Q3/多位数题号无邻行文本漏检 + `\x1c` 被 `strip()` 吞掉导致 raw 撞名被过滤）；0606_s25_11 3→19、0610_m22_12 Q1–Q3 从 p3 回到 p2、0625_m24_22 Q1–Q4 回到 p2，这三者是修复。改完必须拿备份 answers.json 逐卷核对 diff，确认变化全是「fallback → 正确锚点/correct page」而不是错位。

- `needsDiagram-without-figure`：脚本曾只检查本 part 的 `figure`，对 `figureFrom` 引用同题前一小问图、`figureSpec`、`stemFigure` 全部误报（0580 新批 1433 条）。**2026-12-30 图文混排后**再改为：有 content 内嵌图（`<svg>`/`<img>`/`![alt](url)`，含整题共享图只写在 stem/首个小问）或有 content 图 / `figureSpec` 的都算“有图”，0580 由 1883 → **8**（剩余 8 条为 4 道纯文字/表格题 `needsDiagram` 误标，实际无图）。报告里如再出现先看该题整题 content 是否含图。
- `ligature-dropped`：数学题里的点/线/三角形名 `$RST$`/`$PQRS$` 大小写不敏感命中 `rst`（假 `first` 丢字）。已在脚本中先剥离 `$...$`/`$$...$$` 再扫 ligature（0580 8 条全为误报，可改 `w23_32 Q8` 三角形 RST 核对）。
- `paper_check_audit` 并发注意：仅保留一个 dev server（本机 3000 用了 `--host 127.0.0.1` + 8GB heap）；并行跑多个审计时如果 `curl http://127.0.0.1:3000/` 拒连/挂起是服务进程问题，不是页面缺陷（会出现成批 `ERR_CONNECTION_REFUSED` 假失败），先停 worker、重启单实例再复跑。

## 11. explanation 列全量覆盖与检查基线（2026-12-27）

- 背景：0580 曾只有 `0580_s26_11` 与手工卷有真实解析，其余 125 套回退 `officialAnswer`；2026-12-27 用 LLM 全量补齐 `explanation`（126 套 JSON / 5475 小问），并删除废弃字段 `explanationEn`（源码、JSON、DB 全清）。
- 技能更新：`scripts/audit_subject.py` 已加 explanation 检查（`explanationCoverage` + 7 类 issue）；`scripts/paper_check_audit.mjs` 第 5 项对**每个小问**做解析检查（2026-12-27 从“第 1 个单题小问抽样”升级为逐小问全量）。
- 页面检查流程：`Show answer` 只在老师/管理员（或课程 staff）可见，需要 admin cookie；单题点卡片上的 `Show answer`，组合题点底部汇总按钮 `Show all answers`（DOM 里是最后一个 `Show answer` 按钮，一次并发揭晓全部子题），请求 `GET /api/igclass/scheme?code=<pid.replace('_','-')-q<N>[ @label ]`（组合题子题代码是 `@label`，如 `0580-s25-22-q13@(b)(i)`，JSON 里没有 `code` 字段）。脚本按 code 逐个 `waitForResponse`，断言 `scheme.explanation` 与 JSON 逐字一致、该 section 内 `Explanation` 标签数 ≥ 有解析的子题数、正文片段命中；全卷揭晓后逐题点 `Reset`/`重做` 恢复本地状态（不 reload 整页，`:nth()` 重载在多卷并发下偶发 `waitHydrated` 超时）再跑 practice 提交检查，所以 `skipped` 正常为 0。
- 提交前不得泄露：`explanation` 在 `hideAnswers.ts` 的 `SCHEME_FIELDS` 中，初始 DOM 文本不应出现解析正文；脚本在 hydration 后立刻取 `body.innerText()`（`initialBody`）做泄漏比对，不要用 `page.content()`（原始 HTML 夹标签，片段永远匹配不到；且含 `__NUXT_DATA__` 需另判）。
- 解析渲染判定的 4 个假失败/假通过坑（本轮全量跑 126 卷时踩到）：
  1. **去掉数字造出不存在的串**：旧 `plainSnippet` 把 `\d` 删掉后得到 `"a factor of is a whole number"`，页面实际是 `"a factor of 28 is a whole number"` → 全卷误报 `explanation-not-rendered`。正确做法：按 `$...$` 切出数学段，只对非数学段落做 LaTeX 宏/花括号清理，保留数字与标点，每段 ≥12 个字母数字才作为候选片段（`some` 命中即可）。
  2. **题干复述造成假泄漏/假通过**：解析里常复述题干（如 `"to 4 significant figures."`），会命中 `initialBody` 被误报 `explanation-leak`，也会因题干本来就在 section 内而让渲染检查恒真。必须先用 `part.text + q.stem + officialAnswer` 归一化文本把命中题干的片段剔掉（`ownChunks`）再做泄漏/渲染判断。
  3. **转义美元符 `\$`**：`\$46.25` 不是数学定界符，旧切分 `/\$[^$]*\$/` 会把两个 `$` 之间的整段正文当数学删掉，且文字里的 `$` 会让片段对不上 KaTeX 渲染文本。切分用 `/(?<!\\)\$[^$]*\$/`，比对两侧都走 `matchNorm`（去掉 `$`、`\u2019\'`、压缩空白）。
  4. **纯公式解析**（无 ≥12 字自然语言段落，0580 有 114 条）：退化为从 `\text{}`/`\frac{}{}`/数学段抽 ≥6 字符英文 token 命中，或 `Explanation` 标签数达标。
  5. **Unicode 符号**：解析正文里的 `−`（U+2212，如 `24:00 − 21:15`）、`×`、`°` 等在页面保持原字符，片段归一化必须两侧都折叠（`matchNorm` 把 `\u2010-\u2015\u2212` 变 `-`、所有非 ASCII 变空格、去 `$`），否则长段落整段对不上（`0580_m22_22 q3`）。
  6. **渲染时序**：组合题 `Show all answers` 并发请求所有子题 scheme，结果卡异步挂载，固定 `waitForTimeout(150)` 不够；必须轮询 section 内 `div.text-xs` 且文案为 `Explanation`/`解析` 的叶子节点数，达到该题有解析的小问数后再取 `innerText`。否则 `m24_12 q11@(a)`、`m24_42 q1@(b)(iv)`、`m25_22 q15@(a)` 会假阴性（页面实际都渲染了，`labelCount` 2/2、6/6、3/3），把这些题的轮询补上后单跑全 PASS。
  7. **片段比对改为“字母数字紧凑串”**：KaTeX 会把文本 run 拆成视觉 + MathML 多份（`kg/m$^3$` 的 `innerText` 是 `kg/\nm\n3\nm\n3`）、LaTeX 间距 `\,` 在 JSON 是 `22 ,000` 页面是 `22 000`、JSON 里的 `"two million"` 在页面保留直引号而旧片段把标点删掉——逐字符比对必然踩坑。最终方案：`compact = s.toLowerCase().replace(/[^a-z0-9]/g,'')`，片段与页面两侧都 compact 后 `includes`（长度阈值仍按字母数字算）。一次解决了 `s22_23 q7(d)`、`s23_31 q5(b)(i)(a)/(b)(ii)`、`s23_41 q2(e)`、`s24_23 q1` 的 `explanation-not-rendered`。
  8. **泄漏检查要按 section 范围 + 排除整道题所有 parts 的可见文本**：旧版用整页 `body.innerText` + 只过滤当前 part 的题干，导致解析里的通用短语命中别的题（`s22_42 q3(a)` 的 `to 3 significant figures`、`s25_12 q16(a)` 的 `cm and perpendicular height` 命中另一题题干）或命中本题其他子问的题干预览（`w22_41 q1(d)` 的 `total surface area of the cone`，该句在 `(a)` 的 part 文本里）。正确做法：揭晓前先取本 section `innerText` 做 `secBeforeCompact`，过滤集合用 `q.stem + 所有 q.parts 的 text/officialAnswer`。
- 性能与并发：explanation 全量点 40+ 小问时用 `btn.evaluate(el => el.click())`（DOM click，不做 scrollIntoView/稳定性等待），单卷 ~25s；右栏 `pcv-page-img` 懒加载在 `-P 3` 并发下可能 >1s 才 `complete`，要轮询等待 `every(img => img.complete && img.naturalWidth > 0)` 再统计 `brokenImgs`，否则出现假 `viewer-broken-img`（并发下还曾偶发 `sections 29 != 27`、`viewer-broken-img x16`，均已复跑确认为环境抖动）。
- `0580_w25_33` 曾报 `sections 29 != 27`：属旧批量并发偶发，单跑与新批次均为 27；曲线题 `0580_s25_22 q13(b)(i)`、`0580_w25_33 q22(b)` 单跑 13 点 / 12 段 `C` 均正常（`figureSpec` 在 JSON 与 DB 都是 `width`/`height`，不是 `w`/`h`）。
- 当前 0580 静态基线：`explanationCoverage.withExplanation = parts = 5475`、`missingExplanation = 0`、`explanationEnResidualParts = 0`、`issues = {}`（含既有 unknown syllabus code 在 `validate_paper.py` 侧仍为已知告警）。

## 12. 全题逐小问浏览器模拟作答（`paper_full_attempt.mjs`，2026-12-27）

- 起因：`paper_check_audit.mjs` 的**提交**只抽样（1 单题 + 1 组合题子题、1 道 curve 点击；explanation 已在 2026-12-27 升级为逐小问全量），被问“是抽样还是全题都模拟做题”时不能说已全验。新增 `scripts/paper_full_attempt.mjs` 把全部小问在真实 UI 上做完并提交。
- 驱动方式（按 `answerSpec` 类型）：
  - `blanks`：`kind=regex/example/exact` 填 `<input>`（`fill()`），`kind=formula` 点 MathLive `<math-field>` 后用 `keyboard.type()`（`\frac{P}{y}` 要输成 `P/y`，math-field 自己转成 latex）；`construction` 是 `input[inputmode="decimal"]` 两个半径 + 点 SVG 里圆弧交点（用 `getScreenCTM()` 把数据坐标换成屏幕坐标）。
  - `select`：点 `.igclass-rselect`，再按 `accept` 命中 `options` 的下标点第 n 个 `.igclass-rselect__option`（不要按文字匹配，选项是 KaTeX 渲染的）。
  - `grid`：`mode` 在 payload 里才补齐（JSON `answerSpec.grid` 常不写 mode，默认 `shape`）。`curve`/`lines`/无 `start` 的 `shape` 用 `page.mouse.click` 点数据坐标；**带 `start` 的 `shape` 是“拖动已有顶点”**（`points` 初始就是 `start`，点新点会被 `count` 上限忽略），必须 `mouse.move→down→move→up` 逐个把顶点拖到目标；`lines` 按每条线两端依次点。坐标映射复制 `igclassGridFrame()`（`figureSpec` 用 `width`/`height`，`igclass-grid__layer` 的 `viewBox` 与 frame 同尺寸）。
  - `venn`：点 `.igclass-venn__stage` 对应区域（560×320，两圆 r=108，圆心 x=220.6/339.4、cy=168；`ab` 点 (280,168)）。
  - `transform`：`select.igclass-transform__select` 选类型，再填 `input.igclass-transform__num`（centre/vector）与 `input.igclass-transform__text`（scale/line）；rotation 还需角度/方向两个 select（180° 无方向）。
- **卡片定位坑（首版 45/47 假失败的真因）**：提交后子题的 `Submit` 按钮消失，用 `filter({ has: Submit })` 取卡片会让下标整体错位（后续小问把答案填到错卡上，被记成 rate=0）。固定定位器：单小问 = `section > div.igclass-question`；组合题子卡片 = `div.igclass-question > div > div.space-y-4 > div.rounded-xl.border:not([class*="bg-default/40"])`（排除 stem 盒）。
- 断言与产物：每小问 `status/practice/correct/rate/recorded/uiCorrect/explanationMatchesJson`，报告写 `tmp/qa-<SUBJECT>/full-attempt/<pid>-full-attempt.json`，截图同名 png。
- 写库边界：提交走 practice，`igclass_progress/attempts/exp_log` 不变；**错答仍会 upsert `igclass_mistakes`**（见 `answer.post.ts` 末尾），调试期出错后必须按 `last_wrong_at >= 开跑时间` 删除本次新增行并复核四张表行数回到基线（0580 管理员基线：68/32/47/269）。
- 0580_s26_11 基线：23 题 / 47 小问全部 `rate=1`、`uiCorrect=true`、解析一致，0 flags；耗时约 2–3 分钟/卷（页面加载 30s+ 为 dev 首次编译）。

## 13. 完整检查 = 原卷 PDF 对照渲染 + 全题正反答案（2026-12-27 用户要求）

- **“完整检查”（一套卷）定义**，缺一不算完：
  1. `paper_full_attempt.mjs`（默认 `QA_WRONG=1`）：全部小问填标准答案 → `rate=1 / correct:true / practice:true / recorded:false / UI Correct / scheme.explanation 与 JSON 一致`；同一批小问再故意填错 → `correct:false`、`rate<1`、UI 不显示 Correct（自动判分允许部分给分）；`self` 题走 reviewOnly 口径。
  2. `paper_render_check.mjs`：原卷 PDF 文字（macOS Vision OCR）↔ 页面 DOM ↔ `answers.json` overlay 三方对照，输出 flags/warnings/ocrReview。
  3. `paper_check_audit.mjs`：右栏 SVG 查看器、页面结构、explanation 逐小问全量。
  4. 收尾 `qa_db_snapshot.mjs restore` + `verify`（错误答案会写 `igclass_mistakes`，必须按基线清理）。
- **OCR 工具链**（QP/MS PDF 文本层是混淆字形，PyMuPDF `get_text()` 是乱码，只能 OCR）：
  - `scripts/pdf_ocr.py <pid> [--pdf path] [--dpi 150] [--out-dir tmp/qa-<SUBJECT>/ocr] [--force] [--pages a,b]`：逐页渲染 PNG → `osascript -l JavaScript scripts/ocr_page.js <png>`（macOS Vision `VNRecognizeTextRequest`，`recognitionLevel=1`（accurate）+ languageCorrection——**level 0 是 fast，会整行漏掉原卷数学印刷行**：`0580_w25_21` p11 的 `19 Solve.` 与公式行全丢，band 里只剩页边 `DO NOT WRITE IN THIS MARGIN`，直接产出 `ocr-text-missing q19 0% [solve]` 假 flag；accurate 同页能识别 `19 Solve.`（整卷行数 458→313，噪声行同步减少）；**不要用 NSImage/CGImage**，直接 `$.NSURL.fileURLWithPath` + `VNImageRequestHandler.alloc.initWithURLOptions(url, $())` + `performRequestsError($([req]), $())`）。缓存已存在自动跳过；单卷 ~8s（150dpi accurate，16 页约 300 行）。
  - Vision 输出归一化坐标原点左下，转换：`x=vx*W, y=(1-vy-vh)*H`（top-left PDF 点）。质量：英文/数字行可靠；分数 `1/2`、`√`、`°`、负号、上标常丢；Venn/图表内部文字大量漏检；无 `[n]` 的稀疏页分值标记常漏 → **这些不能硬判失败**。
- **`paper_render_check.mjs`**（`QA_COOKIE` 必填；`QA_SUBJECT_SLUG`、`QA_DATA`、`QA_OCR` 默认 `tmp/qa-0580/ocr/<pid>.json`，缺失自动调 `pdf_ocr.py`，`QA_OCR=off` 关闭，`QA_OCR_MIN=0.45`/`QA_OCR_REVIEW=0.8`，`QA_SHOTS=dir` 逐题截图；产物 `tmp/qa-<前4位>/render-check/<pid>-render-check.json`，有 flags 退出码 1）：
  - DOM：`section#q-N` 存在；`span.font-mono` = `${QA_CODE_BASE}-qN`；part 卡片数=parts 数；**label 从 part 卡片正文首行正则 `/^((?:\([^)]{1,8}\))+)/` 取**（meta 行没有 label，旧版取 meta 误报 `Dropdown!=(a)`）；各 part marks 与 `N pt`；组合题 header marks = 各 part 之和；控件数量按 `answerSpec` 推导（grid/venn/dial/hotspot/nline/compass/rselect/transform/mc/mathfield/input）；原始 LaTeX 泄漏正则（`\frac|\sqrt|\times|\div|\cdot|\text|\begin|\left|\quad|\neq|...`、`**`、`___`）——**不要把单独 `$` 当泄漏**（货币合法）；`img` `complete && naturalWidth>0`；DOM 文本词覆盖 ≥0.9。
  - OCR：**按原卷题号切区**（`questionRegions()`，2026-12-27 改）：每页取左边距（`x<=150`、`40<=y<=725`）以题号开头的行（`^\s*0*N(?!\d)(?:\s*[.)]|\s+)[A-Za-z(]`，按 JSON 题号顺序向前扫）作为该题起点，区间到下一题起点；某题题号未被 OCR 识别时区间自然覆盖到相邻题（放宽、不切字），仅当整卷找到 <2 个起点才退回旧 anchor band。**不要按 `answers.json` 的 anchor 切 band**：overlay anchor 不可靠——`0580_s26_21` 43 小问里 17 个是 `fallback`（堆在页顶 y=68/80/92），q16 的 anchor 落在印刷位置的下一页，旧算法产出 6 卷 `ocr-text-missing` 假 flag（m26_32 q3、s22_12 q10、s26_21 11 问、s26_22 q22、w24_11 q14、w24_13 q14、w25_21 q19/q26）。数字容错（O→0、l/I→1、S→5、B→8）、单词 lev1/包含；**词覆盖忽略 <4 字母短词**（`for`/`or`/`and`/`tan`：Vision 对数学密集行会截断，`0580_w25_21` p16 只读出 `26 Solve tanx -`，`for 0° <= x <= 360°` 全丢）；**先删作答格式提示句** `Give/Write your answer ...`（数字化时添加、原卷只印括号或点线框：`0580_s22_12` q10 “Give your answer as a column vector.”、`0580_w24_13` q14 “Give your answer in its simplest form.”）；跳过含 `Cambridge|UCLES|Permission to repro|copyright|publisher` 的末页版权段；`descLike` 题（题面含 diagram/figure/grid/venn/shaded/labelled/axes...）低覆盖只进 `ocrReview`；construction UI 提示词（"Set the two compass radii…"）不计缺失。
  - 查看器：`.pcv-page` 数 = OCR `pageCount` = `answers.pageCount`；`.pcv-chip` 数 = answers `parts` 数 + 每页分布；chip 答案 token 比对（**chip 文本含 KaTeX 视觉+MathML 重复**：`18\sqrt{18}18`、`b+5b + 5b+5`，不能整串比对；数字按**多重集合**比对：KaTeX 分数的 DOM 顺序把 `-\frac12` 读成 `21`、`\frac23x` 读成 `32x`，有序子串会误报 `viewer-chip-answer`——`0580_s23_41` q7(b)/q8(a)/q8(b) 三处即此误报）；overlay vs JSON：parts 数、label 集合、marks（null 记 warning `overlay-marks-null`、不等记 flag、`fallback` 记 warning）。
  - 噪声过滤：`/node_modules/.cache/`、`/sounds/`、`favicon.ico`、`Failed to load resource`；hydration 等待 150s（dev 冷编译/并发会慢），`goto` 120s。
- **渲染对照抓到的真实数据缺陷与修法（0580 2026-12-27，其他学科同样适用）**：
  - **货币 `$` 未转义**：`$750`、`$1.19`、`$a` 与真数学 `$\frac14$` 混排时定界错配，KaTeX 吞掉正文（`0580_s24_12 Q8` 渲染成 `Hespends\frac{1}{4}$`），表格式 `| $1.30 | $3.20 | $5.25 |` 也会两两误配。全 0580 修 125 字段/55 卷（`\$`）。扫描/修复用真渲染器：`renderIgclassMarkdown('$'+span+'$')` 判 `katex-error`、annotation 残留英文散文、可见文本 `$` 数 > 输入 `\$` 数、可见文本残留 LaTeX 命令；逐 `$` 按 KaTeX open 规则（前字符 alnum 且后字符非 `^`/`_`/`\` 不能开）校验，非合法数学对就转 `\$`（参考 `tmp/qa-0580/scan_render.ts`、`fix_dollars.ts`；**span 含反斜杠命令时不要套“奇数竖线=表格”规则**，会误伤 `$\;|\;1\quad4$`；纯大写字母 `OPQR`/`PQRS` 是几何点点名，合法数学）。
  - **`\neq` / `\notin` 被 JSON 当转义吃成换行**：`$k\neq 19$` 实存换行+`eq`（m24_32 q5(c)、w24_13 q12、w24_42 q4(b)(ii)(b)、w25_22 q24(a)；s23_22 q6(c) `\notin`）。反向的 markscheme 换行+`eg`（s23_33 q1(d)、s23_42 q9(b)、s24_42 q5(d)、w24_43 q12(c) "Correct explanation\neg …"）是真换行，**不要改**。
  - **源数据 LaTeX 定界丢失/损坏**（37 字段/17 卷）：`\frac{5}{8}`、`27^{\circ}`、`\sqrt[3]{157464}`、`\begin{aligned}…\end{aligned}` 无 `$`/`$$`（页面显示原始 `\frac`）；图坐标关键点被写坏 `$(70,$ ___$)$`（katex-error）；负数 `$-$3` 在 KaTeX 闭合规则下不成立。
  - **JSON 写回必须保持格式**：`0580_*.json` 由 Python `json.dump(indent=1, ensure_ascii=False)` 生成；实测 Python 往返 **126/126 字节一致**，Node `JSON.stringify(v,null,1)` 会把浮点 `1.0` 写成 `1`（18/126 卷不一致）→ 批量改数据统一用 Python 读改写（见 `tmp/qa-0580/apply_patch.py`：校验 `old` 原文、写前备份、`assert` 往返一致）。
  - 修后复跑 `scan_render.ts`：181 → 1（仅 `\textbf{not}` 嵌套 `\text{}` 的扫描误报，KaTeX 无 error、annotation 正常）。
- **批量节奏与资源**：dev 单实例（127.0.0.1:3000，8GB heap）；Playwright 并发 >2–3 或与 Vision OCR 同时跑会互相拖慢，表现为 hydration 150s 超时、`ERR_CONNECTION_REFUSED`、`[1] <pid> (no json)`（`all-run.txt` 里成批 no json 先查服务，不是卷坏了）。`curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' -m 30 -b <cookie> http://127.0.0.1:3000/paper-check/...` 正常后再跑；`qa_run_one.sh` 对 Timeout/ERR 重试 3 次，失败卷无 json，用 `grep -v -F -f <(ls tmp/qa-0580/full-attempt/*.json | sed 's#.*/##; s/-full-attempt.json//') /tmp/pids126.txt` 生成剩余卷重跑；批量 OCR 用 `xargs -P 2 -n1 /tmp/ocr_one.sh`（缓存跳过，`tmp/qa-0580/ocr/all-ocr.txt` 末尾 `OCR-BATCH-DONE`）。
- **`0580_s24_41` 已迁移为 JSON（2026-12-27 晚）**：原先它是唯一内嵌在 `modules/igclass/server/utils/igcse0580Paper.ts` 的卷（9 题/48 小问），已由 `tmp/qa-0580/build-s24_41-paper-json.ts` 从 TS 源无损生成 `modules/igclass/server/data/papers/0580_s24_41.json`，并在 `paperImport.ts` 的 `PaperFileSpec` 增加可选 `codeBase`（本卷 `"codeBase":"s24-41"`，保持既有 item code `s24-41-qN` / `s24-41-qN@(a)(i)` 与答题记录引用不变）；`seedData.ts` 已移除 `igcse0580PaperQuestionItems()`，TS 文件已删除（备份 `tmp/qa-0580/backup-igcse0580Paper.ts`）。旧 fixture 归档为 `tmp/qa-0580/backup-s24_41-fixture.json`，不再需要 `QA_DATA`/`QA_CODE_BASE` 环境变量；`paper_check_audit.mjs` / `paper_render_check.mjs` 现在默认读取 JSON 的 `codeBase`（仍可用 `QA_CODE_BASE` 覆盖）。迁移后核对：seed 产出 9 个 composite（48 子题、原有 code 与子题行保留）、DB 无重复/残留、`paper_check_audit` pass、`paper_render_check` pass（flags 0）、`paper_full_attempt` 48/48 正例 + 48/48 错例、`grading-audit` 全 0580 5523 条 issues=0。
- **grid `mode:'line'` 负例点踩到坐标轴边界会被网格忽略**（`0580_s26_33 Q21(a)`：负例点选 `(-1,-0.5)` 正好在 `x.min` 上，两次点击只登记一次 → `submit-disabled (answer incomplete)` 的假 `neg-error`）：`gridPlan` 选负例端点必须严格在图内（内缩 0.5 单位，内点不足 2 个才退回全范围），不要把 `neg-error` 直接当判分缺陷，先看该题 figureSpec 的 `x.min/x.max/y.min/y.max`。
- **`overlay-marks-null` warning 的键格式是 `<q>|<part label 去括号>`**（如 `19|`、`25|a`），不是数据缺 marks——`0580_s24_12` 的 q19 part marks=3 在 JSON 中存在；该 warning 只表示 `answers.json` overlay 生成时该 part 的 marks 为空，渲染/判分不受影响，报告里按 warning 汇总即可。
- **负例覆盖必须算术闭合**：每卷 `wrongChecked + negSkipped == autoParts`，`flags` 为空不等于负例跑全。`grid mode:'region'` 若 `regions` 全在 `expectedRegions` 内，旧逻辑抛 `region-all-regions-expected` 被静默跳过（14 卷各漏 1 个小问，`wrongChecked 4150/4164`）→ 现点 `expectedRegions.slice(0,-1)` 真子集；仅 1 个可点区域且即答案时（`0580_w25_11` 10(a)、`0580_s26_22` 12(b)）UI 无错答路径（空选择不完整）记 `region-single-option`，这是唯一允许的 skip 原因。`hotspot` 若 `anyOf` 接受了全部单区域（`0580_s26_33` 5(b)），点两个区域判错。`aggregate.py` 对此有硬判据（skip 原因不在白名单或算术不闭合即 `incomplete`）。

### 0580 自评转换回归

在 modules/igclass 执行 `../../node_modules/.bin/tsx scripts/igcse0580/check.ts`，再执行 `../../node_modules/.bin/tsx scripts/igcse0580/sync.ts` 只读核对。分别记录标准答、反例、答案隐藏、边界和同步冲突。检查小问独立归属与父题并集。保留学生历史记录，真实浏览器抽测与全库组件审核分开报告。

- 0580_m22_22 Q21(a) 接受 35.1 和闭区间 35.05–35.06，拒绝 35.08。
- 0580_w22_21 Q17 对照 QP 第 7 页、MS 第 5 页核对外指数 1/5，校验化简形式，原式不得满分。
- 0580_m22_12 Q14 对照 QP 第 6 页、MS 第 5 页，实画反射和平移并核对原图。旋转另测同中心顺时针 90° 与逆时针 270° 等价，以及错误中心反例。

### 0580 数学 AI 评分

分列规则题、带 maths 的混合题、自评题。paper_full_attempt 的 llmParts（dry 模式为 llmPartsDry） 需另测，不得计入手动题或自动通过数。work-check.ts 核对源图、合成笔迹、隐藏答案、表格边界和规则反例。probe.cjs 使用真实 grade 接口抽测简答、过程分、图文矛盾和部分正确表格，复测步骤见 reports/0580-self-assess-and-tags.md。额外在网页检查 answer 练习提交，确认保留作答与分项反馈。例 0580_w22_11 Q3(b) 平行线不得分，0580_m22_12 Q6 单写 6732 不得方法分。模型离线、低置信度或分项不闭合时要验证未记零分。组件无 issues 不能代替模型实测。

## 14. 0580 全库 LLM 判分（`kind:['ai']` + `maths`）与标签复检（2026-12-28）

- 0580 最新状态：5,523 小问 = 确定性 4,745 + LLM 778（分布在 68 套 2022–2024 卷），legacy `self` 0；778 中有 558 个带 `maths.sheets`（作图/过程作业），27 个 table。`paper_full_attempt.mjs` 已把 `kind:['ai']` 单列为 `llmParts`，只检查 `IgclassMathsWork` 控件存在性（`inspectLlmUi`），不混入 `autoParts` 正反例闭合；LLM 判分用独立 `llm_audit.mjs` 对 68 套每套抽样 1 题，走真实 `/api/igclass/answer`（`practice:true`）正例（explanation+officialAnswer，范围型参考答案需换成合法具体答案）与反例（`999991`），rate limit 30/min（并发 2 + 窗口节流，502/429 重试）。
- `aiGrader.ts` 数学判分（`images !== undefined`）的 `validCredits()` 曾强制要求 `confidence` 字段：部分模型响应只返回合法一致的 `score`+`credits` 但省略 `confidence`，会抛 `Uncertain or inconsistent mathematics assessment` → HTTP 502。修法：`confidence === undefined` 时接受，仅在提供时校验 0.65–1；复测 `0580-w23-13-q18`、`0580-m24-22-q18` 反例 200/correct:false，LLM 抽样 68/68 正反例通过。另 3 个 `mathsRules.ts` 精确规则题（`0580-m22-12-q6`、`0580-w22-11-q3@(b)`、`0580-m22-32-q1@(b)(i)`）正反例直接走 rule，`ai.rule=true`。
- 0580 标签全量规则校验脚本 `tmp/qa-0580/validate_tags_0580.py`（答案/解析/题干语义线索 + 编码表并集）：重点拦截 `E6.4` 被 `costs`/圆的 `tangent` 命中、复利误标 `E1.17`（应 `C1.13`）、圆角定理误标 `E4.8`（应 `E4.7`）、普通未分组统计误标 `E9.3`（应 `C9.3`）、箱线图误标 `E9.6`（应 `E9.3`）、`E7.*` 向量子类混用、`C9.1` 漏标 tally/双向表等；修改 200 小问/78 套后校验 0 problems。
- `answers.json` 的 `marks:null` 可按 JSON 顺序对齐回填（保持单行 `json.dumps(ensure_ascii=False)` 格式并备份），重跑对应 render-check 后 `overlay-marks-null` 清零；`overlay-fallback` 仍是已知定位 warning。修改 markscheme 等非 sync.ts 覆盖字段时记得同步子题与父 composite 行 DB payload（`sync.ts` 不会自动回写 markscheme）。
- 批量注意：并发 2 跑 127 套 full-attempt 约 1–1.5 小时；每 12 套一批更新进度；`qa_db_snapshot restore+verify` 必须在所有负例/LLM 测试后执行；本轮实际 restore 清理 4,803 mistakes 行并 verify 通过。

- 0478 分诊时核对 multipleChoice 的实际导入类型，通用 other 不能直接当作非规则题。搜索 MS 的 removed from the question paper，库内仍列分的撤题要单列。

## 15. 图文混排 content 口径（2026-12-30 迁移 + 脚本补齐）

原卷展示图现在直接写在题干 content（`part.text` / `question.stem`）的 Markdown 里；`figure` / `stemFigure` / `figureFirst` / `stemFigureFirst` / `figureFrom` 已从 JSON/DB 清零（历史段落里仍可能提到，按“历史核对依据”读）。**审核「有图」判定 = content 含 `<svg>` / `<img>` / `![alt](url)`**，或交互答题画布 `figureSpec` / `part.figure`（drawing grid/venn/hotspot/dial/numberline、fill slots、short_answer maths）。

- 图的形式：内联 `<svg …>…</svg>`、外链 `<img src="/igclass-assets/papers/<pid>/<file>.svg">`、Markdown `![alt](url)`；单独成段=块级居中，与文字同段=内联。
- 共享图只在 `question.stem`（或首次出现的小问 `part.text`）写一次；小问专属图写在该小问的 `part.text`。
- 脚本如何判（2026-12-30 已补齐）：
  - `audit_subject.py`：`needsDiagram-without-figure` 按“整题 content 有图”豁免（含兄弟小问共享图），0580 1883 → 8。
  - `figure_provenance_audit.py`：`figure-missing` / `figure-spec-replacement` 计入 content 图；0580 figure-missing 1577 → 37、spec-replacement 147 → 31。
  - `stem_figure_audit.py`：改写为 content 版只读对比（content stem 图块位置 vs OCR）：`ok` / `figure-only` / `content-order-mismatch` / `manual`；不再写 `stemFigureFirst`，无 `--apply`。
  - `figure_order_audit.py`：改写为 content 版（part.text 图块位置 vs OCR）：`ok` / `content-order-mismatch` / `manual`；不再写 `figureFirst`，无 `--apply`。
  - `mk_review_report.py`：`own_img()` 按 content Markdown 块顺序推「图文顺序」列；「图片」列区分 无图 / 原卷矢量裁图 / 交互答题区（content 内嵌图）。
- 手工核对：对照 `/paper-check` 的 DOM 顺序（文字→图→文字）与原卷 QP；图在上/段间/下必须与 content 中块位置一致（`content-order-mismatch` 才需改）。
- 遗留项：`grading-audit` 的 `diagram-review` 仍只认旧 figure 字段（内嵌 SVG 误报，需人工定性）；`validate_paper.py` 的 figure 字段循环只查旧字段（content 内嵌 SVG 的 XML/体积校验在 `migrate-figures-to-content.ts` 里做）。

### 16. 手绘 SVG（content 篇）批量修复记录（2026-12-30 晚）

- 72 条 content 手绘（+1 stem 手绘 s24_41 Q6，共 73 命中）修完：
  - **A 类 29 条**：同题已有 PDF 裁图（`figure` 字段 / stem `<svg>` / 外链 `<img>`），按 bbox IoU≥0.5 复用其 markup，替换 `part.text` 里的手绘 svg（不新建文件）。
  - **B 类 44 条**：无同题裁图 → 用「drawings 聚簇 + 短标签」bbox 从 QP 整页 SVG 重裁（`svgcrop.extract`，>200KB 走外链 `public/papers/<pid>/q<qn>_<lab>_fig.svg`）。
    - 算法：`clusters_of`（drawings 过滤 页面大块/细碎噪点，按 y 近邻 18pt 聚簇）→ 按 `[data-active-question]` 无 anchor 时取与 overlay `anchor.y` 最近的大簇（过滤 40×25 以下的角标 cluster）→ `grow_bbox`：外扩 pad 5；只收「整行 short label」：宽 14–130、长≤30、非 4 词以上句子、非 `(a)/[1]` 号；**y 与簇重叠±8pt 的轴标签收；簇上下方的行只收 `^[−-]?\d+(\.\d+)?$` 单数字刻度**；grow≤16。
    - 跨页：part 自己的 page 找不到簇 → 本题其它 page 找，按 viewBox 宽高比与手绘 svg 的宽高比最接近的簇（s25_32 Q12(a)(i)・s26_42 Q8(c)・s26_43 Q11(c)）。
  - 校验：全量 `validate_paper.py` 的 `content <svg>` 命中 88→0；`figure_provenance_audit` 的 `svg-hand-authored` 73→0；`audit_subject` 不变（8 条 needsDiagram 是文字/表格题）。DB 同步：`seedPapers()`（`tsx --tsconfig .nuxt/tsconfig.server.json`，靠 mtime 增量重 seed；DB 现在是 `content` 列，旧的 `sync-figures-content-db.ts` 用 `title` 列已失效）。DB 查 `tags->>0 like '0580_%' and content ~ '<text'` = 0。
  - 备份：`/tmp/backup-hand-recrop/<pid>.json`（A 前）/ `.json.B_class`（B 前）。
- 教训：`find_figure_bbox` 对「整页多个图形/图文混排」会过宽；`clusters_of` 聚簇有时会把整页的大块（W-60）滤掉造成空；anchor.y 是答案线不是图位置（取最近大簇 + 宽高比匹配最稳）；garbled 字体（Symbol）会让一个句子的每个字符成一个 span，`_line_is_short_label` 要按整行文本判断并拒单字符碎片，否则会把题干行圈进图。
