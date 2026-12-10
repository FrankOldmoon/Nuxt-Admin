<template>
  <span class="tiptap-math-inline" v-html="html" />
</template>

<script setup>
import katex from 'katex'

const props = defineProps({ node: { type: Object, required: true } })

const html = computed(() => {
  const latex = String(props.node?.attrs?.latex ?? '')
  if (!latex) return ''
  try {
    return katex.renderToString(latex, { throwOnError: false, displayMode: false })
  } catch {
    return latex
  }
})
</script>
