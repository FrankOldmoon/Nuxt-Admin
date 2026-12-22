<template>
  <div ref="contentBox" class="tiptap-html-block relative overflow-hidden">
    <!--
      Render htmlBlock in the same sandboxed iframe as the vue/html node:
      external CSS does not leak in, the block's CSS/JS does not leak out, and
      sandbox="allow-scripts" lets interactive HTML (buttons, scripts) run in
      an isolated origin.
    -->
    <iframe
      :srcdoc="iframeContent"
      sandbox="allow-scripts"
      class="block w-full"
      :style="{ height: iframeHeight + 'px', border: 0 }"
      @load="onIframeLoad"
    />
  </div>
</template>

<script setup>
import { useHtmlRender } from '../../extensions/nodes/vue/html/useHtmlRender'

const props = defineProps({ node: { type: Object, required: true } })

const { contentBox, iframeHeight, iframeContent, onIframeLoad } = useHtmlRender(props)
</script>
