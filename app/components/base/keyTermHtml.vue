<template>
  <span v-if="tag === 'span'" ref="root" v-bind="$attrs" v-html="html" />
  <div v-else ref="root" v-bind="$attrs" v-html="html" />
</template>

<script setup lang="ts">
import { inject, nextTick, onMounted, ref, unref, watch } from 'vue'
import { KEY_TERMS_CONTEXT } from '~/composables/useKeyTerms'
import { decorateKeyTermElement } from '~/utils/keyTerms'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  html?: string
  tag?: string
}>(), {
  html: '',
  tag: 'div'
})

const root = ref<HTMLElement | null>(null)
const keyTermsRef = inject(KEY_TERMS_CONTEXT, null)

function decorate() {
  const el = root.value
  const ctx = unref(keyTermsRef)
  if (!el || !ctx?.matcher) return
  decorateKeyTermElement(el, ctx.matcher)
}

onMounted(() => { nextTick(decorate) })
watch(() => [props.html, unref(keyTermsRef)], () => nextTick(decorate))
</script>
