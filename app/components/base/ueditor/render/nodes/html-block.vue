<template>
  <div ref="contentBox" class="tiptap-html-block relative overflow-hidden">
    <!--
      Render htmlBlock in the same sandboxed iframe as the vue/html node:
      external CSS does not leak in, the block's CSS/JS does not leak out, and
      sandbox="allow-scripts" lets interactive HTML (buttons, scripts) run in
      an isolated origin.

      Frames are mounted lazily when they approach the viewport: a chapter can
      contain 20+ rich blocks and building all of their srcdoc documents up
      front is the main cost of opening/switching a section. Teacher playback
      loads them eagerly so narration can drive any block immediately.
    -->
    <iframe
      v-if="loaded"
      :srcdoc="iframeContent"
      sandbox="allow-scripts"
      class="block w-full"
      :style="{ height: iframeHeight + 'px', border: 0 }"
      @load="onIframeLoad"
    />
    <div
      v-else
      class="w-full animate-pulse rounded-lg bg-elevated/40"
      :style="{ height: iframeHeight + 'px' }"
      aria-hidden="true"
    />
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useHtmlRender } from '../../extensions/nodes/vue/html/useHtmlRender'

const props = defineProps({ node: { type: Object, required: true } })

const { contentBox, iframeHeight, iframeContent, onIframeLoad } = useHtmlRender(props)
const { active: playActive } = useDocPlay()

const loaded = ref(false)
let observer = null

function stopObserver() {
  observer?.disconnect()
  observer = null
}

function loadNow() {
  loaded.value = true
  stopObserver()
}

onMounted(() => {
  if (playActive.value || typeof IntersectionObserver === 'undefined') {
    loadNow()
    return
  }
  nextTick(() => {
    const el = contentBox.value
    if (!el) {
      loadNow()
      return
    }
    observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) loadNow()
    }, { rootMargin: '600px 0px' })
    observer.observe(el)
  })
})

watch(playActive, (active) => {
  if (active) loadNow()
})

onBeforeUnmount(stopObserver)
</script>
