<template>
  <ClientOnly>
    <Teleport to="body">
      <div
        v-if="active"
        ref="dockRef"
        class="doc-play-avatar"
        :class="{ 'voice-open': voiceOpen, dragging: draggingAvatar }"
        :style="dockStyle"
        @click.stop
      >
        <div class="doc-play-avatar__figure">
          <button
            type="button"
            class="doc-play-avatar__btn"
            :class="{ speaking: speaking && !voiceOpen, dragging: draggingAvatar }"
            :aria-label="voiceOpen ? t('video.avatar.exitHint') : t('video.avatar.startHint')"
            @click.stop="onAvatarClick"
            @pointerdown.stop="onPointerDown"
            @pointermove.stop="onPointerMove"
            @pointerup.stop="onPointerUp"
            @pointercancel.stop="onPointerUp"
            @contextmenu.prevent
          >
            <Live2DAvatar
              :level="avatarLevel"
              :status="avatarStatus"
              :compact="true"
            />
          </button>
          <Live2DCredit short class="doc-play-avatar__credit" />
        </div>

        <div v-if="voiceOpen" class="doc-play-avatar__panel">
          <div class="doc-play-avatar__head">
            <span class="doc-play-avatar__dot" :class="voiceDotClass" />
            <div class="min-w-0 flex-1">
              <p class="doc-play-avatar__title">{{ t('video.avatar.title') }}</p>
              <p class="doc-play-avatar__status">{{ voiceStatusText }}</p>
            </div>
            <button
              type="button"
              class="doc-play-avatar__exit"
              :title="t('video.avatar.exitHint')"
              :aria-label="t('video.avatar.exitHint')"
              @click.stop="handleExitVoice"
            >
              <UIcon name="i-lucide-phone-off" class="size-3.5" />
              <span>{{ t('video.avatar.exit') }}</span>
            </button>
          </div>
          <p v-if="voiceSubtitle" class="doc-play-avatar__sub">{{ voiceSubtitle }}</p>
          <p v-else class="doc-play-avatar__hint">{{ voiceHint }}</p>
        </div>
      </div>
    </Teleport>
  </ClientOnly>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Live2DAvatar from '~/components/chat/Live2DAvatar.vue'
import Live2DCredit from '~/components/base/live2dCredit.vue'
import { useRealtimeVoice } from '~/composables/useRealtimeVoice'
import { getChatContext, getChatPersona } from '~/composables/useChatExtensions'

const DEFAULT_VOICE_INSTRUCTIONS = 'You are a helpful course knowledge Q&A tutor. Reply in the user\'s language. Explain concepts, formulas and problem-solving steps clearly, and help the student understand the method.'

const { t } = useI18n()
const { active, speaking, caption: playCaption, pauseNarration, resumeNarration } = useDocPlay()
const { isLoggedIn } = useAuth()
const route = useRoute()
const realtimeVoice = useRealtimeVoice()
const {
  status: voiceStatus,
  error: voiceError,
  subtitle: voiceSubtitle,
  level: voiceLevel,
  muted: voiceMuted,
  start: startRealtimeVoice,
  stop: stopRealtimeVoice
} = realtimeVoice

const dockRef = ref(null)
const voiceOpen = ref(false)
const voiceStarting = ref(false)
const voiceLocalError = ref('')
const avatarLevel = ref(0)
let pausedPlayForAvatar = false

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
  if (active.value) pausedPlayForAvatar = pauseNarration()
  voiceOpen.value = true
  voiceLocalError.value = ''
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
    if (playCaption.value) instructions += `\n\nCurrent teacher narration: ${playCaption.value}`
    startRealtimeVoice({ instructions })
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
  if (pausedPlayForAvatar) {
    pausedPlayForAvatar = false
    resumeNarration()
  }
}

watch(active, (isActive) => {
  if (!isActive && voiceOpen.value) {
    voiceOpen.value = false
    voiceLocalError.value = ''
    pausedPlayForAvatar = false
    stopRealtimeVoice()
  }
})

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
  return speaking.value ? 'speaking' : 'idle'
})

/* -------- Long-press drag position (fixed viewport coordinates) -------- */
const dragPos = ref(null)
const draggingAvatar = ref(false)
const dockStyle = computed(() => dragPos.value
  ? { left: `${dragPos.value.left}px`, top: `${dragPos.value.top}px`, right: 'auto', bottom: 'auto' }
  : {})
let dragTimer = 0
let dragPointerId = null
let dragStartX = 0
let dragStartY = 0
let dragStartLeft = 0
let dragStartTop = 0
let dragMoved = false
let suppressAvatarClick = false
const LONG_PRESS_MS = 320

function clearDragTimer() {
  if (dragTimer) {
    clearTimeout(dragTimer)
    dragTimer = 0
  }
}

function onAvatarClick(e) {
  if (suppressAvatarClick) {
    e.preventDefault()
    e.stopPropagation()
    return
  }
  void handleAvatarClick()
}

function onPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const dock = dockRef.value
  if (!dock) return
  try {
    e.currentTarget.setPointerCapture?.(e.pointerId)
  } catch {}
  const dr = dock.getBoundingClientRect()
  dragPointerId = e.pointerId
  dragStartX = e.clientX
  dragStartY = e.clientY
  dragStartLeft = dr.left
  dragStartTop = dr.top
  dragMoved = false
  draggingAvatar.value = false
  clearDragTimer()
  dragTimer = window.setTimeout(() => {
    dragTimer = 0
    draggingAvatar.value = true
    suppressAvatarClick = true
  }, LONG_PRESS_MS)
}

function onPointerMove(e) {
  if (dragPointerId === null || e.pointerId !== dragPointerId) return
  const dx = e.clientX - dragStartX
  const dy = e.clientY - dragStartY
  if (Math.hypot(dx, dy) > 8) dragMoved = true
  if (!draggingAvatar.value) {
    if (dragMoved) clearDragTimer()
    return
  }
  e.preventDefault()
  const dock = dockRef.value
  if (!dock) return
  const dr = dock.getBoundingClientRect()
  const maxLeft = Math.max(8, window.innerWidth - dr.width - 8)
  const maxTop = Math.max(8, window.innerHeight - dr.height - 8)
  const left = Math.min(maxLeft, Math.max(8, dragStartLeft + dx))
  const top = Math.min(maxTop, Math.max(8, dragStartTop + dy))
  dragPos.value = { left, top }
}

function onPointerUp(e) {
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

function animateAvatar(now) {
  const dt = lastFrameAt ? Math.min(0.05, (now - lastFrameAt) / 1000) : 0.016
  lastFrameAt = now
  if (voiceOpen.value) {
    avatarLevel.value = Number(voiceLevel.value || 0)
  } else if (speaking.value) {
    animPhase += dt
    const base = 0.30 + 0.18 * Math.sin(animPhase * 6.4) + 0.10 * Math.sin(animPhase * 14.7 + 1.1)
    avatarLevel.value = Math.max(0.12, Math.min(0.75, base))
  } else {
    avatarLevel.value = 0
  }
  rafId = requestAnimationFrame(animateAvatar)
}

onMounted(() => {
  rafId = requestAnimationFrame(animateAvatar)
})

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId)
  rafId = 0
  clearDragTimer()
  if (voiceOpen.value) {
    voiceOpen.value = false
    stopRealtimeVoice()
  }
})
</script>

<style scoped>
.doc-play-avatar {
  position: fixed;
  right: 24px;
  bottom: 96px;
  z-index: 95;
  display: flex;
  flex-direction: row-reverse;
  align-items: flex-end;
  gap: 8px;
  max-width: calc(100vw - 24px);
  pointer-events: none;
}

.doc-play-avatar__figure {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  pointer-events: none;
}

.doc-play-avatar__credit {
  max-width: 112px;
  padding: 0 3px;
  text-align: center;
  font-size: 8px;
  line-height: 1.25;
  color: var(--ui-text-dimmed);
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.65);
  pointer-events: none;
}

.doc-play-avatar__btn {
  position: relative;
  flex: 0 0 auto;
  width: 112px;
  height: 136px;
  padding: 0;
  border: none;
  border-radius: 16px;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  filter: drop-shadow(0 10px 22px rgba(15, 23, 42, 0.28));
  transition: transform 0.18s ease, filter 0.18s ease;
}

.doc-play-avatar__btn:hover {
  transform: translateY(-2px) scale(1.03);
  filter: drop-shadow(0 14px 28px rgba(15, 23, 42, 0.35));
}

.doc-play-avatar__btn.dragging {
  cursor: grabbing;
  transform: scale(1.04);
  filter: drop-shadow(0 0 0 2px rgba(52, 211, 153, 0.8)) drop-shadow(0 14px 26px rgba(15, 23, 42, 0.35));
}

.doc-play-avatar__btn.speaking::after {
  content: '';
  position: absolute;
  right: 10px;
  top: 8px;
  width: 11px;
  height: 11px;
  border-radius: 999px;
  background: #34d399;
  border: 2px solid #fff;
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.28);
  animation: doc-play-avatar-ping 1.2s ease-out infinite;
}

@keyframes doc-play-avatar-ping {
  0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.5); }
  100% { box-shadow: 0 0 0 10px rgba(52, 211, 153, 0); }
}

.doc-play-avatar__panel {
  pointer-events: auto;
  width: min(300px, calc(100vw - 170px));
  margin-bottom: 18px;
  padding: 11px 13px;
  border-radius: 16px;
  border: 1px solid var(--ui-border);
  background: color-mix(in srgb, var(--ui-bg-elevated) 94%, transparent);
  box-shadow: 0 14px 36px -8px rgba(15, 23, 42, 0.3);
  backdrop-filter: blur(12px);
}

.doc-play-avatar__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.doc-play-avatar__dot {
  width: 9px;
  height: 9px;
  flex: 0 0 auto;
  border-radius: 999px;
  background: #94a3b8;
}

.doc-play-avatar__dot.listening {
  background: #0ea5e9;
  animation: doc-play-avatar-dot 1.1s ease-in-out infinite;
}

.doc-play-avatar__dot.speaking {
  background: #10b981;
  animation: doc-play-avatar-dot 0.8s ease-in-out infinite;
}

.doc-play-avatar__dot.error {
  background: #ef4444;
}

@keyframes doc-play-avatar-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.8); }
}

.doc-play-avatar__title {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.25;
  color: var(--ui-text-highlighted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.doc-play-avatar__status {
  font-size: 10.5px;
  line-height: 1.3;
  color: var(--ui-text-dimmed);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.doc-play-avatar__exit {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border: none;
  border-radius: 999px;
  background: #dc2626;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;
}

.doc-play-avatar__exit:hover {
  background: #b91c1c;
}

.doc-play-avatar__sub {
  margin-top: 7px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--ui-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.doc-play-avatar__hint {
  margin-top: 7px;
  font-size: 10.5px;
  line-height: 1.45;
  color: var(--ui-text-dimmed);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

@media (max-width: 640px) {
  .doc-play-avatar {
    right: 12px;
    bottom: 88px;
    gap: 5px;
  }
  .doc-play-avatar__btn {
    width: 84px;
    height: 102px;
  }
  .doc-play-avatar__credit {
    max-width: 84px;
    font-size: 7px;
  }
  .doc-play-avatar__panel {
    width: min(200px, calc(100vw - 110px));
    margin-bottom: 12px;
    padding: 8px 9px;
  }
  .doc-play-avatar__title {
    font-size: 10.5px;
  }
  .doc-play-avatar__status {
    font-size: 9.5px;
  }
  .doc-play-avatar__exit {
    padding: 4px 7px;
    font-size: 10px;
  }
  .doc-play-avatar__sub,
  .doc-play-avatar__hint {
    font-size: 9.5px;
  }
}
</style>
