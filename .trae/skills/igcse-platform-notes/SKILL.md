---
name: igcse-platform-notes
description: 从调研过的海外 IGCSE 学习平台（Save My Exams、PMT、ZNotes、Seneca、SnapRevise、Cognito、Kognity 等）抓取公开的学科学习资料，按章节文件夹归档为「每章每平台一个 JSON」到 modules/igclass/papers/<subject>/notes/。适用于为 igclass 课程（如 IGCSE 0478 Computer Science、IGCSE 0580 Mathematics）建立可检索、可对比的本地平台资料库；抓取前先确认公开可访问范围，不绕过登录/付费墙。
---

# IGCSE 平台学习资料抓取与归档（Platform Notes Crawling）

把调研过的海外学习平台的公开学习资料，按课程章节拆分，存成统一结构的本地 JSON。样例产物：

- Computer Science 0478（42 章）：`modules/igclass/papers/igcse_0478/notes/`
- Mathematics 0580（74 章）：`modules/igclass/papers/igcse_0580/notes/`

脚本样例：
- `scripts/crawl_0478.py` — 0478 Computer Science（SME 97 篇 notes、PMT 10 Topic 的 PDF 讲义、Seneca 111 篇 notes、SnapRevise 90 页摘要、ZNotes 摘要 PDF）
- `scripts/crawl_0580.py` — 0580 Mathematics（SME 189 篇 Extended notes、ZNotes 0580 Extended PDF、Seneca Edexcel IGCSE Higher notes、平台占位说明）

## 0. 什么时候用

- 用户要求「把其他平台某课程 / 某章的资料拉取下来」「按章节整理为本地 JSON」「对比其他平台和我们」之前。
- 需要给某门 `igclass` 文档（`doc_sections`）建立平台资料镜像时。
- 不用于爬取需要登录/付费的题库、闪卡、视频正文（除用户明确提供自己的已授权会话；默认只抓公开内容）。

## 1. 目录与 JSON 约定

```
modules/igclass/papers/<subject>/notes/
  index.json                      # 章节清单 + 各平台可用性/items 数量
  <code>-<slug>/                  # 每章一个文件夹，如 1.1-number-systems / c1.1-types-of-number
    savemyexams.json
    pmt.json
    znotes.json
    seneca.json
    snaprevise.json
    cognito.json
    kognity.json
    drfrost.json
    uplearn.json
    tutorchase.json
```

- 章节清单以数据库 `doc_sections`（`doc_id=93` 为 0478；`doc_id=44` 为 0580，排除 top-level topic 页与年份 `2026…2020` 页）为准；目录名用 syllabus code + slug（0478：`1.1-number-systems`；0580：`c1.1-types-of-number`）。
- 每章固定生成 10 个平台 JSON：有内容写 `available: true` + `items`；无公开内容写 `available: false` + `access` / `source_urls` / `notes` 解释原因（平台未覆盖、需订阅、需学校账号等）。

每条平台 JSON 的字段：

```json
{
  "platform": "savemyexams",
  "platform_name": "Save My Exams",
  "chapter_code": "1.1",
  "chapter_title": "Number Systems",
  "chapter_folder": "1.1-number-systems",
  "fetched_at": "2026-12-25",
  "available": true,
  "access": "public_notes (exam questions & flashcards require subscription)",
  "exam_board": "CIE IGCSE Computer Science 0478",
  "material_type": "revision_notes",
  "source_urls": ["https://..."],
  "items": [
    {
      "title": "Number Systems (Cambridge (CIE) IGCSE Computer Science) : Revision Note",
      "url": "https://...",
      "blocks": [
        { "type": "heading", "level": "h2", "text": "..." },
        { "type": "paragraph", "text": "..." },
        { "type": "list_item", "text": "..." },
        { "type": "table", "rows": [["col1", "col2"]] },
        { "type": "text", "text": "..." }
      ]
    }
  ],
  "notes": "映射/访问说明"
}
```

- `items` 是「页/小节」列表；`blocks` 保持原文阅读顺序，不渲染 HTML/CSS，纯文本 + 表格二维数组。
- 一个章节可能对应多个源页（如 SME 的 1.1 由 9 篇 notes 组成），全部放进同一章节的 `items`。
- 平台资料若来自不同考板 / 旧考纲 / 粗粒度章节，必须在 `exam_board` / `notes` 中标注，例如 Seneca 数学是 Edexcel IGCSE Higher、ZNotes 0478/0580 PDF 是旧大纲摘要、SnapRevise 是 Pearson IGCSE/GCSE 摘要。

## 2. 平台适配矩阵（公开可抓部分）

| 平台 | 公开可抓内容 | 提取方式 | 需登录/付费（默认不抓） |
|---|---|---|---|
| Save My Exams | CIE 0478 CS 9 篇 1.1 notes / 全 97 篇；CIE 0580 Extended notes（189 页，`igcse/maths/cie/25/extended/revision-notes/`） | 抓 revision-notes 索引页 → 每页取 `div[class*="revision-note-content"]` → 按 h/p/li/table 顺序转 blocks；截掉 Author 段 | Topic questions、Flashcards、PDF 下载、Past papers |
| PMT | CAIE IGCSE CS Topic 1–10 的 Summary Notes & Definitions PDF；CS Number Systems QP/MS 链接；数学仅有 Edexcel/GCSE 讲义 | 直接下载 PDF（`pmt.physicsandmathstutor.com/download/...`）→ PyMuPDF 抽文本；按 `^\d+\.\d+` 小节拆分；无编号的 Topic 7/9/10 用命名标题（`split_named_sections`）或 topic-level 兜底 | 无（PDF 免费）；数学 0580 无专属 notes |
| ZNotes | 0478 CS 摘要 PDF（2017–19 旧版）、0580 Extended 摘要 PDF | 下载 PDF → PyMuPDF 抽文本 → 按 `^n.n 标题` 行拆分 → 映射到 syllabus code（旧编号近似映射） | App Booster Plus 等增值内容 |
| Seneca | Cambridge International IGCSE CS notes（111 篇，`/revision-notes/igcse/computer-science/cambridge-international/<x-y-z-slug>`）；数学只有 Edexcel IGCSE Higher（`/igcse/maths/edexcel-igcse/higher`） | 抓索引页 → 逐页取 `main` 的 h/p/li/table；遇 `Test yourself` 标题即停（练习在 app 内） | Test yourself 互动作答、Supreme/Exam Boost |
| SnapRevise | Computer Science 分主题 Summary Sheets（Pearson IGCSE board，公开 excerpt，登录可看完整）；数学无 CIE 0580 summary 索引 | 抓索引页 → 每页取第二个 `main` 的自由摘要段落，过滤 “Sign up to unlock…” | 完整 summary、视频、flashcards、quiz、eBook、Study Planner |
| Cognito | CIE 0478：仅 110 套 past papers + 考纲页；CIE 0580：有 lesson 目录（`/courses/gcse/maths/cie/foundation/lessons`），页面正文为客户端渲染 | 0478/0580 均保存 `available:false` 说明 + 课程链接；0580 可把 lesson 目录作为 `notes` 说明 | Lesson 正文/视频/练习、Pro 内容需账号/JS 渲染 |
| Kognity | 仅公开营销页：0478/0984/2210、0580/0980 FE2025 认证 + 功能列表 | 写 `available:false` + 功能/认证说明 + 链接 | 全部互动教材需 school demo/账号 |
| Dr Frost | 无 CS；数学为 UK GCSE/A-Level 技能题库，非 CIE 0580 专属 | 写 stub 说明 | 题库/班级功能需账号或学校订阅 |
| Up Learn | 无 CS；数学只有 A-Level Maths，非 IGCSE | 写 stub 说明 | 付费 |
| TutorChase | 1:1 辅导（CS: £30–70/h） | 写 stub 说明 | 辅导与 Resources Platform 需付费 |

**边界原则**：只抓公开无需登录的页面/PDF；不要绕过登录、付费墙或验证码。登录后内容（SME 题库/闪卡、Seneca Test yourself、SnapRevise 完整摘要、Kognity 教材）如需补齐，必须由用户提供其已授权账号/Cookie，并在 JSON `access` 中说明。

## 3. 章节映射方法

1. **优先按 syllabus code / 路径编号**：Seneca CS 的 `1-1-x → 1.1`；PMT 的 `1.1 Number systems`、`2.3 Encryption` 直接按编号拆。
2. **按源 subtopic 名/页面 slug 映射**（SME）：
   - 0478 用 `(topic, subtopic)` 字典映射到 9 个 0478 code；页面级覆盖（`SME_PAGE_OVERRIDE`）处理合并页（如 `identifying-errors/writing-and-amending-algorithms → 7.9`）。
   - 0580 用 `(topic, subtopic) → code` 默认映射 + `(topic, subtopic, page) → code` 页面覆盖（如 `number-toolkit/types-of-number → C1.1`、`number-toolkit/order-of-operations → C1.6`、`linear-graphs/parallel-lines → C3.6`）。SME 会合并 0580 多个小节（如 `number-toolkit` 同时含 C1.1/C1.5/C1.6），映射是近似的，需在 `notes` 声明。
3. **按标题关键词 / 编号正则映射**（ZNotes、Seneca 数学、SnapRevise CS）：ZNotes 旧编号 `1.1 HCF and LCM → C1.1`、`1.2 Sets → C1.2`、`1.3 Indices → C1.7`…；Seneca Edexcel 按 slug 关键词规则（`integers→C1.1`、`fractions→C1.4`、`sets→C1.2`…）。
4. **无法映射的源页**：打印 `unmapped` 列表，不要硬塞；在 `index.json` 的覆盖率里自然体现为空缺。
5. 重复页面去重：同一 URL/页面只保留一份；同一章节内同一标题避免重复。

## 4. 执行流程

1. **确认范围与章节表**：
   - 0478：`doc_id=93`；0580：`doc_id=44`。从 `doc_sections` 取 `parent_id IS NOT NULL` 且标题匹配 `^[A-Z]\d+\.\d+ · `（去掉 0478 的 11.x 可按需保留；0580 排除 `2026...2020` 年份页），得到 `code / title / folder`，0580 存成 `math-chapters.json`。
   - 已有样例：`scripts/crawl_0478.py` 内置 42 章；`scripts/crawl_0580.py` 读取 `/private/tmp/cs-materials/math-chapters.json`。换机器/目录时改脚本顶部的 `ROOT / OUT / CACHE`。
2. **抓取（可分子命令后台并行）**：
   ```bash
   cd /private/tmp/cs-materials
   python3 -u crawl_0478.py sme seneca pmt snaprevise znotes stubs
   python3 -u crawl_math.py sme znotes seneca stubs
   ```
   - 脚本用 `urllib`（关闭证书校验）+ `BeautifulSoup` + `PyMuPDF`；响应按 URL sha1 缓存到 `/private/tmp/cs-materials/cache*`，重复运行直接命中缓存（幂等）。
   - 每个请求间 sleep 0.25s；失败重试 2 次。SME/Seneca PDF 偶尔超时，重跑会继续补抓。
   - 用后台命令运行；看日志里的 `SME/SEN/SNAP/PMT` 行与 `FAIL/unmapped`。
3. **验证**：
   - `find <OUT> -name '*.json' | wc -l` 应等于 `章节数 × 10 + 1 (index.json)`（0478：421；0580：741）。
   - 抽查 1.1/c1.1 五个平台 JSON：`available`、`items` 数量、`blocks` 非空、URL 可回溯。
   - `index.json` 中每章 10 个平台齐全；`notes` 中已说明登录/付费边界与映射近似。
4. **交付**：告知用户目录、每平台覆盖章节数、已抓/未抓（登录/付费）清单；不要提交 `cache`。

## 5. 扩展新科目 / 新平台

- 新科目：先建 `modules/igclass/papers/<subject>/notes/` 与 `index.json`；为新平台写一个 `crawl_xxx()`，只做「索引 → 逐页/PDF → blocks → code 映射 → `write_chapter_json`」四步；无公开内容的平台用 `STUBS` 统一生成。
- 新平台：先实测是否需要登录、页面文本是否服务端渲染（curl 200 且 HTML 有正文）；客户端渲染（如 Cognito lesson 页）只能保存目录/链接，并在 `access` 标记。
- 复用 `extract_blocks(el)`（h1–h5/p/li/table/blockquote → 结构化 blocks）、`split_numbered_sections`、`split_named_sections`、`write_chapter_json`、`write_index`。

## 6. 注意事项

- **不编造**：`items` 必须来自真实抓取内容；无法抓取的写 `available:false` 并说明原因，不要把摘要/推测当原文。
- **考板差异要标注**：Seneca 数学 = Edexcel IGCSE Higher（非 CIE 0580）；ZNotes 是旧大纲摘要；SnapRevise CS 是 Pearson IGCSE board 且只公开 excerpt；SME 0580 是 Extended 2025。
- **数据体积**：0478 约 2.7 MB / 421 JSON；0580 预计 ~10–15 MB（SME 189 页）；保持 UTF-8 + `indent=2`。
- **登录限制**：SME 题库/闪卡、Seneca Test yourself、SnapRevise 完整摘要、Kognity 教材、Cognito Pro/练习等默认**未提取**；后续如需抓取，需用户授权会话后再做，并同步更新对应 JSON 的 `access/notes`。
