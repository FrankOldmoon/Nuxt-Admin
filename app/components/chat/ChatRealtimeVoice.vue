<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 py-6 text-center">
      <div class="relative">
        <span
          v-if="status === 'listening' || status === 'speaking'"
          class="absolute inset-0 animate-ping rounded-full bg-primary/20"
        />
        <span class="relative flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
          <UIcon
            :name="statusIcon"
            class="size-8"
            :class="{ 'animate-pulse': status === 'speaking' }"
          />
        </span>
      </div>

      <div>
        <p class="text-sm font-semibold text-highlighted">
          {{ t('chat.realtime.title') }}
        </p>
        <p class="mt-1 text-xs text-muted">
          {{ statusText }}
        </p>
      </div>

      <div
        v-if="error"
        class="w-full rounded-xl border border-error/30 bg-error/5 p-3 text-left text-xs leading-5 text-error"
      >
        {{ error }}
      </div>

      <div
        v-if="userText || assistantText"
        class="w-full space-y-2 text-left"
      >
        <div
          v-if="userText"
          class="rounded-xl bg-elevated p-3"
        >
          <p class="text-[11px] font-semibold text-dimmed">
            {{ t('chat.realtime.you') }}
          </p>
          <p class="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-highlighted">
            {{ userText }}
          </p>
        </div>
        <div
          v-if="assistantText"
          class="rounded-xl bg-primary/5 p-3"
        >
          <p class="text-[11px] font-semibold text-primary">
            {{ t('chat.realtime.assistant') }}
          </p>
          <p class="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-highlighted">
            {{ assistantText }}
          </p>
        </div>
      </div>

      <p
        v-if="!userText && !assistantText && !error"
        class="max-w-xs text-[11px] leading-5 text-dimmed"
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
  </div>
</template>

<script setup lang="ts">
import { useRealtimeVoice } from '~/composables/useRealtimeVoice'

const props = defineProps<{
  instructions: string
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
const { active, status, error, userText, assistantText, muted, start, toggleMuted } = useRealtimeVoice()

const statusIcon = computed(() => {
  if (status.value === 'error') return 'i-lucide-triangle-alert'
  if (status.value === 'connecting') return 'i-lucide-loader-circle'
  if (status.value === 'speaking') return 'i-lucide-audio-lines'
  if (muted.value) return 'i-lucide-mic-off'
  return 'i-lucide-mic'
})

const statusText = computed(() => {
  if (status.value === 'connecting') return t('chat.realtime.connecting')
  if (status.value === 'error') return t('chat.realtime.error')
  if (muted.value) return t('chat.realtime.muted')
  if (status.value === 'speaking') return t('chat.realtime.speaking')
  if (status.value === 'listening') return t('chat.realtime.listening')
  return t('chat.realtime.connecting')
})

function retry() {
  start({ instructions: props.instructions })
}
</script>
