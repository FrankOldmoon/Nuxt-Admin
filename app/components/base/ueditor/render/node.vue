<template>
  <TextRenderer v-if="node.type === 'text'" :text="node.text" :marks="node.marks" />
  <template v-else-if="node.type === 'doc'">
    <template v-for="(child, index) in node.content" :key="index">
      <RenderNode :node="child" />
    </template>
  </template>

  <!-- Registered node type matched: dynamic component rendering -->
  <component v-else-if="currentComponent" :is="currentComponent" v-bind="componentProps" />

  <!-- Unknown node type: fall back to a wrapping div -->
  <div v-else>
    <RenderNode v-for="(child, index) in node.content" :key="index" :node="child" />
  </div>
</template>

<script setup>
import { computed, inject, provide, toRaw, unref } from 'vue'
import { useNodeDispatcher, TextRenderer } from './useNodeDispatcher'
import { originalNode } from './normalize'
import { KEY_TERMS_CONTEXT, KEY_TERMS_SKIP } from '~/composables/useKeyTerms'

defineOptions({ name: 'RenderNode' })

const props = defineProps({
  node: { type: Object, required: true },
})

const { currentComponent } = useNodeDispatcher(props)

// Glossary terms are provided by the doc reader page. The key-terms block
// itself (table/list) is skipped so its definitions stay plain text.
const keyTermsRef = inject(KEY_TERMS_CONTEXT, null)
const inheritedSkipRef = inject(KEY_TERMS_SKIP, null)
const skipKeyTerms = computed(() => {
  if (inheritedSkipRef && unref(inheritedSkipRef)) return true
  const ctx = unref(keyTermsRef)
  if (!ctx) return false
  // Normalised nodes may be clones; match the original node in `skipNodes`.
  const node = originalNode(props.node)
  return ctx.skipNodes.has(node) || ctx.skipNodes.has(toRaw(node))
})
if (keyTermsRef) provide(KEY_TERMS_SKIP, skipKeyTerms)

const componentProps = computed(() => {
  return { node: props.node }
})
</script>
