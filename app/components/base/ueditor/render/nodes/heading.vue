<template>
  <component
    :is="tag"
    :id="attrs.id"
    :style="styleStr"
    :data-word-wrap="dataWordWrap"
    class="doc-heading-anchor scroll-mt-20"
    @click="onHeadingClick"
  >
    <RenderNode v-for="(child, i) in content" :key="i" :node="child" />
  </component>
</template>

<script setup>
import RenderNode from '../node.vue'
import { computeNodeStyle } from '../helpers.js'
import { scrollToHeading, setHeadingHash } from '~/utils/headingAnchor'

const props = defineProps({
  node: { type: Object, required: true },
})

const attrs = computed(() => props.node.attrs || {})
const content = computed(() => props.node.content || [])
const tag = computed(() => `h${attrs.value.level || 1}`)

const styleObj = computed(() => computeNodeStyle(props.node))
const styleStr = computed(() => styleObj.value.style || undefined)
const dataWordWrap = computed(() => styleObj.value['data-word-wrap'])

function onHeadingClick(event) {
  const el = event.currentTarget
  const id = el?.id
  if (!id) return
  const target = event.target
  if (target && typeof target.closest === 'function' && target.closest('a, button')) return
  setHeadingHash(id, 'push')
  scrollToHeading(id, 'smooth')
}
</script>

<style>
.doc-heading-anchor {
  cursor: pointer;
}
.doc-heading-anchor::after {
  content: '#';
  margin-left: 0.4em;
  font-size: 0.7em;
  font-weight: 400;
  color: var(--ui-text-dimmed, #94a3b8);
  opacity: 0;
  transition: opacity 0.15s;
  vertical-align: middle;
}
.doc-heading-anchor:hover::after,
.doc-heading-anchor:focus-visible::after {
  opacity: 0.65;
}
</style>
