# PDF 矢量图与试卷 JSON

本文件承接原 `paper-pdf-to-web` 技能，记录真题 PDF → 内联 SVG → `PaperFileSpec` JSON 的细节。通用转换、判分与验收仍以 [SKILL.md](../SKILL.md) 为准；从项目根目录执行。

## 1. 矢量图提取（优先于位图）

```text
PDF ──(1) PyMuPDF get_svg_image(text_as_path=True)──> 每页 page-NN.svg（临时目录）
                                                       │
                            (2) 定位矩形 ──(3) crop 裁切 ──> 单行内联 SVG
                                                       │
                            (4) 展示图写进 part.text/question.stem（内联/块级）或 answerFigure ── (5) 删除临时目录
```

1. 整页转 SVG 到临时目录（不要写进仓库）：

   ```bash
   python3 .agents/skills/igclass-paper-conversion/scripts/render_pages.py <paper>.pdf /tmp/<paper>_pages
   ```

   根 `viewBox` 是 A4 点坐标（`0 0 595.2756 841.8898`），页内坐标与 PDF 点坐标一致，裁切图形只需重设 `viewBox`。

2. 用元素包围盒反查裁切矩形，不要凭肉眼估：

   ```bash
   python3 .agents/skills/igclass-paper-conversion/scripts/crop_figure.py --list /tmp/<paper>_pages/page-06.svg 40 300 560 700
   ```

   输出每行 `y0 y1 x0 x1 tag text`，按 y 排序。矩形必须完整包住目标图形，同时不吞入相邻题干文字。

3. 裁切输出单行 SVG 到 stdout：

   ```bash
   python3 .agents/skills/igclass-paper-conversion/scripts/crop_figure.py /tmp/<paper>_pages/page-06.svg 138 68 455 365 f6_q2_
   ```

   前四个参数是 `x0 y0 x1 y1`（点），最后是该图形唯一 id 前缀。

4. 写入 `modules/igclass/server/data/papers/<id>.json`：按 `number` + `label` 定位小题，把裁好的**展示图**直接写进题干的 content（普通题 `part.text`，复合题共享题干 `question.stem`）的原卷位置；MS 答案图仍写 `answerFigure` / `answerFigureSpec`。
   - **2026-12-30 起展示图不再写 `part.figure` / `question.stemFigure` / `figureFrom` / `figureFirst`**；只有交互答题画布（`answerSpec.drawing`、`fill` 的 `slots`、`short_answer` 的 `maths`）才保留 `part.figure` / `figureSpec`。
   - 用 `json.dumps(svg, ensure_ascii=False)` 转义，保持原 JSON 缩进/排版；替换的是 `part.text` / `question.stem` 字符串内的图位置。
   - 复合题 `(a)` 之前的共享图写进 `question.stem` 的对应段落；小问专属图写进该小问 `part.text`；多小问共用同一图只在首次出现处（共享 stem 或第一个小问）写一次，不在各小问重复。

5. 注入完成立即删除 `/tmp/<paper>_pages`；临时 SVG 不提交进仓库，运行时也不依赖。

### 1.1 图文混排写法（content 即唯一题干，2026-12-30 硬规则）

- **题干 content**：普通题 `part.text` → 入库 `title`；复合题共享题干 `question.stem` → 入库 `payload.stem`。所有文字、图片、LaTeX 都写在这一个 Markdown 字段。
- **块级（单独一行，自动居中）**：独占一行的 `![alt](url)`、`<img ...>` 或 `<svg ...>...</svg>`（原卷题图通常这样放在段落之间/前后）。
- **内联（与文字同行）**：
  - Markdown 图与文字同一行：`The point ![P](/igclass-assets/p.svg) lies on the circle.`
  - 原生 `<img>` 与文字同行：`图中 <img src="/x.svg" style="height:1.2em;vertical-align:middle"> 表示…`（可自由写 style 控制大小）。
  - `<svg>` 与文字同行：`Before <svg ...>...</svg> after`；多行 `<svg>` 只要首行 `<svg` 前或末行 `</svg>` 后有同段文字，解析时会折进段落内联；单独成段的 `<svg>` 仍按块级（htmlBlock）渲染。
- **尺寸**：Markdown 图片语法无尺寸参数；内联小图标用原生 `<img style="width/height:...;vertical-align:middle">`。
- **已清理**：`{{figure}}` 占位、`figureFirst`、`stemFigureFirst`、`bodyFirst` 已从 JSON/DB 与运行时代码全部删除（2026-12-30），新写题与历史题都不再使用；`figureFrom` 仅残留于交互画布部件的 JSON 解析（画布底图引用）。历史展示图已由 `modules/igclass/scripts/migrate-figures-to-content.ts` + `sync-figures-content-db.ts` 一次性迁进 content（`--check` 0 变更）。

## 2. 五个必踩的坑

1. **裁图输出压成单行**：即使 content 的内联 Markdown 现在支持多行 `<svg>` 折进行内解析，裁图仍统一输出单行 SVG（`crop_figure.py` 已做 `>\s+<` → `><`），避免多余空白/换行造成 `<br>`、体积膨胀或与段落边界混淆。
2. **id 必须加唯一前缀**：同页多图共用 `font_3_xxx`、`clip_N` 等 id，`<use>` 会命中全文档第一个同名元素。前缀要同时改 `id=`、`url(#…)`、`href="#…"`。
3. **必须去掉 `ns0:` / `xmlns:ns0`**：带前缀属性在 HTML 解析时会被当未知命名空间丢弃，导致 `<use>` 失效。脚本已用正则清理。
4. **白块要换成白**：PDF 用白色矩形挖空虚线交点、填答框等；脚本把 `#ffffff` 映射为 `#fff`，非白底图形按实际底色传 `--knockout`。
5. **数值解析要支持前置小数点**：字形路径有 `.6489868` 这种写法，正则漏掉会让包围盒变成 1e9 级错误值；必须使用 `-?(?:\d+\.\d+|\.\d+|\d+)(?:[eE][-+]?\d+)?`。

## 3. 文本层与答案核对

- 图形走 SVG 裁切，**文字和符号走文本**，不要整页贴图。
- 先查 `page.get_text()`。整页是 CID 控制字符时说明字体无 ToUnicode，只能逐页渲染成图片后人工转录；公式用 LaTeX 重排（分数、乘除、度数、列向量、单位）。
- MS 文本层可能把符号/数字映射错（如乘号成 `±`、分数拆行、`75` 误读成 `30`），取值前必须渲染 MS 页面图像核对。
- 参考答案与分值逐小题落到 `officialAnswer` 与 `marks`；判分规则写入 `answerSpec`，答案中的单位、分数、指数与可接受等价写法也按富文本/Markdown 呈现。
- 答案图形可用 `answerFigure` 或 `answerFigureSpec`（后者优先）；整页扫描的 MS 无法裁矢量图时只写文字。
- 图形裁出超过约 80 KB 时应检查是否把空白网格或 tiling pattern 裁进来了，不要硬塞进 JSON。

## 4. figureSpec 优先场景

空白答题网格、韦恩图、数轴、树状图不要从 PDF 裁切。PDF 网格由数千条细虚线组成，展开后可能达到数百 KB～MB，还会因重复叠印变黑。这类**学生作答交互区**改用 `figureSpec`（原卷印刷的展示图仍必须裁成 SVG 写进题干 content，二者并存时 `figureSpec` 仅作答题层，见上节与 SKILL.md「图文混排与题干内容」）：

- 网格：`{ type: 'grid', grid: 'dotted' | 'solid', x, y, width, height, shapes }`；细格间距按页面扫描线量出，再换成数据单位（`minor` / `step`），保留原卷宽高比。
- 韦恩图 / 数轴 / 树状图：`figureSpec: { type: 'venn' | 'numberline' | 'tree' }`，配合 `slots` / `venn` 等作答。
- 具体字段以 `modules/igclass/types/content.ts` 与 `modules/igclass/server/utils/paperImport.ts` 为准。

## 5. 试卷 JSON、入库与判分速查

- 题库目录：`modules/igclass/server/data/papers/`。写入后由 `modules/igclass/server/utils/paperSeed.ts` 按文件大小/mtime 自动增量入库，不需要修改 `seedData.ts`；文件 mtime 被恢复成旧值时设 `IGCLASS_RESEED=all` 后重启。批量把旧展示图折进 content 并同步 DB 用 `modules/igclass/scripts/migrate-figures-to-content.ts --check|--write` 与 `sync-figures-content-db.ts --check|--write`（先 check 必须 0 变更）；只改 `part.text`/`question.stem` 时 DB 需同步 `title`/`payload.stem`。**迁移脚本的坑**：`figureHtmlOf()` 对 `figureSpec` 优先于 `figure`——`figureFrom` 引用的源小问同时有 PDF 裁图 `figure` 和交互 `figureSpec`（如 transform/grid 题）时，会折入 `renderFigureSvg(figureSpec)` 的手绘自绘图（`viewBox="0 0 …"`、含 `<text>`）而不是 PDF 裁图（例 0580_m22_22 Q8(b)）；迁移后跑 `validate_paper.py` 的 content `<svg>` 检查与 `figure_provenance_audit.py` 的 `svg-hand-authored` 能暴露（0580 共 73 条）。
- 试卷结构：`PaperFileSpec`（`id/year/session/paper/variant/questions[]`）；小问含 `label/text/marks/syllabusCodes/answerSpec/officialAnswer` 等字段。
- 填空型小问的 `kind` 以 `paperImport.ts` 为准：`regex`、`formula`、`set`、`exact`、`numeric`、`keywords`、`ai`。结构化题型（`select` / `choice` / `multipleChoice` / `matching` / `transform` / `drawing` / `slots` / `computing` 等）不走 `blanks`/`kind`，不要强行补 `___`。
- 填空的 `___` 数必须等于 `blanks` 数；`transform` / `drawing` 等交互题题面不要写 `___`。`___` 不要转义成 `\_\_\_`；正则里禁止写 LaTeX（`\dfrac` 的 `\d` 会变成数字类），判分 `new RegExp` 不支持 `i` 标志。
- 结构化作答的常用字段：`select { options, accept }`、`multipleChoice { options, answers }`、`transform {...}`、`drawing { mode, <mode>: {...} }`、`slots`。**五类图形作答（grid / venn / numberline / hotspot / dial）统一写成 `answerSpec.drawing = { mode, <mode>: {...} }`**（2026-12-30 起；旧顶层写法 `answerSpec.grid/venn/...` 仍被 `paperImport.ts` 兼容但不再新写）。字段定义和判分逻辑以 `types/content.ts`、`types/grading.ts`、`server/utils/paperImport.ts` 为准。
- 组合题：子题独立记录，父题 `payload.options.questions` 仅存 `{ id, code, label }` 引用；共用题干上提为 `question.stem`，依赖父题上下文的子题标 `payload.meta.independent = false`。详见正文和 `server/utils/compositeParts.ts`。

## 6. 自检

```bash
# 0580 结构、空位、图形、编码体检
python3 .agents/skills/igclass-paper-conversion/scripts/validate_paper.py modules/igclass/server/data/papers/0580_xx_yy.json

# 计算机卷
python3 modules/igclass/scripts/cspapers/validate_cs.py 0478

# 物理选择题卷（需配合答案 key）
python3 modules/igclass/scripts/check_paper.py modules/igclass/server/data/papers/0625_xx_yy.json <key.json>
```

`validate_paper.py` 必须输出 `total problems 0`，且打印的 `marks` 等于封面总分数。改完重启服务后用真实页面与浏览器截图核对图形完整、无白斑、无缺失标注、原点与坐标范围正确；JSON 写完用 `json.load` 复验。

## 7. 不适用

扫描件（无文本层、无矢量路径）不能走本文的矢量裁切流程，只能走 OCR + 位图或 `vtracer` 描边，保真度与本文流程不在一个量级。
