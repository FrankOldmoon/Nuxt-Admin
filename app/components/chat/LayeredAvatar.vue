<template>
  <div
    ref="host"
    role="img"
    :aria-label="t('chat.realtime.avatarAlt')"
    :class="compact
      ? 'relative h-full w-full select-none overflow-hidden'
      : 'relative h-64 w-full max-w-[18rem] shrink-0 select-none overflow-hidden rounded-2xl border border-default bg-gradient-to-b from-primary/10 via-elevated to-default'"
  >
    <div
      class="pointer-events-none absolute inset-x-4 bottom-0 z-0 h-24 rounded-full bg-primary/25 blur-2xl transition-opacity duration-150"
      :class="compact ? '!inset-x-1 !h-10' : ''"
      :style="{ opacity: 0.2 + Math.min(0.6, (level ?? 0) * 1.5) }"
    />
    <div
      v-if="loading"
      class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-default/50 text-xs text-muted"
      :class="compact ? '!gap-1 !bg-transparent !text-[10px]' : ''"
    >
      <UIcon
        name="i-lucide-loader-circle"
        class="size-5 animate-spin text-primary"
        :class="compact ? '!size-4' : ''"
      />
      <span v-if="!compact">{{ t('chat.realtime.avatarLoading') }}</span>
    </div>
    <div
      v-else-if="failed"
      class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-default/50 text-xs text-muted"
      :class="compact ? '!gap-1 !bg-transparent' : ''"
    >
      <span class="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary" :class="compact ? '!size-8' : ''">
        <UIcon
          name="i-lucide-bot"
          class="size-6"
          :class="compact ? '!size-4' : ''"
        />
      </span>
      <span v-if="!compact">{{ t('chat.realtime.avatarError') }}</span>
    </div>

    <div v-else class="absolute inset-0 z-10 overflow-hidden">
      <img :src="assetUrl('back_hair')" class="avatar-layer" alt="" draggable="false">
      <div ref="breathEl" class="avatar-breath">
        <img :src="assetUrl('body')" class="avatar-layer" alt="" draggable="false">
        <img :src="assetUrl('neck')" class="avatar-layer" alt="" draggable="false">
      </div>
      <div ref="headEl" class="avatar-head">
        <img :src="assetUrl('head')" class="avatar-layer" alt="" draggable="false">
        <img :src="assetUrl('hair_front')" class="avatar-layer" alt="" draggable="false">
        <img ref="browsEl" :src="assetUrl('brows')" class="avatar-layer avatar-brows" alt="" draggable="false">
        <img ref="eyesOpenEl" :src="assetUrl('eyes_open')" class="avatar-layer avatar-eyes" alt="" draggable="false">
        <img ref="eyesClosedEl" :src="assetUrl('eyes_closed')" class="avatar-layer avatar-eyes" style="opacity: 0" alt="" draggable="false">
        <img ref="mouthClosedEl" :src="assetUrl('mouth_closed')" class="avatar-layer avatar-mouth" alt="" draggable="false">
        <img ref="mouthMidEl" :src="assetUrl('mouth_mid')" class="avatar-layer avatar-mouth" style="opacity: 0" alt="" draggable="false">
        <img ref="mouthOpenEl" :src="assetUrl('mouth_open')" class="avatar-layer avatar-mouth" style="opacity: 0" alt="" draggable="false">
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Code-driven digital human built from layered PNGs.
 *
 * Layers are stacked at identical size and animated in JS: breathing, blinking,
 * idle/listening/speaking poses, pointer parallax and TTS-level lip sync.
 * Keeps the same props contract as `Live2DAvatar` so callers can swap freely.
 */
const props = withDefaults(defineProps<{
  /** 0..1 assistant voice loudness. */
  level?: number
  status?: string
  /** Kept for Live2D parity; unused by the layered PNG avatar. */
  modelUrl?: string
  /** Compact transparent overlay mode (used by the video digital-human dock). */
  compact?: boolean
  /** Base folder containing the layered PNGs. */
  assetsBase?: string
}>(), {
  level: 0,
  status: 'idle',
  modelUrl: '/live2d/Hiyori/Hiyori.model3.json',
  compact: false,
  assetsBase: '/avatar/teacher'
})

const LAYERS = [
  'back_hair', 'body', 'neck', 'head', 'hair_front', 'brows',
  'eyes_open', 'eyes_closed', 'mouth_closed', 'mouth_mid', 'mouth_open'
] as const

const { t } = useI18n()

const host = ref<HTMLDivElement | null>(null)
const breathEl = ref<HTMLDivElement | null>(null)
const headEl = ref<HTMLDivElement | null>(null)
const browsEl = ref<HTMLImageElement | null>(null)
const eyesOpenEl = ref<HTMLImageElement | null>(null)
const eyesClosedEl = ref<HTMLImageElement | null>(null)
const mouthClosedEl = ref<HTMLImageElement | null>(null)
const mouthMidEl = ref<HTMLImageElement | null>(null)
const mouthOpenEl = ref<HTMLImageElement | null>(null)

const loading = ref(true)
const failed = ref(false)

let disposed = false
let rafId = 0
let lastAt = 0
let phase = 0
let mouth = 0
let blinkUntil = 0
let nextBlinkAt = 0
let pointerTargetX = 0
let pointerTargetY = 0
let pointerX = 0
let pointerY = 0
let gestureStart = 0
let gestureUntil = 0
let reducedMotion = false

function assetUrl(name: string): string {
  const base = (props.assetsBase || '/avatar/teacher').replace(/\/+$/, '')
  return `${base}/${name}.png`
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function preloadImage(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve()
    img.onerror = () => reject(new Error(`Failed to load avatar layer: ${src}`))
    img.src = src
  })
}

function onPointerMove(event: PointerEvent) {
  if (reducedMotion) return
  const el = host.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  pointerTargetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1))
  pointerTargetY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1))
}

function onPointerLeave() {
  pointerTargetX = 0
  pointerTargetY = 0
}

function onPointerDown() {
  if (reducedMotion) return
  const now = performance.now()
  if (now < gestureUntil) return
  gestureStart = now
  gestureUntil = now + 720
}

function setOpacity(el: HTMLElement | null, value: number) {
  if (!el) return
  el.style.opacity = String(Math.round(clamp01(value) * 1000) / 1000)
}

function tick(now: number) {
  if (disposed) return
  const dt = lastAt ? Math.min(0.05, (now - lastAt) / 1000) : 0.016
  lastAt = now
  phase += dt

  const status = String(props.status || 'idle')
  const raw = clamp01(props.level ?? 0)
  let target = raw > 0.02 ? Math.min(1, raw * 2.1) : 0
  if (status === 'speaking' && raw <= 0.02 && !reducedMotion) {
    target = 0.2 + 0.14 * Math.sin(phase * 7.6) + 0.06 * Math.sin(phase * 13.2 + 1.1)
    target = clamp01(target)
  }
  mouth += (target - mouth) * (target > mouth ? 0.65 : 0.22)
  const energy = clamp01(mouth)

  // Pointer parallax smoothing
  const ease = 1 - Math.exp(-dt * 7)
  pointerX += (pointerTargetX - pointerX) * ease
  pointerY += (pointerTargetY - pointerY) * ease

  // Blinking
  if (!nextBlinkAt) nextBlinkAt = now + 1800 + Math.random() * 2200
  if (!reducedMotion && now >= nextBlinkAt) {
    blinkUntil = now + 125
    nextBlinkAt = now + 2600 + Math.random() * 3400
  }
  const blinking = !reducedMotion && now < blinkUntil

  // Gesture bounce (pointerdown)
  let gestureY = 0
  let gestureRot = 0
  if (!reducedMotion && now < gestureUntil) {
    const t0 = Math.max(0, (now - gestureStart) / Math.max(1, gestureUntil - gestureStart))
    const wave = Math.sin(t0 * Math.PI)
    gestureY = -1.6 * wave
    gestureRot = 2.6 * wave
  }

  // Idle + status motion
  const breath = reducedMotion ? 0 : Math.sin(phase * 1.75)
  let headX = reducedMotion ? 0 : Math.sin(phase * 0.62) * 0.55
  let headY = reducedMotion ? 0 : Math.sin(phase * 0.9 + 0.6) * 0.35
  let headRot = reducedMotion ? 0 : Math.sin(phase * 0.85) * 0.9
  let bodyRot = reducedMotion ? 0 : Math.sin(phase * 0.72) * 0.45
  let browRaise = 0

  if (!reducedMotion) {
    headX += pointerX * 1.35
    headY += pointerY * 0.75
    headRot += pointerX * 2.1 + pointerY * 0.7
    bodyRot += pointerX * 0.35
  }

  if (status === 'speaking') {
    if (!reducedMotion) {
      const speakAmp = 0.35 + energy * 0.65
      headY += Math.sin(phase * 7.2) * 0.3 * speakAmp
      headRot += Math.sin(phase * 3.5) * 1.15 * speakAmp
      bodyRot += Math.sin(phase * 2.3) * 0.75 * speakAmp
    }
    browRaise = 0.22 + energy * 0.35
  } else if (status === 'listening') {
    if (!reducedMotion) {
      headRot += -2.4 + Math.sin(phase * 1.15) * 0.65
      headX += 1.0
      bodyRot += -0.55
    }
    browRaise = 0.12
  } else if (status === 'connecting' || status === 'thinking' || status === 'processing') {
    if (!reducedMotion) {
      headRot += 1.8 + Math.sin(phase * 1.4) * 0.7
      headY += Math.sin(phase * 2.2) * 0.25
    }
    browRaise = 0.28
  }

  headY += gestureY
  headRot += gestureRot
  if (energy > 0.05 && status === 'speaking') browRaise += energy * 0.18

  if (breathEl.value) {
    const scaleY = 1 + (reducedMotion ? 0 : breath * 0.008)
    const ty = reducedMotion ? 0 : -breath * 0.35
    breathEl.value.style.transform = `translate3d(0, ${ty}%, 0) scale(1.004, ${scaleY})`
  }
  if (headEl.value) {
    headEl.value.style.transform = `translate3d(${headX}%, ${headY}%, 0) rotate(${headRot}deg)`
  }
  if (browsEl.value) {
    browsEl.value.style.transform = `translate3d(0, ${-browRaise}%, 0)`
  }
  setOpacity(eyesOpenEl.value, blinking ? 0 : 1)
  setOpacity(eyesClosedEl.value, blinking ? 1 : 0)

  // Mouth crossfade between closed / slightly open / open shapes
  let c = 0
  let mid = 0
  let open = 0
  if (energy < 0.06) {
    c = 1
  } else if (energy < 0.18) {
    const k = (energy - 0.06) / 0.12
    c = 1 - k
    mid = k
  } else if (energy < 0.42) {
    const k = (energy - 0.18) / 0.24
    mid = 1 - k
    open = k
  } else {
    open = 1
  }
  setOpacity(mouthClosedEl.value, c)
  setOpacity(mouthMidEl.value, mid)
  const mouthScale = 0.9 + energy * 0.16
  if (mouthOpenEl.value) {
    mouthOpenEl.value.style.transform = `scaleY(${mouthScale})`
    mouthOpenEl.value.style.transformOrigin = '50% 53.5%'
  }
  if (mouthMidEl.value) {
    mouthMidEl.value.style.transform = `scaleY(${0.95 + energy * 0.12})`
    mouthMidEl.value.style.transformOrigin = '50% 53%'
  }
  setOpacity(mouthOpenEl.value, open)

  rafId = requestAnimationFrame(tick)
}

async function init() {
  const el = host.value
  if (!el) return
  try {
    reducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    await Promise.all(LAYERS.map(layer => preloadImage(assetUrl(layer))))
    if (disposed) return
    loading.value = false
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerleave', onPointerLeave)
    el.addEventListener('pointerdown', onPointerDown)
    nextTick(() => {
      if (disposed) return
      lastAt = 0
      nextBlinkAt = 0
      rafId = requestAnimationFrame(tick)
    })
  } catch (error) {
    console.warn('[LayeredAvatar] avatar init failed:', error)
    if (!disposed) {
      failed.value = true
      loading.value = false
    }
  }
}

function cleanup() {
  disposed = true
  if (rafId) cancelAnimationFrame(rafId)
  rafId = 0
  const el = host.value
  if (el) {
    el.removeEventListener('pointermove', onPointerMove)
    el.removeEventListener('pointerleave', onPointerLeave)
    el.removeEventListener('pointerdown', onPointerDown)
  }
}

onMounted(() => {
  void init()
})

onBeforeUnmount(() => {
  cleanup()
})
</script>

<style scoped>
.avatar-breath,
.avatar-head {
  position: absolute;
  inset: 0;
  will-change: transform;
  pointer-events: none;
}

.avatar-breath {
  transform-origin: 50% 100%;
}

.avatar-head {
  transform-origin: 50% 58%;
}

.avatar-layer {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 42%;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  will-change: opacity, transform;
}

.avatar-mouth,
.avatar-eyes {
  will-change: opacity;
}
</style>
