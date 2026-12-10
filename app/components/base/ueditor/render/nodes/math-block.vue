<template>
  <div class="tiptap-math-block" v-html="html" />
</template>

<script setup>
import katex from 'katex'

const props = defineProps({ node: { type: Object, required: true } })

const html = computed(() => {
  const latex = String(props.node?.attrs?.latex ?? '')
  if (!latex) return ''
  try {
    return katex.renderToString(latex, { throwOnError: false, displayMode: true })
  } catch {
    return latex
  }
})
</script>

<style>
.tiptap-math-block {
  overflow-x: auto;
  padding: 0.25em 0;
}
</style>
