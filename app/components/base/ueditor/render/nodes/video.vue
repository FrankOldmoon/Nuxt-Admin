<template>
  <div class="umo-node-view" :style="nodeStyle" data-node-view-wrapper="">
    <!-- HyperFrames JS-rendered video: sandboxed HTML/GSAP composition in a 16:9 player -->
    <div
      v-if="isHyperframes"
      ref="hyperWrapRef"
      class="doc-video-hyperframes relative w-full overflow-hidden rounded-xl border border-default bg-black"
    >
      <div class="doc-video-hyperframes-inner relative w-full" style="aspect-ratio: 16 / 9">
        <iframe
          v-if="hyperframesHtml"
          :srcdoc="hyperframesHtml"
          class="absolute inset-0 h-full w-full"
          style="border: 0"
          sandbox="allow-scripts"
          allow="autoplay; fullscreen"
          allowfullscreen
          loading="lazy"
          :title="title"
        />
        <iframe
          v-else
          :src="hyperframesSrc"
          class="absolute inset-0 h-full w-full"
          style="border: 0"
          sandbox="allow-scripts"
          allow="autoplay; fullscreen"
          allowfullscreen
          loading="lazy"
          :title="title"
        />
      </div>
      <button
        type="button"
        class="doc-video-fs-btn"
        :title="isFullscreen ? '退出全屏' : '全屏'"
        :aria-label="isFullscreen ? '退出全屏' : '全屏'"
        @click.stop="toggleFullscreen"
      >
        <UIcon :name="isFullscreen ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'" class="size-4" />
      </button>
    </div>

    <!-- Native HTML5 video -->
    <div v-else class="umo-node-container w-full">
      <video
        :src="attrs.src"
        :poster="attrs.poster || undefined"
        controls
        playsinline
        preload="metadata"
        :style="videoStyle"
      >
        <track
          v-if="attrs.track"
          kind="subtitles"
          :src="String(attrs.track)"
          :label="String(attrs.trackLabel || '字幕')"
          srclang="zh"
          default
        />
      </video>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { computeAtomNodeStyle } from '../helpers'

const props = defineProps({
  node: { type: Object, required: true },
})

const attrs = computed(() => props.node.attrs || {})

const nodeStyle = computed(() => computeAtomNodeStyle(attrs.value))

/** Inline HyperFrames composition HTML (optional; takes precedence over `src`). */
const hyperframesHtml = computed(() => String(attrs.value.html ?? attrs.value.hyperframesHtml ?? '').trim())
const hyperframesSrc = computed(() => String(attrs.value.src ?? '').trim())
const title = computed(() => String(attrs.value.title ?? attrs.value.name ?? 'HyperFrames video'))

/**
 * A video block renders as:
 * - HyperFrames JS composition when `kind`/`previewType` is `hyperframes`, an
 *   inline `html` composition is supplied, or `src` points to an HTML file;
 * - a native `<video>` element otherwise.
 */
const isHyperframes = computed(() => {
  const kind = String(attrs.value.kind ?? attrs.value.previewType ?? '').toLowerCase()
  if (['hyperframes', 'hyperframe', 'hf'].includes(kind)) return true
  if (hyperframesHtml.value) return true
  return /\.html?(?:[?#].*)?$/i.test(hyperframesSrc.value)
})

const videoStyle = computed(() => ({
  display: 'block',
  maxWidth: '100%',
  width: attrs.value.width ? `${attrs.value.width}px` : '100%',
  minHeight: attrs.value.width ? undefined : '400px',
  height: attrs.value.height ? `${attrs.value.height}px` : 'auto',
  borderRadius: 'var(--umo-radius, 12px)',
  background: '#000',
}))

const hyperWrapRef = ref(null)
const isFullscreen = ref(false)

function toggleFullscreen() {
  const el = hyperWrapRef.value
  if (!el || typeof document === 'undefined') return
  if (document.fullscreenElement === el) {
    document.exitFullscreen?.().catch(() => {})
    return
  }
  if (document.fullscreenElement) {
    document.exitFullscreen?.().then(() => el.requestFullscreen?.()).catch(() => {})
    return
  }
  el.requestFullscreen?.().catch(() => {})
}

function onFullscreenChange() {
  isFullscreen.value = !!hyperWrapRef.value && document.fullscreenElement === hyperWrapRef.value
}

onMounted(() => {
  if (typeof document !== 'undefined') document.addEventListener('fullscreenchange', onFullscreenChange)
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('fullscreenchange', onFullscreenChange)
})
</script>

<style scoped>
.doc-video-fs-btn {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.6);
  color: #fff;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease, background 0.15s ease;
}

.doc-video-hyperframes:hover .doc-video-fs-btn,
.doc-video-fs-btn:focus-visible {
  opacity: 1;
}

.doc-video-fs-btn:hover {
  background: rgba(15, 23, 42, 0.85);
}

.doc-video-hyperframes:fullscreen {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100vw;
  height: 100vh;
  border-radius: 0;
  background: #0b1220;
}

.doc-video-hyperframes:fullscreen .doc-video-hyperframes-inner {
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
}

.doc-video-hyperframes:fullscreen .doc-video-fs-btn {
  opacity: 1;
}
</style>
