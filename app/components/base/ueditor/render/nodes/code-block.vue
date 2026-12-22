<template>
  <div
    class="cb-wrapper"
    :class="`cb-theme-${theme}`"
  >
    <div class="cb-header">
      <span class="cb-lang">{{ language }}</span>
      <div
        v-if="!hideActions"
        class="flex items-center gap-2"
      >
        <button
          class="cb-run"
          :class="{ active: showRunner }"
          title="运行代码"
          @click="toggleRunner"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          <span>运行</span>
        </button>
        <button
          class="cb-copy"
          :class="{ copied }"
          @click="copyCode"
          v-html="copied ? checkIcon : copyIcon"
        />
      </div>
    </div>
    <div class="cb-main">
      <pre class="cb-lines" aria-hidden="true"><span v-for="n in lineCount" :key="n">{{ n }}</span></pre>
      <pre class="cb-code"><code v-html="highlightedHtml" /></pre>
    </div>
    <div v-if="showRunner" class="cb-runner">
      <div class="cb-runner-head">
        <span class="cb-runner-title">可编辑代码</span>
        <div class="cb-runner-actions">
          <button
            class="cb-runner-btn"
            type="button"
            @click="resetCode"
          >
            重置
          </button>
          <button
            class="cb-runner-btn cb-runner-btn-primary"
            type="button"
            :disabled="running"
            @click="runCode"
          >
            {{ running ? '运行中…' : '重新运行' }}
          </button>
        </div>
      </div>
      <div
        class="cb-editor-box"
        :style="{ height: `${Math.min(Math.max(editorLineCount * 20.8 + 30, 120), 320)}px` }"
      >
        <div class="cb-editor-lines-wrap">
          <pre ref="editorLinesRef" class="cb-editor-lines" aria-hidden="true"><span v-for="n in editorLineCount" :key="n">{{ n }}</span></pre>
        </div>
        <div class="cb-editor-scroll">
          <pre ref="editorHighlightRef" class="cb-code cb-editor-highlight" aria-hidden="true"><code v-html="editorHighlightedHtml" /></pre>
          <textarea
            ref="editorInputRef"
            v-model="editableCode"
            class="cb-editor"
            wrap="off"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            @scroll="syncEditorScroll"
            @keydown.tab.prevent="onEditorTab"
          />
        </div>
      </div>
      <div v-if="outputText || outputError" class="cb-output-wrap">
        <div class="cb-output-title">
          输出结果
        </div>
        <pre v-if="outputText" class="cb-output">{{ outputText }}</pre>
        <pre v-if="outputError" class="cb-output cb-output-error">{{ outputError }}</pre>
      </div>
      <div v-if="turtleSvgHtml" class="cb-turtle-wrap">
        <div class="cb-output-title">
          绘图结果
        </div>
        <div ref="turtleCanvasRef" class="cb-turtle-canvas" v-html="turtleSvgHtml" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, nextTick, watch, onBeforeUnmount } from 'vue'
import { useCodeBlock } from './useCodeBlock'

const props = defineProps({ node: { type: Object, required: true } })

const {
  hideActions, language, theme, lineCount, highlightedHtml, copied, copyIcon, checkIcon, copyCode,
  showRunner, editableCode, outputText, outputError, running, toggleRunner, runCode, resetCode,
  editorHighlightedHtml, editorLineCount, turtleSvgHtml, turtleScene
} = useCodeBlock(props)

const editorInputRef = ref(null)
const editorHighlightRef = ref(null)
const editorLinesRef = ref(null)
const turtleCanvasRef = ref(null)
let turtleRaf = 0
let turtleToken = 0

function cancelTurtleAnimation() {
  if (turtleRaf) cancelAnimationFrame(turtleRaf)
  turtleRaf = 0
  turtleToken++
}

function setMarker(marker, x, y, angleDeg) {
  if (!marker) return
  marker.setAttribute('transform', `translate(${x},${-y}) rotate(${angleDeg})`)
}

function startTurtleAnimation() {
  cancelTurtleAnimation()
  const scene = turtleScene.value
  const svg = turtleCanvasRef.value?.querySelector('svg')
  if (!scene || !svg) return
  const token = turtleToken
  const marker = svg.querySelector('.cb-turtle-marker')
  const elements = new Map()
  svg.querySelectorAll('[data-op]').forEach((el) => {
    elements.set(Number(el.getAttribute('data-op')), el)
  })
  const jobs = scene.jobs
  const total = scene.duration

  function revealAll() {
    elements.forEach((el) => {
      el.style.opacity = '1'
      if (el.tagName.toLowerCase() === 'line') el.setAttribute('stroke-dashoffset', '0')
    })
    setMarker(marker, scene.final.x, scene.final.y, -scene.final.heading)
  }

  if (!jobs.length || total <= 0) {
    revealAll()
    return
  }

  const startTime = performance.now()
  function frame(now) {
    if (token !== turtleToken) return
    const t = Math.min(total, now - startTime)
    let mx = jobs[0]?.x1 ?? 0
    let my = jobs[0]?.y1 ?? 0
    let angle = 0
    for (const job of jobs) {
      const el = elements.get(job.index)
      if (job.type === 'line' || job.type === 'move') {
        const dur = Math.max(1, job.end - job.start)
        const p = Math.min(1, Math.max(0, (t - job.start) / dur))
        if (job.type === 'line' && el) {
          if (p <= 0) {
            el.style.opacity = '0'
          } else {
            el.style.opacity = '1'
            el.setAttribute('stroke-dashoffset', String(job.len * (1 - p)))
          }
        }
        if (t >= job.start) {
          mx = job.x1 + (job.x2 - job.x1) * p
          my = job.y1 + (job.y2 - job.y1) * p
          if (job.len > 0 && p > 0.001) {
            angle = Math.atan2(-(job.y2 - job.y1), job.x2 - job.x1) * 180 / Math.PI
          }
        }
      } else if (el) {
        el.style.opacity = t >= job.start ? '1' : '0'
      }
    }
    if (t >= total) {
      revealAll()
      turtleRaf = 0
      return
    }
    setMarker(marker, mx, my, angle)
    turtleRaf = requestAnimationFrame(frame)
  }
  turtleRaf = requestAnimationFrame(frame)
}

watch(turtleScene, () => {
  cancelTurtleAnimation()
  if (!turtleScene.value) return
  nextTick(() => startTurtleAnimation())
}, { flush: 'post' })

watch(showRunner, (open) => {
  if (!open) cancelTurtleAnimation()
})

onBeforeUnmount(cancelTurtleAnimation)

function syncEditorScroll() {
  const ta = editorInputRef.value
  if (!ta) return
  if (editorHighlightRef.value) {
    editorHighlightRef.value.scrollTop = ta.scrollTop
    editorHighlightRef.value.scrollLeft = ta.scrollLeft
  }
  if (editorLinesRef.value) {
    editorLinesRef.value.style.transform = `translateY(-${ta.scrollTop}px)`
  }
}

function onEditorTab() {
  const ta = editorInputRef.value
  if (!ta) return
  const start = ta.selectionStart
  const end = ta.selectionEnd
  const value = editableCode.value
  editableCode.value = value.slice(0, start) + '    ' + value.slice(end)
  nextTick(() => {
    ta.selectionStart = ta.selectionEnd = start + 4
  })
}
</script>

<style lang="less" src="./code-block.less"></style>
