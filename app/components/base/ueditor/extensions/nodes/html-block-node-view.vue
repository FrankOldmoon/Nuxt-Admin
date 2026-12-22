<template>
  <div>
    <!-- Inline edit panel: raw HTML source with live preview below -->
    <div v-if="showConfig" class="border-b border-default bg-elevated/30 p-3">
      <div class="mb-2 text-xs font-medium text-muted">{{ t('igclass.editor.htmlSource') }}</div>
      <BaseMonaco v-model="htmlDraft" language="html" />
    </div>

    <div v-if="htmlDraft.trim()" class="p-2 sm:p-3">
      <div ref="contentBox" class="tiptap-html-block relative overflow-hidden">
        <iframe
          :srcdoc="iframeContent"
          sandbox="allow-scripts"
          class="block w-full"
          :style="{ height: iframeHeight + 'px', border: 0 }"
        />
      </div>
    </div>
    <div v-else class="px-3 py-6 text-center text-xs text-muted">
      {{ t('igclass.editor.htmlEmpty') }}
    </div>
  </div>
</template>

<script setup>
import { inject, onBeforeUnmount, ref, watch } from 'vue'
import { useHtmlRender } from './vue/html/useHtmlRender'

const props = defineProps({
  node: { type: Object, required: true },
  updateAttributes: { type: Function, default: null },
  showConfig: { type: Boolean, default: false },
})

const { t } = useI18n()
const { contentBox, iframeHeight, iframeContent } = useHtmlRender(props)

const meta = inject('docNodeViewMeta', null)
if (meta) {
  meta.title = t('igclass.editor.html')
  meta.icon = 'i-lucide-code'
  meta.hasSettings = true
}

const htmlDraft = ref(String(props.node?.attrs?.html ?? ''))

let saveTimer = null
watch(htmlDraft, (value) => {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (String(props.node?.attrs?.html ?? '') !== value) {
      props.updateAttributes?.({ html: value })
    }
  }, 200)
})

watch(() => props.node?.attrs?.html, (value) => {
  const next = String(value ?? '')
  if (next !== htmlDraft.value) htmlDraft.value = next
})

onBeforeUnmount(() => {
  if (saveTimer) clearTimeout(saveTimer)
})
</script>
