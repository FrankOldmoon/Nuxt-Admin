const fs = require('fs')
const path = require('path')

const timing = JSON.parse(fs.readFileSync('tmp/rem-build/timing.json', 'utf8'))
const COMP_ID = timing.compositionId
const TOTAL = timing.total
const SCENES = timing.scenes
const LINES = timing.lines
const HF_DIR = 'tmp/rem-build/hf'
const OUT_HTML = 'public/videos/math-g2-remainders.html'

const gsap = fs.readFileSync('/Users/oldmoon/WorkBuddy/2026-12-22-08-08-01/tools/node_modules/gsap/dist/gsap.min.js', 'utf8')
const existingPub = fs.readFileSync('public/videos/math-g1-5-numbers.html', 'utf8')

// Reuse the generic player style + script from the sibling video.
const styleStart = existingPub.indexOf('<style id="hf-player-style">')
const styleEnd = existingPub.indexOf('</style>', styleStart) + '</style>'.length
const playerStyle = existingPub.slice(styleStart, styleEnd)
const tlMarker = '(function () {\n        var tl = window.__timelines'
const tlStart = existingPub.lastIndexOf(tlMarker)
if (tlStart < 0) throw new Error('player script not found')
const tlEnd = existingPub.indexOf('</script>', tlStart)
let playerScript = existingPub.slice(tlStart, tlEnd).replaceAll("'math-five'", JSON.stringify(COMP_ID))

const sceneHtml = `
      <!-- Scene 1: title -->
      <section class="clip scene" id="s1" data-start="${SCENES[0].start}" data-duration="${SCENES[0].duration}">
        <div class="s1-wrap">
          <div class="s1-kicker">二年级数学 · 下册</div>
          <h1 class="s1-title"><span class="hl">有余数的</span>除法</h1>
          <p class="s1-sub">余数的含义与余数、除数的关系</p>
          <div class="s1-tags">
            <span class="s1-tag t1">平均分</span>
            <span class="s1-tag t2">余数</span>
            <span class="s1-tag t3">商</span>
            <span class="s1-tag t4">余数 &lt; 除数</span>
          </div>
        </div>
        <div class="s1-stage">
          <div class="s1-ring"></div>
          <div class="s1-eq-card">
            <div class="s1-eq-row">
              <span class="s1-eq"><span>17</span><span class="op">÷</span><span>4</span><span class="op">=</span><span class="q">4</span><span class="dots">……</span><span class="r">1</span></span>
            </div>
            <div class="s1-labels">
              <div class="s1-callout q"><b>商 4</b><span>装了 4 盘</span></div>
              <div class="s1-callout r"><b>余数 1</b><span>剩下 1 个，不够再分</span></div>
            </div>
          </div>
        </div>
      </section>

      <!-- Scene 2: split 17 strawberries -->
      <section class="clip scene" id="s2" data-start="${SCENES[1].start}" data-duration="${SCENES[1].duration}">
        <div class="s-head">
          <div class="s-index">01 / 06</div>
          <div class="s-title">分一分 · 17 个草莓</div>
          <div class="s-sub">17 ÷ 4 = 4 …… 1</div>
        </div>
        <div class="s-badge"><i></i>每 4 个装一盘</div>
        <div class="s2-plates">
          <div class="plate-card">
            <div class="plate-title">第 1 盘</div>
            <div class="plate-dots"><span class="berry"></span><span class="berry"></span><span class="berry"></span><span class="berry"></span></div>
            <div class="plate-note">4 个</div>
          </div>
          <div class="plate-card">
            <div class="plate-title">第 2 盘</div>
            <div class="plate-dots"><span class="berry"></span><span class="berry"></span><span class="berry"></span><span class="berry"></span></div>
            <div class="plate-note">4 个</div>
          </div>
          <div class="plate-card">
            <div class="plate-title">第 3 盘</div>
            <div class="plate-dots"><span class="berry"></span><span class="berry"></span><span class="berry"></span><span class="berry"></span></div>
            <div class="plate-note">4 个</div>
          </div>
          <div class="plate-card">
            <div class="plate-title">第 4 盘</div>
            <div class="plate-dots"><span class="berry"></span><span class="berry"></span><span class="berry"></span><span class="berry"></span></div>
            <div class="plate-note">4 个</div>
          </div>
          <div class="plate-card leftover">
            <div class="plate-title">剩下</div>
            <div class="plate-dots"><span class="berry amber"></span></div>
            <div class="plate-note">1 个</div>
          </div>
        </div>
        <div class="s2-eqbar">
          <div class="s2-eq">17 <span class="op">÷</span> 4 <span class="op">=</span> <span class="q">4</span> <span class="dots">……</span> <span class="r">1</span></div>
          <div class="s2-tags">
            <span class="s2-tag q">商 4 → 装了 4 盘</span>
            <span class="s2-tag r">余数 1 → 还剩 1 个</span>
          </div>
        </div>
      </section>

      <!-- Scene 3: meaning / reading -->
      <section class="clip scene" id="s3" data-start="${SCENES[2].start}" data-duration="${SCENES[2].duration}">
        <div class="s-head">
          <div class="s-index">02 / 06</div>
          <div class="s-title">读一读 · 余数表示什么</div>
          <div class="s-sub">读作：17 除以 4 等于 4 余 1</div>
        </div>
        <div class="s-badge"><i></i>余数 = 剩下不够再分的数</div>
        <div class="s3-grid">
          <div class="s3-eqcard">
            <div class="s3-eq">17 <span class="op">÷</span> 4 <span class="op">=</span> <span class="q">4</span> <span class="dots">……</span> <span class="r">1</span></div>
            <div class="s3-read">读作：<b>17 除以 4 等于 4 余 1</b></div>
            <div class="s3-arrow-row"><span class="s3-chip q">商 4</span><span class="s3-chip r">余数 1</span></div>
          </div>
          <div class="s3-cards">
            <div class="s3-card q">
              <div class="s3-card-k">商 4</div>
              <div class="s3-card-v">表示装了 <b>4 盘</b></div>
              <div class="s3-card-d">每份分到的个数</div>
            </div>
            <div class="s3-card r">
              <div class="s3-card-k">余数 1</div>
              <div class="s3-card-v">表示剩下 <b>1 个</b></div>
              <div class="s3-card-d">分完后剩下、不够再分一份</div>
            </div>
          </div>
        </div>
        <div class="s3-note">
          <span class="s3-note-tag">正好分完</span>
          <span>没有剩余时，余数是 <b>0</b>，可以不写余数。例如：<b>12 ÷ 4 = 3</b></span>
        </div>
      </section>

      <!-- Scene 4: remainder < divisor -->
      <section class="clip scene" id="s4" data-start="${SCENES[3].start}" data-duration="${SCENES[3].duration}">
        <div class="s-head">
          <div class="s-index">03 / 06</div>
          <div class="s-title">想一想 · 余数能等于除数吗？</div>
          <div class="s-sub">Remainder must be smaller than the divisor</div>
        </div>
        <div class="s-badge"><i></i>每 4 个装一盘</div>
        <div class="s4-grid">
          <div class="s4-card" id="s4-left">
            <div class="s4-card-title"><i></i>如果剩下 4 个……</div>
            <div class="s4-dots">
              <span class="berry amber"></span><span class="berry amber"></span><span class="berry amber"></span><span class="berry amber"></span>
            </div>
            <div class="s4-claim" id="s4-claim">每 4 个就能装 1 盘！</div>
            <div class="s4-plate" id="s4-plate">
              <span class="s4-plate-label">→ 这 4 个还能再装 1 盘</span>
              <div class="s4-plate-inner"><span class="berry"></span><span class="berry"></span><span class="berry"></span><span class="berry"></span></div>
              <span class="s4-plate-who">还能再分一份</span>
            </div>
          </div>
          <div class="s4-card" id="s4-right">
            <div class="s4-card-title"><i></i>所以</div>
            <div class="s4-rule">余数 <span class="lt">&lt;</span> 除数</div>
            <div class="s4-rows">
              <div class="s4-row"><span class="k">除数是 4</span><span class="v">余数只能是 <b>1、2、3</b></span></div>
              <div class="s4-row"><span class="k">最大余数</span><span class="v">4 − 1 = <b>3</b></span></div>
            </div>
            <div class="s4-warn">⚠ 余数不能等于除数！</div>
          </div>
        </div>
      </section>

      <!-- Scene 5: max remainder / min divisor -->
      <section class="clip scene" id="s5" data-start="${SCENES[4].start}" data-duration="${SCENES[4].duration}">
        <div class="s-head">
          <div class="s-index">04 / 06</div>
          <div class="s-title">记一记 · 最大余数与最小除数</div>
          <div class="s-sub">Max remainder − Min divisor</div>
        </div>
        <div class="s-badge"><i></i>余数 <small>＜</small> 除数</div>
        <div class="s5-grid">
          <div class="s5-card" id="s5-left">
            <div class="s5-card-title"><i></i>已知除数，求最大余数</div>
            <div class="s5-formula">余数最大 = 除数 − 1</div>
            <div class="s5-rows">
              <div class="s5-row"><span class="s5-d">除数 <b>4</b></span><span class="s5-arrow">→</span><span class="s5-r">余数最大 <b>3</b></span></div>
              <div class="s5-row"><span class="s5-d">除数 <b>6</b></span><span class="s5-arrow">→</span><span class="s5-r">余数最大 <b>5</b></span></div>
              <div class="s5-row"><span class="s5-d">除数 <b>8</b></span><span class="s5-arrow">→</span><span class="s5-r">余数最大 <b>7</b></span></div>
            </div>
          </div>
          <div class="s5-card" id="s5-right">
            <div class="s5-card-title"><i></i>已知余数，求最小除数</div>
            <div class="s5-formula">除数最小 = 余数 + 1</div>
            <div class="s5-big">
              <div class="s5-big-row"><span class="s5-big-k">余数 <b>5</b></span><span class="s5-big-arrow">→</span><span class="s5-big-v">除数最小 <b>6</b></span></div>
              <div class="s5-big-note">5 + 1 = 6　因为余数一定要比除数小</div>
            </div>
          </div>
        </div>
      </section>

      <!-- Scene 6: trial quotient + summary -->
      <section class="clip scene" id="s6" data-start="${SCENES[5].start}" data-duration="${SCENES[5].duration}">
        <div class="s-head">
          <div class="s-index">05 / 06</div>
          <div class="s-title">算一算 · 试商与总结</div>
          <div class="s-sub">Try the quotient · Lesson summary</div>
        </div>
        <div class="s-badge"><i></i>想乘数，找商和余数</div>
        <div class="s6-grid">
          <div class="s6-card" id="s6-left">
            <div class="s6-card-title"><i></i>算 21 ÷ 5</div>
            <div class="s6-step" id="s6-step1"><span class="n">①</span>想：<b>5 × 4 = 20</b>，最接近 21 又比 21 小</div>
            <div class="s6-step" id="s6-step2"><span class="n">②</span>余数：<b>21 − 20 = 1</b></div>
            <div class="s6-result" id="s6-result">21 ÷ 5 = <span class="q">4</span> …… <span class="r">1</span></div>
            <div class="s6-checks" id="s6-checks">检查：余数 1 <span class="lt">&lt;</span> 除数 5 ✓</div>
          </div>
          <div class="s6-card" id="s6-right">
            <div class="s6-card-title"><i></i>今天学会了</div>
            <div class="s6-list">
              <div class="s6-item c1"><span class="tick">✓</span>余数：剩下不够再分的数</div>
              <div class="s6-item c2"><span class="tick">✓</span>余数一定比除数小</div>
              <div class="s6-item c3"><span class="tick">✓</span>余数最大 = 除数 − 1</div>
              <div class="s6-item c4"><span class="tick">✓</span>除数最小 = 余数 + 1</div>
            </div>
            <div class="s6-end" id="s6-end">余数一定要比除数小！</div>
          </div>
        </div>
      </section>
`

const captionHtml = timing.captions.map((range, i) => {
  let text = LINES[i]
  text = text
    .replaceAll('余数', '<em>余数</em>')
    .replaceAll('商', '<em>商</em>')
    .replaceAll('17', '<em>17</em>')
    .replaceAll('除数', '<em>除数</em>')
  return `        <div class="cap">${text}</div>`
}).join('\n')

const style = `
      :root {
        --sky: #38bdf8; --sky-deep: #0284c7; --violet: #8b5cf6; --amber: #f59e0b;
        --rose: #fb7185; --emerald: #10b981; --ink: #0f172a; --muted: #64748b;
        --card: rgba(255, 255, 255, 0.88);
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 1920px; height: 1080px; overflow: hidden; background: #eef6ff; }
      #root {
        position: absolute; inset: 0; overflow: hidden; color: var(--ink);
        font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
        background:
          radial-gradient(900px 700px at 88% 8%, rgba(56, 189, 248, 0.20), transparent 68%),
          radial-gradient(900px 700px at 6% 96%, rgba(167, 139, 250, 0.18), transparent 70%),
          radial-gradient(760px 560px at 54% 48%, rgba(253, 186, 116, 0.16), transparent 72%),
          linear-gradient(135deg, #fef9ef 0%, #eef6ff 52%, #f5f3ff 100%);
      }
      .bg-grid {
        position: absolute; inset: 0; pointer-events: none;
        background-image:
          linear-gradient(rgba(15, 23, 42, 0.045) 1px, transparent 1px),
          linear-gradient(90deg, rgba(15, 23, 42, 0.045) 1px, transparent 1px);
        background-size: 96px 96px;
        -webkit-mask-image: radial-gradient(1200px 760px at 50% 46%, #000 15%, transparent 88%);
        mask-image: radial-gradient(1200px 760px at 50% 46%, #000 15%, transparent 88%);
      }
      .blob { position: absolute; border-radius: 999px; filter: blur(2px); opacity: 0.65; }
      .blob-1 { width: 180px; height: 180px; left: -40px; top: 140px; background: rgba(251, 191, 36, 0.22); }
      .blob-2 { width: 240px; height: 240px; right: -70px; bottom: 110px; background: rgba(56, 189, 248, 0.2); }
      .blob-3 { width: 120px; height: 120px; right: 180px; top: 110px; background: rgba(244, 114, 182, 0.16); }

      .clip { position: absolute; inset: 0; }
      .scene { position: absolute; inset: 0; overflow: hidden; }

      .s-head { position: absolute; left: 120px; top: 58px; display: flex; flex-direction: column; gap: 6px; }
      .s-index { font-size: 22px; font-weight: 700; letter-spacing: 0.18em; color: #94a3b8; }
      .s-title { font-size: 70px; line-height: 1.08; font-weight: 900; letter-spacing: -0.01em; color: var(--ink); }
      .s-sub { font-size: 26px; font-weight: 600; color: #64748b; letter-spacing: 0.04em; }
      .s-badge {
        position: absolute; right: 120px; top: 78px; display: flex; align-items: center; gap: 12px;
        padding: 12px 26px; border-radius: 999px;
        background: rgba(255, 255, 255, 0.8); border: 2px solid rgba(148, 163, 184, 0.3);
        font-size: 26px; font-weight: 700; color: #475569;
        box-shadow: 0 16px 40px rgba(15, 23, 42, 0.06);
      }
      .s-badge i { width: 16px; height: 16px; border-radius: 50%; background: var(--sky); display: inline-block; }
      .s-badge small { font-size: 22px; color: var(--rose); font-weight: 900; }

      /* strawberry dot */
      .berry {
        width: 62px; height: 62px; border-radius: 50%; position: relative; display: block;
        background: radial-gradient(circle at 35% 30%, #fda4af, #fb7185 55%, #e11d48);
        box-shadow: inset 0 -6px 0 rgba(15, 23, 42, 0.12);
      }
      .berry::after {
        content: ""; position: absolute; left: 50%; top: -13px; width: 12px; height: 20px;
        margin-left: -6px; border-radius: 6px; background: #15803d; transform: rotate(18deg);
      }
      .berry.amber {
        background: radial-gradient(circle at 35% 30%, #fde68a, #fbbf24 55%, #d97706);
        box-shadow: inset 0 -6px 0 rgba(15, 23, 42, 0.12), 0 0 0 4px rgba(245, 158, 11, 0.25);
      }

      /* ---------- Scene 1 ---------- */
      #s1 .s1-wrap { position: absolute; left: 120px; top: 210px; width: 900px; }
      .s1-kicker {
        display: inline-flex; align-items: center; gap: 14px; padding: 12px 26px; border-radius: 999px;
        background: rgba(56, 189, 248, 0.14); border: 2px solid rgba(56, 189, 248, 0.35);
        color: var(--sky-deep); font-size: 28px; font-weight: 800; letter-spacing: 0.08em;
      }
      .s1-title { margin-top: 38px; font-size: 120px; line-height: 1.08; font-weight: 900; letter-spacing: -0.03em; color: var(--ink); }
      .s1-title .hl { color: var(--sky-deep); }
      .s1-sub { margin-top: 30px; font-size: 36px; line-height: 1.5; font-weight: 600; color: #475569; }
      .s1-tags { margin-top: 46px; display: flex; gap: 16px; }
      .s1-tag {
        padding: 15px 28px; border-radius: 22px; font-size: 28px; font-weight: 800;
        background: #fff; border: 2px solid rgba(148, 163, 184, 0.26);
        box-shadow: 0 18px 44px rgba(15, 23, 42, 0.08);
      }
      .s1-tag.t1 { color: var(--sky-deep); }
      .s1-tag.t2 { color: var(--amber); }
      .s1-tag.t3 { color: var(--violet); }
      .s1-tag.t4 { color: var(--emerald); }
      .s1-stage { position: absolute; right: 90px; top: 200px; width: 860px; height: 700px; }
      .s1-ring {
        position: absolute; left: 50%; top: 50%; width: 700px; height: 700px; margin: -350px 0 0 -350px;
        border-radius: 50%; border: 3px dashed rgba(56, 189, 248, 0.32);
      }
      .s1-eq-card {
        position: absolute; left: 40px; top: 120px; width: 780px; border-radius: 44px; padding: 46px 40px;
        background: #fff; border: 3px solid rgba(148, 163, 184, 0.22);
        box-shadow: 0 30px 70px rgba(15, 23, 42, 0.12);
      }
      .s1-eq-row { display: flex; justify-content: center; }
      .s1-eq { font-size: 88px; font-weight: 900; letter-spacing: -0.02em; display: inline-flex; align-items: center; gap: 14px; }
      .s1-eq .op { color: #94a3b8; font-weight: 700; }
      .s1-eq .q { color: var(--sky-deep); }
      .s1-eq .r { color: #d97706; }
      .s1-eq .dots { font-size: 56px; color: #94a3b8; letter-spacing: 0; }
      .s1-labels { margin-top: 38px; display: flex; gap: 28px; justify-content: center; }
      .s1-callout {
        display: flex; flex-direction: column; gap: 6px; padding: 18px 26px; border-radius: 24px;
        background: #f8fafc; border: 2px solid rgba(148, 163, 184, 0.25); min-width: 270px;
      }
      .s1-callout b { font-size: 36px; font-weight: 900; }
      .s1-callout span { font-size: 24px; font-weight: 600; color: #64748b; }
      .s1-callout.q { background: #eff6ff; border-color: #bfdbfe; }
      .s1-callout.q b { color: var(--sky-deep); }
      .s1-callout.r { background: #fffbeb; border-color: #fde68a; }
      .s1-callout.r b { color: #b45309; }

      /* ---------- Scene 2 ---------- */
      .s2-plates { position: absolute; left: 120px; right: 120px; top: 250px; display: flex; gap: 28px; justify-content: space-between; }
      .plate-card {
        flex: 1; height: 400px; border-radius: 36px; background: var(--card);
        border: 3px solid rgba(148, 163, 184, 0.22);
        box-shadow: 0 26px 60px rgba(15, 23, 42, 0.10);
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 26px;
        position: relative;
      }
      .plate-title { font-size: 32px; font-weight: 800; color: #475569; }
      .plate-dots { display: flex; flex-wrap: wrap; justify-content: center; gap: 18px; width: 200px; }
      .plate-note { font-size: 30px; font-weight: 800; color: #334155; }
      .plate-card.leftover {
        background: #fffbeb; border: 3px dashed #f59e0b;
      }
      .plate-card.leftover .plate-title, .plate-card.leftover .plate-note { color: #b45309; }
      .s2-eqbar {
        position: absolute; left: 50%; bottom: 150px; transform: translateX(-50%);
        display: flex; flex-direction: column; align-items: center; gap: 18px;
      }
      .s2-eq { font-size: 84px; font-weight: 900; letter-spacing: -0.02em; display: flex; align-items: center; gap: 16px; }
      .s2-eq .op { color: #94a3b8; }
      .s2-eq .q { color: var(--sky-deep); }
      .s2-eq .r { color: #d97706; }
      .s2-eq .dots { font-size: 52px; color: #94a3b8; }
      .s2-tags { display: flex; gap: 22px; }
      .s2-tag { padding: 12px 28px; border-radius: 999px; font-size: 30px; font-weight: 800; background: rgba(15, 23, 42, 0.88); color: #fff; }
      .s2-tag.q { color: #7dd3fc; }
      .s2-tag.r { color: #fde047; }

      /* ---------- Scene 3 ---------- */
      .s3-grid { position: absolute; left: 120px; right: 120px; top: 245px; display: flex; gap: 36px; }
      .s3-eqcard {
        flex: 1.15; height: 480px; border-radius: 40px; background: #fff; border: 3px solid rgba(148, 163, 184, 0.22);
        box-shadow: 0 26px 60px rgba(15, 23, 42, 0.10);
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 34px;
      }
      .s3-eq { font-size: 92px; font-weight: 900; letter-spacing: -0.02em; display: flex; align-items: center; gap: 16px; }
      .s3-eq .op { color: #94a3b8; } .s3-eq .q { color: var(--sky-deep); } .s3-eq .r { color: #d97706; }
      .s3-eq .dots { font-size: 56px; color: #94a3b8; }
      .s3-read { font-size: 34px; font-weight: 700; color: #475569; padding: 14px 32px; border-radius: 999px; background: #f8fafc; border: 2px solid rgba(148, 163, 184, 0.22); }
      .s3-read b { color: var(--ink); }
      .s3-arrow-row { display: flex; gap: 20px; }
      .s3-chip { padding: 10px 26px; border-radius: 999px; font-size: 28px; font-weight: 800; }
      .s3-chip.q { background: #dbeafe; color: #1d4ed8; }
      .s3-chip.r { background: #fef3c7; color: #b45309; }
      .s3-cards { flex: 1; display: flex; flex-direction: column; gap: 24px; }
      .s3-card {
        flex: 1; border-radius: 34px; padding: 28px 34px;
        border: 3px solid; display: flex; flex-direction: column; justify-content: center; gap: 8px;
        box-shadow: 0 20px 46px rgba(15, 23, 42, 0.07);
      }
      .s3-card.q { background: #eff6ff; border-color: #bfdbfe; }
      .s3-card.q .s3-card-k { color: #1d4ed8; }
      .s3-card.r { background: #fffbeb; border-color: #fde68a; }
      .s3-card.r .s3-card-k { color: #b45309; }
      .s3-card-k { font-size: 30px; font-weight: 900; }
      .s3-card-v { font-size: 40px; font-weight: 800; color: var(--ink); }
      .s3-card-v b { font-weight: 900; }
      .s3-card-d { font-size: 26px; font-weight: 600; color: #64748b; }
      .s3-note {
        position: absolute; left: 50%; bottom: 148px; transform: translateX(-50%);
        display: flex; align-items: center; gap: 20px; white-space: nowrap;
        padding: 18px 38px; border-radius: 999px;
        background: rgba(15, 23, 42, 0.9); color: #e2e8f0; font-size: 32px; font-weight: 700;
        box-shadow: 0 22px 50px rgba(15, 23, 42, 0.24);
      }
      .s3-note b { color: #fde047; }
      .s3-note-tag { padding: 6px 18px; border-radius: 999px; background: #10b981; color: #fff; font-size: 26px; font-weight: 900; }

      /* ---------- Scene 4 ---------- */
      .s4-grid { position: absolute; left: 120px; right: 120px; top: 245px; display: flex; gap: 36px; }
      .s4-card {
        flex: 1; height: 620px; border-radius: 40px; padding: 40px 46px;
        background: var(--card); border: 3px solid rgba(148, 163, 184, 0.22);
        box-shadow: 0 26px 60px rgba(15, 23, 42, 0.10);
        display: flex; flex-direction: column; align-items: center;
      }
      .s4-card-title { align-self: flex-start; font-size: 34px; font-weight: 800; color: #334155; display: flex; align-items: center; gap: 12px; }
      .s4-card-title i { width: 14px; height: 14px; border-radius: 50%; background: var(--sky); display: inline-block; }
      .s4-dots { margin-top: 46px; display: flex; gap: 26px; }
      .s4-dots .berry.amber { width: 84px; height: 84px; }
      .s4-claim { margin-top: 30px; font-size: 40px; font-weight: 900; color: #b45309; }
      .s4-plate {
        margin-top: 26px; padding: 22px 34px; border-radius: 28px; background: #fff;
        border: 3px solid #bfdbfe; display: flex; flex-direction: column; align-items: center; gap: 12px;
        box-shadow: 0 16px 36px rgba(15, 23, 42, 0.08);
      }
      .s4-plate-label { font-size: 28px; font-weight: 800; color: #1d4ed8; }
      .s4-plate-inner { display: flex; gap: 16px; }
      .s4-plate-inner .berry { width: 54px; height: 54px; }
      .s4-plate-who { font-size: 24px; font-weight: 700; color: #64748b; }
      .s4-rule { margin-top: 42px; font-size: 84px; font-weight: 900; letter-spacing: -0.01em; }
      .s4-rule .lt { color: var(--rose); }
      .s4-rows { margin-top: 28px; display: flex; flex-direction: column; gap: 18px; width: 100%; }
      .s4-row {
        display: flex; align-items: center; justify-content: space-between; gap: 16px;
        padding: 18px 26px; border-radius: 22px; background: #f8fafc; border: 2px solid rgba(148, 163, 184, 0.22);
        font-size: 30px; font-weight: 700; color: #334155;
      }
      .s4-row .v b { color: var(--amber); font-weight: 900; }
      .s4-warn {
        margin-top: 22px; padding: 14px 30px; border-radius: 999px;
        background: #fef2f2; border: 2px solid #fecaca; color: #b91c1c;
        font-size: 30px; font-weight: 900;
      }

      /* ---------- Scene 5 ---------- */
      .s5-grid { position: absolute; left: 120px; right: 120px; top: 245px; display: flex; gap: 36px; }
      .s5-card {
        flex: 1; height: 620px; border-radius: 40px; padding: 40px 46px;
        background: var(--card); border: 3px solid rgba(148, 163, 184, 0.22);
        box-shadow: 0 26px 60px rgba(15, 23, 42, 0.10);
        display: flex; flex-direction: column; align-items: center;
      }
      .s5-card-title { align-self: flex-start; font-size: 34px; font-weight: 800; color: #334155; display: flex; align-items: center; gap: 12px; }
      .s5-card-title i { width: 14px; height: 14px; border-radius: 50%; background: var(--violet); display: inline-block; }
      .s5-formula {
        margin-top: 34px; padding: 18px 38px; border-radius: 24px;
        background: #f5f3ff; border: 3px solid #ddd6fe; color: #5b21b6;
        font-size: 46px; font-weight: 900;
      }
      .s5-rows { margin-top: 34px; display: flex; flex-direction: column; gap: 22px; width: 100%; }
      .s5-row {
        display: flex; align-items: center; justify-content: space-between;
        padding: 20px 30px; border-radius: 24px; background: #fff;
        border: 2px solid rgba(148, 163, 184, 0.22); font-size: 36px; font-weight: 800; color: #334155;
      }
      .s5-row b { font-size: 42px; font-weight: 900; }
      .s5-row .s5-d b { color: var(--sky-deep); }
      .s5-row .s5-r b { color: var(--amber); }
      .s5-arrow { color: #94a3b8; font-size: 36px; }
      .s5-big { margin-top: 40px; width: 100%; display: flex; flex-direction: column; align-items: center; gap: 20px; }
      .s5-big-row {
        display: flex; align-items: center; gap: 26px;
        padding: 26px 40px; border-radius: 28px; background: #fff;
        border: 3px solid rgba(148, 163, 184, 0.22); font-size: 40px; font-weight: 800;
      }
      .s5-big-row b { font-size: 52px; font-weight: 900; }
      .s5-big-k b { color: #b45309; }
      .s5-big-arrow { color: #94a3b8; }
      .s5-big-v b { color: var(--sky-deep); }
      .s5-big-note {
        padding: 14px 28px; border-radius: 999px; background: #ecfdf5; border: 2px solid #a7f3d0;
        color: #047857; font-size: 30px; font-weight: 800;
      }

      /* ---------- Scene 6 ---------- */
      .s6-grid { position: absolute; left: 120px; right: 120px; top: 245px; display: flex; gap: 36px; }
      .s6-card {
        flex: 1; height: 620px; border-radius: 40px; padding: 40px 46px;
        background: var(--card); border: 3px solid rgba(148, 163, 184, 0.22);
        box-shadow: 0 26px 60px rgba(15, 23, 42, 0.10);
        display: flex; flex-direction: column;
      }
      .s6-card-title { font-size: 34px; font-weight: 800; color: #334155; display: flex; align-items: center; gap: 12px; }
      .s6-card-title i { width: 14px; height: 14px; border-radius: 50%; background: var(--emerald); display: inline-block; }
      .s6-step {
        margin-top: 24px; padding: 18px 26px; border-radius: 22px; background: #f8fafc;
        border: 2px solid rgba(148, 163, 184, 0.22); font-size: 32px; font-weight: 700; color: #334155;
        display: flex; align-items: center; gap: 14px;
      }
      .s6-step .n { font-weight: 900; color: var(--sky-deep); }
      .s6-step b { color: var(--ink); font-weight: 900; }
      .s6-result {
        margin-top: 28px; padding: 22px 30px; border-radius: 26px;
        background: #eff6ff; border: 3px solid #bfdbfe;
        font-size: 66px; font-weight: 900; text-align: center;
      }
      .s6-result .q { color: var(--sky-deep); }
      .s6-result .r { color: #d97706; }
      .s6-checks { margin-top: 22px; text-align: center; font-size: 30px; font-weight: 800; color: #047857; }
      .s6-checks .lt { color: var(--rose); }
      .s6-list { margin-top: 26px; display: flex; flex-direction: column; gap: 16px; }
      .s6-item {
        display: flex; align-items: center; gap: 16px; padding: 16px 22px; border-radius: 20px;
        font-size: 30px; font-weight: 800; border: 2px solid;
      }
      .s6-item .tick {
        width: 36px; height: 36px; border-radius: 50%; color: #fff; font-size: 22px;
        display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      .s6-item.c1 { background: #eff6ff; border-color: #bfdbfe; color: #1d4ed8; }
      .s6-item.c1 .tick { background: #3b82f6; }
      .s6-item.c2 { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
      .s6-item.c2 .tick { background: #ef4444; }
      .s6-item.c3 { background: #fffbeb; border-color: #fde68a; color: #b45309; }
      .s6-item.c3 .tick { background: #f59e0b; }
      .s6-item.c4 { background: #f5f3ff; border-color: #ddd6fe; color: #6d28d9; }
      .s6-item.c4 .tick { background: #8b5cf6; }
      .s6-end {
        margin-top: auto; align-self: center; padding: 14px 34px; border-radius: 999px;
        background: var(--ink); color: #fde047; font-size: 34px; font-weight: 900; letter-spacing: 0.04em;
        box-shadow: 0 18px 40px rgba(15, 23, 42, 0.22);
      }

      /* ---------- captions ---------- */
      #captions { position: absolute; left: 0; right: 0; bottom: 56px; height: 86px; z-index: 80; pointer-events: none; }
      .cap {
        position: absolute; left: 50%; bottom: 0; transform: translateX(-50%);
        max-width: 1660px; padding: 16px 44px; border-radius: 999px;
        background: rgba(15, 23, 42, 0.86); border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 18px 44px rgba(15, 23, 42, 0.28);
        color: #fff; font-size: 36px; line-height: 1.25; font-weight: 700; letter-spacing: 0.01em;
        white-space: nowrap; opacity: 0;
      }
      .cap em { font-style: normal; color: #fde047; }
`

// ---------- timeline ----------
const tlCalls = []
function bump(sel, at, opts = {}) {
  tlCalls.push(`tl.fromTo(${JSON.stringify(sel)}, { opacity: 0, y: ${opts.y ?? 30}, scale: ${opts.scale ?? 1} }, { opacity: 1, y: 0, scale: 1, duration: ${opts.dur ?? 0.55}, ease: ${JSON.stringify(opts.ease ?? 'power3.out')}, stagger: ${opts.stagger ?? 0} }, ${at.toFixed(3)});`)
}
function tween(sel, at, from, to) {
  tlCalls.push(`tl.fromTo(${JSON.stringify(sel)}, ${JSON.stringify(from)}, ${JSON.stringify(to)}, ${at.toFixed(3)});`)
}
function headAnim(s, idx) {
  bump(`#s${idx} .s-head .s-index`, s.start + 0.3, { y: 14, dur: 0.4 })
  bump(`#s${idx} .s-head .s-title`, s.start + 0.45, { y: 28, dur: 0.5 })
  bump(`#s${idx} .s-head .s-sub`, s.start + 0.7, { y: 16, dur: 0.45 })
  bump(`#s${idx} .s-badge`, s.start + 0.85, { y: 16, dur: 0.45 })
}

{
  const s = SCENES[0]
  const rel2 = s.line2Start - s.start
  bump('#s1 .s1-kicker', s.start + 0.25, { y: 16, dur: 0.45 })
  bump('#s1 .s1-title', s.start + 0.45, { y: 40, dur: 0.6 })
  bump('#s1 .s1-sub', s.start + 0.9, { y: 24, dur: 0.5 })
  bump('#s1 .s1-tag', s.start + 1.3, { y: 24, dur: 0.45, stagger: 0.12 })
  bump('#s1 .s1-eq-card', s.start + 1.0, { y: 40, scale: 0.92, dur: 0.6, ease: 'back.out(1.5)' })
  bump('#s1 .s1-callout.q', s.start + rel2 + 2.1, { y: 20, scale: 0.85, dur: 0.45, ease: 'back.out(1.7)' })
  bump('#s1 .s1-callout.r', s.start + rel2 + 3.4, { y: 20, scale: 0.85, dur: 0.45, ease: 'back.out(1.7)' })
  tlCalls.push(`tl.to('#s1 .s1-eq-card', { y: -10, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: 1 }, ${(s.start + 7.5).toFixed(3)});`)
}

{
  const s = SCENES[1]
  headAnim(s, 2)
  const rel1 = s.line1Start - s.start
  const rel2 = s.line2Start - s.start
  const plateBase = s.start + rel1 + 1.0
  bump('#s2 .plate-card:nth-child(1)', plateBase, { y: 54, scale: 0.9, dur: 0.55, ease: 'back.out(1.4)' })
  bump('#s2 .plate-card:nth-child(2)', plateBase + 0.85, { y: 54, scale: 0.9, dur: 0.55, ease: 'back.out(1.4)' })
  bump('#s2 .plate-card:nth-child(3)', plateBase + 1.7, { y: 54, scale: 0.9, dur: 0.55, ease: 'back.out(1.4)' })
  bump('#s2 .plate-card:nth-child(4)', plateBase + 2.55, { y: 54, scale: 0.9, dur: 0.55, ease: 'back.out(1.4)' })
  bump('#s2 .plate-card.leftover', s.start + rel2 + 0.3, { y: 54, scale: 0.9, dur: 0.55, ease: 'back.out(1.6)' })
  bump('#s2 .s2-eq', s.start + rel2 + 1.9, { y: 24, scale: 0.9, dur: 0.5, ease: 'back.out(1.6)' })
  bump('#s2 .s2-tag', s.start + rel2 + 3.6, { y: 18, scale: 0.88, dur: 0.45, ease: 'back.out(1.7)', stagger: 0.7 })
  tlCalls.push(`tl.to('#s2 .plate-card', { y: -10, duration: 1.6, ease: 'sine.inOut', yoyo: true, repeat: 1, stagger: 0.1 }, ${(s.start + 12).toFixed(3)});`)
}

{
  const s = SCENES[2]
  headAnim(s, 3)
  const rel1 = s.line1Start - s.start
  const rel2 = s.line2Start - s.start
  bump('#s3 .s3-eqcard', s.start + 0.7, { y: 44, scale: 0.94, dur: 0.55 })
  bump('#s3 .s3-read', s.start + rel1 + 0.5, { y: 18, dur: 0.45 })
  bump('#s3 .s3-chip', s.start + rel1 + 3.4, { y: 18, scale: 0.85, dur: 0.45, ease: 'back.out(1.7)', stagger: 0.5 })
  bump('#s3 .s3-card.q', s.start + rel1 + 3.8, { y: 34, dur: 0.5 })
  bump('#s3 .s3-card.r', s.start + rel1 + 5.0, { y: 34, dur: 0.5 })
  bump('#s3 .s3-note', s.start + rel2 + 0.5, { y: 22, dur: 0.5, ease: 'back.out(1.6)' })
}

{
  const s = SCENES[3]
  headAnim(s, 4)
  const rel1 = s.line1Start - s.start
  const rel2 = s.line2Start - s.start
  bump('#s4-left', s.start + 0.75, { y: 44, dur: 0.55 })
  bump('#s4 .s4-dots .berry', s.start + 1.5, { y: 22, scale: 0.5, dur: 0.45, ease: 'back.out(2)', stagger: 0.16 })
  bump('#s4-claim', s.start + 4.2, { y: 20, scale: 0.9, dur: 0.5, ease: 'back.out(1.7)' })
  bump('#s4-plate', s.start + 5.5, { y: 30, scale: 0.88, dur: 0.55, ease: 'back.out(1.6)' })
  bump('#s4-right', s.start + 0.95, { y: 44, dur: 0.55 })
  bump('#s4 .s4-rule', s.start + rel2 + 0.3, { y: 24, scale: 0.86, dur: 0.5, ease: 'back.out(1.7)' })
  bump('#s4 .s4-row', s.start + rel2 + 2.2, { y: 20, dur: 0.45, stagger: 0.8 })
  bump('#s4 .s4-warn', s.start + rel2 + 6.2, { y: 18, scale: 0.9, dur: 0.45, ease: 'back.out(1.8)' })
}

{
  const s = SCENES[4]
  headAnim(s, 5)
  const rel1 = s.line1Start - s.start
  const rel2 = s.line2Start - s.start
  bump('#s5-left', s.start + 0.75, { y: 44, dur: 0.55 })
  bump('#s5 .s5-card-title', s.start + 1.0, { y: 16, dur: 0.4, stagger: 0.2 })
  bump('#s5 .s5-formula', s.start + rel1 + 0.4, { y: 20, scale: 0.9, dur: 0.45, ease: 'back.out(1.7)', stagger: 0.8 })
  bump('#s5-left .s5-row', s.start + rel1 + 2.9, { y: 22, dur: 0.45, stagger: 1.15 })
  bump('#s5-right', s.start + 0.95, { y: 44, dur: 0.55 })
  bump('#s5-right .s5-formula', s.start + rel2 + 0.3, { y: 20, scale: 0.9, dur: 0.45, ease: 'back.out(1.7)' })
  bump('.s5-big-row', s.start + rel2 + 1.6, { y: 22, scale: 0.9, dur: 0.5, ease: 'back.out(1.6)' })
  bump('.s5-big-note', s.start + rel2 + 3.4, { y: 16, dur: 0.45 })
}

{
  const s = SCENES[5]
  headAnim(s, 6)
  const rel1 = s.line1Start - s.start
  const rel2 = s.line2Start - s.start
  bump('#s6-left', s.start + 0.75, { y: 44, dur: 0.55 })
  bump('#s6-right', s.start + 0.95, { y: 44, dur: 0.55 })
  bump('#s6 .s6-card-title', s.start + 1.05, { y: 16, dur: 0.4, stagger: 0.2 })
  bump('#s6-step1', s.start + rel1 + 0.4, { y: 22, dur: 0.45 })
  bump('#s6-step2', s.start + rel1 + 4.0, { y: 22, dur: 0.45 })
  bump('#s6-result', s.start + rel1 + 5.6, { y: 24, scale: 0.88, dur: 0.5, ease: 'back.out(1.7)' })
  bump('#s6-checks', s.start + rel2 + 0.4, { y: 16, dur: 0.45 })
  bump('#s6 .s6-item', s.start + rel2 + 1.4, { y: 22, dur: 0.45, stagger: 0.85 })
  bump('#s6-end', s.start + rel2 + 5.4, { y: 22, scale: 0.8, dur: 0.5, ease: 'back.out(1.8)' })
}

const timelineJs = `
      (function () {
        var tl = gsap.timeline({ paused: true });
${tlCalls.map(l => '        ' + l).join('\n')}

        // ---------- Captions ----------
        var captionTimes = ${JSON.stringify(timing.captions)};
        var capEls = document.querySelectorAll('#captions .cap');
        captionTimes.forEach(function (range, i) {
          var el = capEls[i];
          if (!el) return;
          tl.set(el, { opacity: 0 }, 0);
          tl.to(el, { opacity: 1, duration: 0.22, ease: 'power2.out' }, range[0]);
          tl.to(el, { opacity: 0, duration: 0.22, ease: 'power2.in' }, range[1] - 0.22);
        });

        tl.to('#root', { opacity: 1, duration: 0.001 }, ${(TOTAL - 0.001).toFixed(3)});
        window.__timelines = window.__timelines || {};
        window.__timelines[${JSON.stringify(COMP_ID)}] = tl;
      })();
`

const composition = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <style>${style}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="${COMP_ID}" data-start="0" data-duration="${TOTAL}" data-width="1920" data-height="1080">
      <div class="bg-grid"></div>
      <div class="blob blob-1"></div>
      <div class="blob blob-2"></div>
      <div class="blob blob-3"></div>
${sceneHtml}
      <!-- Caption overlay -->
      <div id="captions">
${captionHtml}
      </div>
      <audio id="hf-mix" data-start="0" data-duration="${TOTAL}" data-track-index="20" data-volume="1" src="assets/audio/mix.wav"></audio>
    </div>

    <script src="assets/vendor/gsap.min.js"></script>
    <script>${timelineJs}
    </script>
  </body>
</html>
`

// ----- HyperFrames project (CLI check / snapshots) -----
fs.mkdirSync(HF_DIR + '/assets/vendor', { recursive: true })
fs.writeFileSync(HF_DIR + '/index.html', composition)
fs.writeFileSync(HF_DIR + '/assets/vendor/gsap.min.js', gsap)
fs.writeFileSync(HF_DIR + '/hyperframes.json', JSON.stringify({
  $schema: 'https://hyperframes.heygen.com/schema/hyperframes.json',
  registry: 'https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry',
  paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' },
  media: { autoProxy: true },
  authoringSkill: 'hyperframes'
}, null, 2) + '\n')
fs.writeFileSync(HF_DIR + '/meta.json', JSON.stringify({ id: COMP_ID, name: COMP_ID, createdAt: '2026-12-22T00:00:00.000Z' }, null, 2) + '\n')

// ----- standalone player HTML -----
const mp3b64 = fs.readFileSync('tmp/rem-build/mix.mp3').toString('base64')
let standalone = composition
standalone = standalone.replace('<script src="assets/vendor/gsap.min.js"></script>', `<script>\n${gsap}\n</script>`)
standalone = standalone.replace('src="assets/audio/mix.wav"', `src="data:audio/mpeg;base64,${mp3b64}"`)
standalone = standalone.replace('</head>', `${playerStyle}\n  </head>`)

const posterHtml = `
    <div id="hf-poster" role="button" tabindex="0" aria-label="点击播放视频">
      <div class="hf-poster-inner">
        <div class="hf-poster-kicker">二年级数学 · 下册</div>
        <div class="hf-poster-title"><em>有余数</em>的除法</div>
        <div class="hf-poster-sub">余数的含义与余数、除数的关系</div>
        <button id="hf-poster-play" class="hf-poster-play" type="button" aria-label="播放视频">
          <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          点击播放
        </button>
        <div class="hf-poster-tip">含中文配音 · 字幕 · 背景音乐</div>
      </div>
    </div>
`
const uiHtml = `
    <div id="hf-ui" aria-label="视频控制">
      <div class="hf-bar">
        <button id="hf-play" class="hf-btn" type="button" aria-label="播放或暂停"></button>
        <input id="hf-progress" class="hf-range" type="range" min="0" max="1000" value="0" step="1" aria-label="播放进度">
        <span id="hf-time" class="hf-time">0:00 / 0:00</span>
        <button id="hf-speed" class="hf-btn hf-speed" type="button" aria-label="播放速度" title="播放速度">1×</button>
        <button id="hf-replay" class="hf-btn" type="button" aria-label="重新播放"></button>
        <button id="hf-cc" class="hf-btn hf-cc" type="button" aria-label="切换字幕">CC</button>
      </div>
    </div>
`
standalone = standalone.replace(/<\/body>\s*<\/html>\s*$/, `${posterHtml}${uiHtml}\n    <script>\n${playerScript}\n    </script>\n  </body>\n</html>\n`)

fs.mkdirSync(path.dirname(OUT_HTML), { recursive: true })
fs.writeFileSync(OUT_HTML, standalone)
console.log('composition KB', (composition.length / 1024).toFixed(1), '| standalone KB', (standalone.length / 1024).toFixed(1), '| total', TOTAL)
