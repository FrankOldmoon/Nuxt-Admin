<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-3 scale-95 opacity-0"
      enter-to-class="translate-y-0 scale-100 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 scale-100 opacity-100"
      leave-to-class="translate-y-3 scale-95 opacity-0"
    >
      <section
        v-if="visible"
        ref="panelRef"
        class="fixed z-[65] flex flex-col overflow-hidden rounded-2xl border border-default bg-default shadow-2xl"
        :class="minimized
          ? 'top-4 left-4 right-4 lg:top-20 lg:left-6 lg:right-[26rem]'
          : 'inset-3 lg:inset-auto lg:top-20 lg:left-6 lg:right-[26rem] lg:bottom-6'"
        :aria-label="t('chat.whiteboard.title')"
      >
        <header class="flex shrink-0 items-center gap-2 border-b border-default bg-default px-4 py-3">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <UIcon
              name="i-lucide-presentation"
              class="size-4"
            />
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-highlighted">
              {{ headerTitle }}
            </p>
            <p class="truncate text-[11px] text-muted">
              {{ headerSubtitle }}
            </p>
          </div>
          <UButton
            v-if="state?.status === 'ready'"
            icon="i-lucide-star"
            :color="favorited ? 'warning' : 'neutral'"
            :variant="favorited ? 'solid' : 'ghost'"
            size="xs"
            :loading="favoriteBusy"
            :aria-label="favorited ? t('chat.whiteboard.unfavorite') : t('chat.whiteboard.favorite')"
            :title="favorited ? t('chat.whiteboard.unfavorite') : t('chat.whiteboard.favorite')"
            :aria-pressed="favorited"
            @click="toggleFavorite"
          />
          <UButton
            v-if="state?.status === 'ready'"
            :icon="drawMode ? 'i-lucide-pen-off' : 'i-lucide-pencil'"
            :color="drawMode ? 'primary' : 'neutral'"
            :variant="drawMode ? 'solid' : 'ghost'"
            size="xs"
            :aria-label="drawMode ? t('chat.whiteboard.exitDraw') : t('chat.whiteboard.draw')"
            :title="drawMode ? t('chat.whiteboard.exitDraw') : t('chat.whiteboard.draw')"
            @click="toggleDrawMode"
          />
          <UButton
            v-if="state?.status === 'ready' && (strokes.length || redoStrokes.length)"
            icon="i-lucide-undo-2"
            color="neutral"
            variant="ghost"
            size="xs"
            :disabled="!strokes.length"
            :aria-label="t('chat.whiteboard.undo')"
            :title="t('chat.whiteboard.undo')"
            @click="undoStroke"
          />
          <UButton
            v-if="state?.status === 'ready' && (strokes.length || redoStrokes.length)"
            icon="i-lucide-redo-2"
            color="neutral"
            variant="ghost"
            size="xs"
            :disabled="!redoStrokes.length"
            :aria-label="t('chat.whiteboard.redo')"
            :title="t('chat.whiteboard.redo')"
            @click="redoStroke"
          />
          <UButton
            v-if="state?.status === 'ready' && (strokes.length || redoStrokes.length)"
            icon="i-lucide-trash-2"
            color="neutral"
            variant="ghost"
            size="xs"
            :aria-label="t('chat.whiteboard.clearDraw')"
            :title="t('chat.whiteboard.clearDraw')"
            @click="clearDrawing"
          />
          <UButton
            :icon="minimized ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'"
            color="neutral"
            variant="ghost"
            size="xs"
            :aria-label="minimized ? t('chat.whiteboard.expand') : t('chat.whiteboard.collapse')"
            @click="minimized = !minimized"
          />
        </header>

        <div
          v-if="!minimized"
          class="relative flex min-h-0 flex-1 flex-col"
        >
          <div
            ref="bodyRef"
            class="whiteboard-body min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
            style="background-color: #faf8f2; background-image: radial-gradient(rgba(148, 163, 184, 0.28) 1px, transparent 1px); background-size: 18px 18px;"
          >
            <div
              v-if="state?.status === 'loading'"
              class="flex h-full min-h-48 flex-col items-center justify-center gap-3 text-center"
            >
              <UIcon
                name="i-lucide-loader-circle"
                class="size-6 animate-spin text-primary"
              />
              <p class="text-sm font-medium text-slate-700">
                {{ t('chat.whiteboard.loading') }}
              </p>
              <p
                v-if="state.question"
                class="max-w-md text-xs leading-5 text-slate-500"
              >
                {{ state.question }}
              </p>
            </div>

            <div
              v-else-if="state?.status === 'error'"
              class="flex h-full min-h-48 flex-col items-center justify-center gap-2 text-center"
            >
              <UIcon
                name="i-lucide-triangle-alert"
                class="size-6 text-warning"
              />
              <p class="text-sm font-medium text-slate-700">
                {{ t('chat.whiteboard.error') }}
              </p>
            </div>

            <div
              v-else-if="state?.status === 'ready' && state.data"
              class="mx-auto flex max-w-3xl flex-col gap-3"
            >
              <p
                v-if="state.data.subtitle && !state.data.blocks.some(block => block.type === 'course-html')"
                class="text-sm leading-6 text-slate-600"
              >
                {{ state.data.subtitle }}
              </p>

              <article
                v-for="(block, index) in state.data.blocks"
                :key="`${index}-${block.type}`"
                :data-wb-block="index"
                class="cursor-pointer rounded-xl border border-slate-200/90 bg-white/95 p-3 shadow-sm transition-shadow sm:p-4"
                :class="selectedBlock === index ? '!border-sky-400 !ring-2 !ring-sky-300' : ''"
                @click="onBlockClick(index, block)"
              >
                <p
                  v-if="block.caption"
                  class="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase"
                >
                  {{ block.caption }}
                </p>

                <ChatMarkdown
                  v-if="block.type === 'markdown'"
                  :content="block.content"
                />
                <ChatMarkdown
                  v-else-if="block.type === 'katex'"
                  :content="`$$\n${block.content}\n$$`"
                />
                <div
                  v-else-if="block.type === 'svg'"
                  class="overflow-hidden rounded-lg bg-white"
                >
                  <img
                    :src="svgDataUrl(block.content)"
                    :alt="block.caption || state.data.title"
                    class="mx-auto max-h-[340px] w-full object-contain"
                  >
                </div>
                <iframe
                  v-else-if="block.type === 'html'"
                  :srcdoc="htmlDocument(block.content)"
                  sandbox="allow-scripts"
                  :title="block.caption || state.data.title"
                  class="h-[320px] w-full rounded-lg border border-slate-200 bg-white"
                />
                <iframe
                  v-else-if="block.type === 'course-html'"
                  :srcdoc="courseDocument(block.content, index)"
                  sandbox="allow-scripts"
                  :title="block.caption || state.data.title"
                  class="w-full rounded-lg border border-slate-200 bg-white"
                  :style="{ height: `${iframeHeights[index] || 460}px` }"
                  @load="onIframeLoad"
                />
              </article>

              <footer class="flex flex-wrap items-center gap-1.5 pb-1">
                <span
                  class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]"
                  :class="state.data.usedCourseMaterial
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500'"
                >
                  <UIcon
                    :name="state.data.usedCourseMaterial ? 'i-lucide-book-open-check' : 'i-lucide-sparkles'"
                    class="size-3"
                  />
                  {{ state.data.usedCourseMaterial ? t('chat.whiteboard.sourceCourse') : t('chat.whiteboard.sourceGenerated') }}
                </span>
                <span
                  v-for="(source, index) in state.data.sources"
                  :key="`${source.title}-${index}`"
                  class="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600"
                >
                  <UIcon
                    name="i-lucide-file-text"
                    class="size-3 shrink-0"
                  />
                  <span class="truncate">{{ [source.subtitle, source.title].filter(Boolean).join(' / ') }}</span>
                </span>
              </footer>

              <div
                v-if="state.data.quiz && playback?.state === 'done'"
                class="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4"
              >
                <p class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-emerald-700 uppercase">
                  <UIcon
                    name="i-lucide-circle-help"
                    class="size-3.5"
                  />
                  {{ t('chat.whiteboard.quizTitle') }}
                </p>
                <p class="mt-2 text-sm font-semibold leading-6 text-slate-800">
                  {{ state.data.quiz.question }}
                </p>
                <div class="mt-2 grid gap-1.5 sm:grid-cols-2">
                  <button
                    v-for="(option, optionIndex) in state.data.quiz.options"
                    :key="optionIndex"
                    type="button"
                    class="rounded-lg border px-3 py-2 text-left text-xs leading-5 transition-colors"
                    :class="quizAnswered
                      ? optionIndex === state.data.quiz.answerIndex
                        ? 'border-emerald-400 bg-emerald-100 font-semibold text-emerald-800'
                        : optionIndex === quizChoice
                          ? 'border-rose-400 bg-rose-100 text-rose-800'
                          : 'border-slate-200 bg-white/70 text-slate-500'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50'"
                    :disabled="quizAnswered"
                    @click="answerQuiz(optionIndex)"
                  >
                    <span class="mr-1.5 font-bold">{{ String.fromCharCode(65 + optionIndex) }}.</span>{{ option }}
                  </button>
                </div>
                <p
                  v-if="quizAnswered && quizChoice !== null"
                  class="mt-3 text-xs leading-5"
                  :class="quizChoice === state.data.quiz.answerIndex ? 'text-emerald-700' : 'text-rose-700'"
                >
                  <span class="font-semibold">
                    {{ quizChoice === state.data.quiz.answerIndex ? t('chat.whiteboard.quizCorrect') : t('chat.whiteboard.quizWrong') }}
                  </span>
                  <span v-if="state.data.quiz.explanation"> {{ state.data.quiz.explanation }}</span>
                </p>
              </div>
            </div>
          </div>

          <div
            v-if="state?.status === 'ready' && playback && playback.totalSteps > 0"
            class="absolute top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2 py-1 shadow-lg backdrop-blur"
          >
            <button
              type="button"
              class="flex size-7 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40"
              :disabled="playback.stepIndex <= 0 && playback.state !== 'done'"
              :aria-label="t('chat.whiteboard.prevStep')"
              :title="t('chat.whiteboard.prevStep')"
              @click="onPrevStep"
            >
              <UIcon
                name="i-lucide-skip-back"
                class="size-4"
              />
            </button>
            <button
              type="button"
              class="flex size-8 items-center justify-center rounded-full bg-slate-900 text-white transition-colors hover:bg-slate-700"
              :aria-label="isPlayingExplanation ? t('chat.whiteboard.pause') : isPausedExplanation ? t('chat.whiteboard.resume') : t('chat.whiteboard.replayStep')"
              :title="isPlayingExplanation ? t('chat.whiteboard.pause') : isPausedExplanation ? t('chat.whiteboard.resume') : t('chat.whiteboard.replayStep')"
              @click="onTogglePlayback"
            >
              <UIcon
                :name="isPlayingExplanation ? 'i-lucide-pause' : 'i-lucide-play'"
                class="size-4"
              />
            </button>
            <button
              type="button"
              class="flex size-7 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100"
              :aria-label="t('chat.whiteboard.replayStep')"
              :title="t('chat.whiteboard.replayStep')"
              @click="onReplayStep"
            >
              <UIcon
                name="i-lucide-rotate-ccw"
                class="size-4"
              />
            </button>
            <span class="px-1 text-[11px] font-semibold text-slate-600 tabular-nums">
              {{ stepLabel }}
            </span>
          </div>

          <canvas
            v-show="state?.status === 'ready'"
            ref="drawCanvasRef"
            class="absolute inset-0 z-30 h-full w-full touch-none"
            :class="drawMode ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'"
            @pointerdown="onDrawPointerDown"
            @pointermove="onDrawPointerMove"
            @pointerup="onDrawPointerUp"
            @pointercancel="onDrawPointerUp"
          />
          <div
            v-if="drawMode && state?.status === 'ready'"
            class="pointer-events-none absolute bottom-3 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900/80 px-3 py-1 text-[11px] whitespace-nowrap text-white shadow"
          >
            {{ t('chat.whiteboard.drawHint') }}
          </div>
        </div>

        <div
          v-if="!minimized"
          class="pointer-events-none absolute inset-0 z-40 overflow-hidden"
        >
          <div
            v-if="parentRing.visible"
            data-wb-parent-ring
            class="wb-highlight-ring"
            :style="ringStyle"
          />
          <div
            v-if="parentCursor.visible"
            data-wb-parent-cursor
            class="wb-sim-cursor"
            :style="{ left: `${parentCursor.x}px`, top: `${parentCursor.y}px` }"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                d="M4 2L20 11L12.5 13.2L8.8 20Z"
                fill="#0f172a"
                stroke="#ffffff"
                stroke-width="1.8"
                stroke-linejoin="round"
              />
            </svg>
          </div>
        </div>
      </section>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import type { WhiteboardAction, WhiteboardBlock, WhiteboardState } from '~/types/whiteboard'
import { whiteboardFavoriteKey } from '~/types/whiteboard'
import ChatMarkdown from '~/components/chat/ChatMarkdown.vue'
import { KATEX_INLINE_STYLE, GX_BASE_STYLES } from '~/components/base/ueditor/extensions/nodes/vue/html/htmlBlockSharedAssets'
import { useRealtimeVoice } from '~/composables/useRealtimeVoice'
import { getWhiteboardFavoritesProvider } from '~/composables/useWhiteboardExtensions'

const props = defineProps<{
  state: WhiteboardState | null
}>()

const { t } = useI18n()
const {
  recordWhiteboardInteraction,
  whiteboardPlayback: playback,
  pauseWhiteboard,
  resumeWhiteboard,
  prevWhiteboardStep,
  replayWhiteboardStep,
  recordWhiteboardQuizResult
} = useRealtimeVoice()
const drawCanvasRef = ref<HTMLCanvasElement | null>(null)
const drawMode = ref(false)
const strokes = ref<Array<{ points: Array<{ x: number, y: number }> }>>([])
const redoStrokes = ref<Array<{ points: Array<{ x: number, y: number }> }>>([])
const selectedBlock = ref<number | null>(null)
const quizChoice = ref<number | null>(null)
const quizAnswered = ref(false)

const toast = useToast()
const favoriteBusy = ref(false)
const favorited = ref(false)
const favoriteCheckedKey = ref('')
const favoriteKey = computed(() => {
  const data = props.state?.data
  return props.state?.status === 'ready' && data ? whiteboardFavoriteKey(data) : ''
})

watch(favoriteKey, (key) => {
  if (!key) {
    favorited.value = false
    favoriteCheckedKey.value = ''
    return
  }
  if (key === favoriteCheckedKey.value) return
  favoriteCheckedKey.value = key
  favorited.value = false
  const provider = getWhiteboardFavoritesProvider()
  if (!provider) {
    favorited.value = false
    return
  }
  void provider.list()
    .then((keys) => {
      if (favoriteKey.value === key) favorited.value = keys.includes(key)
    })
    .catch(() => {
      // Favorites are best-effort; a disabled module or signed-out user simply
      // leaves the star unset.
    })
}, { immediate: true })

async function toggleFavorite() {
  const key = favoriteKey.value
  const data = props.state?.data
  if (!key || !data || favoriteBusy.value) return
  const provider = getWhiteboardFavoritesProvider()
  if (!provider) {
    toast.add({ title: t('chat.whiteboard.favoriteFailed'), color: 'error' })
    return
  }
  const next = !favorited.value
  favoriteBusy.value = true
  try {
    const res = await provider.setFavorite({ key, favorited: next, question: props.state?.question || '', data })
    if (favoriteKey.value === key) favorited.value = res?.favorited === true
    toast.add({
      title: res?.favorited ? t('chat.whiteboard.favoriteAdded') : t('chat.whiteboard.favoriteRemoved'),
      color: res?.favorited ? 'success' : 'neutral',
      icon: res?.favorited ? 'i-lucide-star' : 'i-lucide-star-off'
    })
  } catch {
    toast.add({ title: t('chat.whiteboard.favoriteFailed'), color: 'error' })
  } finally {
    favoriteBusy.value = false
  }
}

const stepLabel = computed(() => {
  const p = playback.value
  if (!p || p.totalSteps <= 0) return ''
  const current = p.state === 'done' ? p.totalSteps : Math.min(p.totalSteps, p.stepIndex + 1)
  return `${current} / ${p.totalSteps}`
})
const isPlayingExplanation = computed(() => playback.value?.state === 'playing')
const isPausedExplanation = computed(() => playback.value?.state === 'paused')

function onTogglePlayback() {
  if (isPlayingExplanation.value) pauseWhiteboard()
  else if (isPausedExplanation.value) resumeWhiteboard()
  else replayWhiteboardStep()
}

function onPrevStep() {
  prevWhiteboardStep()
}

function onReplayStep() {
  replayWhiteboardStep()
}

function answerQuiz(index: number) {
  const quiz = props.state?.data?.quiz
  if (!quiz || quizAnswered.value) return
  quizAnswered.value = true
  quizChoice.value = index
  const correct = index === quiz.answerIndex
  recordWhiteboardQuizResult(correct, index)
}
let drawingPointerId: number | null = null
let currentStroke: Array<{ x: number, y: number }> | null = null
let canvasResizeObserver: ResizeObserver | null = null
let lastReadyBoardKey = ''
const minimized = ref(false)
const panelRef = ref<HTMLElement | null>(null)
const bodyRef = ref<HTMLElement | null>(null)
const iframeHeights = reactive<Record<number, number>>({})
const lastAction = ref<WhiteboardAction | null>(null)
const appliedActionIds = new WeakMap<HTMLIFrameElement, number>()
const parentRing = ref({ visible: false, left: 0, top: 0, width: 0, height: 0 })
const parentCursor = ref({ visible: false, x: 0, y: 0 })

const visible = computed(() => !!props.state && props.state.status !== 'idle')
const ringStyle = computed(() => ({
  left: `${parentRing.value.left}px`,
  top: `${parentRing.value.top}px`,
  width: `${parentRing.value.width}px`,
  height: `${parentRing.value.height}px`
}))

watch(() => props.state?.question, () => {
  minimized.value = false
  hideParentOverlay()
  for (const key of Object.keys(iframeHeights)) Reflect.deleteProperty(iframeHeights, key)
})

watch(() => props.state?.status, (status) => {
  if (status !== 'ready') {
    hideParentOverlay()
    postClearToIframes()
  }
})

function hideParentOverlay() {
  parentRing.value = { ...parentRing.value, visible: false }
  parentCursor.value = { ...parentCursor.value, visible: false }
}

function postActionToIframes(action: WhiteboardAction) {
  if (!action.click && !action.focus) return
  const frames = bodyRef.value?.querySelectorAll<HTMLIFrameElement>('iframe')
  frames?.forEach((frame) => {
    if (appliedActionIds.get(frame) === action.id) return
    try {
      frame.contentWindow?.postMessage({ type: 'whiteboard:action', click: action.click || '', focus: action.focus || '' }, '*')
      appliedActionIds.set(frame, action.id)
    } catch {
      // iframe not ready yet; retried on load
    }
  })
}

function postClearToIframes() {
  const frames = bodyRef.value?.querySelectorAll<HTMLIFrameElement>('iframe')
  frames?.forEach((frame) => {
    try {
      frame.contentWindow?.postMessage({ type: 'whiteboard:clear-focus' }, '*')
    } catch {
      // ignore
    }
  })
}

function updateParentGeometry(article: HTMLElement) {
  const panel = panelRef.value
  if (!panel || !article.isConnected) return
  const pr = panel.getBoundingClientRect()
  const ar = article.getBoundingClientRect()
  parentRing.value = {
    visible: true,
    left: ar.left - pr.left - 6,
    top: ar.top - pr.top - 6,
    width: ar.width + 12,
    height: Math.max(30, ar.height + 12)
  }
  const targetX = Math.max(28, Math.min(pr.width - 30, ar.left - pr.left + Math.min(ar.width - 30, 150)))
  const targetY = Math.max(28, Math.min(pr.height - 30, ar.top - pr.top + Math.min(ar.height - 30, 80)))
  if (!parentCursor.value.visible) {
    parentCursor.value = { visible: true, x: Math.max(24, targetX + 80), y: Math.max(24, targetY + 60) }
    requestAnimationFrame(() => {
      parentCursor.value = { ...parentCursor.value, x: targetX, y: targetY }
    })
  } else {
    parentCursor.value = { ...parentCursor.value, x: targetX, y: targetY }
  }
}

function highlightParentBlock(index: number) {
  const article = bodyRef.value?.querySelector<HTMLElement>(`[data-wb-block="${index}"]`)
  const panel = panelRef.value
  if (!article || !panel) return
  article.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  requestAnimationFrame(() => {
    updateParentGeometry(article)
    requestAnimationFrame(() => updateParentGeometry(article))
  })
  window.setTimeout(() => {
    if (parentRing.value.visible) updateParentGeometry(article)
  }, 140)
}

watch(() => props.state?.action, (action) => {
  if (!action) return
  lastAction.value = action
  if (typeof action.block === 'number') {
    postClearToIframes()
    highlightParentBlock(action.block)
    return
  }
  hideParentOverlay()
  postActionToIframes(action)
}, { immediate: true })

function onIframeLoad(event: Event) {
  const frame = event.target as HTMLIFrameElement | null
  if (!frame) return
  if (lastAction.value) {
    if (typeof lastAction.value.block === 'number') {
      frame.contentWindow?.postMessage({ type: 'whiteboard:clear-focus' }, '*')
    } else {
      postActionToIframes(lastAction.value)
    }
  }
  try {
    frame.contentWindow?.postMessage({ type: 'whiteboard:request-height' }, '*')
  } catch {
    // ignore
  }
}

function onWindowMessage(event: MessageEvent) {
  const data = event.data as {
    type?: string
    token?: string
    height?: number
    action?: { kind?: string, label?: string, selector?: string, state?: string }
  } | null
  if (!data || !data.token) return
  const match = /^wbh-(\d+)$/.exec(data.token)
  if (!match) return
  if (data.type === 'whiteboard-height') {
    const height = Number(data.height)
    if (Number.isFinite(height) && height > 80) {
      iframeHeights[Number(match[1])] = Math.min(1400, Math.ceil(height))
    }
    return
  }
  if (data.type === 'whiteboard-user-action' && data.action) {
    const blockIndex = Number(match[1])
    const label = data.action.label || data.action.selector || '互动控件'
    const widgetState = typeof data.action.state === 'string' ? data.action.state.trim().slice(0, 200) : ''
    const isChange = data.action.kind === 'widget-change'
    const verb = isChange ? '调整了' : '点击了'
    recordWhiteboardInteraction({
      type: isChange ? 'widget-change' : 'widget-click',
      ...(Number.isFinite(blockIndex) ? { block: blockIndex } : {}),
      label,
      selector: data.action.selector,
      ...(widgetState ? { state: widgetState } : {}),
      detail: `学生在互动组件第 ${blockIndex + 1} 块中${verb}「${label}」${widgetState ? `（当前状态：${widgetState}）` : ''}`
    })
  }
}

const boardIdentity = computed(() => {
  const data = props.state?.data
  if (!data) return ''
  return data.blocks.map(block => `${block.type}:${block.content.length}:${block.content.slice(0, 50)}`).join('|')
})

function undoStroke() {
  if (!strokes.value.length) return
  const last = strokes.value[strokes.value.length - 1]!
  strokes.value = strokes.value.slice(0, -1)
  redoStrokes.value = [...redoStrokes.value, last]
  redrawCanvas()
}

function redoStroke() {
  if (!redoStrokes.value.length) return
  const last = redoStrokes.value[redoStrokes.value.length - 1]!
  redoStrokes.value = redoStrokes.value.slice(0, -1)
  strokes.value = [...strokes.value, last]
  redrawCanvas()
}

function toggleDrawMode() {
  drawMode.value = !drawMode.value
  if (drawMode.value) selectedBlock.value = null
  nextTick(() => {
    setupCanvasObserver()
    resizeDrawCanvas()
  })
}

function clearDrawing() {
  const hadStrokes = strokes.value.length > 0 || redoStrokes.value.length > 0
  strokes.value = []
  redoStrokes.value = []
  currentStroke = null
  redrawCanvas()
  if (hadStrokes) {
    recordWhiteboardInteraction({
      type: 'draw-clear',
      label: '清除手绘标注',
      detail: '学生清除了白板上的手绘批注'
    })
  }
}

function onBlockClick(index: number, block: WhiteboardBlock) {
  if (drawMode.value) return
  if (isPlayingExplanation.value) pauseWhiteboard()
  selectedBlock.value = index
  const label = block.caption || (block.type === 'markdown' ? block.content.replace(/[#*_`$>-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30) : block.type)
  const excerpt = block.type === 'markdown'
    ? block.content.replace(/[#*_`$>-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
    : (block.caption || '')
  recordWhiteboardInteraction({
    type: 'block-click',
    block: index,
    label,
    detail: `学生点击了白板第 ${index + 1} 块《${label}》${excerpt ? `：${excerpt}` : ''}`
  })
}

function setupCanvasObserver() {
  canvasResizeObserver?.disconnect()
  canvasResizeObserver = null
  const canvas = drawCanvasRef.value
  const parent = canvas?.parentElement
  if (!canvas) return
  if (parent && typeof ResizeObserver !== 'undefined') {
    canvasResizeObserver = new ResizeObserver(() => resizeDrawCanvas())
    canvasResizeObserver.observe(parent)
  }
  resizeDrawCanvas()
}

function resizeDrawCanvas() {
  const canvas = drawCanvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.max(1, Math.round(rect.width * dpr))
  const height = Math.max(1, Math.round(rect.height * dpr))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  redrawCanvas()
}

function redrawCanvas() {
  const canvas = drawCanvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)
  const cssWidth = canvas.getBoundingClientRect().width || 1
  const lineWidth = Math.max(2, 3.5 * (w / cssWidth))
  const paths = currentStroke
    ? [...strokes.value.map(stroke => stroke.points), currentStroke]
    : strokes.value.map(stroke => stroke.points)
  for (const points of paths) {
    if (!points.length) continue
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = '#ea580c'
    ctx.fillStyle = '#ea580c'
    if (points.length === 1) {
      const pt = points[0]!
      ctx.beginPath()
      ctx.arc(pt.x * w, pt.y * h, lineWidth / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    points.forEach((pt, idx) => {
      const x = pt.x * w
      const y = pt.y * h
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()
  }
}

function pointFromPointer(event: PointerEvent) {
  const canvas = drawCanvasRef.value
  if (!canvas) return { x: 0, y: 0 }
  const rect = canvas.getBoundingClientRect()
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width))),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)))
  }
}

function onDrawPointerDown(event: PointerEvent) {
  if (!drawMode.value) return
  const canvas = drawCanvasRef.value
  if (!canvas) return
  if (isPlayingExplanation.value) pauseWhiteboard()
  event.preventDefault()
  try {
    canvas.setPointerCapture(event.pointerId)
  } catch {
    // ignore
  }
  drawingPointerId = event.pointerId
  currentStroke = [pointFromPointer(event)]
  redrawCanvas()
}

function onDrawPointerMove(event: PointerEvent) {
  if (drawingPointerId !== event.pointerId || !currentStroke) return
  event.preventDefault()
  const point = pointFromPointer(event)
  const last = currentStroke[currentStroke.length - 1]
  if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 0.002) {
    currentStroke.push(point)
    redrawCanvas()
  }
}

function onDrawPointerUp(event: PointerEvent) {
  if (drawingPointerId !== event.pointerId) return
  drawingPointerId = null
  if (!currentStroke) return
  const strokePoints = currentStroke
  currentStroke = null
  if (strokePoints.length) {
    strokes.value = [...strokes.value, { points: strokePoints }]
    redoStrokes.value = []
    recordDrawAction(strokePoints)
  }
  redrawCanvas()
}

function recordDrawAction(points: Array<{ x: number, y: number }>) {
  const canvas = drawCanvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const xs = points.map(pt => pt.x)
  const ys = points.map(pt => pt.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const region = {
    x: Math.max(0, Math.min(1, minX)),
    y: Math.max(0, Math.min(1, minY)),
    w: Math.max(0.01, Math.min(1, maxX - minX)),
    h: Math.max(0.01, Math.min(1, maxY - minY))
  }
  const centerNormX = (minX + maxX) / 2
  const centerNormY = (minY + maxY) / 2
  const cx = rect.left + centerNormX * rect.width
  const cy = rect.top + centerNormY * rect.height
  const articles = Array.from(bodyRef.value?.querySelectorAll<HTMLElement>('[data-wb-block]') ?? [])
  let hitIndex = -1
  let position = ''
  let areaRatio = 0
  articles.forEach((article, index) => {
    const r = article.getBoundingClientRect()
    if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
      hitIndex = index
      const rx = (cx - r.left) / Math.max(1, r.width)
      const ry = (cy - r.top) / Math.max(1, r.height)
      const horizontal = rx < 0.33 ? '左侧' : rx > 0.67 ? '右侧' : '中部'
      const vertical = ry < 0.33 ? '上方' : ry > 0.67 ? '下方' : '中间'
      position = `${vertical}偏${horizontal}`
      const strokeArea = region.w * region.h * rect.width * rect.height
      areaRatio = Math.min(1, strokeArea / Math.max(1, r.width * r.height))
    }
  })
  const block = hitIndex >= 0 ? props.state?.data?.blocks[hitIndex] : null
  const boardData = props.state?.data
  const label = block?.caption
    || (block ? (boardData?.blocks.length === 1 ? (boardData.title || `第 ${hitIndex + 1} 块`) : `第 ${hitIndex + 1} 块`) : '白板空白区域')
  const scope = hitIndex >= 0
    ? `白板第 ${hitIndex + 1} 块《${label}》的${position}位置（x ${Math.round(centerNormX * 100)}%、y ${Math.round(centerNormY * 100)}%，约占该块 ${Math.round(areaRatio * 100)}%）`
    : `白板空白处（x ${Math.round(centerNormX * 100)}%、y ${Math.round(centerNormY * 100)}%）`
  const detail = `学生在${scope}用画笔做了标记（共 1 笔${region.w * region.h < 0.02 ? '，疑似圈选/指出' : ''}）`
  recordWhiteboardInteraction({
    type: 'draw',
    ...(hitIndex >= 0 ? { block: hitIndex } : {}),
    label,
    detail,
    region
  })
}

watch(() => props.state?.status, (status) => {
  if (status !== 'ready') return
  const key = boardIdentity.value
  if (lastReadyBoardKey && key !== lastReadyBoardKey) {
    drawMode.value = false
    strokes.value = []
    redoStrokes.value = []
    selectedBlock.value = null
    quizChoice.value = null
    quizAnswered.value = false
    currentStroke = null
    redrawCanvas()
  }
  lastReadyBoardKey = key
  nextTick(() => {
    setupCanvasObserver()
    resizeDrawCanvas()
  })
})

watch(minimized, (value) => {
  if (value) return
  nextTick(() => {
    setupCanvasObserver()
    resizeDrawCanvas()
  })
})

watch(() => playback.value?.state, async (state) => {
  if (state !== 'done' && state !== 'paused') return
  if (state === 'done') {
    await nextTick()
    const el = bodyRef.value
    if (el && props.state?.data?.quiz) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    }
  }
})

watch(() => props.state?.question, () => {
  quizChoice.value = null
  quizAnswered.value = false
})

onMounted(() => {
  window.addEventListener('message', onWindowMessage)
  nextTick(() => {
    setupCanvasObserver()
    resizeDrawCanvas()
  })
})
onBeforeUnmount(() => {
  window.removeEventListener('message', onWindowMessage)
  canvasResizeObserver?.disconnect()
  canvasResizeObserver = null
})

const headerTitle = computed(() => {
  if (props.state?.data?.title) return props.state.data.title
  if (props.state?.status === 'loading') return t('chat.whiteboard.title')
  return props.state?.question || t('chat.whiteboard.title')
})

const headerSubtitle = computed(() => {
  if (props.state?.data?.subtitle) return props.state.data.subtitle
  if (props.state?.status === 'loading') return t('chat.whiteboard.loading')
  if (props.state?.status === 'error') return t('chat.whiteboard.error')
  return t('chat.whiteboard.title')
})

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function htmlDocument(fragment: string): string {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'`
  const baseStyle = 'html,body{margin:0;padding:0;background:#fff;color:#0f172a;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;}*{box-sizing:border-box;}'
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${baseStyle}</style></head><body>${fragment}</body></html>`
}

/**
 * Wrap the original course HTML block with the same KaTeX/base styles used by
 * the reader plus a bridge for parent-driven clicks and auto height reporting.
 */
function courseDocument(html: string, index: number): string {
  const baseCss = [...new Set([...html.matchAll(/<!--GX_BASE:(\d+)-->/g)].map(match => Number(match[1])))]
    .map(baseIndex => GX_BASE_STYLES[baseIndex] ?? '')
    .filter(Boolean)
    .join('\n')
  const bodyHtml = html.replace(/<!--GX_BASE:\d+-->/g, '')
  const token = `wbh-${index}`
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src * data: blob:; font-src * data: blob:; media-src * data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none';`
  const baseStyle = [
    '*{box-sizing:border-box}',
    'img{max-width:100%;height:auto}',
    'body{margin:0;padding:6px;background:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}',
    '.gx{margin:0}'
  ].join('')
  const bridge = [
    '(function(){',
    'var TOKEN=', JSON.stringify(token), ';',
    'var ring=null,cursor=null,focusEl=null,synthetic=0;',
    'function css(el,obj){for(var k in obj){el.style[k]=obj[k]}}',
    'function ensure(){if(ring||!document.body)return;',
    ' ring=document.createElement("div");ring.setAttribute("data-wb","ring");',
    ' css(ring,{position:"fixed",pointerEvents:"none",zIndex:"2147483000",border:"3px solid #f59e0b",borderRadius:"14px",background:"rgba(245,158,11,0.10)",boxShadow:"0 0 0 4px rgba(245,158,11,0.16), 0 0 22px rgba(245,158,11,0.35)",transition:"left .25s ease, top .25s ease, width .25s ease, height .25s ease, opacity .2s ease",opacity:"0"});',
    ' document.body.appendChild(ring);',
    ' cursor=document.createElement("div");cursor.setAttribute("data-wb","cursor");',
    ' css(cursor,{position:"fixed",pointerEvents:"none",zIndex:"2147483001",width:"26px",height:"26px",transition:"left .22s cubic-bezier(.2,.8,.2,1), top .22s cubic-bezier(.2,.8,.2,1), opacity .2s ease, transform .12s ease",opacity:"0",transform:"translate(-3px,-2px)",filter:"drop-shadow(0 2px 4px rgba(0,0,0,.35))"});',
    ' cursor.innerHTML="<svg viewBox=\\"0 0 24 24\\" width=\\"26\\" height=\\"26\\"><path d=\\"M4 2L20 11L12.5 13.2L8.8 20Z\\" fill=\\"#0f172a\\" stroke=\\"#ffffff\\" stroke-width=\\"1.8\\" stroke-linejoin=\\"round\\"/></svg>";',
    ' document.body.appendChild(cursor);}',
    'function placeRing(el){if(!el||!el.isConnected){if(ring)ring.style.opacity="0";return}ensure();var r=el.getBoundingClientRect();',
    ' css(ring,{left:(r.left-6)+"px",top:(r.top-6)+"px",width:Math.max(12,r.width+12)+"px",height:Math.max(12,r.height+12)+"px",opacity:"1"});}',
    'function refreshFocus(){if(focusEl)placeRing(focusEl);else if(ring)ring.style.opacity="0";}',
    'function moveCursor(el,clickTarget){if(!el)return;ensure();var r=el.getBoundingClientRect();var x=r.left+r.width/2-4,y=r.top+r.height/2-3;',
    ' if(cursor.style.opacity!=="1"){cursor.style.left=(x+70)+"px";cursor.style.top=(y+55)+"px";cursor.style.opacity="1";requestAnimationFrame(function(){requestAnimationFrame(function(){cursor.style.left=x+"px";cursor.style.top=y+"px"})});}',
    ' else{cursor.style.left=x+"px";cursor.style.top=y+"px";}',
    ' if(clickTarget){setTimeout(function(){synthetic=1;try{clickTarget.click();}catch(e){} synthetic=0;cursor.style.transform="translate(-3px,-2px) scale(0.82)";setTimeout(function(){cursor.style.transform="translate(-3px,-2px)"},140);schedule();setTimeout(refreshFocus,80);setTimeout(refreshFocus,260);},180);}}',
    'function report(){var b=document.body;if(!b)return;var h=Math.ceil(Math.max(b.scrollHeight,b.getBoundingClientRect().height));if(h>0){try{parent.postMessage({type:"whiteboard-height",token:TOKEN,height:h},"*")}catch(e){}}if(focusEl)placeRing(focusEl);}',
    'function schedule(){if(typeof requestAnimationFrame==="function")requestAnimationFrame(report);else setTimeout(report,16);}',
    'window.addEventListener("message",function(e){var d=e&&e.data;if(!d||typeof d!=="object")return;',
    'if(d.type==="whiteboard:action"){',
    ' var clickTarget=d.click?document.querySelector(d.click):null;',
    ' var focusTarget=d.focus?document.querySelector(d.focus):null;',
    ' focusEl=focusTarget||clickTarget;',
    ' if(focusEl)placeRing(focusEl);else if(ring)ring.style.opacity="0";',
    ' var cursorTarget=clickTarget||focusTarget;',
    ' if(cursorTarget)moveCursor(cursorTarget,clickTarget);',
    ' schedule();',
    '}else if(d.type==="whiteboard:clear-focus"){focusEl=null;if(ring)ring.style.opacity="0";if(cursor)cursor.style.opacity="0";}',
    'else if(d.type==="whiteboard:request-height"){report();}});',
    'function selectorFor(el){if(el.id)return "#"+el.id;var attrs=["data-expr","data-pair","data-scenario","data-digit","data-step","name"];for(var i=0;i<attrs.length;i++){var v=el.getAttribute&&el.getAttribute(attrs[i]);if(v)return el.tagName.toLowerCase()+"["+attrs[i]+"=\\""+v+"\\"]";}return el.tagName.toLowerCase();}',
    'function labelFor(el){var t=el.getAttribute&&(el.getAttribute("aria-label")||el.getAttribute("title"));if(t)return t.trim().slice(0,60);var tx=(el.textContent||"").replace(/\\s+/g," ").trim();if(tx)return tx.slice(0,60);return el.value||el.id||el.tagName.toLowerCase();}',
    'function stateSummary(){var parts=[];var on=document.querySelector("[data-expr].on,button.on,[aria-pressed=\\"true\\"]");if(on)parts.push("active="+labelFor(on));var out=document.querySelector("#wRegionsOut,[data-wb-output],output");if(out){var t=(out.textContent||"").replace(/\\s+/g," ").trim();if(t)parts.push("output="+t.slice(0,120));}return parts.join("; ");}',
    'function postUserAction(kind,el,label){setTimeout(function(){try{parent.postMessage({type:"whiteboard-user-action",token:TOKEN,action:{kind:kind,selector:selectorFor(el),label:label,state:stateSummary()}},"*")}catch(err){}},0);}',
    'document.addEventListener("click",function(e){if(synthetic)return;var el=e.target&&e.target.closest?e.target.closest("button,[data-expr],input,select,label,details summary"):null;if(!el)return;postUserAction("widget-click",el,labelFor(el));},true);',
    'document.addEventListener("change",function(e){if(synthetic)return;var el=e.target;if(!el||!/^(INPUT|SELECT)$/.test(el.tagName||""))return;postUserAction("widget-change",el,labelFor(el)+(el.value?": "+el.value:""));},true);',
    'window.addEventListener("load",report);',
    'window.addEventListener("resize",refreshFocus);window.addEventListener("scroll",refreshFocus,true);',
    'if(typeof ResizeObserver==="function"){try{new ResizeObserver(schedule).observe(document.body)}catch(e){}}',
    'if(typeof MutationObserver==="function"){new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class","style","open","hidden"]})}',
    'setTimeout(report,0);setTimeout(report,120);setTimeout(report,400);',
    '})();'
  ].join('')
  const closeScript = `<${'/script'}>`
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${baseStyle}${KATEX_INLINE_STYLE}${baseCss}</style></head><body>${bodyHtml}<script>${bridge}${closeScript}</body></html>`
}
</script>

<style scoped>
.whiteboard-body :deep(.chat-markdown) {
  color: #1f2937;
  font-size: 0.9rem;
  line-height: 1.65;
}
.whiteboard-body :deep(.chat-markdown h1),
.whiteboard-body :deep(.chat-markdown h2),
.whiteboard-body :deep(.chat-markdown h3),
.whiteboard-body :deep(.chat-markdown h4) {
  color: #0f172a;
}
.whiteboard-body :deep(.chat-markdown code) {
  background: #f1f5f9;
  color: #334155;
}
.whiteboard-body :deep(.chat-markdown pre) {
  background: #0f172a;
  color: #e2e8f0;
}
.whiteboard-body :deep(.chat-markdown pre code) {
  background: transparent;
  color: inherit;
}
.whiteboard-body :deep(.chat-markdown blockquote) {
  border-color: #cbd5e1;
  color: #475569;
}
.whiteboard-body :deep(.chat-markdown a) {
  color: #2563eb;
}
.whiteboard-body :deep(.katex-display) {
  margin: 0.25rem 0;
  overflow-x: auto;
  overflow-y: hidden;
}
.wb-highlight-ring {
  position: absolute;
  border: 3px solid #f59e0b;
  border-radius: 14px;
  background: rgba(245, 158, 11, 0.1);
  box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.16), 0 0 22px rgba(245, 158, 11, 0.35);
  transition: left 0.25s ease, top 0.25s ease, width 0.25s ease, height 0.25s ease, opacity 0.2s ease;
  pointer-events: none;
}
.wb-sim-cursor {
  position: absolute;
  width: 26px;
  height: 26px;
  pointer-events: none;
  transition: left 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), top 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35));
}
.wb-sim-cursor svg {
  display: block;
  width: 26px;
  height: 26px;
}
</style>
