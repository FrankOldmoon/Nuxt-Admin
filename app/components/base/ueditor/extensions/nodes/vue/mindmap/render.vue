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
const { t } = useI18n()
// LessonDeck provides this while capturing slides for the PPT PDF export.
const pptExportActive = inject<Ref<boolean> | null>('lesson-ppt-export-active', null)

const markdown = computed(() => String(props.node?.attrs?.content ?? ''))

// Authored titles look like "1.1 Number systems · Knowledge map"; keep the
// section prefix but localize the trailing "Knowledge map" label.
function localizeTitle(raw: string): string {
  const match = /^(.*?)\s*·\s*Knowledge map\s*$/i.exec(raw)
  if (!match) return raw
  const prefix = match[1]!.trim()
  return prefix ? `${prefix} · ${t('mindmap.title')}` : t('mindmap.title')
}

const title = computed(() => {
  const raw = String(props.node?.attrs?.title ?? '').trim()
  return raw ? localizeTitle(raw) : t('mindmap.title')
})
const height = computed(() => {
  // In exported slides the map is fully expanded: let the body grow to its
  // natural aspect ratio instead of squeezing every leaf into 460px.
  if (pptExportActive?.value) return 'auto'
  const v = props.node?.attrs?.height
  if (v == null || v === '') return 460
  return typeof v === 'number' ? v : String(v)
})
const expandLevel = computed(() => {
  if (pptExportActive?.value) return 99
  const v = Number(props.node?.attrs?.expandLevel)
  return Number.isFinite(v) && props.node?.attrs?.expandLevel != null ? v : 2
})
const maxWidth = computed(() => {
  const v = Number(props.node?.attrs?.maxWidth)
  return Number.isFinite(v) && v > 0 ? v : 220
})
</script>
