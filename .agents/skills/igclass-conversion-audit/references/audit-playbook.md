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

- `reports/<SUBJECT>-inventory.json`：卷数/题数/小问/分值、按年与卷型、`specTypes`（`ai`、`choice`、`fill-regex`、`fill-multi`、`fill-numeric`、`matching`、`select`、`computing`、`chemistry:*` 等）、配图格式、`issues`、`aiCategories`、`shortCleanOneMark`。
- `reports/<SUBJECT>-issue-list.csv`：`paper,question,label,marks,issue,detail`，含文本缺陷、结构/图/选项问题、超长 MS。
- `reports/<SUBJECT>-ai-triage.csv`：每条 AI 小问一行，含通用初筛 `category`、`official_len`、`short_clean_1mark`、`text_flags`、`official_preview`。

## 1. 覆盖与结构

- 源卷目录约定：`modules/igclass/papers/igcse_<code>|alevel_<code>/<年份>/<MonthYear>/*_qp.pdf` 与同名 `_ms.pdf`。JSON 在 `modules/igclass/server/data/papers/<code>_<session><yy>_<paper>.json`（`m`=March，`s`=June，`w`=November）。
- 先核对源 `_qp.pdf` 数 = JSON 数；再按年/场次/卷别核对。已见合法缺口：`0620` 2023–2025 11 月场各 17 卷（源目录没有 51 卷 PDF）；`0478` 2026 年 3 月只有 12/22、6 月为 11–13/21–23；`0625` 2026 年 3 月仅 62。不要按“完整考试日历”补卷。
- 每卷核对：`questions[].number` 不重复；同一题 `parts[].label` 不重复；卷总分与 QP 封面/MS 一致。`0620` 参考值：选择题 40；理论 80（`0620_m26_32` 为 79，因 3(d)(iv) 撤题）；实验 40。其他学科以原卷为准。
- 小问级结构：0 个空 `answerSpec`；选择/多选选项数与 `choice.answer` 范围合法；非选择题 `officialAnswer` 不空；`needsDiagram=true` 必有 `figure`，以 `Option A–D` 占位的选择题必须有图（图可能承载选项文字）。
- 配图格式：inline `<svg>`、`<div>…<svg>`、Markdown 图片、`<img>`；检查外部 `/igclass-assets/...` 路径在 `public/` 下存在。静态存在不代表视觉正确，需按需截图/抽检。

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

**不应算缺陷的误报（已核对）**：

- `raw-bold` 命中 `********` 密码掩码、`4**4` 图案、`"****"` 字符串；
- `raw-heading` 命中代码块里的 `# denotes a denary number`；
- `undefined` 是题干正常技术词；
- `label-missing` 命中 synthetic label（`Answer`/`(a)`/`(1)` 未在 section innerText 独立出现），不影响判分；
- `hydration mismatch` 是 console 告警，页面和揭晓可正常；
- `overflow` 要区分真正的题目横向溢出与 `pre.cb-code` 的 `overflow:auto` 内部滚动。

## 4. 判分类型与 AI 分诊

- 读 `paperImport.ts` 的映射：`answerSpec.choice` → `single_choice`；`kind:['ai']` → `short-answer` + `aiRubric`；`blanks` + `kind:['regex']` → `fill`；`exact` → 真值表 `fill`；`computing`/`matching`/`select`/`construction`/`hotspot`/`numeric` 等按各自代码路径；化学 `rubric.chemistry.kind` 见 `types/chemistry.ts`。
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
