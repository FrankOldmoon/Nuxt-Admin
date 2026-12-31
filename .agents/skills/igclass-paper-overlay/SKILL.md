---
name: igclass-paper-overlay
description: 把 IGCSE 各科真题的 QP 页面预渲染为 gzip SVG，用每题 JSON 把 MS 答案与详细解析叠加到 QP 上（paper-check 管理员对照页），并按题生成 QP / MS 的 SVG 裁剪区域（part.qp.rects / part.ms.rects；左栏题号切换单题、右栏上下显示该题 QP 与 MS 截取）。适用于：清理旧年份真题、批量生成 `<paperId>.answers.json` + SVG 页、批量生成各科 `part.qp.rects`（build_qp_regions.py）、新增/修改 SVG 叠加渲染器与解析弹窗、扩展到 0455/0460/0478/0509/0510/0580/0606/0610/0620/0625 等全部 IGCSE 学科。
---

## 课程生产交接 v1

按[总控流程](../igclass-course-production/SKILL.md)、[当前验收标准](../igclass-course-production/references/standards.md)与[证据格式](../igclass-course-production/references/evidence.md)交接。旧批次数字、旧版页面结构和抽样经验仅供复现，冲突时采用当前标准。

接收逐小问清单与源 PDF，按卷号、题号、标签直接对照 QP 印刷分与 MS 分项。叠加页、题库与数据库同值仅证明一致性。缺失分值不得直接从同一待核题库抄回并宣告通过。交出逐题锚点、图文定位、页码和分值差异表。浮动锚点单列复核，修正后重跑受影响卷。

# IGCSE 真题 QP 转 SVG 并叠加 MS 答案

`/paper-check/<subject>/<paperId>` 当前形态（2026-12-29 起）：
- **左栏**：顶部固定题号栏（1..N，`data-qnav`，当前题 `aria-current="true"` 高亮），下方只渲染当前选中题（`data-active-question`），整栏不滚动（单题内容过高时仅题卡内部滚）。
- **右栏**：按当前题上下接续显示 ① **QP 截取**（该题 `part.qp.rects` 对应的页 SVG 裁剪，`data-qp-crop`；同一题跨页则多张）；裁剪框内按 anchor 叠 MS 答案 chip（`data-answer-chip`），**默认隐藏**，工具栏 `data-toggle-answers`（Show/Hide answers）切换；点 chip 或「解析」弹窗看答案/详细解析/评分说明（弹窗内仍用 `ms.rects` 裁剪 MS 原文）。② **MS 截取**（当前题所有 part 的 `ms.rects` 按页合并成整题区域，`data-ms-crop`）。
- **兜底**：当前题在 overlay 里没有任何 part（未生成 overlay 的学科/卷）→ 右栏退回旧版 `paper-viewer.js` 整页 QP SVG + 可拖 chip viewer；有 parts 但无 `qp.rects`（尚未跑 `build_qp_regions.py` 的卷）→ QP 区显示「该题暂无 QP 截取区域数据」+ MS 截取仍显示。新布局生效时不加载 `paper-viewer.js`。
- 所有命令在仓库根执行。

## 产物（位于 `modules/igclass/papers/<学科>/<年>/<场次>/`，已被 .gitignore 忽略）

- `<paperId>.answers.json`：`{ id, title, style, pageCount, pages[{w,h}], parts[], stats }`，part 字段：
  `q, label, marks, answer, explanation, notes, page, anchor{kind:'line'|'marks'|'float',x,y,w,h}, fallback`，可选 `ms?: {rects:[...]}`（build_ms_svg.py 写入）、`qp?: {rects:[...]}`（build_qp_regions.py 写入）；rect 统一为 `{page(1-based), x0, y0, x1, y1, w, h}`，w/h 为该页完整尺寸。
  - `line`：QP 虚线答题行/文字 run，chip 落在行内，超出向上换行；
  - `marks`：只有 `[n]` 分值的作图/选图题，chip 从该分值标记向左展开；
  - `float`：定位失败兜底（`fallback:true`），默认落在题目起始行右侧；同一行多个 part 依次下移。
- `<paperId>_svg/pNN.svg.gz`：QP 每页 `get_svg_image(text_as_path=True)` 的 **gzip 压缩**（必须真实 gzip 头 `1f 8b`，不能是 zlib 原始流）。
- 管理端接口（已就绪，所有学科通用）：
  - `GET /api/igclass/admin/paper-answers/:paperId` → `<paperId>.answers.json`
  - `GET /api/igclass/admin/paper-svg/:paperId/:page` → `pNN.svg.gz`（响应头 `Content-Encoding: gzip` + `Content-Type: image/svg+xml`，缺 gzip 头浏览器 `naturalWidth=0`）
- 固定前端脚本：`modules/igclass/public/paper-check/paper-viewer.js`（`/igclass-assets/paper-check/paper-viewer.js`），由 `modules/igclass/pages/paper-check/[subject]/[paperId].vue` 挂载；解析弹窗由 Vue 用 `renderIgclassMarkdown` 渲染。修改 `paper-viewer.js` 后须把页面里的 `?v=` 版本号 +1（public 资源缓存 30 天）。
- **答案框拖动与 MS 原文截图**（2026-12-28；仅旧版整页 viewer 兜底时生效，新裁剪布局的 chip 在 QP 截取上、默认隐藏、不可拖、贴底钳制）：
  - `paper-viewer.js` 的 chip 支持 pointer 拖动（<5px 视为点击打开弹窗，≥5px 为拖动），位置按 sheet 百分比存 `localStorage`（key `pcv-pos:<paperId>`）；`relayout()` 只自动排布非手动 chip，手动 chip 固定不推挤；工具栏「重置位置」调 `viewer.resetPositions()` 清空恢复。
  - MS 原文 SVG 生成脚本：`python3 .agents/skills/igclass-paper-overlay/scripts/build_ms_svg.py --papers 0580_s26_11`（或 `--subjects igcse-0580,igcse-0610` / `all-igcse`，递归发现 `**/*.answers.json`）。产出 `<paperId>_ms_svg/pNN.svg.gz`（MS 含行表格页，`text_as_path=True`），并在 `<paperId>.answers.json` 每个 part 写入 `ms.rects[{page,x0,y0,x1,y1,w,h}]`（合并跨行/跨页延续行；匹配顺序：精确标签 → 单小问裸题号 `8`↔`8(a)` 等价 → 同题剩余按序 zip）。MS PDF 也支持三套命名（与 `build_qp_regions.py` 的 `find_qp_pdf` 相同：`{code}_{session}_{comp}_{kind}`、`{code}_{session}_{kind}_{comp}`、`{code}{comp}_{year}_{Month}{year}_{kind}`，大小写不敏感，第三套校验年份/月份，`kind='ms'`）。首次改写某卷前备份原 JSON 到 `tmp/qa-<学科>/backup-answers-ms-batch-20261229/`（已存在不覆盖）；未匹配到任何 MS 行（`[skip]`）的卷不写 JSON、不建 SVG 目录。
  - 接口 `GET /api/igclass/admin/paper-ms-svg/:paperId/:page`（`image/svg+xml` + `Content-Encoding: gzip`）。弹窗顶部用 CSS `aspect-ratio` + 绝对定位 `<img>` 裁出该行，`msFullPage` 可切整页，点图新标签开矢量 SVG，另有打开 MS PDF 对应页按钮；未跑脚本的卷显示兜底提示。
- 学科列表/上一套下一套由 `paperPdf.ts` 的 PDF 索引自动发现；新增 JSON/SVG 文件后无需重启/seed。

## 生成命令

```bash
# 1) 导出 DB 解析（全部 IGCSE 学科，也可只跑 0580）
node .agents/skills/igclass-paper-overlay/scripts/dump_db_explanations.mjs /tmp/db_expl.json

# 2) 生成：默认 0580；igcse-other=其余 9 科；all-igcse=全部；也可逗号列 slug
python3 .agents/skills/igclass-paper-overlay/scripts/build_overlay.py \
  --explanation-dump /tmp/db_expl.json --subjects igcse-other
# 可加 --papers 0620_s26_11,0610_m22_12 只重跑；--no-svg 仅重写 JSON

# 3) 静态体检（全部学科：缺页/空答案/越界）
python3 .agents/skills/igclass-paper-overlay/scripts/verify_overlay.py
```

- 含 JSON 的 digitised 卷：跳过慢速 MS 表格解析，答案/marks 取 JSON，`explanation` 取 DB dump（key 为 `q@label`，单小问为 `q`）。
- 无 JSON 的 PDF-only 卷：解析 MS 表格取 `Question/Answer/Marks/Guidance`。
- **0510 特例**：其 JSON 按 Exercise 序号分组、题目号/小问写成 `8(a)`，与 QP 印刷题号不一致；因此 0510 一律忽略 JSON，按 MS 表逐题取答案/notes。DB 解析 key 用 `@8(a)` 后缀匹配；其余题目只有 notes。

## 按题 QP 裁剪 `qp.rects`（build_qp_regions.py，可复用到其它学科）

### 产物与命令
- 写入 `<paperId>.answers.json` 每个 part：`part.qp = { rects: [{page,x0,y0,x1,y1,w,h}] }`（同一题所有 part 的 rects 相同；区域 = QP 该题内容区，可跨页多张，按 page 升序；`w/h` 取 `pages[page-1]`）。
- 命令（仓库根）：
  ```bash
  python3 .agents/skills/igclass-paper-overlay/scripts/build_qp_regions.py --papers 0580_m26_42
  python3 .agents/skills/igclass-paper-overlay/scripts/build_qp_regions.py --subjects igcse-0580
  ```
  `--subjects` 支持逗号列表 / `all-igcse`。备份目录按学科取 `tmp/qa-<学科>/backup-answers-qp-batch-20261229/`，已存在不覆盖。检测/校验不过的卷不写文件并打印 `[skip] <paperId>: <原因>`；退出码仍为 0。
- 写前自动校验（任一不过即 skip，不写）：主 rect 高度 ≥24；同页相邻题 rect 不重叠；每个 part 的 anchor 落在其 rect 内（`rect.y0-1 <= anchor.y <= rect.y1` 且 `anchor.y+anchor.h <= rect.y1+8` 且 `x0<=anchor.x<=x1`）；rect 不得覆盖页脚文字（`rect.y1+1 <= footer_span.y0`）。

### 人工核对与锚点冲突（2026-12-30）

全 IGCSE 的 QP 覆盖 975/975 套，MS 覆盖 974/975 套。`0606_s26_23` 无 MS，已按独立推导清单入库（QP-only），overlay 的 25 个小问均使用 fallback 和 QP rects，无 `ms.rects`。混淆字体的未映射 CID 169 可能把 x 误读为 ©（本卷 QP 3、6），页脚关键词检查应关闭 PyMuPDF 的 `TEXT_USE_CID_FOR_UNKNOWN_UNICODE` 并核对渲染页。通用脚本因锚点跳过时，可按 PDF 逐页 2 倍渲染核对印刷题号、正文、续页和页脚。若 overlay 页码或坐标有误，保留原始字段，只在未通过上述落点检查的非 fallback、非 float 小问上写 `part.qp = { rects: [...], anchorConflict: true }`。标记与 rects 同级，按小问判断，其余小问省略该键。冲突仅标记，不阻塞已核对的题区，仍严格检查范围、高度、重叠及页脚。冲突小问可能不显示答案 chip。详见 `tmp/qa-0580/codex-unresolved-report.md`。

### 题号检测（三级依次尝试；其它学科照此调）
- `answers.json.style` 不可靠（0580_w25_33 标 readable 实为 AllAndNone 混淆），A/B 两级都要试。题号扫描 y 下界用 `0.068H`（A4 有题号 y0≈58.2 略低于 0.07H）。
- **A 可读数字词（words）**：对 page 2..末页取 `get_text('words')`，收集 `re.fullmatch(r'\d{1,2}', word.strip())`、`40<=x0<=80`、`0.07H<=y0<=0.93H`、`(y1-y0)<22` 的词；按 x0（±1.2 容差）聚类取数量最多的列，按 (page,y0) 排序：数字序列恰为 `1..n` → tokens；恰为 `1..m`（m≠n，answers 的 q 编号 ≠ 印刷题号，如 0580_m24_22 的旧情形）→ 印刷区域模式（按 m 个印刷题生成 m 个区域，各 part 按 anchor 中心落在哪个区域归属）。A4（595×842）可读卷题号在 x≈49.6（普通数字单词；两位数仍能被 words 拆开）；Letter 可读变体在 x≈72.4。
- **B 混淆 span**：`get_text('dict')` span，`70<=x0<=74`、`4.5<=(x1-x0)<=14`、`0.068H<=y0<=0.93H`、text 非空；扫描 `min(part_pages)..末页`（部分卷题目起始页没有 anchor，只扫 part_pages 会漏；首页/公式页在 min(part_pages) 之前自动跳过，避免公式页顶点误检）；数量必须 == n，差 ±1~2 也不要猜，直接 skip。宽度上限取 14：子标签组合（如 `(b)(i)`）宽度会到 15.3~15.9，必须剔除。
- **C 失败** → skip 并打印 readable/obf 计数，供人工诊断（再改检测列/宽度/几何重跑）。

### 每题区域几何（按纸张 W/H 参数化，不写死 612/792）
- `Y_LO=0.07H`、`Y_HI=0.93H`。
- 内容 items：文本 span 满足 `x1>44`（排除左侧竖排边注）、`Y_LO<=y0<=Y_HI`（**只判 y0，不要加 y1 上限**：A4 行盒底边 y1 可到 ~794）、text 非空，并排除页脚文字模式 `©|UCLES|Turn over|Local Examinations|0580/\d{2}|University of Cambridge|Cambridge Assessment`（A4 旧卷 y0≈779.9 的 “Local Examinations Syndica…” 页脚会混进正文）；drawings 跳过 `x0<44 / x1>W-40 / width>0.7W / height>0.7H` 的整页框，保留 `y0>=Y_LO-2 && y1<=Y_HI+4` 的；images 同 x 规则且 `y0>=Y_LO, y1<=Y_HI`。
- 区域 x 范围全卷统一：`RX0=max(0,floor(min content x0)-8)`、`RX1=min(W,ceil(max content x1)+8)`（Letter≈64..548，A4≈41..557）。
- 顶部：起始页中 `sy-16<=y0<sy && y1>sy-2` 的块（分式分子/上标）纳入，`top=min(sy, 这些块 y0)`，`y0_rect=max(0,top-2)`；该条件天然排除页眉（页眉 y1≤56.1）。同页下一题的上限用“下一题展开后的顶部 − 4”。
- 底部：`limit = 同页下一题 ? 下一题顶部−4 : H`（不要用 Y_HI 当 limit，会切正文底边）；`content_bottom = max(y1)` of 本题内容块；`y1 = min(limit, content_bottom+6)`；再取 `next_below_y0 = 该页所有文本/drawing/image（仅做 x 过滤）中 y0 > 最后内容块 y0+2 的最小 y0`（页脚或下方任何元素），`y1 = min(y1, next_below_y0-3)`，保证 rect 底部在页脚上方 ≥2pt。
- 续页 / 后续页：`band = 内容块 with y0 < 下一题顶部−4`（最后一题到末页），`y0=max(0,min−2)`、`y1=min(limit,max(y1)+6)` 再加同样的 next_below 约束；高度 <24 丢弃（起始主 rect <24 判失败）。rects 按 page 升序。
- 页脚位置因卷而异（A4 2024+：`[Turn over` y0≈793.2、`© UCLES` y0≈797.0；Letter 2025：y0≈746.1/751.7；2026：738.3），不要写死这些数字，靠 next_below_y0 机制即可。

### 其它学科复用步骤与验证
1. `python3 .agents/skills/igclass-paper-overlay/scripts/build_qp_regions.py --subjects igcse-<学科>`，看 `processed / skipped` 与每条 skip 原因。
2. 校验：`tmp/qa-0580/verify_qp_regions_batch.py` 加 `--subjects all-igcse`，按学科统计 `anchor_conflicts`（卷数/小问数），检查 anchor 覆盖(+8)/范围/重叠/页脚覆盖，应为 `violations: 0`；`python3 .agents/skills/igclass-paper-overlay/scripts/verify_overlay.py --subject igcse-<学科>` 保持 `total problems 0`。
3. 页面抽查 `/paper-check/igcse-<学科>/<paperId>`：左栏题号切换唯一高亮、每题 `[data-qp-crop]` 数 = 该题 `qp.rects` 张数、`[data-ms-crop]` 数 = 按页合并张数、图片 `naturalWidth>0`、无 console error、裁剪底部无页脚残影。
4. 其它学科常见差异（首跑 skip 时逐卷看）：多栏/表格版式、题号不在 x 40–80、题号与分值列混排、扫描图页（无文字层）、跨页小问等；改检测列/宽度或几何后重跑，宁 skip 不硬塞。
- **0580 批量结果（2026-12-29）**：127 套 processed 121 / skipped 6。skip：`0580_s25_33`、`0580_m25_32`、`0580_w25_11`、`0580_w25_31`、`0580_s26_21`（混淆题号候选数与题数差 1，无法可靠消歧）、`0580_w25_33`（Q20 为“题目已删除”单行说明，主区域 <24pt）。备份 `tmp/qa-0580/backup-answers-qp-batch-20261229/`（121 份）。

### 全学科 MS 原文截取批量结果（2026-12-29，`part.ms.rects` + `<paperId>_ms_svg/`）
- 其余 9 科 848 套：with ms 828 套，匹配 part 23574/25209（93.5%），新生成 MS SVG 页 4400；0580 既有 127 套不变，合计 with ms 955/975 套、part 匹配 28816/30732（93.8%）。验证脚本 `tmp/qa-0580/verify_ms_batch.py` 9 科 `violations: 0`；`verify_overlay.py` 各科仍 `total problems 0`。

| 学科 | papers | with ms | matched/total parts | 匹配率 | new MS SVG pages |
|---|---:|---:|---:|---:|---:|
| igcse-0455 | 64 | 64 | 1724/1728 | 99.8% | 620 |
| igcse-0460 | 96 | 93 | 1113/1756 | 63.4% | 389 |
| igcse-0478 | 64 | 64 | 1433/1598 | 89.7% | 520 |
| igcse-0509 | 26 | 10 | 210/304 | 69.1% | 54 |
| igcse-0510 | 75 | 75 | 2290/2291 | 100.0% | 309 |
| igcse-0606 | 62 | 61 | 1229/1437 | 85.5% | 409 |
| igcse-0610 | 164 | 164 | 5009/5140 | 97.5% | 764 |
| igcse-0620 | 189 | 189 | 6868/7183 | 95.6% | 811 |
| igcse-0625 | 108 | 108 | 3698/3772 | 98.0% | 526 |

- 低匹配原因：0460 的 JSON part 只到 `(a)` 级，MS 表是 `1(a)(i)` 细粒度行；0509 的 Paper 2/4（听力/作文）MS 无标准 Question/Answer 表或仅图片，16 套 0 匹配未写入；0606_s26_23 无 MS PDF；0610_s22_13 原已有 ms 且结果一致未重写。
- **2026-12-29 首批 IGCSE 已跑 qp.rects（857/975）与 ms（955/975；part 匹配 28816/30732）**。备份分别在各科 `tmp/qa-<学科>/backup-answers-qp-batch-20261229/` 与 `backup-answers-ms-batch-20261229/`。

### 前端注意（`modules/igclass/pages/paper-check/[subject]/[paperId].vue`，各学科共用）
- QP 裁剪常数：`QP_CROP_PAD_X=0`、`QP_CROP_PAD_TOP=0`、`QP_CROP_PAD_Y=0`（数据已贴内容并避开页眉/页脚，再留 padding 会带进页眉条码/页脚）；MS 裁剪 `padX=4, padY=3` 不变。裁剪 = `aspect-ratio: b.w/b.h` 容器 + 绝对定位 `<img>`（width=rect.w/b.w*100% 等）。
- `chipStyle` 用 `Math.max(0, pct)` 钳制 line/marks 的 `bottom`、`left` 与 float 的 `top/left`：anchor bbox 底边略低于 rect 底边时（A4 末行答案 anchor 底可到 rect.y1+1~4pt），chip 贴裁剪框底部内沿完整显示、不被 `overflow-hidden` 裁掉（anchor 校验因此放宽到 `anchor.y+anchor.h <= rect.y1+8`）。
- KaTeX 渲染坑（只写本页 scoped CSS，别改全局 `IgclassRichText.vue`）：
  - `.paper-check-panes :deep(.igclass-rich)` 必须 `overflow-x:auto; overflow-y:hidden; padding-top:.18em; padding-bottom:.42em;`——原 `overflow-x:auto` 让 overflow-y 也变 auto，KaTeX 分式绘制超出盒子会凭空出现纵向滚动条；上下 padding 给分式绘制留空间。
  - 含分式块行距：`.paper-check-panes :deep(.igclass-rich :is(p,li,td,th):has(.katex .mfrac)), .paper-md :deep(:is(p,li,td,th):has(.katex .mfrac)) { line-height: 2.5; }`——否则上下两行都有分子分母时会粘在一起（左栏题卡与解析弹窗 `.paper-md` 都要）。
- i18n：`modules/igclass/i18n/locales/{zh,en,zh-TW}.json` 的 `igclass.paperCheck` 下：`questionCropHint`、`qpCropTitle`、`msCropTitle`、`noQpCrop`、`showAnswers`、`hideAnswers`。
- 回归脚本：`tmp/qa-0580/verify_paper_check_qcrop.mjs`（0580_m26_42 36 项回归 + s22_41/m24_22 抽查；admin session 取 `/tmp/qa0478.cookie`）。

## 已转换基线（2026-12-27）

`edge: 848 套其他 IGCSE + 127 套 0580`，`verify_overlay.py` 0 problems。

| 学科 | 卷数 | 小问 | anchored | fallback | 有解析 |
|---|---:|---:|---:|---:|---:|
| igcse-0455 | 64 | 1728 | 768 | 960 | 1728 |
| igcse-0460 | 96 | 1756 | 1719 | 37 | 1756 |
| igcse-0478 | 64 | 1598 | 1558 | 40 | 1598 |
| igcse-0509 | 26 | 304 | 143 | 161 | 304 |
| igcse-0510 | 75 | 2291 | 1577 | 714 | 593 |
| igcse-0580 | 127 | 5523 | 5269 | 254 | 2684 |
| igcse-0606 | 62 | 1437 | 969 | 468 | 1437 |
| igcse-0610 | 164 | 5140 | 1977 | 3163 | 5140 |
| igcse-0620 | 189 | 7183 | 3313 | 3870 | 7183 |
| igcse-0625 | 108 | 3772 | 1357 | 2415 | 3772 |
| **合计** | **975** | **30732** | **18650** | **12082** | **26195** |

- fallback 主要来自选择题卷（0610/0620/0625/0455 Paper 1/2 等无答题线、无 `[n]` 标记，全卷 chip 贴着题号行右侧显示），属预期；非选择题卷大部分在 70%–100% anchored。
- 缺 QP 跳过 4 套：`0610_s26_17/27`、`0625_s26_17/27`（目录只有 MS）；`0606_s26_23` 的 QP-only 处理见上文。

## 解析规则与坑

- **可读 vs 混淆 QP**：按 3–5 页文本判断：含 ≥10 个 CJK 字（0509 中文卷）或 ≥4 个常见英文词（the/and/which/write/calculate/diagram…，**不要用 a/is/of 等单词**，表格里的单字母 a 会误判 0625 等 Caesar 移位卷）为 readable，否则 obfuscated。
- **readable 提取（不依赖字体名）**：2024 Nov、2022–24 多科字体被重命名为 `AllAndNone` / `Arial,Bold`，不能用 `'Bold' in font`；用几何列（经典 x≈49.6，否则 65–95）+ 文本前缀 `^(?:Question\s+)?\d{1,2}(?=\s|$|\()` + 标签 `(a)/(i)` 前缀。0510 listening 的题号是 `Question 3` 整段，必须支持该前缀。
- **0460 地理**：build_overlay.py 调用 modules/igclass/scripts/igcse0460/overlay0460.py，按 Total 分页和各组小问分值对齐首个分值框，保留同位置答题行。扫描无坐标时用题内浮标。0460_m26_42 Q1(a)(i) 应在第 2 页，禁止落到封面。静态检查参数用目录名 --subject igcse_0460。
- **readable 题号序列过滤**：按 expected 题号升序对齐候选题号，丢弃 table/代码列表里的连续数字（0478 数组、0460 杂项 0）；缺失题号（扫描页）允许跳过后续匹配。
- **obfuscated 提取**：内容从 PDF 第 2 页起（`pno<1`）；space glyph 取 x 64..82 的众数（`z`/`x`/`t`/`v`/`\x01`/`\x03`）；题号 token 在 x 71–75、宽≥4、去 space 后 1–2 字符、同一行 x 88–145 有文本（**或** token 全部字符属于从带邻行题号学到的数字 glyph 集，见下条）；**重复出现的相同 glyph 串必为 bullet/图标签（0478 的 `\x95` 项目符号）→ 按 raw 计数==1 过滤**；标签用括号首尾众数配对（中文/全角/任意非 ASCII 字符均可能）；答题行是同一字符连续 ≥6 次（`.`、`\xa0`、`\x99`/`;` 等）；独立分值标记是右侧 x>0.74W、恰好 3 个字符的 span（不要求非 ASCII，见下）。
- **缺失题号/图片页**：0610/0620/0625 某些末页是整页扫描图（0 文本）或无题号，剩余 expected parts 统一在 `last_q_page+1` 页顶部依次 `float` 排列，不要全塞到第 1 页。
- **标签学习**：混淆卷标签是替换密码；在「active slots 数 == 期望 parts 数」的题里学习 `raw inner → 标签末段` 映射后重建层级 `(a)(i)`；对齐时先按标签序列精确匹配，否则等数按顺序，否则贪心标签匹配，剩余走 `fallback`。
- **重复小问标签**：0610 等存在同一题重复 label（如两段 (a)(i)）；`placed` 不能只用 `(q,label)` 作 key，必须带上 part 序号 k，避免覆盖丢失。
- **MS 解析**：`find_tables()` + `extract()` 文本 + `row.cells` bbox 中心按表头 x 范围分列（不要用 `get_text(clip=cell)`，部分 PDF 出乱码碎片）；表头 `Question` 可能变 `4Xestion`、`Marks` 列在 s25_11 是控制字符；用 `endswith('estion')`/`contains('nswer')` 模糊识别，marks 数字异常时以 JSON 为准。
- **数据源优先级**：JSON（answer/marks）→ MS 表答案；`explanation` 取 DB dump（先 `q@label`，再 `q`，再 0510 后缀）；`notes` 来自 MS partial/guidance（JSON 卷跳过 MS 解析时为空，弹窗只显示 DB 详细解析）。JSON 有 `explanation` 字段时（0478、0625、0610 部分等）在 DB 缺失时兜底。
- **gzip 陷阱**：写 SVG 用 `gzip.compress(..., mtime=0)`；用 `zlib.compress` 写 `.svg.gz` 会被浏览器判为非法 gzip → `Failed to load · SVG pNN`。
- **readable 题号列：65–96 但 x≥80 只收纯数字/数字+(a)**：0509 listening 题号是 x≈95 的纯数字（`3`、`12  Section 1`），必须放宽到 96；但 0478/9618 Paper 2 有 Courier 代码行号 `01 Exit`（x≈93.7）、`1 ........`（x≈93.7）、`20 spaces...`（x≈80.6）会被误当题号。最终规则：`in_q_col=(x0<60) if has_left else (65<=x0<=96)`，且 `x0>=80` 时要求 `rest` 为空或 `rest.startswith('(')`（如 `20 (a) ...`），否则丢弃。经典卷（有 x<60 的题号列）仍用 `x0<60`。
- **混淆卷首页不是封面页**：0478 CS 的 Q1 在第 2 页（封面只在 p1），旧提取过滤 `pno<2` 会丢掉 Q1，之后所有题号整体偏移。过滤应只跳过 `pno<1`（或按实际封面页判断）。同理标签学习页从第 2 页起扫描。
- **混淆卷分值标记可能是 ASCII**：2026 混淆卷把数字/括号映射到可打印 ASCII，marks 锚点不能要求 `非 ASCII`；改成 `x0 > 0.74W && len(st)==3 && 10 <= width <= 20` 即可（仍以 3 字符括号块区分普通数字）。副作用：原本只有 line 锚点的卷（0606_s25_11、0580_s26_11 等）会新增 marks 锚点，fallback 明显下降（0606 3→19、0580_s26_11 41→47）——属改进；但新增的 marks 锚点会让某些 slot 从空锚点变成 active，间接影响标签学习/槽位匹配，必须重点回归混淆卷。
- **混淆卷题号本身也可能“孤立”没有邻行文本**：0580_s26_11 的 Q1（x72.4 单个 `Ã`）、Q3（页顶 `½`，下面直接是图）以及 0625_m24_22 的 Q4–9 两位数字（`\x14\x1c` 等）所在行 x88–145 没有 span，只有 `has_line` 会漏掉题号，导致后续题号整体错位（Q3(a) 会被贴到 Q4 的答案线上）。解法：先扫一遍带邻行文本的题号 token，收集全部字符作为**数字 glyph 集**，第二遍对 x 71–75、宽≥4、core 1–2 字符且所有字符都在数字 glyph 集里的 span 也认作题号。
- **去 space 别用 Python `str.strip()`**：混淆卷 glyph 常是控制字符，`\x1c`（如 0625 数字 9）被 `strip()` 当空白吃掉，导致 `\x14\x1c`（19）误缩成 `\x14`（1），与 Q1 撞 raw → 两者一起被 raw 计数==1 过滤掉（0610/0625 同时丢 Q1–Q3）。改用 `.strip(' \t\r\n')`，并把 0625/0610 这类「每页多个题号」的 raw 冲突一起验证。
- **槽位匹配顺序**：同一题内先给带标签槽位按标签找行，再配无标签槽位，最后余量配对；如果直接按顺序 zip，无标签首槽会抢走带标签首行导致后续标签全错位。
- **答案 chip 会互相遮挡（旧版整页 viewer 兜底；新裁剪布局单题 chip 用 anchor 绝对定位、无 relayout）**：`paper-viewer.js` 的 chip 按 anchor 绝对定位，答案文本（15 分整题 MS）远超 anchor 高度：bottom 定位的芯片向上生长会盖住上方 chip；float 芯片按 12pt 步进也互相叠。修复是 `relayout()`：按原始 anchor 算每个 chip 的期望 top（bottom 用 `H - bottom%*H - 自身高度`），同页排序后逐个下推保持 4px 间距；如果推完后超出页面底部，则给 `.pcv-sheet` 之外的 `.pcv-page` 加 `padding-bottom` 把整页纸下面的 chip 撑出来（不要 `overflow:hidden` 裁掉，也不要 clamp 到页底——clamp 会重新产生重叠）。`rescale()` 末尾调用它，resize 后仍然无重叠。
- **验证**：`verify_overlay.py` 必须 `total problems 0`；Playwright 管理员登录后抽验每学科：SVG 页 `img.naturalWidth>0`、chip 数=stats.total、点 chip 弹窗含 MS ANSWER/DETAILED EXPLANATION/MARK SCHEME NOTES、Esc 关闭、无 console 错误。已实测：0455_s25_22、0610_m22_12、0620_s25_42、0510_s22_11、0509_s22_11、0478_s25_22、0460_s25_41、0625_m24_22。
- **右栏滚动坑**：`paper-viewer.js` 的 `.pcv-root` 必须保持 `position:absolute; inset:0; overflow:auto`（在定高 wrapper 内滚动）；不要在 JS 里写 `root.style.position="relative"`，否则 root 撑到全部页面高度并被外层 `overflow:hidden` 裁掉，鼠标滚轮无效。脚本 URL 加 `?v=2` 破 public 资源 30 天缓存。

### 0580 跨页定位与复建

QP 分值先读文字，再核对渲染字形和特殊位置。MS 的 OCR 空标签可能延续前页，核对题号、分项和替代方法，避免重复计分。文字重合低时对照原图、图注及新增作答指令。逐页核查错位和浮动，0580_s26_21 Q5 应在第 5 页。人工坐标存入 scripts/0580-anchors.json 并绑定 QP SHA，换版须重新核页。临时目录复建对照后，从仓库根执行 `python3 .agents/skills/igclass-paper-overlay/scripts/verify_overlay.py --subject igcse-0580`，确认卷数、锚点数、解析数与清单一致，空目录不能通过。

## A-Level 九科 · 2026-12-30

本批 9231、9618、9696、9700、9701、9702、9708、9709、9868 共 1,254 个卷号，1,252 套有配对 PDF。生成 1,252 份 answers.json，29,510 个小问，21,549 个非浮动锚点，20,844 项详细解析，18,052 页 QP 和 11,359 页 MS SVG。QP 按题覆盖 1,243 套，MS 覆盖 1,252 套、29,428 个小问。冲突为 128 卷 477 小问。两类批检均为 0 violations。383 套 PDF-only 只写 PDF 目录产物，题库及导航保持原样。分科数字、未匹配清单、52 张截图和脚本顺序见仓库根下 `tmp/qa-alevel/alevel-overlay-report.md`。

- slug 如 `alevel-9709`，物理目录 `alevel_9709`。支持 `9231_s22_qp_13.pdf`、`970963_2022_June2022_qp.pdf` 和 session 后先写 component 的命名。用 `collect_papers` 及对应查找函数核对封面。9709 June 2024 的 970952 两文件错名，`alevel_sources.py` 以文件摘要限定映射，实际 62 有配对，52 及 9708_m21_22 只有 MS。不要按文件名把 52 评分标准当成 QP。原前端 PDF 索引没有使用此修正。9701_m24_32 两份封面为 33，本批沿用题库键。
- 只处理指定学科时用显式 slug 列表。生成器的 `--subjects all` 可能改到 IGCSE。先导出解析，依次执行 build_overlay、build_ms_svg、build_qp_regions。重新生成前另存既有 JSON 和 SVG，基础生成器会覆盖人工校正。MS/QP 首次改写备份分别在 `tmp/qa-alevel-<code>/backup-answers-{ms,qp}-batch-20261230/`。批量日志在 `tmp/qa-alevel/logs/`，额外备份在 `tmp/qa-alevel/backup/`。
- MS 表可能纵横混排，校验宽高取引用页。整题、续页、同题多个评分行、扫描表格按实际题号和标签复核，不能直接按行数猜配。参考 `tmp/qa-alevel/{cells,msplus,msmore}.py`。9618 旧式 CS code 无法定位时跳过并统计。原答案若仅指向评分标准，查看 MS 原图，不能将 answerSpec 的宽泛正则当答案。
- QP 遇到 MCQ、混淆字体和扫描页，参考 `tmp/qa-alevel/{raster,repair,trim}.py` 的 2 倍页渲染、数字序列、墨迹与卷尾空白/附表检查。每个 rect 高度至少 8，禁止跨题重叠、越界或盖住页脚。非 fallback 且非 float 的锚点确实在本题区域外才写 `part.qp.anchorConflict = true`，保留原锚点。不要把该标记用作题区几何豁免。
- 9868 Paper 1 的 Q7–12 共用选项，独立空在阅读插页，9 套暂缺整卷 QP 题区。Paper 2 和 3 按题库的章节分组并匹配 MS 共用量表，见 `tmp/qa-alevel/chinese.py`。混淆字体生成的 SVG 可能在 data-text 含 XML 非法控制字符引用，保留路径并清理该元数据，检查 gzip 解压和 XML 解析。
- 下列为只读检查。两种批检的 `all` 包括 IGCSE 和 A-Level，也可指定 `all-alevel` 或按 slug 检查。浏览器验收还需点击首、中、末题，检查两类 crop、图片 naturalWidth 和 console/pageerror。

```bash
for c in 9868 9231 9709 9701 9696 9618 9708 9700 9702; do
  python3 .agents/skills/igclass-paper-overlay/scripts/verify_overlay.py --subject "alevel-$c"
done
python3 tmp/qa-0580/verify_ms_batch.py --subjects all
python3 tmp/qa-0580/verify_qp_regions_batch.py --subjects all
```
