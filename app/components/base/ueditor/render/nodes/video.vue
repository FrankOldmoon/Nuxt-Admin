<template>
  <div class="umo-node-view" :style="nodeStyle" data-node-view-wrapper="">
    <!-- HyperFrames JS-rendered video: sandboxed HTML/GSAP composition in a 16:9 player -->
    <div
      v-if="isHyperframes"
      ref="hyperWrapRef"
      class="doc-video-hyperframes relative w-full overflow-hidden rounded-xl border border-default bg-black"
      :class="{ 'is-pseudo-fullscreen': pseudoFullscreen }"
    >
      <div class="doc-video-hyperframes-inner relative w-full" style="aspect-ratio: 16 / 9">
        <iframe
          v-if="hyperframesHtml"
          ref="iframeRef"
          :srcdoc="hyperframesHtml"
          class="absolute inset-0 h-full w-full"
          style="border: 0"
          sandbox="allow-scripts"
          allow="autoplay; fullscreen"
          allowfullscreen
          loading="lazy"
          :title="title"
          @load="onIframeLoad"
        />
        <iframe
          v-else
          ref="iframeRef"
          :src="hyperframesSrc"
          class="absolute inset-0 h-full w-full"
          style="border: 0"
          sandbox="allow-scripts allow-same-origin"
          allow="autoplay; fullscreen"
          allowfullscreen
          loading="lazy"
          :title="title"
          @load="onIframeLoad"
        />
      </div>

      <!-- Highlight ring drawn over the video content the avatar is explaining -->
      <div
        v-if="highlightBox"
        class="video-avatar-highlight"
        :style="highlightBoxStyle"
        aria-hidden="true"
      />

      <!-- Digital human dock (bottom-left of the video) -->
      <div
        v-show="!playActive"
        ref="avatarDockRef"
        class="video-avatar-dock"
        :class="{ 'voice-open': voiceOpen }"
        :style="avatarDockStyle"
        @click.stop
      >
        <button
          type="button"
          class="video-avatar-btn"
          :class="{ speaking: videoPlaying || voiceOpen, dragging: draggingAvatar }"
          :aria-label="voiceOpen ? t('video.avatar.exitHint') : t('video.avatar.startHint')"
          @click.stop="onAvatarClick"
          @pointerdown.stop="onAvatarPointerDown"
          @pointermove.stop="onAvatarPointerMove"
          @pointerup.stop="onAvatarPointerUp"
          @pointercancel.stop="onAvatarPointerUp"
          @contextmenu.prevent
        >
          <div ref="avatarHostRef" class="video-avatar-slot" />
          <span v-if="!isAvatarActive" class="video-avatar-placeholder">
            <UIcon name="i-lucide-bot" class="size-7" />
          </span>
        </button>

        <div v-if="voiceOpen" class="video-avatar-panel">
          <div class="video-avatar-head">
            <span class="video-avatar-dot" :class="voiceDotClass" />
            <div class="min-w-0 flex-1">
              <p class="video-avatar-title">{{ t('video.avatar.title') }}</p>
              <p class="video-avatar-status">{{ voiceStatusText }}</p>
            </div>
            <button
              type="button"
              class="video-avatar-exit"
              :title="t('video.avatar.exitHint')"
              :aria-label="t('video.avatar.exitHint')"
              @click.stop="handleExitVoice"
            >
              <UIcon name="i-lucide-phone-off" class="size-3.5" />
              <span>{{ t('video.avatar.exit') }}</span>
            </button>
          </div>
          <p v-if="voiceSubtitle" class="video-avatar-sub">{{ voiceSubtitle }}</p>
          <p v-else class="video-avatar-hint">{{ voiceHint }}</p>
          <Live2DCredit short class="video-avatar-credit" />
        </div>
      </div>

      <button
        type="button"
        class="doc-video-fs-btn"
        :title="isFullscreenActive ? t('video.exitFullscreen') : t('video.fullscreen')"
        :aria-label="isFullscreenActive ? t('video.exitFullscreen') : t('video.fullscreen')"
        @click.stop="toggleFullscreen"
      >
        <UIcon :name="isFullscreenActive ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'" class="size-4" />
      </button>
    </div>

    <!-- Native HTML5 video -->
    <div v-else class="umo-node-container w-full">
      <video
        :src="attrs.src"
        :poster="attrs.poster || undefined"
        controls
        playsinline
        preload="metadata"
        :style="videoStyle"
      >
        <track
          v-if="attrs.track"
          kind="subtitles"
          :src="String(attrs.track)"
          :label="String(attrs.trackLabel || '字幕')"
          srclang="zh"
          default
        />
      </video>
    </div>
  </div>
</template>

<script setup>
import Live2DCredit from '~/components/base/live2dCredit.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { computeAtomNodeStyle } from '../helpers'
import { useRealtimeVoice } from '~/composables/useRealtimeVoice'
import { getChatContext, getChatPersona } from '~/composables/useChatExtensions'
import { registerVideoAvatar, refreshVideoAvatar, useVideoAvatarPortal } from '~/composables/useVideoAvatarPortal'

const props = defineProps({
  node: { type: Object, required: true },
})

const attrs = computed(() => props.node.attrs || {})
const { t, locale } = useI18n()

const nodeStyle = computed(() => computeAtomNodeStyle(attrs.value))

/** Inline HyperFrames composition HTML (optional; takes precedence over `src`). */
const hyperframesHtml = computed(() => String(attrs.value.html ?? attrs.value.hyperframesHtml ?? '').trim())
const hyperframesSrc = computed(() => String(attrs.value.src ?? '').trim())
const title = computed(() => String(attrs.value.title ?? attrs.value.name ?? 'HyperFrames video'))

/**
 * A video block renders as:
 * - HyperFrames JS composition when `kind`/`previewType` is `hyperframes`, an
 *   inline `html` composition is supplied, or `src` points to an HTML file;
 * - a native `<video>` element otherwise.
 */
const isHyperframes = computed(() => {
  const kind = String(attrs.value.kind ?? attrs.value.previewType ?? '').toLowerCase()
  if (['hyperframes', 'hyperframe', 'hf'].includes(kind)) return true
  if (hyperframesHtml.value) return true
  return /\.html?(?:[?#].*)?$/i.test(hyperframesSrc.value)
})

const videoStyle = computed(() => ({
  display: 'block',
  maxWidth: '100%',
  width: attrs.value.width ? `${attrs.value.width}px` : '100%',
  minHeight: attrs.value.width ? undefined : '400px',
  height: attrs.value.height ? `${attrs.value.height}px` : 'auto',
  borderRadius: 'var(--umo-radius, 12px)',
  background: '#000',
}))

const hyperWrapRef = ref(null)
const iframeRef = ref(null)
const avatarDockRef = ref(null)
const avatarHostRef = ref(null)
const isFullscreen = ref(false)
const pseudoFullscreen = ref(false)
const isFullscreenActive = computed(() => isFullscreen.value || pseudoFullscreen.value)

function enterWrapperFullscreen() {
  const el = hyperWrapRef.value
  if (!el || typeof document === 'undefined') return
  const req = el.requestFullscreen || el.webkitRequestFullscreen
  if (!req) {
    pseudoFullscreen.value = true
    syncInnerFullscreenState()
    return
  }
  try {
    const result = req.call(el)
    if (result && typeof result.catch === 'function') {
      result.catch(() => {
        pseudoFullscreen.value = true
        syncInnerFullscreenState()
      })
    }
  } catch {
    pseudoFullscreen.value = true
    syncInnerFullscreenState()
  }
}

function toggleFullscreen() {
  const el = hyperWrapRef.value
  if (!el || typeof document === 'undefined') return
  if (pseudoFullscreen.value) {
    pseudoFullscreen.value = false
    syncInnerFullscreenState()
    return
  }
  if (document.fullscreenElement === el) {
    document.exitFullscreen?.().catch(() => {})
    return
  }
  if (document.fullscreenElement) {
    const exit = document.exitFullscreen?.()
    if (exit && typeof exit.then === 'function') {
      exit.then(() => enterWrapperFullscreen()).catch(() => enterWrapperFullscreen())
    } else {
      enterWrapperFullscreen()
    }
    return
  }
  enterWrapperFullscreen()
}

function onFullscreenChange() {
  isFullscreen.value = !!hyperWrapRef.value && document.fullscreenElement === hyperWrapRef.value
  if (isFullscreen.value) pseudoFullscreen.value = false
  syncInnerFullscreenState()
  scheduleHighlightMeasure(360)
}

function onWindowKeydown(event) {
  if (event.key === 'Escape' && pseudoFullscreen.value) {
    pseudoFullscreen.value = false
    syncInnerFullscreenState()
  }
}

/* ---------------- Video play/pause bridge (same-origin iframe) ---------------- */
const videoPlaying = ref(false)
let boundAudio = null
let boundInnerDoc = null
let redirectingInnerFullscreen = false
let boundInnerClickHandler = null
let boundInnerKeyHandler = null
let innerFullscreenSynced = false

function getVideoDocument() {
  if (typeof document === 'undefined') return null
  try {
    const el = iframeRef.value
    return el?.contentDocument || null
  } catch {
    return null
  }
}

function syncVideoPlaying() {
  const doc = getVideoDocument()
  const audio = doc?.getElementById('hf-mix')
  if (!audio) return
  if (audio !== boundAudio) {
    detachBoundAudio()
    boundAudio = audio
    audio.addEventListener('play', onAudioPlay)
    audio.addEventListener('pause', onAudioPause)
    audio.addEventListener('ended', onAudioEnded)
  }
  videoPlaying.value = !audio.paused && !audio.ended
}

function detachBoundAudio() {
  if (!boundAudio) return
  boundAudio.removeEventListener('play', onAudioPlay)
  boundAudio.removeEventListener('pause', onAudioPause)
  boundAudio.removeEventListener('ended', onAudioEnded)
  boundAudio = null
}

function onAudioPlay() {
  videoPlaying.value = true
}

function onAudioPause() {
  videoPlaying.value = false
}

function onAudioEnded() {
  videoPlaying.value = false
}

/* The player has its own fullscreen button inside the iframe. Its native
 * fullscreen would hide this Vue overlay, so redirect it to the wrapper that
 * also contains the digital human. */
function detachInnerFullscreen() {
  if (!boundInnerDoc) return
  boundInnerDoc.removeEventListener('fullscreenchange', onInnerFullscreenChange)
  boundInnerDoc.removeEventListener('webkitfullscreenchange', onInnerFullscreenChange)
  if (boundInnerClickHandler) boundInnerDoc.removeEventListener('click', boundInnerClickHandler, true)
  if (boundInnerKeyHandler) boundInnerDoc.removeEventListener('keydown', boundInnerKeyHandler, true)
  boundInnerDoc = null
  boundInnerClickHandler = null
  boundInnerKeyHandler = null
  innerFullscreenSynced = false
}

/** Localise the player's built-in fullscreen labels inside the iframe. */
function applyInnerVideoLocale(doc = getVideoDocument()) {
  if (!doc) return
  try {
    const fsLabel = isFullscreenActive.value ? t('video.exitFullscreen') : t('video.fullscreen')
    const posterFs = doc.getElementById('hf-poster-fs')
    if (posterFs) {
      const label = t('video.fullscreen')
      posterFs.setAttribute('aria-label', label)
      posterFs.setAttribute('title', label)
      let replaced = false
      for (const node of Array.from(posterFs.childNodes)) {
        if (node.nodeType === 3 && node.nodeValue && node.nodeValue.trim()) {
          node.nodeValue = label
          replaced = true
          break
        }
      }
      if (!replaced) posterFs.appendChild(doc.createTextNode(label))
    }
    const fsBtn = doc.getElementById('hf-fullscreen')
    if (fsBtn) {
      fsBtn.setAttribute('aria-label', fsLabel)
      fsBtn.setAttribute('title', fsLabel)
    }
  } catch {
    // ignore cross-origin / detached iframe access
  }
}

/** Keep the player's own fullscreen button icon in sync with the wrapper state. */
function syncInnerFullscreenState() {
  const doc = getVideoDocument()
  const on = isFullscreenActive.value
  if (on !== innerFullscreenSynced) {
    innerFullscreenSynced = on
    if (doc?.body) {
      doc.body.classList.toggle('hf-pseudo-fullscreen', on)
      try {
        doc.dispatchEvent(new Event('fullscreenchange'))
      } catch {}
    }
  }
  applyInnerVideoLocale(doc)
}

function attachInnerFullscreen() {
  const doc = getVideoDocument()
  if (!doc || doc === boundInnerDoc) return
  detachInnerFullscreen()
  boundInnerDoc = doc
  doc.addEventListener('fullscreenchange', onInnerFullscreenChange)
  doc.addEventListener('webkitfullscreenchange', onInnerFullscreenChange)
  // Intercept the player's own fullscreen triggers and request fullscreen on
  // the wrapper directly inside the click gesture, so the digital human stays
  // visible and the browser does not exit fullscreen in between.
  boundInnerClickHandler = (event) => {
    const target = event.target
    if (!target || typeof target.closest !== 'function') return
    const control = target.closest('#hf-fullscreen, #hf-poster-fs, .hf-poster-fs')
    if (!control) return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation?.()
    const isPosterFs = control.id === 'hf-poster-fs' || control.classList?.contains?.('hf-poster-fs')
    toggleFullscreen()
    if (isPosterFs) {
      const posterPlay = doc.getElementById('hf-poster-play')
      posterPlay?.click()
    }
  }
  boundInnerKeyHandler = (event) => {
    if (event.key !== 'f' && event.key !== 'F') return
    const target = event.target
    if (target && /INPUT|TEXTAREA/.test(target.tagName || '')) return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation?.()
    toggleFullscreen()
  }
  doc.addEventListener('click', boundInnerClickHandler, true)
  doc.addEventListener('keydown', boundInnerKeyHandler, true)
  syncInnerFullscreenState()
  applyInnerVideoLocale(doc)
}

function onInnerFullscreenChange() {
  const doc = boundInnerDoc
  if (doc) applyInnerVideoLocale(doc)
  if (!doc || redirectingInnerFullscreen) return
  const innerFs = doc.fullscreenElement || doc.webkitFullscreenElement
  if (!innerFs) return
  redirectingInnerFullscreen = true
  const alreadyWrapper = isFullscreenActive.value
  const finish = () => {
    redirectingInnerFullscreen = false
    const wrap = hyperWrapRef.value
    if (!wrap || alreadyWrapper) return
    if (document.fullscreenElement === wrap) return
    try {
      const req = wrap.requestFullscreen || wrap.webkitRequestFullscreen
      const result = req?.call(wrap)
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          pseudoFullscreen.value = true
          syncInnerFullscreenState()
        })
      }
    } catch {
      pseudoFullscreen.value = true
      syncInnerFullscreenState()
    }
  }
  try {
    const exitFn = doc.exitFullscreen || doc.webkitExitFullscreen
    const p = exitFn?.call(doc)
    if (p && typeof p.then === 'function') p.then(finish).catch(finish)
    else finish()
  } catch {
    finish()
  }
}

function onIframeLoad() {
  syncVideoPlaying()
  attachInnerFullscreen()
  applyInnerVideoLocale()
}

function setVideoPaused(paused) {
  if (typeof document === 'undefined') return
  const doc = getVideoDocument()
  if (!doc) return
  const audio = doc.getElementById('hf-mix')
  if (!audio) return
  const playBtn = doc.getElementById('hf-play')
  const poster = doc.getElementById('hf-poster')
  const posterVisible = !!poster && getComputedStyle(poster).display !== 'none'
  if (paused) {
    if (!audio.paused) {
      if (playBtn) playBtn.click()
      else audio.pause()
    }
    return
  }
  if (audio.paused && !audio.ended) {
    if (posterVisible) {
      poster.click()
    } else if (playBtn) {
      playBtn.click()
    } else {
      audio.play().catch(() => {})
    }
  }
}

/* ---------------- In-video highlighting for video Q&A ---------------- */
const highlightBox = ref(null)
const highlightBoxStyle = computed(() => highlightBox.value
  ? {
      left: `${highlightBox.value.left}px`,
      top: `${highlightBox.value.top}px`,
      width: `${highlightBox.value.width}px`,
      height: `${highlightBox.value.height}px`
    }
  : {})
let highlightTarget = null
let highlightTimer = 0
let highlightText = ''
let measureTimers = []
let wrapResizeObserver = null

const VIDEO_STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'to', 'of', 'in', 'on', 'at', 'for',
  'and', 'or', 'but', 'this', 'that', 'these', 'those', 'it', 'its', 'as', 'by', 'with',
  'from', 'about', 'what', 'why', 'how', 'when', 'where', 'which', 'who', 'does', 'do',
  'did', 'can', 'could', 'should', 'would', 'will', 'you', 'me', 'my', 'we', 'our',
  '什么', '怎么', '为什', '这个', '那个', '这里', '那里', '我们', '你们', '老师', '可以',
  '一下', '是不', '不是', '就是', '然后', '所以', '因为', '你能', '能帮', '帮我', '请问',
  '讲解', '解释', '视频', '画面', '演示', '一遍', '这个', '那个', '吗', '呢'
])

function cleanVideoText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function isVisibleInVideo(doc, el) {
  if (!el || !el.isConnected) return false
  const rect = el.getBoundingClientRect()
  if (rect.width < 4 || rect.height < 4) return false
  const win = doc.defaultView || window
  const check = (node) => {
    const style = win.getComputedStyle(node)
    if (!style) return true
    if (style.display === 'none' || style.visibility === 'hidden') return false
    const opacity = Number(style.opacity)
    return !Number.isFinite(opacity) || opacity > 0.08
  }
  if (!check(el)) return false
  let parent = el.parentElement
  while (parent && parent !== doc.body) {
    if (!check(parent)) return false
    parent = parent.parentElement
  }
  return true
}

function currentVideoScene(doc) {
  const scenes = Array.from(doc.querySelectorAll('section.scene, section.clip'))
  if (!scenes.length) return doc.getElementById('root') || doc.body
  const audio = doc.getElementById('hf-mix')
  const time = audio ? Number(audio.currentTime) : Number.NaN
  if (Number.isFinite(time)) {
    const matched = scenes.find((scene) => {
      const start = Number(scene.dataset?.start)
      const duration = Number(scene.dataset?.duration)
      return Number.isFinite(start) && Number.isFinite(duration)
        && time >= start && time < start + duration
    })
    if (matched) return matched
  }
  const visible = scenes.filter(scene => isVisibleInVideo(doc, scene))
  return visible[visible.length - 1] || scenes[0]
}

function activeVideoCaptionElement(doc) {
  const caps = Array.from(doc.querySelectorAll('#captions .cap'))
  const visible = caps.filter(cap => isVisibleInVideo(doc, cap))
  return visible[visible.length - 1] || null
}

function collectVideoContext() {
  const doc = getVideoDocument()
  if (!doc) return ''
  try {
    const title = cleanVideoText(
      doc.querySelector('#hf-poster .hf-poster-title, h1')?.textContent || ''
    )
    const scene = currentVideoScene(doc)
    const pieces = []
    if (scene) {
      const nodes = scene.querySelectorAll(
        '[data-anim], h1, h2, h3, h4, p, li, .card, .chip, .note, .lab, .line-lg, .line-md, .badge, .tag, td, th'
      )
      const seen = new Set()
      for (const el of nodes) {
        if (seen.has(el) || !isVisibleInVideo(doc, el)) continue
        seen.add(el)
        const text = cleanVideoText(el.textContent)
        if (text && text.length <= 320) pieces.push(text)
        if (pieces.join(' ').length > 1600) break
      }
    }
    const caption = cleanVideoText(activeVideoCaptionElement(doc)?.textContent || '')
    return [
      title ? `视频标题：${title}` : '',
      pieces.length ? `当前画面文字：${[...new Set(pieces)].join(' | ')}` : '',
      caption ? `当前字幕：${caption}` : ''
    ].filter(Boolean).join('\n').slice(0, 2400)
  } catch {
    return ''
  }
}

function tokenizeVideoText(text) {
  const raw = String(text || '').toLowerCase()
  const tokens = new Set()
  const words = raw.match(/[a-z][a-z0-9'-]{1,}|[0-9]+(?:\.[0-9]+)?/g) || []
  for (const word of words) {
    if (word.length >= 2 && !VIDEO_STOP_WORDS.has(word)) tokens.add(word)
  }
  const cjkRuns = raw.match(/[\u3400-\u9fff]{2,}/g) || []
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      const gram = run.slice(i, i + 2)
      if (!VIDEO_STOP_WORDS.has(gram)) tokens.add(gram)
    }
  }
  return [...tokens]
}

function pickVideoHighlightTarget(doc, text) {
  const scene = currentVideoScene(doc)
  if (!scene) return null
  const tokens = tokenizeVideoText(text)
  const nodes = scene.querySelectorAll(
    '[data-anim], .card, .chip, .note, .lab, h1, h2, h3, h4, p, li, td, th, .line-lg, .line-md, .badge, .tag'
  )
  const candidates = []
  for (const el of nodes) {
    if (!isVisibleInVideo(doc, el)) continue
    const content = cleanVideoText(el.textContent)
    if (!content || content.length > 420) continue
    candidates.push({ el, content })
  }
  if (tokens.length) {
    let best = null
    let bestScore = 0
    for (const candidate of candidates) {
      const lower = candidate.content.toLowerCase()
      let score = 0
      for (const token of tokens) {
        if (!lower.includes(token)) continue
        score += token.length >= 4 ? 2.2 : 1.4
      }
      if (score <= 0) continue
      // Prefer the most specific (shorter) visible block when scores are close.
      const adjusted = score / Math.sqrt(Math.max(8, candidate.content.length / 6))
      if (adjusted > bestScore) {
        bestScore = adjusted
        best = candidate.el
      }
    }
    if (best) return best
  }
  const caption = activeVideoCaptionElement(doc)
  if (caption) return caption
  const fallback = candidates.find(c => c.el.matches('.card, .note, .chip, p, li, h2, h3'))
  return fallback?.el || scene
}

function measureHighlight() {
  const doc = getVideoDocument()
  const iframe = iframeRef.value
  const wrap = hyperWrapRef.value
  const el = highlightTarget
  if (!doc || !iframe || !wrap || !el || !el.isConnected) {
    highlightBox.value = null
    return
  }
  try {
    const er = el.getBoundingClientRect()
    if (er.width < 4 || er.height < 4) {
      highlightBox.value = null
      return
    }
    const ir = iframe.getBoundingClientRect()
    const wr = wrap.getBoundingClientRect()
    const pad = Math.min(12, Math.max(5, Math.min(er.width, er.height) * 0.04))
    highlightBox.value = {
      left: ir.left - wr.left + er.left - pad,
      top: ir.top - wr.top + er.top - pad,
      width: er.width + pad * 2,
      height: er.height + pad * 2
    }
  } catch {
    highlightBox.value = null
  }
}

function scheduleHighlightMeasure(delay = 0) {
  if (typeof window === 'undefined') return
  for (const timer of measureTimers) clearTimeout(timer)
  measureTimers = []
  if (!highlightTarget) return
  if (delay <= 0) {
    measureHighlight()
    return
  }
  measureTimers = [
    window.setTimeout(measureHighlight, delay),
    window.setTimeout(measureHighlight, delay + 420)
  ]
}

function applyVideoHighlight() {
  const doc = getVideoDocument()
  if (!doc) return
  const target = pickVideoHighlightTarget(doc, highlightText)
  if (!target) return
  highlightTarget = target
  measureHighlight()
}

function scheduleVideoHighlight(text) {
  highlightText = String(text || '')
  if (highlightTimer) return
  highlightTimer = window.setTimeout(() => {
    highlightTimer = 0
    applyVideoHighlight()
  }, 160)
}

function clearVideoHighlight() {
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = 0
  }
  for (const timer of measureTimers) clearTimeout(timer)
  measureTimers = []
  highlightText = ''
  highlightTarget = null
  highlightBox.value = null
}

/* ---------------- Realtime voice + digital human ---------------- */
const DEFAULT_VOICE_INSTRUCTIONS = 'You are a helpful course knowledge Q&A tutor. Reply in the user\'s language. Explain concepts, formulas and problem-solving steps clearly, and help the student understand the method.'
const { isLoggedIn } = useAuth()
const route = useRoute()
const realtimeVoice = useRealtimeVoice()
const {
  active: voiceActive,
  status: voiceStatus,
  error: voiceError,
  subtitle: voiceSubtitle,
  level: voiceLevel,
  muted: voiceMuted,
  start: startRealtimeVoice,
  stop: stopRealtimeVoice
} = realtimeVoice

const voiceOpen = ref(false)
const voiceStarting = ref(false)
const voiceLocalError = ref('')
const avatarLevel = ref(0)

/* The Live2D avatar is a single shared instance portalled into the dock of
 * the video currently in view (see useVideoAvatarPortal). */
const { active: playActive } = useDocPlay()
const { activeId: activeAvatarId } = useVideoAvatarPortal()
const avatarRegistrationId = ref(null)
const isAvatarActive = computed(() => (
  !!avatarRegistrationId.value && activeAvatarId.value === avatarRegistrationId.value
))
let avatarRegistration = null

/* -------- Long-press drag position for the digital human -------- */
const avatarPos = ref(null)
const draggingAvatar = ref(false)
const avatarDockStyle = computed(() => avatarPos.value
  ? { left: `${avatarPos.value.left}px`, bottom: `${avatarPos.value.bottom}px` }
  : {})
let dragTimer = 0
let dragPointerId = null
let dragStartX = 0
let dragStartY = 0
let dragStartLeft = 0
let dragStartBottom = 0
let dragMoved = false
let suppressAvatarClick = false
const LONG_PRESS_MS = 320

function clearDragTimer() {
  if (dragTimer) {
    clearTimeout(dragTimer)
    dragTimer = 0
  }
}

function startAvatarDrag() {
  dragTimer = 0
  draggingAvatar.value = true
  suppressAvatarClick = true
}

function onAvatarClick(e) {
  if (suppressAvatarClick) {
    e.preventDefault()
    e.stopPropagation()
    return
  }
  void handleAvatarClick()
}

function onAvatarPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const wrap = hyperWrapRef.value
  const dock = avatarDockRef.value
  if (!wrap || !dock) return
  try {
    e.currentTarget.setPointerCapture?.(e.pointerId)
  } catch {}
  const wr = wrap.getBoundingClientRect()
  const dr = dock.getBoundingClientRect()
  dragPointerId = e.pointerId
  dragStartX = e.clientX
  dragStartY = e.clientY
  dragStartLeft = dr.left - wr.left
  dragStartBottom = wr.bottom - dr.bottom
  dragMoved = false
  draggingAvatar.value = false
  clearDragTimer()
  dragTimer = window.setTimeout(startAvatarDrag, LONG_PRESS_MS)
}

function onAvatarPointerMove(e) {
  if (dragPointerId === null || e.pointerId !== dragPointerId) return
  const dx = e.clientX - dragStartX
  const dy = e.clientY - dragStartY
  if (Math.hypot(dx, dy) > 8) dragMoved = true
  if (!draggingAvatar.value) {
    if (dragMoved) clearDragTimer()
    return
  }
  e.preventDefault()
  const wrap = hyperWrapRef.value
  const dock = avatarDockRef.value
  if (!wrap || !dock) return
  const wr = wrap.getBoundingClientRect()
  const dr = dock.getBoundingClientRect()
  const maxLeft = Math.max(4, wr.width - dr.width - 4)
  const maxBottom = Math.max(4, wr.height - dr.height - 4)
  const left = Math.min(maxLeft, Math.max(4, dragStartLeft + dx))
  const bottom = Math.min(maxBottom, Math.max(4, dragStartBottom - dy))
  avatarPos.value = { left, bottom }
}

function onAvatarPointerUp(e) {
  if (dragPointerId === null || (e && e.pointerId !== undefined && e.pointerId !== dragPointerId)) return
  clearDragTimer()
  try {
    if (e?.currentTarget?.releasePointerCapture && dragPointerId !== null) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  } catch {}
  const wasDragging = draggingAvatar.value
  draggingAvatar.value = false
  dragPointerId = null
  if (wasDragging || dragMoved) {
    suppressAvatarClick = true
    window.setTimeout(() => { suppressAvatarClick = false }, 380)
  }
  dragMoved = false
}

let rafId = 0
let lastFrameAt = 0
let animPhase = 0

function routeParams() {
  const out = {}
  for (const [key, value] of Object.entries(route.params || {})) {
    if (Array.isArray(value)) out[key] = value.map(String).join('/')
    else if (value != null) out[key] = String(value)
  }
  return out
}

async function handleAvatarClick() {
  if (voiceOpen.value) return
  const wasPlaying = videoPlaying.value
  if (wasPlaying) setVideoPaused(true)
  voiceOpen.value = true
  voiceLocalError.value = ''
  clearVideoHighlight()
  if (!isLoggedIn.value) {
    voiceLocalError.value = t('video.avatar.loginRequired')
    return
  }
  voiceStarting.value = true
  try {
    const base = getChatPersona({ loggedIn: isLoggedIn.value }) || DEFAULT_VOICE_INSTRUCTIONS
    const pageContext = await getChatContext({ path: route.path, params: routeParams() })
    if (!voiceOpen.value) return
    let instructions = pageContext ? `${base}\n\n${pageContext}` : base
    instructions += '\n\nYou are answering questions while a teaching video is paused. Answer concisely by voice using the visible video content and captions. Never mention or open a whiteboard; highlight the relevant part of the video while explaining.'
    startRealtimeVoice({
      instructions,
      pagePath: route.path,
      locale: String(locale.value),
      surface: 'video',
      video: {
        getContext: collectVideoContext,
        highlight: scheduleVideoHighlight,
        clearHighlight: clearVideoHighlight
      }
    })
  } catch (error) {
    voiceLocalError.value = error instanceof Error ? error.message : t('video.avatar.startFailed')
  } finally {
    voiceStarting.value = false
  }
}

function handleExitVoice() {
  if (!voiceOpen.value) return
  voiceOpen.value = false
  voiceLocalError.value = ''
  stopRealtimeVoice()
  clearVideoHighlight()
  setVideoPaused(false)
}

const voiceStatusText = computed(() => {
  if (!isLoggedIn.value && voiceOpen.value) return t('video.avatar.loginStatus')
  if (voiceLocalError.value) return t('video.avatar.unavailable')
  if (voiceStarting.value || voiceStatus.value === 'connecting') return t('video.avatar.connecting')
  if (voiceStatus.value === 'speaking') return t('video.avatar.speaking')
  if (voiceStatus.value === 'listening') return voiceMuted.value ? t('video.avatar.muted') : t('video.avatar.listening')
  if (voiceStatus.value === 'error') return t('video.avatar.errorStatus')
  return t('video.avatar.preparing')
})

const voiceHint = computed(() => {
  if (voiceLocalError.value) return voiceLocalError.value
  if (voiceError.value) return voiceError.value
  if (voiceStatus.value === 'error') return t('video.avatar.errorHint')
  return t('video.avatar.hint')
})

const voiceDotClass = computed(() => ({
  speaking: voiceStatus.value === 'speaking',
  listening: voiceStatus.value === 'listening',
  error: !!voiceLocalError.value || voiceStatus.value === 'error'
}))

const avatarStatus = computed(() => {
  if (voiceOpen.value) return voiceStatus.value || 'idle'
  return videoPlaying.value ? 'speaking' : 'idle'
})

function animateAvatar(now) {
  const dt = lastFrameAt ? Math.min(0.05, (now - lastFrameAt) / 1000) : 0.016
  lastFrameAt = now
  if (voiceOpen.value) {
    // Real voice loudness drives lip-sync + body sway inside Live2DAvatar.
    avatarLevel.value = Number(voiceLevel.value || 0)
  } else if (videoPlaying.value) {
    // While the lesson video is playing, keep the digital human visibly talking.
    animPhase += dt
    const base = 0.30 + 0.18 * Math.sin(animPhase * 6.4) + 0.10 * Math.sin(animPhase * 14.7 + 1.1)
    avatarLevel.value = Math.max(0.12, Math.min(0.75, base))
  } else {
    avatarLevel.value = 0
  }
  rafId = requestAnimationFrame(animateAvatar)
}

watch(playActive, () => {
  refreshVideoAvatar()
})

watch(locale, () => {
  applyInnerVideoLocale()
})

watch(isFullscreenActive, () => {
  scheduleHighlightMeasure(360)
})

watch(voiceActive, (on) => {
  if (!on) clearVideoHighlight()
})

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('fullscreenchange', onFullscreenChange)
    window.addEventListener('keydown', onWindowKeydown)
  }
  syncVideoPlaying()
  attachInnerFullscreen()
  applyInnerVideoLocale()
  if (hyperWrapRef.value) {
    avatarRegistration = registerVideoAvatar({
      el: hyperWrapRef.value,
      host: () => avatarHostRef.value,
      level: () => avatarLevel.value,
      status: () => avatarStatus.value,
      disabled: () => playActive.value
    })
    avatarRegistrationId.value = avatarRegistration.id
    if (typeof ResizeObserver !== 'undefined') {
      wrapResizeObserver = new ResizeObserver(() => measureHighlight())
      wrapResizeObserver.observe(hyperWrapRef.value)
    }
  }
  rafId = requestAnimationFrame(animateAvatar)
  window.setTimeout(() => { syncVideoPlaying(); attachInnerFullscreen(); applyInnerVideoLocale() }, 600)
  window.setTimeout(() => { syncVideoPlaying(); attachInnerFullscreen(); applyInnerVideoLocale() }, 1800)
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onWindowKeydown)
  if (rafId) cancelAnimationFrame(rafId)
  rafId = 0
  clearDragTimer()
  clearVideoHighlight()
  wrapResizeObserver?.disconnect()
  wrapResizeObserver = null
  avatarRegistration?.stop()
  avatarRegistration = null
  avatarRegistrationId.value = null
  detachBoundAudio()
  detachInnerFullscreen()
  if (voiceOpen.value) {
    voiceOpen.value = false
    stopRealtimeVoice()
  }
})
</script>

<style scoped>
.doc-video-fs-btn {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 25;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.6);
  color: #fff;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease, background 0.15s ease;
}

.doc-video-hyperframes:hover .doc-video-fs-btn,
.doc-video-fs-btn:focus-visible {
  opacity: 1;
}

.doc-video-fs-btn:hover {
  background: rgba(15, 23, 42, 0.85);
}

.doc-video-hyperframes:fullscreen,
.doc-video-hyperframes.is-pseudo-fullscreen {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100vw;
  height: 100vh;
  border-radius: 0;
  background: #0b1220;
}

.doc-video-hyperframes.is-pseudo-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 9999;
}

.doc-video-hyperframes:fullscreen .doc-video-hyperframes-inner,
.doc-video-hyperframes.is-pseudo-fullscreen .doc-video-hyperframes-inner {
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
}

.doc-video-hyperframes:fullscreen .doc-video-fs-btn,
.doc-video-hyperframes.is-pseudo-fullscreen .doc-video-fs-btn {
  opacity: 1;
}

.doc-video-hyperframes:fullscreen .video-avatar-btn,
.doc-video-hyperframes.is-pseudo-fullscreen .video-avatar-btn {
  width: 150px;
  height: 182px;
}

.doc-video-hyperframes:fullscreen .video-avatar-panel,
.doc-video-hyperframes.is-pseudo-fullscreen .video-avatar-panel {
  width: 330px;
  padding: 12px 14px;
}

.doc-video-hyperframes:fullscreen .video-avatar-title,
.doc-video-hyperframes.is-pseudo-fullscreen .video-avatar-title {
  font-size: 13px;
}

.doc-video-hyperframes:fullscreen .video-avatar-status,
.doc-video-hyperframes:fullscreen .video-avatar-sub,
.doc-video-hyperframes:fullscreen .video-avatar-hint,
.doc-video-hyperframes.is-pseudo-fullscreen .video-avatar-status,
.doc-video-hyperframes.is-pseudo-fullscreen .video-avatar-sub,
.doc-video-hyperframes.is-pseudo-fullscreen .video-avatar-hint {
  font-size: 12px;
}
.video-avatar-credit {
  display: block;
  margin-top: 6px;
  font-size: 9px;
  line-height: 1.3;
  color: var(--ui-text-dimmed);
  opacity: 0.85;
}


.doc-video-hyperframes:fullscreen .video-avatar-exit,
.doc-video-hyperframes.is-pseudo-fullscreen .video-avatar-exit {
  padding: 6px 11px;
  font-size: 12px;
}

.video-avatar-highlight {
  position: absolute;
  z-index: 18;
  pointer-events: none;
  border: 3px solid #facc15;
  border-radius: 12px;
  background: rgba(250, 204, 21, 0.08);
  box-shadow: 0 0 0 3px rgba(250, 204, 21, 0.25), 0 0 0 9999px rgba(15, 23, 42, 0.22);
  transition: left 0.22s ease, top 0.22s ease, width 0.22s ease, height 0.22s ease;
}

/* ---- Digital human dock (bottom-left inside the video) ---- */
.video-avatar-dock {
  position: absolute;
  left: 10px;
  bottom: clamp(38px, 9%, 78px);
  z-index: 22;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: calc(100% - 20px);
  pointer-events: none;
}

.video-avatar-btn {
  position: relative;
  flex: 0 0 auto;
  width: 96px;
  height: 116px;
  padding: 0;
  border: none;
  border-radius: 16px;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  filter: drop-shadow(0 10px 20px rgba(0, 0, 0, 0.38));
  transition: transform 0.18s ease, filter 0.18s ease;
}

.video-avatar-btn:hover {
  transform: translateY(-2px) scale(1.03);
  filter: drop-shadow(0 14px 26px rgba(0, 0, 0, 0.45));
}

.video-avatar-btn.dragging {
  cursor: grabbing;
  transform: scale(1.04);
  filter: drop-shadow(0 0 0 2px rgba(52, 211, 153, 0.8)) drop-shadow(0 14px 26px rgba(0, 0, 0, 0.45));
}

.video-avatar-btn.speaking::after {
  content: '';
  position: absolute;
  right: 10px;
  top: 8px;
  width: 11px;
  height: 11px;
  border-radius: 999px;
  background: #34d399;
  border: 2px solid rgba(255, 255, 255, 0.9);
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.28);
  animation: video-avatar-ping 1.2s ease-out infinite;
}

@keyframes video-avatar-ping {
  0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.5); }
  100% { box-shadow: 0 0 0 10px rgba(52, 211, 153, 0); }
}

.video-avatar-slot {
  position: absolute;
  inset: 0;
}

.video-avatar-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.65);
  color: #fff;
  backdrop-filter: blur(6px);
}

.video-avatar-panel {
  pointer-events: auto;
  width: min(280px, calc(100vw - 170px));
  margin-bottom: 18px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(15, 23, 42, 0.88);
  color: #fff;
  backdrop-filter: blur(10px);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38);
}

.video-avatar-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.video-avatar-dot {
  width: 9px;
  height: 9px;
  flex: 0 0 auto;
  border-radius: 999px;
  background: #94a3b8;
}

.video-avatar-dot.listening {
  background: #38bdf8;
  animation: video-avatar-pulse 1.1s ease-in-out infinite;
}

.video-avatar-dot.speaking {
  background: #34d399;
  animation: video-avatar-pulse 0.8s ease-in-out infinite;
}

.video-avatar-dot.error {
  background: #f87171;
}

@keyframes video-avatar-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.8); }
}

.video-avatar-title {
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.video-avatar-status {
  font-size: 10px;
  color: rgba(226, 232, 240, 0.9);
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.video-avatar-exit {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border: none;
  border-radius: 999px;
  background: #dc2626;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;
}

.video-avatar-exit:hover {
  background: #b91c1c;
}

.video-avatar-sub {
  margin-top: 7px;
  font-size: 11px;
  line-height: 1.45;
  color: #e2e8f0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.video-avatar-hint {
  margin-top: 7px;
  font-size: 10.5px;
  line-height: 1.45;
  color: #cbd5e1;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

@media (max-width: 640px) {
  .video-avatar-dock {
    left: 6px;
    bottom: 32px;
    gap: 5px;
  }
  .video-avatar-btn {
    width: 74px;
    height: 90px;
  }
  .video-avatar-panel {
    width: min(190px, calc(100vw - 110px));
    margin-bottom: 10px;
    padding: 8px 9px;
  }
  .video-avatar-title {
    font-size: 10px;
  }
  .video-avatar-status {
    font-size: 9px;
  }
  .video-avatar-exit {
    padding: 4px 7px;
    font-size: 10px;
  }
  .video-avatar-sub,
  .video-avatar-hint {
    font-size: 9.5px;
  }
}
</style>
