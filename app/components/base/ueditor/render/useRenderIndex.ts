import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { markdownToTiptap } from './markdownToTiptap'
import { normalizeRenderTree } from './normalize'

export interface RenderImageEntry {
  src: string
  alt?: string
  width?: string | null
  height?: string | null
}

export function useRenderIndex(props: any, emit: any) {
  const renderNodeRef = ref<any>(null)
  const defaultLineHeight = computed(() => props.lineHeight)

  const renderContent = computed(() => {
    if (props.json === null || props.json === undefined || props.json === '') {
      return null
    }
    // String: convert to TipTap JSON (supports plain text / markdown)
    if (typeof props.json === 'string') {
      return normalizeRenderTree(markdownToTiptap(props.json))
    }
    // Number / boolean: pure numeric jsonb strings get parsed as numbers by the driver, so convert back to string
    if (typeof props.json === 'number' || typeof props.json === 'boolean') {
      return normalizeRenderTree(markdownToTiptap(String(props.json)))
    }
    // Object: empty objects are not rendered
    if (!Object.keys(props.json).length) {
      return null
    }
    return normalizeRenderTree(props.json)
  })

  // ========== Image fullscreen preview + gallery switching ==========
  const imageModalOpen = ref(false)
  const imageModalIndex = ref(0)
  const imageList = ref<RenderImageEntry[]>([])

  /**
   * Nested renders (e.g. each `igcseBlock` renders with its own UeditorRender)
   * must not bind image clicks: the outermost renderer collects every image in
   * the whole chapter so gallery switching works across blocks.
   */
  function isOutermostRender(el: any): boolean {
    if (!el || typeof el.closest !== 'function') return true
    const root = el.closest('.umo-editor-render') || el
    return !root?.parentElement?.closest?.('.umo-editor-render')
  }

  /** Collect all previewable images inside this renderer and bind click handlers. */
  function bindImageClicks() {
    const comp = renderNodeRef.value
    if (!comp) return
    const el = comp.$el || comp
    if (!el || typeof el.querySelectorAll !== 'function') return
    if (!isOutermostRender(el)) return

    const entries: RenderImageEntry[] = []

    // 1. <img> elements
    const imgs = el.querySelectorAll('img')
    imgs.forEach((img: any) => {
      const src = img.src || img.getAttribute('data-src') || ''
      if (!src) return
      const attrsW = img.getAttribute('width')
      const attrsH = img.getAttribute('height')
      const styleW = img.style?.width
      const styleH = img.style?.height
      const entry: RenderImageEntry = {
        src,
        alt: img.getAttribute('alt') || '',
        width: attrsW || styleW || null,
        height: attrsH || styleH || null,
      }
      entries.push(entry)
      img.style.cursor = 'zoom-in'
      img.onclick = (e: any) => {
        e.stopPropagation()
        imageList.value = entries
        imageModalIndex.value = entries.indexOf(entry)
        imageModalOpen.value = true
      }
    })

    // 2. <canvas> elements (PDF pages / chart canvases) → dataURL on double click
    const canvases = el.querySelectorAll('canvas')
    canvases.forEach((canvas: any) => {
      try {
        const dataUrl = canvas.toDataURL('image/png')
        if (!dataUrl || dataUrl.length <= 100) return
        const entry: RenderImageEntry = { src: dataUrl, alt: 'Canvas preview' }
        entries.push(entry)
        canvas.style.cursor = 'zoom-in'
        canvas.ondblclick = (e: any) => {
          e.stopPropagation()
          imageList.value = entries
          imageModalIndex.value = entries.indexOf(entry)
          imageModalOpen.value = true
        }
        const wrapper = canvas.closest('.pdf-page-wrapper, .pdf-node-preview')
        const textLayer = wrapper?.querySelector?.('.pdf-text-layer')
        if (textLayer) {
          textLayer.ondblclick = (e: any) => {
            e.stopPropagation()
            imageList.value = entries
            imageModalIndex.value = entries.indexOf(entry)
            imageModalOpen.value = true
          }
        }
      } catch (e: any) {
        console.warn('[imageModal] canvas toDataURL failed:', e?.message)
      }
    })
  }

  let mutationObserver: MutationObserver | null = null

  function scheduleBind(delay = 0) {
    if (delay > 0) {
      setTimeout(bindImageClicks, delay)
      return
    }
    nextTick(() => bindImageClicks())
  }

  onMounted(() => {
    scheduleBind()
    scheduleBind(600)

    const comp = renderNodeRef.value
    const el = comp?.$el || comp
    if (
      el
      && typeof el.querySelectorAll === 'function'
      && typeof MutationObserver !== 'undefined'
      && isOutermostRender(el)
    ) {
      mutationObserver = new MutationObserver(() => bindImageClicks())
      mutationObserver.observe(el, { childList: true, subtree: true })
    }
  })

  watch(renderContent, () => {
    scheduleBind()
    scheduleBind(600)
  })

  onBeforeUnmount(() => {
    mutationObserver?.disconnect()
    mutationObserver = null
  })

  return {
    renderNodeRef,
    defaultLineHeight,
    renderContent,
    imageModalOpen,
    imageModalIndex,
    imageList,
  }
}
