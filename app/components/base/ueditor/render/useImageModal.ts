import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import type { Ref } from 'vue'

export interface ImageModalImage {
  src: string
  width?: string | null
  height?: string | null
}

export interface ImageModalProps {
  open: boolean
  images: ImageModalImage[]
  initialIndex: number
}

export function useImageModal(props: ImageModalProps, emit: (event: 'update:open', value: boolean) => void) {
  const currentIndex = ref(props.initialIndex)
  const total = computed(() => props.images.length)
  const currentImage = computed(() => props.images[currentIndex.value])

  let previousBodyOverflow = ''

  function lockScroll() {
    if (typeof document === 'undefined') return
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }

  function unlockScroll() {
    if (typeof document === 'undefined') return
    document.body.style.overflow = previousBodyOverflow
  }

  watch(() => props.open, (val: boolean) => {
    if (val) {
      currentIndex.value = props.initialIndex
      lockScroll()
    } else {
      unlockScroll()
    }
  })

  watch(() => props.initialIndex, (val: number) => {
    currentIndex.value = val
  })

  function close() {
    emit('update:open', false)
  }

  function prev() {
    if (total.value <= 0) return
    currentIndex.value = (currentIndex.value - 1 + total.value) % total.value
  }

  function next() {
    if (total.value <= 0) return
    currentIndex.value = (currentIndex.value + 1) % total.value
  }

  function onKeydown(e: KeyboardEvent) {
    if (!props.open) return
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowLeft') prev()
    else if (e.key === 'ArrowRight') next()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    if (props.open) unlockScroll()
  })

  // Touch swipe support for mobile gallery switching
  let touchStartX = 0
  function onTouchStart(e: TouchEvent) {
    touchStartX = e.touches?.[0]?.clientX ?? 0
  }
  function onTouchEnd(e: TouchEvent) {
    if (total.value <= 1) return
    const dx = (e.changedTouches?.[0]?.clientX ?? 0) - touchStartX
    if (Math.abs(dx) < 40) return
    if (dx < 0) next()
    else prev()
  }

  return {
    currentIndex: currentIndex as Ref<number>,
    currentImage,
    close,
    prev,
    next,
    onTouchStart,
    onTouchEnd
  }
}
