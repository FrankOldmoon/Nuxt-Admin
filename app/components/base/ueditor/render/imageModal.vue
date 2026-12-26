<template>
  <Teleport to="body">
    <Transition name="image-modal">
      <div
        v-if="open"
        class="image-modal-overlay"
        role="dialog"
        aria-modal="true"
        :aria-label="`Image preview ${currentIndex + 1} / ${images.length}`"
        @click="close"
        @touchstart.passive="onTouchStart"
        @touchend.passive="onTouchEnd"
      >
        <!-- 图片铺满屏幕，点击切换到下一张 -->
        <img
          v-if="currentImage"
          :src="currentSrc"
          :alt="currentAlt"
          :style="imgWrapperStyle"
          :class="['image-modal-img', 'image-modal-img-png', { 'image-modal-img-svg': isSvg }]"
          @click.stop="next"
        />
        <!-- 前端显示层 logo 水印 -->
        <div class="image-modal-watermark" :class="{ 'has-thumbs': images.length > 1 }" aria-hidden="true" />

        <!-- 顶部工具栏（hover 显示）：左计数 / 右关闭 -->
        <div class="image-modal-toolbar" @click.stop>
          <span class="image-modal-counter">{{ currentIndex + 1 }} / {{ images.length }}</span>
          <UButton icon="i-lucide-x" color="neutral" variant="solid" size="sm" @click="close" />
        </div>

        <!-- 左右导航（hover 显示） -->
        <UButton
          v-if="images.length > 1"
          icon="i-lucide-chevron-left"
          color="neutral"
          variant="solid"
          size="lg"
          class="image-modal-nav image-modal-nav-left"
          @click.stop="prev"
        />
        <UButton
          v-if="images.length > 1"
          icon="i-lucide-chevron-right"
          color="neutral"
          variant="solid"
          size="lg"
          class="image-modal-nav image-modal-nav-right"
          @click.stop="next"
        />

        <!-- 底部缩略图列表（hover 显示） -->
        <div v-if="images.length > 1" class="image-modal-thumbs" @click.stop>
          <div
            v-for="(img, idx) in images"
            :key="`${idx}-${thumbSrc(img)}`"
            class="image-modal-thumb"
            :class="{ active: idx === currentIndex }"
            @click="currentIndex = idx"
          >
            <img :src="thumbSrc(img)" :alt="imageAlt(img) || `Thumbnail ${idx + 1}`" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue'
import { useImageModal } from './useImageModal'

const props = defineProps({
  open: { type: Boolean, default: false },
  images: { type: Array, default: () => [] },
  initialIndex: { type: Number, default: 0 },
})

const emit = defineEmits(['update:open'])

const {
  currentIndex,
  currentImage,
  close,
  prev,
  next,
  onTouchStart,
  onTouchEnd,
} = useImageModal(props, emit)

// Compatible with string src or { src, alt, width, height } objects
const currentSrc = computed(() => {
  const c = currentImage.value
  return typeof c === 'string' ? c : c?.src || ''
})
const currentAlt = computed(() => imageAlt(currentImage.value))
const imageAlt = (img) => (typeof img === 'string' ? '' : img?.alt || '')
const currentWidth = computed(() => (typeof currentImage.value === 'object' ? currentImage.value?.width : null))
const currentHeight = computed(() => (typeof currentImage.value === 'object' ? currentImage.value?.height : null))
const thumbSrc = (img) => (typeof img === 'string' ? img : img?.src || '')

// SVG: render at editor size instead of forcing fullscreen stretch
const isSvg = computed(() => /\.svg($|\?)/i.test(currentSrc.value))
const imgWrapperStyle = computed(() => {
  if (!isSvg.value) return {}
  const style = {}
  if (currentWidth.value) style.width = toCssSize(currentWidth.value)
  if (currentHeight.value) style.height = toCssSize(currentHeight.value)
  return style
})
function toCssSize(v) {
  const s = String(v).trim()
  return /^\d+(\.\d+)?$/.test(s) ? `${s}px` : s
}
</script>

<style scoped>
@import './imageModal.css';

/* PNG may have transparency: put a white backdrop behind the preview */
.image-modal-img-png {
  background: #fff;
}

/* SVG renders at editor size but never exceeds the viewport */
.image-modal-img-svg {
  max-width: 100%;
  max-height: 100%;
}
</style>
