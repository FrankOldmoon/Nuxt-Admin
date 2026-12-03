<script setup lang="ts">
import type { Component } from 'vue'
import type { AgentComponentEntry } from '~/composables/useAgentComponents'

const { t } = useI18n()
const localePath = useLocalePath()

/**
 * Renders a model-requested ` ```component ` block.
 *
 * The server already validated the id/version/props, and the catalog says
 * whether the viewer may use it. This component only maps the id to a
 * build-time component (never a runtime import by name). Unknown ids, version
 * drift or render errors fail closed with a link to the Apps fallback page.
 */
const props = defineProps<{
  ui: { component: string, version?: string, props: Record<string, unknown> }
  components?: Record<string, Component>
  catalog?: Record<string, AgentComponentEntry>
  catalogLoaded?: boolean
}>()

const renderError = ref('')
const retryKey = ref(0)

const entry = computed(() => props.catalog?.[props.ui.component])

const unavailable = computed(() => {
  if (props.catalogLoaded === true && !entry.value) return t('chat.component.unavailable')
  if (entry.value?.version && props.ui.version && entry.value.version !== props.ui.version) {
    return t('chat.component.versionMismatch', { componentVersion: entry.value.version, messageVersion: props.ui.version })
  }
  return ''
})

const resolved = computed<Component | null>(() => {
  if (unavailable.value) return null
  const mapped = props.components?.[props.ui.component]
  if (mapped) return mapped
  return null
})

onErrorCaptured((error) => {
  renderError.value = error instanceof Error ? error.message : t('chat.component.failed')
  return false
})

function retry(): void {
  renderError.value = ''
  retryKey.value += 1
}
</script>

<template>
  <p
    v-if="renderError"
    class="mt-2 rounded-lg border border-default bg-elevated px-3 py-2 text-xs text-muted"
  >
    {{ t('chat.component.renderError', { component: ui.component, error: renderError }) }}
    <button
      type="button"
      class="ml-1 text-primary hover:underline"
      @click="retry"
    >
      {{ t('chat.component.retry') }}
    </button>
    <NuxtLink
      v-if="entry?.appsPath"
      :to="localePath(entry.appsPath)"
      class="ml-2 text-primary hover:underline"
    >
      {{ t('chat.component.openApps') }}
    </NuxtLink>
  </p>

  <component
    :is="resolved"
    v-else-if="resolved"
    :key="retryKey"
    v-bind="ui.props"
  />

  <p
    v-else
    class="mt-2 rounded-lg border border-default bg-elevated px-3 py-2 text-xs text-muted"
  >
    {{ t('chat.component.unavailableMessage', { component: ui.component, reason: unavailable || t('chat.component.unavailable') }) }}
    <NuxtLink
      v-if="entry?.appsPath"
      :to="localePath(entry.appsPath)"
      class="ml-1 text-primary hover:underline"
    >
      {{ t('chat.component.openApps') }}
    </NuxtLink>
  </p>
</template>
