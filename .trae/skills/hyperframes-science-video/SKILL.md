---
name: hyperframes-science-video
description: 为课程章节制作 HyperFrames 互动科普视频并嵌入文档页：读取 doc_sections 知识点 → 设计面向观众节奏的分镜与旁白 → 用微软 Edge Neural TTS（edge-tts）生成中文配音 + 程序合成背景音乐 → 构建 1920×1080 HyperFrames（GSAP）合成 → 打包为单文件站点播放器（封面点击播放、倍速、进度、CC 字幕）→ 写入章节并验收。涉及数理化公式、代码、3D 模拟或物理引擎时，必须用 MathJax/KaTeX、highlight.js、Three.js + cannon-es/matter-js 等专业 JS 库渲染，禁止用纯文本或手画 HTML 替代。当用户要求给某章节/知识点制作 HyperFrames 科普视频、重做视频配音或调整节奏时使用。
---

# 用 HyperFrames + 微软 TTS 制作课程科普视频

本 skill 记录从章节内容到站内可播放科普视频的完整流水线。参考成品：
`/doc/60/3413`（余数的含义与余数、除数的关系）→ `public/videos/math-g2-remainders.html`；
`/doc/73/3943`（5 以内数的认识和加、减法）→ `public/videos/math-g1-5-numbers.html`。

参考脚本（本次余数视频的完整可运行实现，改内容后即可复用；该例是低年级算术，仅用 HTML/CSS 画示意图。涉及公式、代码、3D/物理时必须按 §4.1 使用 JS 库渲染，不能照搬成纯文本）：
- `references/audio-example.py` — 微软 TTS 配音 + 停顿编排 + 背景音乐 + 混音 + timing.json
- `references/build-example.cjs` — HyperFrames 合成 + 播放器打包 + 写入章节

## 0. 依赖准备（一次性）

```bash
# 微软神经语音 TTS（Edge 朗读接口，无需 API Key）
python3 -m venv /tmp/edge-tts-venv
/tmp/edge-tts-venv/bin/pip install -q edge-tts numpy
/tmp/edge-tts-venv/bin/edge-tts --list-voices | grep zh-CN
```

可用普通话音色（推荐 `zh-CN-XiaoxiaoNeural`，温暖自然；童趣可选 `zh-CN-XiaoyiNeural`）：
`XiaoxiaoNeural`(女) `XiaoyiNeural`(女·活泼) `YunxiNeural`(男) `YunxiaNeural`(男·童声) `YunyangNeural`(男·新闻)。

其他：`ffmpeg`/`ffprobe` 用于 wav→mp3、测时长；GSAP 本地文件（`assets/vendor/gsap.min.js`，可从
`/Users/oldmoon/WorkBuddy/.../tools/node_modules/gsap/dist/gsap.min.js` 取，或从已有视频 HTML 内联脚本抽出）。

科学可视化依赖（按内容按需使用，禁止外部 CDN）：

```bash
# 本仓库已自带（直接用项目根 node_modules）：mathjax-full / katex / highlight.js / echarts
# 需要 3D 或物理引擎时，装到本次视频构建目录（下例 tmp/rem-build），避免污染主 package.json
mkdir -p tmp/rem-build && cd tmp/rem-build
npm init -y >/dev/null 2>&1
npm i --no-audit --no-fund three cannon-es matter-js esbuild
```

## 1. 读取章节内容，提炼知识点

从本地 PostgreSQL 读取或调用 API（`GET /api/doc/doc/:docId/:sectionId`，正文在 `section.content`）：

```bash
node -e "const pg=require('pg');const c=new pg.Client('postgres://postgres:postgres@localhost:5432/nuxt_igclass');c.connect().then(async()=>{const r=await c.query('select title,content from doc_sections where id=3413');console.log(r.rows[0].title, JSON.stringify(r.rows[0].content).length);await c.end()})"
```

把 Tiptap JSON 里 paragraph/blockquote/heading/htmlBlock/table（术语表）/vue(mindmap) 的纯文本抽出来，
提炼 **6 个场景、每场景 2 句旁白（共 12 句）**，覆盖：导入 → 概念 → 读法/含义 → 易错点/原理 → 公式规律 → 例题总结。
每句 15～40 个汉字，像老师对二年级学生说话，避免长难句。例（余数）：

| 场景 | 旁白 1 | 旁白 2 |
| --- | --- | --- |
| 1 标题 | 欢迎来到数学小课堂！今天我们学习：有余数的除法。 | 平均分物品时，有时会正好分完，有时会剩下一些不够再分。剩下的部分，就叫做余数。 |
| 2 分一分 | 看，17 个草莓，每 4 个装一盘，能装几盘呢？一盘放 4 个，4 盘一共装了 16 个。 | 还剩 1 个，不够再装一盘。写成算式：17 除以 4 等于 4 余 1，商是 4，余数是 1。 |
| 3 含义 | 读作：17 除以 4 等于 4 余 1。商 4 表示装了 4 盘，余数 1 表示剩下不够再分的 1 个。 | 如果正好分完，没有剩下，余数就是 0，可以不写余数。 |
| 4 规则 | 想一想：余数能不能等于除数呢？如果剩下 4 个，每 4 个还能再装一盘，所以余数不能等于除数。 | 余数一定要比除数小。除数是 4，余数只能是 1、2、3，最大是 3。 |
| 5 规律 | 记住：余数最大等于除数减 1。除数是 6，余数最大是 5；除数是 8，余数最大是 7。 | 反过来，如果余数是 5，除数最小就是 5 加 1，等于 6。 |
| 6 总结 | 算 21 除以 5，想 5 乘几最接近 21 又比 21 小：5 乘 4 等于 20，商 4，余数是 21 减 20 等于 1。 | 最后记住两句话：余数表示剩下不够再分的数；余数一定比除数小，最大是除数减 1。 |

数字读成中文说法（"2 加 3 等于 5"），避免 TTS 读符号出错。

## 2. 微软 TTS 配音 + 观众视角节奏（关键！）

**不要在脚本里写死分镜秒数**：先合成每句配音量出真实时长，再由旁白反推场景时长，保证"讲完有停顿、说完有思考时间"：

- `LEAD = 1.2s`：场景切换后先让观众看画面再开口
- `GAP = 1.4s`：同一场景两句之间停顿（也可按内容拉长到 2s，例题后留思考）
- `HOLD = 2.0s`：每个场景讲完停留，画面继续展示便于回味
- 场景时长 = `LEAD + 句1时长 + GAP + 句2时长 + HOLD`；总时长逐场景累加（约 90～130s）
- 字幕区间按每句**有声部分**的首尾（去静音 0.012 振幅阈值）±0.05/0.12s 对齐，不要按整句 clip 长度

```python
# 伪代码（完整实现见 references/audio-example.py）
await edge_tts.Communicate(text, 'zh-CN-XiaoxiaoNeural', rate='+0%').save(mp3)
ffmpeg -i mp3 -ar 22050 -ac 1 -acodec pcm_s16le wav  # 统一采样率
# 读音色、语速可调：rate '+0%' 正常；想更慢 '+ -10%'（但优先靠停顿留思考时间）
```

写 `timing.json`：每场景 `{start, duration, line1Start, line2Start, line1Dur, line2Dur}`、全局 `captions`、`total`。

## 3. 背景音乐合成与混音（numpy）

- 80 BPM、C 大调五声音阶琶音（八分音符 pluck：正弦 + 2/3 次谐波 × 指数衰减）+ 每小节低八度三音 pad（慢起慢落），和弦循环 `[60,64,67,72]→[57,60,64,69]→[53,57,60,65]→[55,59,62,67]`
- 旁白归一化 0.84，音乐 pluck 0.06 / pad 0.03（约旁人声的 1/10，不能盖住说话）
- 整轨开头 1.6s 淡入、结尾 3.0s 淡出，峰值限幅 0.98
- 输出单声道 22050 Hz wav + `libmp3lame -b:a 64k` mp3（约 1MB/2min，便于 base64 内嵌）

## 4. 构建 HyperFrames 合成（1920×1080）

工程目录（示例 `tmp/rem-build/hf/`）：
```
index.html                 # 单文件合成
assets/vendor/gsap.min.js
assets/vendor/scene.js     # 按需：esbuild 打包后的 Three.js/物理/图表运行时（单文件 IIFE）
assets/audio/mix.wav       # HyperFrames 渲染用
hyperframes.json / meta.json
```

### 4.1 科学内容必须用 JS 库渲染（禁止纯文本/手画替代）

**原则**：简单装饰、布局、箭头、圆点可以用 HTML/CSS；但只要出现**数理化公式、代码、函数图像/统计图、3D 模型、物理模拟**，就必须用下表的专业 JS 库生成渲染结果，不能用普通文字、Unicode 符号拼凑，也不能用几句文字描述代替画面。所有库必须离线内联，禁止在合成或播放器里引用 CDN。

| 内容类型 | 首选 JS 库 | 推荐渲染方式 | 禁止做法 |
| --- | --- | --- | --- |
| 数学/物理公式（分式、根号、上下标、积分、矩阵） | `mathjax-full`（已有）；备选 `katex` | **构建期** TeX → 内联 SVG（`mathjax-full` SVG 输出，无需字体文件）；或 KaTeX HTML + 内联 CSS/woff2 字体 | 用 `a/b`、`x^2`、手写 `<sup>` 拼公式；把 `$...$`/`\frac` 原文直接显示 |
| 化学式/化学方程式 | `mathjax-full` 的 mhchem `\ce{}` | 构建期转为内联 SVG（与公式同一管线） | 手敲 `H2O`、用文字解释反应过程代替方程式 |
| 代码/算法/终端输出 | `highlight.js`（已有）；备选 Prism | `hljs.highlight(code, { language }).value` 生成带 `.hljs-*` 的 HTML，内联 `highlight.js/styles/github.css`（或 dark 主题） | 纯 `<pre>` 灰色文本；用截图/手打代码当图片 |
| 函数图像/统计图/2D 几何 | `echarts`（已有）或由数学生成 SVG path | ECharts SSR → `renderToSVGString()` 输出内联 SVG；函数图像用 JS 采样生成 `<path>`，GSAP 动画 `stroke-dashoffset` / 裁剪揭示 | 用文字描述曲线趋势；手摆几个点冒充函数图像 |
| 3D 场景/分子结构/立体几何 | `three` | WebGLRenderer 画在 1920×1080 `<canvas>` 上，程序化几何与材质 | 用 2D 方块或文字说明代替 3D 结构 |
| 2D/3D 物理模拟（抛体、碰撞、单摆、受力） | 2D：`matter-js`；3D：`cannon-es` | 构建期按固定步长预计算轨迹，合成时按绝对时间 `t` 查表/插值渲染 | 浏览器里 `requestAnimationFrame` 自由积分；依赖 `Date.now()`/`Math.random()` |

#### 4.1.1 公式：MathJax TeX → 内联 SVG（构建期完成）

```js
// 构建脚本（ESM 或 .cjs 内用 await import）：公式 / 化学式 → 自带 SVG，无外部字体依赖
import { mathjax } from 'mathjax-full/js/mathjax.js'
import { TeX } from 'mathjax-full/js/input/tex.js'
import { SVG } from 'mathjax-full/js/output/svg.js'
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js'
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js'

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
const doc = mathjax.document('', {
  InputJax: new TeX({ packages: AllPackages }), // AllPackages 已含 mhchem，可写 \ce{}
  OutputJax: new SVG({ fontCache: 'local' })
})
const texToSvg = (tex, display = true) => adaptor.outerHTML(doc.convert(tex, { display }))

// 用法：拼进场景 DOM（注意 JS 字符串里反斜杠要双写）
// texToSvg('\\frac{a}{b} + \\sqrt{x}')  →  <mjx-container><svg>...</svg></mjx-container>
// texToSvg('\\ce{2H2 + O2 -> 2H2O}')
```

用 `mathjax-full` 的 SVG 输出时**不需要**内联字体文件；若用 KaTeX，必须同时复制 `katex.min.css` 与 `katex/dist/fonts/` 到 `assets/vendor/katex/` 并在合成与最终 HTML 中本地引用，化学式需额外引入 `katex/dist/contrib/mhchem.min.js`。

#### 4.1.2 代码：highlight.js 高亮 + 内联主题

```js
import hljs from 'highlight.js'
import fs from 'node:fs'
const html = hljs.highlight(code.trim(), { language: 'python' }).value
const theme = fs.readFileSync('node_modules/highlight.js/styles/github.css', 'utf8')
// 场景里放：<pre class="code-card"><code class="hljs">${html}</code></pre>
// 合成 <style> 中内联 theme，再覆盖 .code-card 背景/圆角/字号，保证投影清晰（字号 ≥ 28px）
```

#### 4.1.3 图表/函数图像：ECharts SSR → SVG

```js
import * as echarts from 'echarts'
const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 900, height: 520 })
chart.setOption({
  animation: false, // 截图/dispose 更稳；动画交给外层 GSAP
  xAxis: { type: 'value' }, yAxis: { type: 'value' },
  series: [{ type: 'line', smooth: true, showSymbol: false, data: [[0, 0], [1, 1], [2, 4]] }]
})
const svgHtml = chart.renderToSVGString()
chart.dispose()
```

函数图像/几何图形也可以直接用 JS 按数学公式采样生成 `<svg><path d="..."/></svg>`，坐标必须由公式计算，不要手动摆点。

#### 4.1.4 3D / 物理引擎：Three.js / cannon-es（seek 安全 + 确定性）

HyperFrames 的 `check` / `snapshot` 与播放器都是**按时间 seek**，不是连续录屏，所以 3D/物理必须满足：**任意时间点 t 都能复现同一画面**。

1. **物理预计算（构建期 Node）**，固定步长 `1/60`，固定随机种子，不用 `Date.now()` / `Math.random()`：

```js
// 构建期：cannon-es（3D）或 matter-js（2D）预计算整段轨迹 → 内嵌 JSON
const CANNON = (await import('cannon-es')).default
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) })
// ...创建 body ...
const frames = []
const dt = 1 / 60
for (let i = 0; i <= Math.ceil(total * 60) + 1; i++) {
  world.step(dt)
  frames.push({
    t: i * dt,
    pos: [body.position.x, body.position.y, body.position.z],
    quat: [body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w]
  })
}
// 2D matter-js 同理：Engine.update(engine, 1000 / 60) 固定步进，不要传可变 delta
```

2. **esbuild 打包成单个 IIFE**（安装见 §0；在 `tmp/rem-build` 目录执行，`three` 从该目录的 `node_modules` 解析）：

```bash
cd tmp/rem-build
npx esbuild scene/entry.js --bundle --minify --format=iife \
  --outfile=hf/assets/vendor/scene.js
```

```js
// scene/entry.js：导出按绝对时间渲染的函数，不使用独立 rAF 循环
import * as THREE from 'three'
const canvas = document.getElementById('scene-canvas')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setSize(1920, 1080, false)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100)
camera.position.set(0, 1.5, 6)
// 程序化几何/材质；不要外部贴图、字体、CDN
window.__HF_FRAMES__ = /* 构建期写进来的 frames 数组或 JSON 文件内联 */
window.__renderSceneAt = (t) => {
  // 1) 按 t 在 frames 中定位相邻两帧并插值 pos/quat
  // 2) 把物体摆到该状态（每次先 resetQuaternion/reset 再 set，保证 seek 可逆）
  // 3) 相机/光照也可以随 t 确定性变化
  renderer.render(scene, camera)
}
window.__renderSceneAt(0)
```

3. **接入 GSAP 时间轴**（主合成脚本创建 `tl` 后加一个 dummy tween，驱动按 t 渲染）：

```js
const clock = { t: 0 }
tl.fromTo(clock, { t: 0 }, {
  t: total, duration: total, ease: 'none',
  onUpdate: () => window.__renderSceneAt?.(clock.t)
}, 0)
window.__renderSceneAt?.(0)
```

4. **最终单文件播放器**：`assets/vendor/scene.js` 和 `<canvas>` 必须一起内联进 `public/videos/<slug>.html`（不要留下相对路径或 CDN 引用）。推荐正文用命名导入 `import { Scene, PerspectiveCamera, WebGLRenderer } from 'three'` 减小体积并 `--minify`；整个单文件 1.5–4MB 属正常。

规范要点：
- `<div id="root" data-composition-id="<id>" data-start="0" data-duration="<total>" data-width="1920" data-height="1080">`
- 每个场景 `<section class="clip scene" id="s1" data-start="..." data-duration="...">`，总时长包含所有场景
- `<audio id="hf-mix" data-start="0" data-duration="<total>" data-track-index="20" data-volume="1" src="assets/audio/mix.wav">`
- GSAP：`var tl = gsap.timeline({ paused: true })`，时间一律用**绝对秒**（从 timing.json 读出场景/句起点计算，不再做倍数缩放）；结尾 `tl.to('#root',{opacity:1,duration:0.001}, total-0.001)` 撑满时长；注册
  `window.__timelines['<id>'] = tl`
- 所有动画 `fromTo`（seek 安全），动画入点与旁白对齐：标题入场在句 1 前，关键结论/公式在句 2 提到时出现
- 字幕：`#captions` 内 12 个 `.cap`，时间轴 `tl.set(opacity 0)` + 区间淡入淡出；字幕条是**浮层**（底部 56px、`pointer-events:none`），不要为它预留空白区
- 视觉：浅色渐变背景 + 网格 + 光斑；每场景左上 `s-index / s-title / s-sub`，右上胶囊 `s-badge`；字号 ≥28px（阅读文字）；主色 sky `#0284c7` / amber `#d97706` / violet / emerald，与数学课程一致
- 简单的布局/装饰物可以用 HTML/CSS 画（草莓圆点、盘子卡、正误勾叉）；但**公式、代码、图表、3D、物理模拟必须按 §4.1 用专业 JS 库渲染**，不能退化成纯文本或手画替代
- 构建脚本若需在 CJS 中加载 ESM 库（MathJax、ECharts、three、cannon-es），用 `await import(...)` 或把构建脚本改为 `.mjs`

验收：

```bash
cd tmp/rem-build/hf
HYPERFRAMES_CHROME_SANDBOX=0 PRODUCER_BROWSER_GPU_MODE=software npx --yes hyperframes@0.10.58 check
# 必须 0 errors；warning 可接受（对比度/文件过长等）
HYPERFRAMES_CHROME_SANDBOX=0 PRODUCER_BROWSER_GPU_MODE=software \
  npx --yes hyperframes@0.10.58 snapshot --at 8,27,50,76,97,120
# 打开 contact-sheet.jpg 逐场景检查画面、字幕、是否遮挡
```

科学内容的额外验收：
- 公式区 DOM 内是 `mjx-container svg`（MathJax）或 `.katex`，画面里不能出现原始 `$`、`\frac`、`\ce` 或 `H2O` 这样的未渲染文本
- 代码区 DOM 内是带 `.hljs-*` class 的 span，语法着色正常、无横向溢出
- 图表是内联 `<svg>`（非空白、非文字描述）；3D/物理 snapshot 帧里 canvas 有画面，且同一时间点重复 snapshot 姿态一致（确定性）
- 最终 `public/videos/<slug>.html` 搜索不到 `http://`/`https://` CDN 脚本、`import ... from` 裸模块路径；单文件可离线打开

## 5. 打包为站内单文件播放器

输出到 `public/videos/<slug>.html`（由 Nuxt 静态托管，路径 `/videos/<slug>.html`）：

- 把 `assets/vendor/gsap.min.js` **内联**进 `<script>`
- 如合成使用了 3D/物理 `assets/vendor/scene.js`，同样内联进来，并保留对应的 `<canvas>`；公式/代码是构建期静态 HTML/SVG，不需要额外运行时库
- 把 `mix.mp3` 以 `src="data:audio/mpeg;base64,..."` 替换音频 src（所有访客听到同一条微软 TTS 音轨，不依赖访客系统）
- 在 `</head>` 前插入 `#hf-player-style`，`</body>` 前插入封面 `#hf-poster` + 控制条 `#hf-ui` + 播放器脚本
- 播放器行为（来自参考实现，可直接复用）：
  - **不自动播放**：初始显示封面 + 「点击播放」，点击封面或播放键才开始
  - `#root` 按窗口尺寸 `translate(-50%,-50%) scale()` 适配 16:9；场景显隐按 `dataset.start/duration` 控制
  - 控制条：播放/暂停、进度条、时间、**倍速按钮**（0.75×/1×/1.25×/1.5×/2×，同步 `audio.playbackRate`）、重播、CC 字幕开关；播放中 2.2s 后自动隐藏，移动鼠标/点击显示
  - 音频同步：`mix.currentTime` 对齐 `tl.time()`，漂移 >0.35s 时重同步；倍速改变时 `last = performance.now()` 防止时间跳变
  - 支持空格播放/暂停；`prefers-reduced-motion` 可选静态展示
  - **教师讲解自动播放桥**：播放器脚本需监听 `message`：收到 `{ type: 'doc-play:start-demo', token }` 时自动点击封面/播放按钮并把按钮中心坐标以 `video-node-play-focus` 回传父页面；`doc-play:pause-demo` / `doc-play:resume-demo` / `doc-play:stop-demo` 控制暂停、继续、停止；`#hf-mix` 触发 `ended` 时回传 `{ type: 'video-node-ended', token }`，供阅读页教师模式自动播放视频并等待结束后继续讲解。

> 可直接从 `public/videos/math-g1-5-numbers.html` 或 `math-g2-remainders.html` 抽取
> `<style id="hf-player-style">` 与最后一段 `(function () { var tl = window.__timelines...)` 脚本，
> 把脚本里的 `window.__timelines['math-five']` 替换成新合成 id，并把封面文案换成新标题。

## 6. 写入章节并验收

通过本地 API（管理员 `admin` / `Admin@123`）：

1. `POST /api/auth/login` 取 `session` cookie
2. `GET /api/dashboard/data/docSections/<sectionId>` **备份原 content**
3. 在开头导入段（通常 index 2）后插入：
   ```json
   { "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "🎬 知识动画：<章节名>" }] }
   { "type": "video", "attrs": { "src": "/videos/<slug>.html", "previewType": "hyperframes", "kind": "hyperframes", "name": "<标题>", "width": 1280, "height": 720, "uploaded": true } }
   ```
   （幂等：已存在相同 src 的 video 节点则跳过）
4. `PUT /api/dashboard/data/docSections/<sectionId>` 写回 `content`（会生成版本快照）
5. 验证：
   - `GET /api/doc/doc/<docId>/<sectionId>` 返回 video 节点且 `src` 正确；`GET /videos/<slug>.html` 200 且含 `window.__timelines`
   - Playwright 打开页面：`iframe[src*="<slug>"]` 存在、`window.__timelines['<id>'].duration()` = total、封面 `display:flex`、音频 `paused=true`；
     点击封面后 `tl.time()` 推进且 `audio.paused=false`、倍速按钮切到 `1.25×` 且 `audio.playbackRate=1.25`、暂停生效、无 console error

## 7. 检查清单

- [ ] 配音是微软 Neural TTS（edge-tts）且已混入背景音乐（非静音、非浏览器 speechSynthesis）
- [ ] 节奏按旁白反推：每句前留画面、句间 1.4s+ 停顿、段尾 2s 停留；整体不仓促
- [ ] 字幕与旁白逐句对齐（按有声区间），且是底部浮层不挡内容
- [ ] 不自动播放；有封面、倍速（含 1× 慢速基准）、进度、重播、CC
- [ ] 公式用 MathJax SVG / KaTeX 渲染，化学式用 `\ce{}`，代码用 highlight.js/Prism 高亮，图表用 ECharts/SVG（无纯文本公式/代码/图表）
- [ ] 3D 用 Three.js、物理用 cannon-es/matter-js，固定步长预计算、seek 可复现、最终单文件已内联运行时与资源
- [ ] HyperFrames `check` 0 errors；snapshot 抽帧目视检查无空白/遮挡/溢出、公式/代码/3D 画面正确
- [ ] 视频已写入目标章节（有备份），页面与静态资源均 200，Playwright 验收通过

## 8. 常见坑

- `npx hyperframes` 在 macOS 上若 Chrome SIGTRAP 崩溃：设置 `HYPERFRAMES_CHROME_SANDBOX=0 PRODUCER_BROWSER_GPU_MODE=software`；缺 `ffprobe` 时用 `ffprobe-static` 并设置 `HYPERFRAMES_FFPROBE_PATH`
- 写死秒数再整体乘系数容易让后期动画与配音错位——**用配音时长反推时间轴**，直接生成绝对秒
- 字幕过长会超宽换行：每句旁白控制在一行（≤30 字屏幕内），HTML `white-space: nowrap`
- base64 MP3 内嵌后 HTML 约 1.4MB，属正常；不要再把 wav 也内联
- 写入章节前必须先 GET 备份；只改目标 section，不要重播/重建整门课程
- 合成 id、`data-composition-id`、`window.__timelines` key、播放器脚本里的 key 四处必须一致
- 公式/代码不要偷懒用纯文本：`\frac` 原文、手写 `a/b`、灰色 `<pre>` 都是无效科普画面；必须用 MathJax/KaTeX、highlight.js 等库产出真实排版
- 3D/物理常见翻车：在浏览器用 `requestAnimationFrame` 自由积分 → HyperFrames `snapshot` / 播放器 seek 后姿态与配音不一致。必须在构建期固定步长预计算帧，再按绝对时间 `t` 插值渲染；并给 `WebGLRenderer` 设 `preserveDrawingBuffer: true`，在 `onUpdate` 里调用 `renderAt(t)`
- WebGL 在 headless 软件渲染下若 canvas 抽帧为空白：确认运行环境带 `HYPERFRAMES_CHROME_SANDBOX=0 PRODUCER_BROWSER_GPU_MODE=software`，且渲染函数在 `tl` 的 `onUpdate` 中被调用（不是只跑一次初始化）；不要把 `scene.js` 遗漏在最终单文件播放器之外
- MathJax 的 `AllPackages` 已包含 mhchem，可直接 `\ce{...}`；若使用 KaTeX 而只内联 CSS 不复制字体，公式会变方块/宋体错位
- 单文件内联体积过大时：公式用构建期 SVG、代码用构建期高亮（零运行时库），只把真正的 3D/物理库用 esbuild 命名导入 + `--minify` 打包一次，避免重复内联三份 three.js
- **KaTeX 嵌套 span 导致画面溢出/混乱**：KaTeX 输出包含大量内部 `<span>`，CSS 中不要写 `.s2-foot span{...}`、`.chips span{...}` 这类后代选择器，否则会把每个 KaTeX 内部 span 都套上药丸背景/大字号，造成巨大溢出（常见于第二句字幕/卡片动画出现的 30 秒后时段）。应改用 `.s2-foot > span` 或专用 class（如 `.math-chip`）。
- **制作后不能只查开头**：必须用 Playwright 按场景和关键时间段 seek 截图（尤其是字幕切换、卡片入场、公式出现后的中后段，如 31–35s），确认布局 no overflow、无遮挡/重叠；修复后重新执行 `check`、snapshot 和分段截图。
