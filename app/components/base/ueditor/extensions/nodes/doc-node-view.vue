<template>
  <node-view-wrapper class="doc-node-wrapper">
    <div
      class="doc-node-container my-4 overflow-hidden rounded-xl border bg-default transition-colors"
      :class="selected ? 'border-primary' : 'border-default'"
      contenteditable="false"
    >
      <div class="flex items-center justify-between gap-2 border-b border-default bg-elevated/60 px-3 py-1.5">
        <div class="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted">
          <UIcon v-if="meta.icon" :name="meta.icon" class="size-3.5 shrink-0" />
          <span class="truncate">{{ meta.title || nodeType }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <UButton
            v-if="meta.hasSettings"
            :icon="showConfig ? 'i-lucide-eye' : 'i-lucide-pencil'"
            color="neutral"
            variant="ghost"
            size="2xs"
            :title="showConfig ? t('igclass.editor.preview') : t('igclass.editor.edit')"
            @click="showConfig = !showConfig"
          />
          <UButton
            icon="i-lucide-trash-2"
            color="error"
            variant="ghost"
            size="2xs"
            :title="t('igclass.editor.remove')"
            @click="deleteNode()"
          />
        </div>
      </div>

      <component
        :is="comp"
        v-if="comp"
        :node="node"
        :update-attributes="updateAttributes"
        :show-config="showConfig"
      />
      <div v-else class="px-3 py-4 text-xs text-muted">{{ nodeType }}</div>
    </div>
  </node-view-wrapper>
</template>

<script setup>
import { computed, provide, reactive, ref } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { getDocNodeView } from './docNodeViewRegistry'

const props = defineProps(nodeViewProps)

const { t } = useI18n()

const showConfig = ref(false)
const meta = reactive({ title: '', icon: '', hasSettings: false })
provide('docNodeViewMeta', meta)

const nodeType = computed(() => {
  const type = props.node?.type
  return typeof type === 'string' ? type : (type?.name ?? '')
})
const comp = computed(() => getDocNodeView(nodeType.value))
</script>
