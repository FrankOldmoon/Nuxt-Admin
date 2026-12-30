# Playbook：常见缺陷、根因与修法

本文件按缺陷类型记录根因定位、修复位置与回归方式。新问题修完后先补到这里。

## 1. 视频海报标题 `undefined` / kicker 错科目 / 副标题为空

**症状**
- 页面上 HyperFrames 视频封面出现 `undefined` 作为标题，kicker 写成另一学科（如 0580 数学视频显示 `CAMBRIDGE IGCSE COMPUTER SCIENCE · 0478`），副标题空白。
- 或（次生形态）标题退化成文件名 slug（如 `0580-c1-6-1-integers-and-decimals`）、副标题为空、kicker 是通用默认值。

**根因**
- 视频由 `tmp/tutorialNNNN/videos/<slug>/spec.json` + `build_video.mjs` 生成，最终落到 `public/videos/<slug>.html`。`spec.json` 缺少 `kicker/title/subtitle` 时，构建脚本用兜底值：
  - `spec.kicker || 'CAMBRIDGE IGCSE COMPUTER SCIENCE · 0478'`
  - `esc(spec.title)`（缺失 ⇒ `undefined`）
  - 或 `spec.posterTitle || esc(spec.title || spec.slug)` + `spec.subtitle || ''`
- 所以只黑名单替换 HTML 不够，下次重生成仍坏。

**修复**
1. 先静态扫描定位坏文件：
   ```sh
   node .agents/skills/igclass-chapter-student-audit/scripts/video-poster-scan.mjs
   ```
2. 修改 `public/videos/<slug>.html` 三处（保持 `title` 的 `<em>C1.4</em>` 风格）：
   ```html
   <div class="hf-poster-kicker">CAMBRIDGE IGCSE MATHEMATICS · 0580</div>
   <div class="hf-poster-title"><em>C1.4</em> Fractions, decimals and percentages</div>
   <div class="hf-poster-sub">Fraction language · conversion routes · amounts · recurring decimals (Extended)</div>
   ```
   文案从该视频 `spec.json` 的 `scenes`（每场景文案）与章节标题提炼，副标题用 `·` 分隔 3~4 个短语；标题以 `<em>C1.x</em>` 开头。
3. 同步写回 `tmp/tutorialNNNN/videos/<slug>/spec.json`，新增顶层字段 `kicker`、`title`（不含 `<em>`，或按构建脚本约定写 `posterTitle`）、`subtitle`。
4. 改生成脚本防回归（`tmp/tutorialNNNN/build_video.mjs`）：
   ```js
   const must = (v, name) => { if (!v) throw new Error(`missing spec field: ${name}`); return v }
   // buildPoster 内
   const kicker = esc(must(spec.kicker, 'spec.kicker'))
   const title = esc(must(spec.title, 'spec.title'))
   ```
   若脚本有 `spec.slug` 兜底标题，也改为 `must(spec.posterTitle || spec.title, ...)`，让缺字段直接构建失败。
5. 回归：重跑静态扫描应 0 bad；再跑 `chapter-walk.cjs` 确认页面封面文案、kicker、sub 与播放链路正常。

**注意**
- 扫描脚本按文件名前缀（`0580-`）与 kicker 中的学科代码比对，可自动抓出“默认 0478 串到 0580”这类错科目。
- 仓库里可能存在其它章节（如 `tmp/tutorial2359` 的 C1.6）同类坏封面：扫描会报出但不要在只让修某章的会话里擅自改动，先报告用户再决定。

## 2. 中等宽度（1024px）下 Worked example 表格被压成竖排 / 横向溢出

**症状**
- 1024px 视口（左侧目录 + 正文 + 右侧 TOC 三栏）正文列变窄，`.we-grid`（`grid-template-columns: 1.15fr .85fr`）两列被压到每列 ~130px，`.we-table` 内文字逐字母换行/单元格溢出卡片（`scrollWidth > clientWidth`），页面出现横向滚动。

**根因**
- 断点只按视口 `@media (max-width: 640px)` 切成单列；1024px 视口下视口大于 640，但**教程卡片自身宽度**已很小。`table` 无横向滚动包裹也没有最小宽度。

**修复（共享 CSS + 组件模板，不写单章补丁）**
1. `modules/igclass/components/tutorial/IgclassWorkedExample.vue`：把 `<table class="we-table">` 包进 `<div class="we-table-wrap">…</div>`。
2. `modules/igclass/assets/css/igclass-tutorial.css`：
   ```css
   .ig-tutorial .we-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; max-width: 100%; }
   .ig-tutorial .we-table { width: 100%; min-width: 280px; border-collapse: collapse; font-size: 13px; margin-top: 8px; }

   .ig-tutorial { container-type: inline-size; }
   @container (max-width: 560px) {
     .ig-tutorial .we-grid,
     .ig-tutorial .we-tips,
     .ig-tutorial .et-grid { grid-template-columns: 1fr; }
     .ig-tutorial .we-tips.we-tips-single { grid-template-columns: 1fr; }
   }
   ```
   注意 `@container` 规则必须写在基础规则之后；容器查询的是 `.ig-tutorial` 自身宽度（而不是视口），三栏挤压时同样生效。`igclass-tutorial.css` 由 `modules/igclass/index.ts` 第 ~55 行 `nuxt.options.css.push(...)` 注入。
3. 同类表格 `.et-tbl` 已有 `.gx-table-wrap` 方案（`modules/igclass/server/utils/tutorialNodes.ts`），优先复用命名与风格。
4. 回归：重跑 `chapter-walk.cjs` 的响应式段，1440/1024/768/390 均应 OK；截图确认 1024 下三列表格可读（表头 Task/Operation/Check 正常换行，无逐字母竖排）。

## 3. 内嵌真题提交 / Quiz 流程

**症状与检查点**
- 章节内 `.doc-embed-question` 卡片：有输入框/选项 + Submit 按钮（答题未完成前 Submit 为 disabled 是正常的），提交后应出现 `Correct answer` + `Explanation` 结果卡与 Correct/Incorrect 判定。
- 若卡片顶部或结果区有 “Filled from your previous answer and graded locally (preview only, not resubmitted)”，说明当前账号已做过该题，被 `showAttemptPreview` 锁定（`IgclassDocQuestionEmbed.vue` 传 `auto-preview-attempt`），**不是 bug**；换干净账号复测。
- 章节 Quiz（`IgclassDocQuizEmbed.vue` / `IgclassQuizRunner.vue`）：`Start` → 答题 → `Submit` → 确认弹窗（按钮 `Submit quiz`）→ 结果区 `Quiz result x / y`、`Answered n / m`、`Try again`。2357 的 Quiz 题目多、结果区在题目列表下方，断言请查整段文本而不是前 200 字。

## 4. 视频播放与检查点交互（HyperFrames）

**播放**
- 点 `#hf-poster-play`（或 `#hf-poster`）开始；断言 `#hf-mix.currentTime > 0`、`#hf-poster` 的 `display === 'none'`、`#captions .cap` 有可见字幕。
- `#hf-cc` 切换字幕；`#hf-progress` 是进度条（0~1000）。

**检查点**
1. 把 `#hf-progress.value` 设为 `Math.round((sceneEnd - 0.05) / duration * 1000)` 并派发 `input` 事件（值太小/只拖到末尾前 0.12s 可能不触发）。
2. 出现 `#hf-gate-btn.show`（label 为 Question）或直接 `#hf-checkpoint.show`；必要时点 gate 打开弹窗。
3. 选项中选错：出现 `#hf-cp-feedback`（`Not quite.…`）+ `#hf-cp-actions`（Close）。
4. 点 Close → gate 变 `Replay` → 点 gate 重播该场景 → 再拖到场景末 → 打开弹窗选正确项（`window.__HF_CHECKPOINTS[sceneId].answer`）→ `Correct!` → 点 `#hf-cp-actions` 最后一个按钮（Close/Continue）。
5. 非末场景 gate 变 `Next`（点它进入下一场景）；末场景 gate 变 `Replay`（结束可重播）。
6. 只有总览视频带 `__HF_CHECKPOINTS`；知识点视频只查海报。

**脚本注意**
- iframe 在交互中可能重载导致 `Frame was detached`：每个场景重新 `page.frames().find(f => f.url().includes(file))` 并在捕获 detached 后重试一次（脚本已内置）。
- 点击要用 iframe 内定位（`frame.click('#hf-poster-play')`），不要在宿主 page 上按坐标点（会被 poster 遮挡或偏移）。

## 5. 分页 / 滚动阅读模式

- 模式来自 cookie `doc_reader_mode`（`scroll`/`paged`），未设置时默认 paged（按标题分页，页码 `Page x / y`，首个合成页是 Learning goals）。
- 分页翻页用按钮 `Next page`/`Previous page`（i18n `doc.detail.pageNext/pagePrev`），不是方向键（方向键只用于 `useDocPlay` 教师讲解模式）；页尾另有上一页/下一页步骤按钮。
- 切换按钮文案：paged 模式显示 `Scroll view`，scroll 模式显示 `Page view`（i18n `doc.detail.modeScroll/modePaged`）。
- 通过 Playwright 切换模式：`ctx.addCookies([{ name:'doc_reader_mode', value:'scroll', url: base }])`，SSR 与客户端一致不会闪动。

## 6. 环境与偶发问题

- **dev 服务被热更新/内存打挂**：重新 `NODE_OPTIONS=--max-old-space-size=8192 pnpm dev > /tmp/nuxt-dev.log 2>&1 &`（后台任务形式，别用 nohup），等 3000 端口 200 再跑脚本。
- **端口被占用会自动落到 3001**：`nuxt dev` 发现 3000 被占会打印 `Using alternative port 3001`，此时走查脚本必须传 `--base http://127.0.0.1:3001`，否则打的是别人的服务。
- **走查中途 `ERR_CONNECTION_RESET` / `ERR_CONNECTION_REFUSED`**：先 `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:<port>/doc/44/2358` 确认服务还活着；dev 进程被杀或正在重启（日志里出现 `Compiled plugins.client.mjs` 一类重建输出）时会中断走查，等 200 后重跑，不是章节缺陷。
- **Quiz 多题提交慢**：`IgclassQuizRunner.submitQuiz` 对每道题单独请求后端，10 题可能超过 2.5s；脚本已改为轮询最多 40×800ms 等 `Quiz result|Try again`，别再改回固定 `waitForTimeout`。
- **`--out tmp/...` 写进项目会自己把自己打断**：Nuxt/Vite 的文件监听会把走查期间新写的截图当作变更触发整页 reload，表现为 2357 中途 `frame.evaluate: Execution context was destroyed`、4 张 webp `naturalWidth=0`、2358 在 390 宽瞬时 `katex-display`/`ig-tutorial gx` 溢出（单独探测 0 溢出）。跑走查时 `--out /tmp/student-walk-skill`，跑完再拷回 `tmp/`；2026-12-26 用 `--out /tmp/student-walk-skill2 --user test27` 复跑 2357+2358 得 `0 bug(s), 0 note(s)`。
- **首次请求编译慢导致 `page.goto` 超时**：重试一次即可。
- **`Hydration completed but contains mismatches.`**：dev 下偶现、难以稳定复现，脚本默认过滤；若稳定复现再查 SSR/客户端差异（cookie 驱动的阅读模式、auth 状态）。
- **文章懒加载图片**：桌面端要滚 `.doc-article` 内部滚动盒（`overflow-y:auto`），不是 window。
- **历史 `verify.cjs` 超时**：这些脚本写死 `test03`，题目已做过会被 preview 锁定找不到 Submit；改用本技能 `chapter-walk.cjs --user <fresh>` 或让脚本读取 `TEST_USER`。

## 7. 末尾 Quiz 题量偏少 / 疑似漏题（写作规范覆盖审计）

**症状**
- 末尾 quiz 只有 3 题（如 2358 C1.5 的 `Quiz 1 (Q1–3)`），而章节里前面 direct 题有 6 道，看起来“没把剩下的真题全放进来”。
- 或审计脚本报 `BUG quiz group misses expected remaining questions: <code>` / `NOTE NEEDS-REVIEW: <code>`。

**根因（三种，别急着手改库）**
1. **标签噪声（最常见）**：题库 `payload.meta.syllabusCodes` 经常把父题/关联考点一起打上，筛 `syllabusCodes @> [本节 code]` 会连带出他节子题。写作规范要求逐题复核相关性，不相关的不要硬塞，但要在审计记录里列出题码与跳过原因。
2. **真漏题**：题目标签、题干都属于本节却没收进末尾 quiz —— 必须补。
3. **题库数据问题**：题干相关但解析/答案被父题污染（见下方 2357 案例），补齐前要先修解析。

**诊断（先跑 DB 审计，退出码 1 = 有 BUG）**
```sh
node .agents/skills/igclass-chapter-student-audit/scripts/quiz-coverage-audit.cjs \
  --doc 44 --sections 2357,2358
```
看两行即可定位：`coverage: tagged=N direct=N quiz=N skipped=N needsReview=N`，以及 `FINDINGS` 里的 `NEEDS-REVIEW`（未登记跳过、且没被 used 的题）。判定口径 `tagged = direct + quiz + skipped`（+ `needsReview` 待定项）。跳过记录写在 `references/quiz-coverage-skips.json`：
```json
{
  "2358": {
    "reviewed": "2026-12-26",
    "code": "C1.5",
    "summary": "19 tagged leaves: 6 direct + 3 quiz, 10 skipped as noise",
    "skips": { "0580-s26-13-q2": "C1.1 写数词（Write 707 700 in words）— 2354 C1.1" }
  }
}
```
**跳过原因用四类口径**（对照 `modules/igclass/public/syllabus/0580_syllabus_2028-2030.pdf` 原文写，不要凭感觉）：
- 考纲归属他节（例：写数/写数词/位值 → C1.1；四舍五入 → C1.9；分数小数四则运算 → C1.6；倒数 → C1.1 outcome 含 reciprocals）；
- 已用于同文档其它章节（写明 sid + 章名）；
- 非独立题（依赖 (a)(i) 等前序结果，脱离后无法作答）；
- 其他章节的图表/场景题（如 C9.3 柱状图读取）。

**补题修法（真漏题）**
1. 备份：
   ```sh
   # 需要改的通常是 doc_blocks 最后一个 block（含 H3 + igcseQuiz），以及 doc_sections.meta
   # 落盘到 tmp/quiz-fix-<sid>/backup-*.json，改完可回滚
   ```
2. 定位：`doc_sections.content` 顶层是 `igcseBlock` 节点，真正的 `igcseQuiz`/heading 在 `doc_blocks.content.content` 里（section 行只存 block 引用，别只改 `doc_sections.content`）。
3. 同步四项，缺一不可：
   - 末尾 quiz 的 `attrs.questions.push({ code, note })`（`note` 是题干精简重述，LaTeX 用 `$\dfrac{3}{8}$`、金额 `$\\$5.25$`，**不要用 Unicode 上标/√**）；
   - 仅保留一个末尾题组，标题和 H3 固定为 Quiz，精选恰好 10 题，入选题相对顺序和逐题 note 不变。
   - 删除分卷提示和已移除页面的讲解配置。同步更新 block 引用，避免误删共享块。
   - `doc_sections.meta.quizGoalMap[code] = [goalIndex]`（1-based 对应 `meta.learningGoals`）。
4. 单事务写入：`BEGIN; update doc_blocks set content=$1::jsonb where id=<blockId>; update doc_sections set meta=$1::jsonb, updated_at=now() where id=<sid>; COMMIT;`（若同时修题目解析，再 `update igclass_items set payload=$1::jsonb where code=$2`）。
5. 回归：重跑 `quiz-coverage-audit.cjs` 应 `0 bug(s)` 且 `needsReview=0`；再跑 `chapter-walk.cjs`（新账号）确认 DOM 的 `data-question-codes`、题号导航数量、`Quiz result x / y` 与新题数一致。

**2357 / 2358 实测结论（2026-12-26）**
- 2358（C1.5）：`tagged=19 direct=6 quiz=3 skipped=10`，历史案例当时只有 3 题，现须报题数缺口 —— 9 道真考排序/符号的题全部已用，10 道是 C1.1 写数（5）+ C1.9 四舍五入（5）。
- 2357（C1.4）：`tagged=86 direct=16 quiz=33 skipped=37`。其中 `0580-s21-41-q4@(b)`（Lucy spends 3/8 of savings, book $5.25 → 14）标签带 C1.4+C1.16，题干纯属 C1.4「已知部分求整体」，**判定相关补入 `Quiz 4 (Q31–33)`**（goal 3）；它的 `payload.explanation` 被同题 (a)(i)/(a)(ii) 的汇率题干污染（整段在算 1 euro = $1.142），已重写为 `5.25 ÷ 3/8 = 14` 的正确解法并核对 `$$\boxed{\$14}$$`。全库 2996 道 0580 叶子题按“解析提到 exchange rate 但题干没有货币/汇率关键词”扫描，仅此 1 例命中。
