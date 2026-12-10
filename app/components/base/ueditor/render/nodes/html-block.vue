<template>
  <div class="tiptap-html-block" v-html="html" />
</template>

<script setup>
const props = defineProps({ node: { type: Object, required: true } })

const html = computed(() => String(props.node?.attrs?.html ?? ''))
</script>
