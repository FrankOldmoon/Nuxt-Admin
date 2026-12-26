# PDF 矢量图与试卷 JSON

本文件承接原 `paper-pdf-to-web` 技能，记录真题 PDF → 内联 SVG → `PaperFileSpec` JSON 的细节。通用转换、判分与验收仍以 [SKILL.md](../SKILL.md) 为准；从项目根目录执行。

## 1. 矢量图提取（优先于位图）

```text
PDF ──(1) PyMuPDF get_svg_image(text_as_path=True)──> 每页 page-NN.svg（临时目录）
                                                       │
                            (2) 定位矩形 ──(3) crop 裁切 ──> 单行内联 SVG
                                                       │
                            (4) 写入 figure/stemFigure/answerFigure ── (5) 删除临时目录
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

4. 写入 `modules/igclass/server/data/papers/<id>.json`：按 `number` + `label` 定位小题，只替换对应 `figure` / `stemFigure` / `answerFigure` 字段。
   - 若该小题有 `figureSpec`，必须同时把它写成 `null`（`figureSpec` 优先级高于 `figure`）；不要删掉该键导致尾逗号错误。
   - 用 `json.dumps(svg, ensure_ascii=False)` 转义，保持原 JSON 缩进/排版。
   - 共用图遵循 `figureFrom` / 同题已有 label 规则，同一小题多处共用图只注入一次。

5. 注入完成立即删除 `/tmp/<paper>_pages`；临时 SVG 不提交进仓库，运行时也不依赖。

## 2. 五个必踩的坑

1. **必须压成单行**：Markdown 中元素间空白会变 `<br>`，让 HTML 解析器退出 inline SVG 上下文，`defs` 之后全部丢失。`crop_figure.py` 已做 `>\s+<` → `><`。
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

空白答题网格、韦恩图、数轴、树状图不要从 PDF 裁切。PDF 网格由数千条细虚线组成，展开后可能达到数百 KB～MB，还会因重复叠印变黑。改用 `figureSpec`：

- 网格：`{ type: 'grid', grid: 'dotted' | 'solid', x, y, width, height, shapes }`；细格间距按页面扫描线量出，再换成数据单位（`minor` / `step`），保留原卷宽高比。
- 韦恩图 / 数轴 / 树状图：`figureSpec: { type: 'venn' | 'numberline' | 'tree' }`，配合 `slots` / `venn` 等作答。
- 具体字段以 `modules/igclass/types/content.ts` 与 `modules/igclass/server/utils/paperImport.ts` 为准。

## 5. 试卷 JSON、入库与判分速查

- 题库目录：`modules/igclass/server/data/papers/`。写入后由 `modules/igclass/server/utils/paperSeed.ts` 按文件大小/mtime 自动增量入库，不需要修改 `seedData.ts`；文件 mtime 被恢复成旧值时设 `IGCLASS_RESEED=all` 后重启。
- 试卷结构：`PaperFileSpec`（`id/year/session/paper/variant/questions[]`）；小问含 `label/text/marks/syllabusCodes/answerSpec/officialAnswer` 等字段。
- 填空型小问的 `kind` 以 `paperImport.ts` 为准：`regex`、`formula`、`set`、`exact`、`numeric`、`keywords`、`ai`。结构化题型（`select` / `choice` / `multipleChoice` / `matching` / `transform` / `grid` / `venn` / `hotspot` / `numberline` / `dial` / `slots` / `computing` 等）不走 `blanks`/`kind`，不要强行补 `___`。
- 填空的 `___` 数必须等于 `blanks` 数；`transform` / `grid` / `venn` 等交互题题面不要写 `___`。`___` 不要转义成 `\_\_\_`；正则里禁止写 LaTeX（`\dfrac` 的 `\d` 会变成数字类），判分 `new RegExp` 不支持 `i` 标志。
- 结构化作答的常用字段：`select { options, accept }`、`multipleChoice { options, answers }`、`transform {...}`、`grid {...}`、`venn { expected }`、`slots`、`hotspot { regions, expected }`、`numberline {...}`、`dial { cx, cy, r, expected }`。字段定义和判分逻辑以 `types/content.ts`、`types/grading.ts`、`server/utils/paperImport.ts` 为准。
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
