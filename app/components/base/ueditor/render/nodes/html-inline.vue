<template>
  <BaseKeyTermHtml tag="span" class="tiptap-html-inline" :html="html" />
</template>

<script setup>
import BaseKeyTermHtml from '~/components/base/keyTermHtml.vue'

const props = defineProps({ node: { type: Object, required: true } })

const html = computed(() => String(props.node?.attrs?.html ?? ''))
</script>
