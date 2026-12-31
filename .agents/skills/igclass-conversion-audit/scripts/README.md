# 真题审核工具 v8

现行标准见 [SKILL.md](../SKILL.md)。先读 PDF 建立预期，再比较数据库和真实交互。原卷提取不等于核对，数学告警需要回读 PDF，常规操作不留截图。

## 按卷运行

在仓库根设 S=.agents/skills/igclass-conversion-audit/scripts，P 为卷号。用 python3 "$S/mk_review_report.py" "$P" --init --dependency QP路径 --dependency MS路径 --dependency 数据库快照路径 初始化。可重复传 --dependency。默认清单保存在 tmp/qa-学科/v8/卷号/review.json，已有记录不会被覆盖。新版本用 --ledger 指向新路径。

每个 parts[题号及标签].checks 包含 source、marks、metadata、structure、positive、negative、blank、variants、rubric、explanation、desktop、touch、preview、api、human。记录示例为 `{"negative":{"status":"fail","evidence":"MS 第8页要求最简，4/6 实得3/3"}}`。状态可选 pass、fail、pending、review、na。没有证据按未验证处理。notes 可写整卷发现与测试限制。仅当原始资料、测试和题库版本都相符时才复用。渲染时重新传入 --ledger，省略 --init。

浏览器稽核使用 QA_COOKIE 会话文件。paper_full_attempt.mjs 默认走真实接口，仅限授权隔离账号。只读时使用 `QA_LOCAL_ITEMS=快照路径 node_modules/.bin/tsx "$S/paper_full_attempt.mjs" "$P"`，快照为本卷 igclass_items 的 id、code、type、payload 对象数组，包含父行。拦截提交，不验证服务端，拒绝 AI 和跨问依赖。QA_TOUCH=1 使用触屏模拟，QA_PREVIEW=1 仅测独立预览，QA_ONLY_Q=7,16 局部重测。各模式写入独立子目录，局部重跑前保留完整结果。复杂公式会注入 LaTeX，部分拖拽仍用鼠标，勿报告为全程手指输入。

所有 `tmp/` 产物按试卷学科前缀落到 `tmp/qa-<SUBJ>/...`（`SUBJ = pid.split('_')[0]`；0580 仍是 `tmp/qa-0580/`，兼容旧报告）。OCR 缓存默认 `tmp/qa-<SUBJ>/ocr/<pid>.json`，可用 `QA_OCR_DIR` / `--out-dir` 覆盖。

## 一、原卷取图 / OCR

| 脚本 | 作用 | 用法 | 产物 |
|---|---|---|---|
| `source_pdf_extract.py` | **直接从原卷 QP/MS PDF 抽取每题图文**（不截图）：按 overlay `qp/ms rects` 定位；QP 逐行 OCR 文本（Vision 缓存）+ 矢量图形统计（drawing 数/墨迹 bbox）+ NOT TO SCALE 检测；MS 文本层优先/无文本层页 OCR，输出 Answer/Marks/Guidance 逐行文本 | `python3 …/source_pdf_extract.py <pid> [q1,q2,...|all]` | `tmp/qa-<SUBJ>/pdf-source/<pid>-q<N>.json`（`version:'v6-pdf-source'`，`qp_text`/`ms_text`/`figures`/`not_to_scale`/`flags`）+ stdout 打印 QP/MS 文本；有 flag 退出 1 |
| `pdf_ocr.py` + `ocr_page.js` | macOS Vision OCR（accurate 档）渲染原卷 PDF 为带坐标行，缓存给图文顺序脚本 | `python3 …/pdf_ocr.py <pid> [--force] [--pages 3,4] [--out-dir ...]` | `tmp/qa-<SUBJ>/ocr/<pid>.json` |

## 二、静态审计（JSON / DB，无需浏览器）

| 脚本 | 作用 | 用法 | 产物 |
|---|---|---|---|
| `audit_subject.py` | 题库盘点 + 缺陷候选（needsDiagram、标签、结构等） | `python3 …/audit_subject.py --subject 0580` | `reports/<S>-inventory.json`、`-issue-list.csv`、`-ai-triage.csv` |
| `explanation_standard_audit.py` | 解析分步标准（`**Step n:** … **Answer:**`、步数、数值对账） | `python3 …/explanation_standard_audit.py --papers 0580 --report reports/0580-explanations-standard.json` | 报告 JSON，errors=0 才放行 |
| `markscheme_math_audit.mjs` | markscheme KaTeX/裸 LaTeX/`$` 奇偶/纯文本数学 | `node …/markscheme_math_audit.mjs --subject 0580 --out reports/0580-markscheme-math.json` | 报告 JSON |
| `metadata_audit.mjs` | tags/难度/分数一致性（读 DB） | `node …/metadata_audit.mjs --subject 0580 [--out ...]` | 控制台 + 可选 JSON |
| `figure_provenance_audit.py` | 图形来源/保真候选（手绘、坏 stroke、裁切、图缺失、spec 替代、content 图） | `python3 …/figure_provenance_audit.py --subject 0580 --out reports/0580-figure-audit.json` | 报告 JSON |
| `figure_order_audit.py` | part content 图文顺序 vs 原卷 OCR（候选队列） | `python3 …/figure_order_audit.py <pid...>` / `--all-s26` | `tmp/qa-<SUBJ>/figure-order/<pid>.json` |
| `stem_figure_audit.py` | question.stem 图文顺序 vs 原卷 OCR（候选队列） | `python3 …/stem_figure_audit.py <pid...>` / `--all-s26` | `tmp/qa-<SUBJ>/stem-figure-order/<pid>.json` |
| `stem_text_audit.py` | (a) 前共享文字是否残留在 part(a)（OCR 对照） | `python3 …/stem_text_audit.py <pid...>` | 控制台候选 |

> 必跑但不在本目录：`igclass-paper-conversion/scripts/validate_paper.py <paper.json>`、`modules/igclass/scripts/grading-audit/run.ts <SUBJECT>`、`modules/igclass/scripts/grading-audit/verify0606.ts`、`modules/igclass/scripts/grading-audit/audit0606Validity.ts`。

## 三、浏览器 / 交互回归（需要 dev + `QA_COOKIE=/tmp/qa<SUBJ>.cookie`）

| 脚本 | 作用 | 用法 | 产物/退出码 |
|---|---|---|---|
| `paper_check_audit.mjs` | 页面基础体检：title 残留、`<hr>`、900px 窄屏裁切、practice 提交抽样、右栏 overlay chips、curve 平滑、逐小问 explanation | `QA_COOKIE=... node …/paper_check_audit.mjs <pid>` | JSON，`pass` |
| `paper_full_attempt.mjs` | 全卷真实 UI 正反例作答（practice；含 fill/select/grid/venn/transform/drawing 等） | `QA_COOKIE=... node …/paper_full_attempt.mjs <pid>`，`QA_ONLY_Q=1,2`、`QA_DRY=1`、`QA_SHOTS=1` | `tmp/qa-<SUBJ>/full-attempt/<pid>-full-attempt.json` |
| `render_residual_check.mjs` | 渲染残余项兜底：KaTeX/原始 LaTeX、破图/SVG 不可见、裁剪、越界、控件重叠、Submit 被遮、grid 过小/被挡、Symbols 条位置 | `node …/render_residual_check.mjs <pid> [q1,q2,...|all]` | `tmp/qa-<SUBJ>/render-residual/<pid>-q<N>.json`（+ 有 flag 时 png），有 flag 退出 1 |
| `qa_db_snapshot.mjs` | 批量作答前后 DB 快照/恢复/校验（`igclass_mistakes` 等） | `node …/qa_db_snapshot.mjs snapshot|restore|verify` | `tmp/qa-db-snapshot.json` |
| `dev_guard.mjs` | 轮询 `/api/health`，失败自动重启 dev | `node …/dev_guard.mjs`（后台） | 日志 |

## 四、报告

| 脚本 | 作用 | 用法 | 产物 |
|---|---|---|---|
| `mk_review_report.py` | 按证据清单生成逐题审核报告，检查版本 | `python3 …/mk_review_report.py <pid> [--ledger 文件]` | 题库同名 md |
| `ms_checklist.py` | MS 逐题对照清单（officialAnswer vs MS Answer 行、缺解析/缺 MS 标记） | `python3 …/ms_checklist.py <pid...>` / `--all-0580` | `tmp/qa-<SUBJ>/ms-checklist/<pid>.md` |
| `item_issue.mjs` | 题目审核问题标记：写/查/删 `igclass_item_issues`，管理员题卡右上角显示 ⚠ 图标并可点击查看、删除 | `node …/item_issue.mjs add <code|id> "问题" …` / `list` / `fix <id>` / `clear <code|id>` | 控制台；修复后 `fix/clear` 删记录即图标消失 |

## 五、2026-12-31 删除（错误 / 多余 / 被取代）

| 脚本 | 删除原因 |
|---|---|
| `dual_view_check.mjs` | 2026-12-31 v7 取消截图：原卷图文改由 `source_pdf_extract.py` 直接从 PDF 读取（不再起浏览器、不再生成 QP+MS 裁图列）。 |
| `paper_render_check.mjs` | 依赖旧多 section 页面与 `.pcv-page` 选择器；在单题视图下直接失败（实测 `sections 0 != 29`、`locator('.pcv-page')` 超时）。功能已被 `paper_check_audit`（页面专项）、`paper_full_attempt`（真实作答）、`render_residual_check`（渲染残余项）覆盖。 |
| `llm_audit_0580.mjs` | 只扫 `0580_*.json` 的 `kind:['ai']` 小问，但 0580 现存 **0 个** AI 判分小问（已迁移到 drawing/grid 规则），且硬编码 `/Users/oldmoon/...` 绝对路径。其他学科（0610/0460/0620/0455/0625/9618/0478/0510/0509）的 AI 题抽样待补通用版（按 `paper_full_attempt.mjs` 的 `llmParts` 清单直连接口）。 |
| `_m2642/paper_full_attempt_m2642.mjs` | `paper_full_attempt.mjs` 的旧副本（backdrop grid 定位等已合并进 skill 版）。 |
| `__pycache__/` | Python 运行产物。 |
