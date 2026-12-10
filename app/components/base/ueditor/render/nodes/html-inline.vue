<template>
  <span class="tiptap-html-inline" v-html="html" />
</template>

<script setup>
const props = defineProps({ node: { type: Object, required: true } })

const html = computed(() => String(props.node?.attrs?.html ?? ''))
</script>
