<template>
  <div
    v-show="visible"
    ref="tipRef"
    role="tooltip"
    class="key-term-tooltip pointer-events-none fixed z-[9999] max-w-[min(24rem,calc(100vw-1rem))] rounded-xl border border-default bg-default px-3 py-2 text-sm leading-relaxed text-highlighted shadow-lg"
    :style="{ left: `${left}px`, top: `${top}px` }"
  >
    <template v-if="entry">
      <div v-if="entry.term" class="mb-0.5 text-xs font-semibold text-primary">
        {{ entry.term }}
      </div>
      <div v-if="entry.definitionJson" class="key-term-tooltip-rich">
        <BaseUeditorRender :json="entry.definitionJson" />
      </div>
      <div v-else-if="entry.definitionHtml" class="key-term-tooltip-rich" v-html="entry.definitionHtml" />
      <div v-else class="whitespace-normal break-words">
        {{ entry.definition }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
/**
 * Floating tooltip for glossary terms. Term spans rendered by the Tiptap /
 * Markdown renderers carry `data-keyterm-id`; the matching `KeyTerm` (with its
 * rich definition: Tiptap JSON or Markdown-rendered HTML) lives in the shared
 * registry, so the tooltip can render KaTeX/formatted definitions instead of
 * plain text. A single delegated hover listener positions this layer next to
 * the hovered term so it is never clipped by the scroll container.
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { getKeyTermById, type KeyTerm } from '~/utils/keyTerms'

const visible = ref(false)
const entry = ref<KeyTerm | null>(null)
const left = ref(0)
const top = ref(0)
const tipRef = ref<HTMLElement | null>(null)

let activeEl: HTMLElement | null = null
let activeRect: { left: number, top: number, right: number, bottom: number, width: number, height: number } | null = null

function hide() {
  visible.value = false
  activeEl = null
  activeRect = null
}

function position() {
  if (!visible.value || !tipRef.value) return
  const rect = activeRect ?? activeEl?.getBoundingClientRect()
  if (!rect) return
  const tip = tipRef.value
  const margin = 8
  const tipWidth = Math.min(tip.offsetWidth, window.innerWidth - margin * 2)
  const tipHeight = tip.offsetHeight

  let topValue = rect.bottom + 8
  if (topValue + tipHeight > window.innerHeight - margin) {
    const above = rect.top - 8 - tipHeight
    topValue = above >= margin
      ? above
      : Math.max(margin, window.innerHeight - margin - tipHeight)
  }
  let leftValue = rect.left + rect.width / 2 - tipWidth / 2
  leftValue = Math.min(
    Math.max(margin, leftValue),
    Math.max(margin, window.innerWidth - margin - tipWidth)
  )
  left.value = Math.round(leftValue)
  top.value = Math.round(topValue)
}

function show(el: HTMLElement) {
  const id = el.getAttribute('data-keyterm-id')
  const found = getKeyTermById(id)
  if (!found) return
  activeEl = el
  activeRect = null
  entry.value = found
  visible.value = true
  nextTick(() => position())
}

function onIframeKeyTermShow(event: Event) {
  const detail = (event as CustomEvent).detail as {
    id?: string
    rect?: { left: number, top: number, right: number, bottom: number, width: number, height: number }
  } | undefined
  if (!detail?.id || !detail.rect) return
  const found = getKeyTermById(detail.id)
  if (!found) return
  activeEl = null
  activeRect = detail.rect
  entry.value = found
  visible.value = true
  nextTick(() => position())
}

function onIframeKeyTermHide() {
  hide()
}

function onPointerOver(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  const target = event.target as Element | null
  const el = target?.closest?.('[data-keyterm-id]') as HTMLElement | null
  if (!el || el === activeEl) return
  show(el)
}

function onPointerOut(event: PointerEvent) {
  if (!activeEl) return
  const target = event.target as Node | null
  if (target && !activeEl.contains(target)) return
  const related = event.relatedTarget as Node | null
  if (related && activeEl.contains(related)) return
  hide()
}

function onScroll() {
  if (visible.value) hide()
}

function onResize() {
  if (visible.value) position()
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') hide()
}

onMounted(() => {
  window.addEventListener('keyterm-tooltip:show', onIframeKeyTermShow)
  window.addEventListener('keyterm-tooltip:hide', onIframeKeyTermHide)
  document.addEventListener('pointerover', onPointerOver, true)
  document.addEventListener('pointerout', onPointerOut, true)
  document.addEventListener('scroll', onScroll, true)
  document.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', onResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('keyterm-tooltip:show', onIframeKeyTermShow)
  window.removeEventListener('keyterm-tooltip:hide', onIframeKeyTermHide)
  document.removeEventListener('pointerover', onPointerOver, true)
  document.removeEventListener('pointerout', onPointerOut, true)
  document.removeEventListener('scroll', onScroll, true)
  document.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('resize', onResize)
})
</script>

<style scoped>
.key-term-tooltip-rich :deep(.umo-editor-render),
.key-term-tooltip-rich :deep(.umo-page-node-content) {
  min-height: 0 !important;
}

.key-term-tooltip-rich :deep(p) {
  margin: 0;
}

.key-term-tooltip-rich :deep(ul),
.key-term-tooltip-rich :deep(ol) {
  margin: 0;
  padding-inline-start: 1.25em;
}

.key-term-tooltip-rich :deep(.katex) {
  font-size: 1.05em;
}

.key-term-tooltip-rich :deep(.katex-display) {
  margin: 0.35em 0;
  overflow-x: auto;
  overflow-y: hidden;
}

.key-term-tooltip-rich :deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92em;
}

.key-term-tooltip-rich :deep(th),
.key-term-tooltip-rich :deep(td) {
  padding: 0.25em 0.4em;
  border: 1px solid rgba(148, 163, 184, 0.5);
}

.key-term-tooltip-rich :deep(img) {
  max-width: 100%;
  height: auto;
}

/* KaTeX draws radicals / large operators with inline SVGs — never scale them. */
.key-term-tooltip-rich :deep(svg:not(.katex svg)) {
  max-width: 100%;
  height: auto;
}
</style>
