<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex shrink-0 flex-col items-center gap-2 px-4 pt-4 pb-2 text-center">
      <Live2DAvatar
        :level="level"
        :status="status"
      />
      <Live2DCredit short class="max-w-[18rem] text-center text-[10px] leading-3 text-dimmed" />

      <div class="flex min-h-8 w-full max-w-[18rem] items-center justify-center">
        <p
          v-if="subtitle"
          class="line-clamp-3 rounded-lg bg-black/75 px-3 py-1.5 text-xs leading-5 text-white shadow-sm backdrop-blur"
        >
          {{ subtitle }}
        </p>
      </div>

      <div class="flex items-center gap-2">
        <span class="relative flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <span
            v-if="status === 'listening' || status === 'speaking'"
            class="absolute inset-0 animate-ping rounded-full bg-primary/20"
          />
          <UIcon
            :name="statusIcon"
            class="relative size-4"
            :class="{
              'animate-pulse': status === 'speaking',
              'animate-spin': status === 'connecting' || (whiteboard?.status === 'loading' && status !== 'speaking')
            }"
          />
        </span>
        <div class="text-left">
          <p class="text-sm font-semibold text-highlighted">
            {{ t('chat.realtime.title') }}
          </p>
          <p class="text-xs text-muted">
            {{ statusText }}
          </p>
        </div>
      </div>
    </div>

    <div
      ref="scrollHost"
      class="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-1"
    >
      <div
        v-if="error"
        class="w-full rounded-xl border border-error/30 bg-error/5 p-3 text-left text-xs leading-5 text-error"
      >
        {{ error }}
      </div>

      <div
        v-for="item in visibleHistory"
        :key="item.id"
        class="rounded-xl p-3 text-left"
        :class="item.role === 'user' ? 'bg-elevated' : 'bg-primary/5'"
      >
        <p
          class="text-[11px] font-semibold"
          :class="item.role === 'user' ? 'text-dimmed' : 'text-primary'"
        >
          {{ item.role === 'user' ? t('chat.realtime.you') : t('chat.realtime.assistant') }}
        </p>
        <p class="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-highlighted">
          {{ item.text }}
        </p>
      </div>

      <p
        v-if="!visibleHistory.length && !error"
        class="mx-auto max-w-xs text-center text-[11px] leading-5 text-dimmed"
      >
        {{ t('chat.realtime.hint') }}
      </p>
    </div>

    <div class="flex items-center gap-2 border-t border-default p-3">
      <UButton
        v-if="active"
        :icon="muted ? 'i-lucide-mic-off' : 'i-lucide-mic'"
        color="neutral"
        variant="soft"
        size="sm"
        :label="muted ? t('chat.realtime.unmute') : t('chat.realtime.mute')"
        @click="toggleMuted"
      />
      <UButton
        v-if="status === 'error'"
        icon="i-lucide-rotate-ccw"
        color="primary"
        variant="soft"
        size="sm"
        :label="t('chat.realtime.retry')"
        @click="retry"
      />
      <UButton
        icon="i-lucide-phone-off"
        color="error"
        variant="soft"
        size="sm"
        class="ml-auto"
        :label="t('chat.realtime.stop')"
        @click="emit('close')"
      />
    </div>

    <WhiteboardPanel :state="whiteboard" />
  </div>
</template>

<script setup lang="ts">
import Live2DAvatar from '~/components/chat/Live2DAvatar.vue'
import Live2DCredit from '~/components/base/live2dCredit.vue'
import WhiteboardPanel from '~/components/chat/WhiteboardPanel.vue'
import { useRealtimeVoice } from '~/composables/useRealtimeVoice'

const props = defineProps<{
  instructions: string
  pagePath?: string
  locale?: string
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
const { active, status, error, subtitle, history, whiteboard, muted, level, start, toggleMuted } = useRealtimeVoice()

const scrollHost = ref<HTMLElement | null>(null)
const visibleHistory = computed(() => (history.value ?? []).filter(item => item.text.trim()))

const historyDigest = computed(() => visibleHistory.value.map(item => `${item.id}:${item.text}`).join('\n'))
watch(historyDigest, async () => {
  await nextTick()
  const el = scrollHost.value
  if (el) el.scrollTop = el.scrollHeight
})

const statusIcon = computed(() => {
  if (status.value === 'error') return 'i-lucide-triangle-alert'
  if (status.value === 'connecting') return 'i-lucide-loader-circle'
  if (whiteboard.value?.status === 'loading' && status.value !== 'speaking') return 'i-lucide-loader-circle'
  if (status.value === 'speaking') return 'i-lucide-audio-lines'
  if (muted.value) return 'i-lucide-mic-off'
  return 'i-lucide-mic'
})

const statusText = computed(() => {
  if (status.value === 'connecting') return t('chat.realtime.connecting')
  if (status.value === 'error') return t('chat.realtime.error')
  if (whiteboard.value?.status === 'loading' && status.value !== 'speaking') return t('chat.realtime.whiteboardThinking')
  if (muted.value) return t('chat.realtime.muted')
  if (status.value === 'speaking') return t('chat.realtime.speaking')
  if (status.value === 'listening') return t('chat.realtime.listening')
  return t('chat.realtime.connecting')
})

function retry() {
  start({ instructions: props.instructions, pagePath: props.pagePath, locale: props.locale })
}
</script>
