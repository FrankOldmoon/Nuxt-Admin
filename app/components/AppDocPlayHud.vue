<template>
  <ClientOnly>
    <Teleport to="body">
      <div
        v-if="active"
        class="doc-play-hud"
        role="status"
        aria-live="polite"
      >
        <div class="doc-play-hud__card">
          <div class="flex min-w-0 flex-1 items-center gap-2.5">
            <span class="doc-play-hud__icon">
              <UIcon
                :name="statusIcon"
                class="size-4"
                :class="{ 'animate-spin': status === 'loading' }"
              />
            </span>
            <div class="min-w-0 flex-1">
              <p class="doc-play-hud__caption">
                {{ caption || t('igclass.toc.playStarting') }}
              </p>
              <p class="doc-play-hud__meta">
                <span
                  v-if="waiting"
                  class="font-semibold text-primary"
                >{{ t('igclass.toc.waitingHint') }}</span>
                <span v-else>{{ t('igclass.toc.playStep', { current: step + 1, total: total || 0 }) }}</span>
              </p>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <UButton
              v-if="waiting"
              icon="i-lucide-play"
              size="sm"
              color="primary"
              variant="solid"
              :label="t('igclass.toc.continue')"
              @click="continueWait"
            />
            <UButton
              icon="i-lucide-chevron-up"
              size="sm"
              color="neutral"
              variant="soft"
              :disabled="step <= 0"
              :title="t('igclass.toc.prevStep')"
              :aria-label="t('igclass.toc.prevStep')"
              @click="prevStep"
            />
            <UButton
              :icon="paused ? 'i-lucide-play' : 'i-lucide-pause'"
              size="sm"
              color="primary"
              variant="solid"
              :title="paused ? t('igclass.toc.resume') : t('igclass.toc.pause')"
              :aria-label="paused ? t('igclass.toc.resume') : t('igclass.toc.pause')"
              @click="togglePause"
            />
            <UButton
              icon="i-lucide-chevron-down"
              size="sm"
              color="neutral"
              variant="soft"
              :disabled="step >= (total || 0) - 1"
              :title="t('igclass.toc.nextStep')"
              :aria-label="t('igclass.toc.nextStep')"
              @click="nextStep"
            />
            <UButton
              icon="i-lucide-minimize"
              size="sm"
              color="error"
              variant="soft"
              :title="t('igclass.toc.exitPlay')"
              :aria-label="t('igclass.toc.exitPlay')"
              @click="exitPlay"
            />
          </div>
        </div>
      </div>
    </Teleport>
  </ClientOnly>
</template>

<script setup lang="ts">
const { t } = useI18n()
const {
  active,
  step,
  total,
  paused,
  waiting,
  caption,
  status,
  togglePause,
  continueWait,
  nextStep,
  prevStep,
  exitPlay
} = useDocPlay()

const statusIcon = computed(() => {
  if (status.value === 'done') return 'i-lucide-circle-check-big'
  if (status.value === 'error') return 'i-lucide-triangle-alert'
  if (status.value === 'waiting') return 'i-lucide-hand'
  if (status.value === 'loading') return 'i-lucide-loader-circle'
  return paused.value ? 'i-lucide-pause' : 'i-lucide-audio-lines'
})
</script>

<style scoped>
.doc-play-hud {
  position: fixed;
  z-index: 90;
  bottom: 18px;
  left: 24px;
  right: 284px;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

@media (max-width: 1023px) {
  .doc-play-hud {
    left: 12px;
    right: 12px;
  }
}

.doc-play-hud__card {
  pointer-events: auto;
  display: flex;
  width: 100%;
  max-width: 780px;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 10px 14px;
  border: 1px solid var(--ui-border);
  border-radius: 16px;
  background: color-mix(in srgb, var(--ui-bg-elevated) 92%, transparent);
  box-shadow: 0 12px 36px -8px rgba(15, 23, 42, 0.25);
  backdrop-filter: blur(12px);
}

.doc-play-hud__icon {
  display: inline-flex;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  color: #fff;
  background: linear-gradient(135deg, #6366f1, #a855f7);
  box-shadow: 0 4px 12px -2px rgba(99, 102, 241, 0.55);
}

.doc-play-hud__caption {
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ui-text-highlighted);
}

.doc-play-hud__meta {
  margin-top: 2px;
  font-size: 11px;
  color: var(--ui-text-dimmed);
}
</style>
