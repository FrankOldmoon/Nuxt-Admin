<template>
  <div ref="wrapEl" class="mindmap-card" :class="{ 'is-fullscreen': isFullscreen }">
    <div class="mindmap-head">
      <div class="mindmap-title">
        <span class="mindmap-title-icon">🧭</span>
        <span>{{ title || t('mindmap.title') }}</span>
        <span class="mindmap-hint">{{ t('mindmap.hint') }}</span>
      </div>
      <div class="mindmap-tools">
        <button type="button" :title="t('mindmap.expandAllTitle')" @click="expandAll">{{ t('mindmap.expandAll') }}</button>
        <button type="button" :title="t('mindmap.collapseTitle')" @click="collapseAll">{{ t('mindmap.collapse') }}</button>
        <button type="button" :title="t('mindmap.zoomIn')" @click="zoomBy(0.85)">＋</button>
        <button type="button" :title="t('mindmap.zoomOut')" @click="zoomBy(1.18)">－</button>
        <button type="button" :title="t('mindmap.fit')" @click="fit">{{ t('mindmap.fit') }}</button>
        <button type="button" :title="isFullscreen ? t('mindmap.exitFullscreen') : t('mindmap.fullscreen')" @click="toggleFullscreen">{{ isFullscreen ? t('mindmap.exitFullscreen') : t('mindmap.fullscreen') }}</button>
      </div>
    </div>
    <div class="mindmap-body" :style="bodyStyle">
      <svg
        ref="svgEl"
        class="mindmap-svg"
        :class="{ 'is-dragging': isDragging }"
        :style="svgStyle"
        :viewBox="viewBoxAttr"
        preserveAspectRatio="xMidYMid meet"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @pointerleave="onPointerUp"
        @wheel.prevent="onWheel"
      >
        <defs>
          <linearGradient :id="gradientId" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#4f46e5" />
            <stop offset="100%" stop-color="#7c3aed" />
          </linearGradient>
        </defs>

        <!-- 连接线 -->
        <path
          v-for="link in layout.links"
          :key="link.id"
          :d="link.d"
          fill="none"
          :stroke="link.color"
          stroke-width="2"
          stroke-opacity="0.42"
          stroke-linecap="round"
        />

        <!-- 节点 -->
        <g
          v-for="node in layout.nodes"
          :key="node.id"
          class="mindmap-node"
          :class="{
            'is-root': node.depth === 0,
            'is-branch': node.depth === 1,
            'has-children': node.depth > 0 && node.hasChildren
          }"
          :transform="`translate(${node.x}, ${node.y})`"
          @click="onNodeClick(node)"
        >
          <rect
            :x="-node.width / 2"
            :y="-node.height / 2"
            :width="node.width"
            :height="node.height"
            :rx="node.depth === 0 ? 14 : 10"
            :fill="node.depth === 0 ? `url(#${gradientId})` : '#ffffff'"
            :stroke="node.depth === 0 ? 'none' : node.color"
            :stroke-width="node.depth === 0 ? 0 : node.depth === 1 ? 1.8 : 1.2"
            :stroke-opacity="node.depth === 1 ? 0.9 : 0.5"
          />
          <text
            v-for="(line, i) in node.lines"
            :key="i"
            x="0"
            :y="(i - (node.lines.length - 1) / 2) * node.lineHeight"
            text-anchor="middle"
            dominant-baseline="central"
            :font-size="node.fontSize"
            :font-weight="node.depth === 0 ? 700 : node.depth === 1 ? 600 : 400"
            :fill="node.depth === 0 ? '#ffffff' : node.depth === 1 ? '#1e293b' : '#475569'"
          >{{ line }}</text>

          <!-- 展开 / 折叠按钮 -->
          <g
            v-if="node.depth > 0 && node.hasChildren"
            class="mindmap-toggle"
            @click.stop="toggleNode(node.id)"
          >
            <circle
              :cx="toggleX(node)"
              cy="0"
              r="7"
              fill="#ffffff"
              :stroke="node.color"
              stroke-width="2"
            />
            <line
              :x1="toggleX(node) - 3.5"
              :x2="toggleX(node) + 3.5"
              y1="0"
              y2="0"
              :stroke="node.color"
              stroke-width="2"
              stroke-linecap="round"
            />
            <line
              v-if="isCollapsed(node.id)"
              :x1="toggleX(node)"
              :x2="toggleX(node)"
              y1="-3.5"
              y2="3.5"
              :stroke="node.color"
              stroke-width="2"
              stroke-linecap="round"
            />
          </g>
        </g>
      </svg>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Reusable mindmap component.
 *
 * Input is a Markdown outline (`# root`, `## branch`, `- leaf`); it renders a
 * balanced left/right mind map (root in the centre, branches split on both
 * sides). No third-party dependency: layout is computed locally and emitted as
 * plain SVG, which also means SSR renders the full diagram.
 *
 * Interactions: click a node / its circle to fold, drag to pan, wheel to zoom,
 * toolbar actions for expand-all / collapse / zoom / fit / fullscreen.
 */
import { useId } from 'vue'

const { t } = useI18n()

interface MindmapProps {
  /** Markmap-style Markdown outline. */
  markdown: string
  title?: string
  height?: number | string
  /** Levels visible initially (2 = root + branches). */
  initialExpandLevel?: number
  /** Reserved for API compatibility with markmap-based callers. */
  maxWidth?: number
  color?: string
}

const props = withDefaults(defineProps<MindmapProps>(), {
  title: '',
  height: 480,
  initialExpandLevel: 2,
  maxWidth: 220,
  color: ''
})

type Side = 'left' | 'right' | 'center'

interface RawNode {
  id: string
  text: string
  depth: number
  children: RawNode[]
}

interface TreeItem {
  raw: RawNode
  depth: number
  side: Side
  color: string
  lines: string[]
  fontSize: number
  lineHeight: number
  width: number
  height: number
  children: TreeItem[]
  subtreeHeight: number
  x: number
  y: number
}

interface LayoutNode {
  id: string
  depth: number
  side: Side
  color: string
  lines: string[]
  fontSize: number
  lineHeight: number
  width: number
  height: number
  hasChildren: boolean
  x: number
  y: number
}

interface LayoutLink {
  id: string
  d: string
  color: string
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

const BRANCH_PALETTE = [
  '#4f46e5', '#0ea5e9', '#10b981', '#f59e0b',
  '#ef4444', '#a855f7', '#ec4899', '#64748b'
]
const ROOT_COLOR = '#4f46e5'
const ROOT_GAP_X = 34
const COL_GAP_X = 34
const SIBLING_GAP_Y = 10
const BOUNDS_PAD = 16

const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
const gradientId = `mindmap-root-${uid}`

const svgEl = ref<SVGSVGElement | null>(null)
const wrapEl = ref<HTMLDivElement | null>(null)
const isFullscreen = ref(false)
const isDragging = ref(false)

// ---- Markdown parsing -----------------------------------------------------

function cleanInline(input: string): string {
  return input
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1')
    .replace(/<\/?[^>]+>/g, '')
    .trim()
}

function parseMarkdown(md: string, fallbackTitle: string): RawNode {
  const root: RawNode = { id: '0', text: '', depth: 0, children: [] }
  const headingStack: { level: number; node: RawNode }[] = []
  const listStack: { indent: number; node: RawNode }[] = []
  let seq = 0

  for (const rawLine of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.replace(/\s+$/, '')
    if (!line.trim()) continue

    const heading = /^(#{1,6})\s+(.*)$/.exec(line.trim())
    if (heading) {
      const level = heading[1]!.length
      const text = cleanInline(heading[2]!.trim())
      listStack.length = 0
      while (headingStack.length && headingStack[headingStack.length - 1]!.level >= level) {
        headingStack.pop()
      }
      let node: RawNode
      if (!headingStack.length && !root.text) {
        root.text = text
        node = root
      } else {
        const parent = headingStack[headingStack.length - 1]?.node ?? root
        node = { id: `${++seq}`, text, depth: parent.depth + 1, children: [] }
        parent.children.push(node)
      }
      headingStack.push({ level, node })
      continue
    }

    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(rawLine)
    if (bullet) {
      const indent = bullet[1]!.replace(/\t/g, '  ').length
      const text = cleanInline(bullet[2]!.trim())
      while (listStack.length && listStack[listStack.length - 1]!.indent >= indent) {
        listStack.pop()
      }
      const parent = listStack[listStack.length - 1]?.node
        ?? headingStack[headingStack.length - 1]?.node
        ?? root
      const node: RawNode = { id: `${++seq}`, text, depth: parent.depth + 1, children: [] }
      parent.children.push(node)
      listStack.push({ indent, node })
    }
  }

  if (!root.text) root.text = fallbackTitle
  return root
}

// ---- Text measuring & wrapping -------------------------------------------

function charWidth(ch: string, fontSize: number): number {
  const code = ch.codePointAt(0) ?? 0
  if (code === 0xfe0e || code === 0xfe0f) return 0
  if (code > 0x2e80) return fontSize
  if (ch === ' ') return fontSize * 0.35
  if (ch === '·') return fontSize * 0.6
  return fontSize * 0.56
}

function textWidth(text: string, fontSize: number): number {
  let w = 0
  for (const ch of Array.from(text)) w += charWidth(ch, fontSize)
  return w
}

function wrapText(text: string, maxWidth: number, fontSize: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    let width = 0
    for (const ch of Array.from(paragraph)) {
      const cw = charWidth(ch, fontSize)
      if (width + cw > maxWidth && line) {
        lines.push(line)
        line = ch
        width = cw
      } else {
        line += ch
        width += cw
      }
    }
    if (line) lines.push(line)
  }
  return lines.length ? lines : ['']
}

function measureNode(raw: RawNode, isRoot: boolean) {
  const fontSize = isRoot ? 16 : 13
  const lineHeight = isRoot ? 22 : 18
  const maxTextWidth = isRoot ? 170 : raw.depth === 1 ? 178 : 180
  const lines = wrapText(raw.text, maxTextWidth, fontSize)
  const widest = Math.max(...lines.map(line => textWidth(line, fontSize)), 0)
  const padX = isRoot ? 14 : 11
  const padY = isRoot ? 10 : 7
  const minWidth = isRoot ? 110 : 44
  return {
    lines,
    fontSize,
    lineHeight,
    width: Math.max(minWidth, Math.ceil(widest) + padX * 2),
    height: lines.length * lineHeight + padY * 2
  }
}

// ---- Collapse state -------------------------------------------------------

function collectCollapsed(root: RawNode, level: number): Set<string> {
  const set = new Set<string>()
  const walk = (node: RawNode) => {
    if (node.children.length && node.depth >= level - 1) set.add(node.id)
    node.children.forEach(walk)
  }
  walk(root)
  return set
}

const rawTree = computed(() => parseMarkdown(props.markdown || '', t('mindmap.title')))
const collapsed = ref<Set<string>>(collectCollapsed(rawTree.value, props.initialExpandLevel))

watch([() => props.markdown, () => props.initialExpandLevel], () => {
  collapsed.value = collectCollapsed(rawTree.value, props.initialExpandLevel)
})

function isCollapsed(id: string): boolean {
  return collapsed.value.has(id)
}

function toggleNode(id: string) {
  const next = new Set(collapsed.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsed.value = next
}

function expandAll() {
  collapsed.value = new Set()
}

function collapseAll() {
  collapsed.value = collectCollapsed(rawTree.value, 2)
}

// ---- Layout ---------------------------------------------------------------

function measureTree(
  raw: RawNode,
  depth: number,
  side: Side,
  color: string,
  collapsedSet: Set<string>
): TreeItem {
  const measured = measureNode(raw, depth === 0)
  const children = collapsedSet.has(raw.id)
    ? []
    : raw.children.map(child => measureTree(child, depth + 1, side, color, collapsedSet))
  const childrenTotal = children.length
    ? children.reduce((sum, child) => sum + child.subtreeHeight, 0) + SIBLING_GAP_Y * (children.length - 1)
    : 0
  return {
    raw,
    depth,
    side,
    color,
    ...measured,
    children,
    subtreeHeight: Math.max(measured.height, childrenTotal),
    x: 0,
    y: 0
  }
}

function collectDepthWidths(trees: TreeItem[]): Map<number, number> {
  const map = new Map<number, number>()
  const walk = (node: TreeItem) => {
    map.set(node.depth, Math.max(map.get(node.depth) ?? 0, node.width))
    node.children.forEach(walk)
  }
  trees.forEach(walk)
  return map
}

function buildLayout(root: RawNode, collapsedSet: Set<string>) {
  const rootM = measureNode(root, true)

  const entries = collapsedSet.has(root.id)
    ? []
    : root.children.map((child, index) => ({
        child,
        color: BRANCH_PALETTE[index % BRANCH_PALETTE.length]!
      }))
  const half = Math.ceil(entries.length / 2)
  const rightEntries = entries.slice(0, half)
  const leftEntries = entries.slice(half)

  const rightTrees = rightEntries.map(e => measureTree(e.child, 1, 'right', e.color, collapsedSet))
  const leftTrees = leftEntries.map(e => measureTree(e.child, 1, 'left', e.color, collapsedSet))

  const nodes: LayoutNode[] = []
  const links: LayoutLink[] = []

  const makeLink = (
    parentId: string,
    parentX: number,
    parentWidth: number,
    parentY: number,
    child: TreeItem,
    side: Side
  ): LayoutLink => {
    const px = side === 'right' ? parentX + parentWidth / 2 : parentX - parentWidth / 2
    const cx = side === 'right' ? child.x - child.width / 2 : child.x + child.width / 2
    const py = parentY
    const cy = child.y
    const mx = (px + cx) / 2
    return {
      id: `${parentId}-${child.raw.id}`,
      d: `M ${px} ${py} C ${mx} ${py}, ${mx} ${cy}, ${cx} ${cy}`,
      color: child.color
    }
  }

  const layoutSide = (trees: TreeItem[], side: Side) => {
    if (!trees.length) return
    const depthWidths = collectDepthWidths(trees)
    const maxDepth = Math.max(...depthWidths.keys())
    const centers = new Map<number, number>()
    let cursor = rootM.width / 2 + ROOT_GAP_X
    for (let d = 1; d <= maxDepth; d++) {
      const w = depthWidths.get(d) ?? 0
      if (w > 0) {
        const offset = cursor + w / 2
        centers.set(d, side === 'right' ? offset : -offset)
        cursor += w + COL_GAP_X
      }
    }

    const totalHeight = trees.reduce((sum, t) => sum + t.subtreeHeight, 0)
      + SIBLING_GAP_Y * Math.max(0, trees.length - 1)
    let cursorY = -totalHeight / 2

    const place = (tree: TreeItem, top: number): number => {
      let centerY: number
      if (!tree.children.length) {
        centerY = top + tree.subtreeHeight / 2
      } else {
        const childrenTotal = tree.children.reduce((sum, c) => sum + c.subtreeHeight, 0)
          + SIBLING_GAP_Y * (tree.children.length - 1)
        let childTop = top + (tree.subtreeHeight - childrenTotal) / 2
        const centersY: number[] = []
        for (const child of tree.children) {
          centersY.push(place(child, childTop))
          childTop += child.subtreeHeight + SIBLING_GAP_Y
        }
        centerY = (centersY[0]! + centersY[centersY.length - 1]!) / 2
      }
      tree.y = centerY
      tree.x = centers.get(tree.depth) ?? 0
      nodes.push({
        id: tree.raw.id,
        depth: tree.depth,
        side: tree.side,
        color: tree.color,
        lines: tree.lines,
        fontSize: tree.fontSize,
        lineHeight: tree.lineHeight,
        width: tree.width,
        height: tree.height,
        hasChildren: tree.raw.children.length > 0,
        x: tree.x,
        y: tree.y
      })
      return centerY
    }

    for (const tree of trees) {
      links.push(makeLink(root.id, 0, rootM.width, 0, tree, side))
      place(tree, cursorY)
      cursorY += tree.subtreeHeight + SIBLING_GAP_Y
    }

    const collectLinks = (tree: TreeItem) => {
      for (const child of tree.children) {
        links.push(makeLink(tree.raw.id, tree.x, tree.width, tree.y, child, side))
        collectLinks(child)
      }
    }
    trees.forEach(collectLinks)
  }

  layoutSide(rightTrees, 'right')
  layoutSide(leftTrees, 'left')

  nodes.unshift({
    id: root.id,
    depth: 0,
    side: 'center',
    color: ROOT_COLOR,
    lines: rootM.lines,
    fontSize: rootM.fontSize,
    lineHeight: rootM.lineHeight,
    width: rootM.width,
    height: rootM.height,
    hasChildren: entries.length > 0,
    x: 0,
    y: 0
  })

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const node of nodes) {
    const toggleExtra = node.depth > 0 && node.hasChildren ? 20 : 0
    minX = Math.min(minX, node.x - node.width / 2 - (node.side === 'left' ? toggleExtra : 0))
    maxX = Math.max(maxX, node.x + node.width / 2 + (node.side === 'right' ? toggleExtra : 0))
    minY = Math.min(minY, node.y - node.height / 2)
    maxY = Math.max(maxY, node.y + node.height / 2)
  }
  const box: Box = {
    x: minX - BOUNDS_PAD,
    y: minY - BOUNDS_PAD,
    w: Math.max(1, maxX - minX + BOUNDS_PAD * 2),
    h: Math.max(1, maxY - minY + BOUNDS_PAD * 2)
  }

  return { nodes, links, box }
}

const layout = computed(() => buildLayout(rawTree.value, collapsed.value))

// ---- ViewBox: fit / pan / zoom -------------------------------------------

function copyBox(box: Box): Box {
  return { x: box.x, y: box.y, w: box.w, h: box.h }
}

const vb = ref<Box>(copyBox(layout.value.box))
watch(() => layout.value.box, (box) => {
  vb.value = copyBox(box)
})
const viewBoxAttr = computed(() => `${vb.value.x} ${vb.value.y} ${vb.value.w} ${vb.value.h}`)

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function fit() {
  vb.value = copyBox(layout.value.box)
}

function zoomBy(factor: number) {
  const b = vb.value
  const box = layout.value.box
  const minW = Math.max(120, box.w * 0.12)
  const maxW = Math.max(box.w * 2.5, 1400)
  const newW = clamp(b.w * factor, minW, maxW)
  const ratio = newW / b.w
  const newH = b.h * ratio
  vb.value = {
    x: b.x + (b.w - newW) / 2,
    y: b.y + (b.h - newH) / 2,
    w: newW,
    h: newH
  }
}

function onWheel(e: WheelEvent) {
  const svg = svgEl.value
  if (!svg) return
  const ctm = svg.getScreenCTM()
  if (!ctm) return
  const pt = svg.createSVGPoint()
  pt.x = e.clientX
  pt.y = e.clientY
  const loc = pt.matrixTransform(ctm.inverse())
  const b = vb.value
  const box = layout.value.box
  const factor = e.deltaY > 0 ? 1.12 : 0.89
  const minW = Math.max(120, box.w * 0.12)
  const maxW = Math.max(box.w * 2.5, 1400)
  const newW = clamp(b.w * factor, minW, maxW)
  const ratio = newW / b.w
  vb.value = {
    x: loc.x - (loc.x - b.x) * ratio,
    y: loc.y - (loc.y - b.y) * ratio,
    w: newW,
    h: b.h * ratio
  }
}

// ---- Pan (pointer drag) ---------------------------------------------------

interface DragState {
  startX: number
  startY: number
  vb: Box
  scale: number
  captured: boolean
}

let drag: DragState | null = null
let dragMoved = false
let lastDragAt = 0

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  const target = e.target as Element | null
  if (target?.closest('.mindmap-toggle')) return
  const svg = svgEl.value
  if (!svg) return
  const rect = svg.getBoundingClientRect()
  const b = vb.value
  const scale = Math.min(rect.width / b.w, rect.height / b.h) || 1
  drag = { startX: e.clientX, startY: e.clientY, vb: copyBox(b), scale, captured: false }
  dragMoved = false
  isDragging.value = true
}

function onPointerMove(e: PointerEvent) {
  if (!drag) return
  const dx = e.clientX - drag.startX
  const dy = e.clientY - drag.startY
  if (!dragMoved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
    dragMoved = true
    drag.captured = true
    try { svgEl.value?.setPointerCapture(e.pointerId) } catch { /* not supported */ }
  }
  vb.value = {
    x: drag.vb.x - dx / drag.scale,
    y: drag.vb.y - dy / drag.scale,
    w: drag.vb.w,
    h: drag.vb.h
  }
}

function onPointerUp(e: PointerEvent) {
  if (!drag) return
  if (dragMoved) lastDragAt = Date.now()
  drag = null
  isDragging.value = false
  const svg = svgEl.value
  if (svg) {
    try {
      if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId)
    } catch { /* not supported */ }
  }
}

// ---- Node toggles / fullscreen / lifecycle --------------------------------

function toggleX(node: LayoutNode): number {
  return node.side === 'right' ? node.width / 2 + 12 : -node.width / 2 - 12
}

function onNodeClick(node: LayoutNode) {
  if (Date.now() - lastDragAt < 220) return
  if (node.depth > 0 && node.hasChildren) toggleNode(node.id)
}

const autoHeight = computed(() => props.height === 'auto')
const bodyStyle = computed(() => {
  if (isFullscreen.value || autoHeight.value) return {}
  return { height: typeof props.height === 'number' ? `${props.height}px` : props.height }
})
const svgStyle = computed(() => autoHeight.value
  ? { height: 'auto', aspectRatio: `${vb.value.w} / ${vb.value.h}` }
  : undefined)

function toggleFullscreen() {
  isFullscreen.value = !isFullscreen.value
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isFullscreen.value) toggleFullscreen()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.mindmap-card {
  border: 1px solid #dbe3ef;
  border-radius: 16px;
  background: linear-gradient(180deg, #f8fbff, #ffffff);
  margin: 14px 0;
  overflow: hidden;
  color: #172033;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.mindmap-card.is-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 1000;
  margin: 0;
  border-radius: 0;
  display: flex;
  flex-direction: column;
}

.mindmap-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-bottom: 1px solid #e2e8f0;
  background: linear-gradient(180deg, #eff6ff, #ffffff);
}

.mindmap-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
  color: #1e40af;
  line-height: 1.4;
}

.mindmap-title-icon {
  font-size: 16px;
}

.mindmap-hint {
  margin-left: 4px;
  font-size: 12px;
  font-weight: 400;
  color: #64748b;
}

.mindmap-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mindmap-tools button {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  border-radius: 8px;
  padding: 3px 10px;
  font-size: 12px;
  line-height: 1.6;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.mindmap-tools button:hover {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #1d4ed8;
}

.mindmap-body {
  position: relative;
  background-color: #ffffff;
  background-image: radial-gradient(#e2e8f0 1px, transparent 1px);
  background-size: 18px 18px;
}

.mindmap-card.is-fullscreen .mindmap-body {
  flex: 1;
  min-height: 0;
}

.mindmap-svg {
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.mindmap-svg.is-dragging {
  cursor: grabbing;
}

.mindmap-svg text {
  font-family: "PingFang SC", "Microsoft YaHei", -apple-system, sans-serif;
  user-select: none;
  pointer-events: none;
}

.mindmap-node.has-children,
.mindmap-toggle {
  cursor: pointer;
}

.mindmap-node rect {
  transition: filter 0.15s ease;
}

.mindmap-node:hover rect {
  filter: drop-shadow(0 2px 6px rgba(37, 99, 235, 0.18));
}
</style>
