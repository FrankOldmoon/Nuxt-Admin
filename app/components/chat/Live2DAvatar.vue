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
  </div>
</template>

<script setup lang="ts">
import type { Application } from 'pixi.js'
import type { Cubism4InternalModel } from 'pixi-live2d-display-lipsyncpatch/cubism4'

/**
 * Live2D digital human rendered on a transparent PixiJS canvas.
 *
 * The model's lip-sync parameter is driven by the smoothed loudness (`level`)
 * exposed by `useRealtimeVoice`, while head/body angle parameters get a
 * voice-amplitude sway layered on top of the idle motions and physics.
 */
interface LoadedModel {
  anchor: { set(x: number, y?: number): void }
  scale: { set(x: number, y?: number): void }
  x: number
  y: number
  width: number
  height: number
  internalModel: Cubism4InternalModel
  focus(x: number, y: number, instant?: boolean): void
  motion(group: string, index?: number, priority?: number): Promise<boolean>
  destroy(): void
}

type CoreModel = Cubism4InternalModel['coreModel']

const props = withDefaults(defineProps<{
  /** 0..1 assistant voice loudness. */
  level?: number
  status?: string
  modelUrl?: string
  /** Compact transparent overlay mode (used by the video digital-human dock). */
  compact?: boolean
}>(), {
  level: 0,
  status: 'idle',
  modelUrl: '/live2d/HaruGreeter/haru_greeter_t05.model3.json',
  compact: false
})

const { t } = useI18n()

const host = ref<HTMLDivElement | null>(null)
const loading = ref(true)
const failed = ref(false)

let disposed = false
let app: Application | null = null
let model: LoadedModel | null = null
let resizeObserver: ResizeObserver | null = null
let onPointerMove: ((event: PointerEvent) => void) | null = null
let onPointerLeave: (() => void) | null = null
let onPointerDown: (() => void) | null = null
let gesturePriority = 2
let lastGestureAt = 0
let lastTickAt = 0
let phase = 0
let mouth = 0
let gestureGroups: string[] = ['TapBody']
const gestureCounts: Record<string, number> = {}
const lipSyncIds: string[] = []
const paramIndexes = new Map<string, number>()

let corePromise: Promise<void> | null = null

function loadCoreScript(): Promise<void> {
  if ((window as typeof window & { Live2DCubismCore?: unknown }).Live2DCubismCore) {
    return Promise.resolve()
  }
  if (!corePromise) {
    corePromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-live2d-core]')
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true })
        existing.addEventListener('error', () => reject(new Error('Live2D core failed to load')), { once: true })
        return
      }
      const script = document.createElement('script')
      script.src = '/live2d/core/live2dcubismcore.min.js'
      script.async = true
      script.dataset.live2dCore = 'true'
      script.addEventListener('load', () => resolve(), { once: true })
      script.addEventListener('error', () => {
        corePromise = null
        script.remove()
        reject(new Error('Live2D core failed to load'))
      }, { once: true })
      document.head.appendChild(script)
    })
  }
  return corePromise
}

function paramIndex(core: CoreModel, id: string): number {
  let index = paramIndexes.get(id)
  if (index === undefined) {
    index = core.getParameterIndex(id)
    paramIndexes.set(id, index)
  }
  return index
}

function setParam(core: CoreModel, id: string, value: number) {
  if (paramIndex(core, id) < 0) return
  core.setParameterValueById(id, value)
}

function addParam(core: CoreModel, id: string, value: number) {
  if (paramIndex(core, id) < 0) return
  core.addParameterValueById(id, value)
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function applyVoicePose() {
  const loaded = model
  if (!loaded) return
  const core = loaded.internalModel.coreModel
  if (!core) return

  const now = performance.now()
  const dt = lastTickAt ? Math.min(0.05, (now - lastTickAt) / 1000) : 0.016
  lastTickAt = now
  phase += dt

  const raw = clamp01(props.level ?? 0)
  const target = raw > 0.02 ? Math.min(1, raw * 2.1) : 0
  mouth += (target - mouth) * (target > mouth ? 0.65 : 0.22)

  const energy = mouth
  if (energy <= 0.001) {
    for (const id of lipSyncIds) setParam(core, id, 0)
    return
  }

  // Mouth opening with a light syllable flutter so it does not look mechanical.
  const open = clamp01(energy * (0.95 + 0.1 * Math.sin(phase * 31)))
  for (const id of lipSyncIds) setParam(core, id, open)
  addParam(core, 'ParamMouthForm', 0.2 * energy)

  // Voice-driven head nod and body sway, layered over idle motions/physics.
  addParam(core, 'ParamAngleX', (Math.sin(phase * 2.1) * 5 + Math.sin(phase * 6.3) * 2) * energy)
  addParam(core, 'ParamAngleY', (Math.sin(phase * 1.6 + 0.8) * 4 + Math.sin(phase * 8.2) * 1.5) * energy)
  addParam(core, 'ParamAngleZ', Math.sin(phase * 1.4) * 4 * energy)
  addParam(core, 'ParamBodyAngleX', Math.sin(phase * 1.8) * 7 * energy)
  addParam(core, 'ParamBodyAngleY', Math.sin(phase * 2.4 + 0.5) * 3 * energy)
  addParam(core, 'ParamBodyAngleZ', Math.sin(phase * 1.2) * 2.5 * energy)
  addParam(core, 'ParamBreath', 0.3 * energy)
}

function fitModel() {
  const loaded = model
  const el = host.value
  if (!app || !loaded || !el) return
  const width = el.clientWidth
  const height = el.clientHeight
  if (!width || !height) return

  app.renderer.resize(width, height)
  loaded.scale.set(1)
  const modelWidth = loaded.width || 1
  const modelHeight = loaded.height || 1
  // Cover the stage width and crop from the top so head and upper body stay in frame.
  const scale = Math.max(width / modelWidth, height / modelHeight) * 1.45
  loaded.scale.set(scale)
  loaded.anchor.set(0.5, 0)
  loaded.x = width / 2
  loaded.y = 0
}

function playGesture() {
  const loaded = model
  if (!loaded) return
  const now = performance.now()
  if (now - lastGestureAt < 2500) return
  lastGestureAt = now
  const group = gestureGroups.includes('TapBody')
    ? 'TapBody'
    : (gestureGroups.find(name => /tap|click|touch/i.test(name)) || gestureGroups.find(name => name) || gestureGroups[0] || 'TapBody')
  let index: number | undefined
  if (group !== 'TapBody') {
    const count = gestureCounts[group] || 0
    if (count > 1) index = 1 + Math.floor(Math.random() * (count - 1))
    else if (count === 1) index = 0
  }
  void loaded.motion(group, index, gesturePriority).catch(() => {})
}

function cleanup() {
  disposed = true
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  const el = host.value
  if (el) {
    if (onPointerMove) el.removeEventListener('pointermove', onPointerMove)
    if (onPointerLeave) el.removeEventListener('pointerleave', onPointerLeave)
    if (onPointerDown) el.removeEventListener('pointerdown', onPointerDown)
  }
  onPointerMove = null
  onPointerLeave = null
  onPointerDown = null
  if (model) {
    try {
      const internal = model.internalModel as unknown as {
        off?: (event: string, listener: () => void) => void
      }
      internal.off?.('beforeModelUpdate', applyVoicePose)
    } catch {
      // internal model already released
    }
  }
  const currentApp = app
  app = null
  model = null
  paramIndexes.clear()
  lipSyncIds.length = 0
  if (currentApp) {
    try {
      currentApp.destroy(true, { children: true, texture: true, baseTexture: true })
    } catch {
      // ignore destroy errors during teardown
    }
  }
}

async function init() {
  const el = host.value
  if (!el) return
  try {
    await loadCoreScript()
    if (disposed) return

    const [PIXI, live2d] = await Promise.all([
      import('pixi.js'),
      import('pixi-live2d-display-lipsyncpatch/cubism4')
    ])
    if (disposed) return

    const { Application, Ticker } = PIXI
    const { Live2DModel, MotionPriority } = live2d
    Live2DModel.registerTicker(Ticker)
    gesturePriority = MotionPriority.NORMAL

    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 z-10 block size-full'
    el.appendChild(canvas)

    const width = el.clientWidth || 288
    const height = el.clientHeight || 256
    app = new Application({
      view: canvas,
      width,
      height,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2)
    })

    const loaded = await Live2DModel.from(props.modelUrl, {
      ticker: Ticker.shared,
      autoHitTest: false,
      autoFocus: false
    }) as unknown as LoadedModel
    if (disposed) {
      loaded.destroy()
      return
    }
    model = loaded
    app.stage.addChild(loaded as unknown as Parameters<typeof app.stage.addChild>[0])

    const motionManager = (loaded.internalModel as unknown as {
      motionManager?: { lipSyncIds?: string[] }
    }).motionManager
    const ids = motionManager?.lipSyncIds?.length ? motionManager.lipSyncIds : ['ParamMouthOpenY']
    lipSyncIds.push(...ids)
    const definitions = (loaded.internalModel as unknown as {
      motionManager?: { definitions?: Record<string, unknown[]> }
    }).motionManager?.definitions
    if (definitions) {
      const groups = Object.keys(definitions)
      if (groups.length) gestureGroups = groups
      for (const group of groups) gestureCounts[group] = definitions[group]?.length || 0
    }

    const internal = loaded.internalModel as unknown as {
      on: (event: string, listener: () => void) => void
    }
    internal.on('beforeModelUpdate', applyVoicePose)
    fitModel()

    onPointerMove = (event: PointerEvent) => {
      if (!model) return
      const rect = el.getBoundingClientRect()
      model.focus(event.clientX - rect.left, event.clientY - rect.top)
    }
    onPointerLeave = () => {
      if (!model) return
      model.focus(el.clientWidth / 2, el.clientHeight / 2)
    }
    onPointerDown = () => playGesture()
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerleave', onPointerLeave)
    el.addEventListener('pointerdown', onPointerDown)

    resizeObserver = new ResizeObserver(() => fitModel())
    resizeObserver.observe(el)

    loading.value = false
  } catch (error) {
    console.warn('[Live2D] avatar init failed:', error)
    if (!disposed) {
      failed.value = true
      loading.value = false
    }
  }
}

watch(() => props.status, (status) => {
  if (status === 'speaking') playGesture()
})

onMounted(() => {
  void init()
})

onBeforeUnmount(() => {
  cleanup()
})
</script>
