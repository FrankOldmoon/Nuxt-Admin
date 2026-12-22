<template>
  <BaseMindmap
    :markdown="markdown"
    :title="title"
    :height="height"
    :initial-expand-level="expandLevel"
    :max-width="maxWidth"
  />
</template>

<script setup lang="ts">
import BaseMindmap from '~/components/base/mindmap.vue'

const props = defineProps<{ node: Record<string, any> }>()

const markdown = computed(() => String(props.node?.attrs?.content ?? ''))
const title = computed(() => String(props.node?.attrs?.title ?? '思维导图'))
const height = computed(() => {
  const v = props.node?.attrs?.height
  if (v == null || v === '') return 460
  return typeof v === 'number' ? v : String(v)
})
const expandLevel = computed(() => {
  const v = Number(props.node?.attrs?.expandLevel)
  return Number.isFinite(v) && props.node?.attrs?.expandLevel != null ? v : 2
})
const maxWidth = computed(() => {
  const v = Number(props.node?.attrs?.maxWidth)
  return Number.isFinite(v) && v > 0 ? v : 220
})
</script>
