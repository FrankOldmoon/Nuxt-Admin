import { computed, shallowRef } from 'vue'

/**
 * Single shared Live2D digital human for video blocks.
 *
 * Every HyperFrames video renders its own dock, but Live2D (pixi + Cubism)
 * keeps process-wide WebGL state, so mounting one renderer per video makes
 * avatars overwrite each other: the newest video's avatar works while earlier
 * ones turn blank, and scrolling back never restores them. Instead we keep one
 * Live2D instance alive and teleport it into the dock of whichever video is
 * currently in view.
 */

export interface VideoAvatarSource {
  /** Video wrapper used to measure visibility. */
  el: HTMLElement
  /** Element that hosts the teleported Live2D canvas. */
  host: () => HTMLElement | null
  level: () => number
  status: () => string
  disabled?: () => boolean
}

interface VideoAvatarItem {
  el: HTMLElement
  host: () => HTMLElement | null
  getLevel: () => number
  getStatus: () => string
  isDisabled?: () => boolean
}

interface ActiveVideoAvatar {
  id: symbol
  host: HTMLElement
  getLevel: () => number
  getStatus: () => string
}

const registry = new Map<symbol, VideoAvatarItem>()
/** Currently active video avatar source id (null when none is active). */
const activeId = shallowRef<symbol | null>(null)
const activeItem = shallowRef<ActiveVideoAvatar | null>(null)

let refreshRaf = 0
let listening = false

function rectOverlapArea(el: HTMLElement, pad: number): number {
  if (!el.isConnected) return 0
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return 0
  let top = r.top - pad
  let bottom = r.bottom + pad
  let left = r.left
  let right = r.right
  const article = el.closest('.doc-article') as HTMLElement | null
  if (article) {
    const ar = article.getBoundingClientRect()
    top = Math.max(top, ar.top)
    bottom = Math.min(bottom, ar.bottom)
    left = Math.max(left, ar.left)
    right = Math.min(right, ar.right)
  }
  top = Math.max(top, 0)
  bottom = Math.min(bottom, window.innerHeight)
  left = Math.max(left, 0)
  right = Math.min(right, window.innerWidth)
  if (bottom <= top || right <= left) return 0
  return (bottom - top) * (right - left)
}

function centerDistance(el: HTMLElement): number {
  const r = el.getBoundingClientRect()
  return Math.abs((r.top + r.bottom) / 2 - window.innerHeight / 2)
}

function applyActive(item: VideoAvatarItem, id: symbol): void {
  const host = item.host()
  if (!host) return
  const current = activeItem.value
  if (current && current.id === id && current.host === host) return
  activeItem.value = {
    id,
    host,
    getLevel: item.getLevel,
    getStatus: item.getStatus
  }
  activeId.value = id
}

function clearActive(): void {
  activeItem.value = null
  activeId.value = null
}

function refreshActive(): void {
  const candidates = [...registry.entries()].filter(([, item]) => (
    item.el.isConnected && !(item.isDisabled?.())
  ))
  if (!candidates.length) {
    clearActive()
    return
  }

  let best: { id: symbol, item: VideoAvatarItem, score: number, dist: number } | null = null
  for (const [id, item] of candidates) {
    const score = rectOverlapArea(item.el, 0)
    if (score <= 0) continue
    const dist = centerDistance(item.el)
    if (!best || score > best.score || (score === best.score && dist < best.dist)) {
      best = { id, item, score, dist }
    }
  }

  // Preload a little before the video reaches the viewport so the avatar is
  // already rendered by the time it scrolls in.
  if (!best) {
    for (const [id, item] of candidates) {
      const score = rectOverlapArea(item.el, 420)
      if (score <= 0) continue
      const dist = centerDistance(item.el)
      if (!best || dist < best.dist) best = { id, item, score, dist }
    }
  }

  if (best) {
    applyActive(best.item, best.id)
    return
  }

  // No video near the viewport: keep the last one mounted while it is still on
  // the page so scrolling back is instant and no WebGL context is rebuilt.
  const current = activeItem.value
  if (!current) return
  const item = registry.get(current.id)
  if (!item || !item.el.isConnected || item.isDisabled?.()) {
    clearActive()
    return
  }
  applyActive(item, current.id)
}

function scheduleRefresh(): void {
  if (typeof window === 'undefined' || refreshRaf) return
  refreshRaf = requestAnimationFrame(() => {
    refreshRaf = 0
    refreshActive()
  })
}

function onWindowScroll(): void {
  scheduleRefresh()
}

function onWindowResize(): void {
  scheduleRefresh()
}

function startListening(): void {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('scroll', onWindowScroll, { capture: true, passive: true })
  window.addEventListener('resize', onWindowResize, { passive: true })
}

function stopListening(): void {
  if (!listening || typeof window === 'undefined') return
  listening = false
  window.removeEventListener('scroll', onWindowScroll, true)
  window.removeEventListener('resize', onWindowResize)
}

/** Register a video dock as a teleport target. */
export function registerVideoAvatar(source: VideoAvatarSource): { id: symbol, stop: () => void } {
  if (typeof window === 'undefined') {
    const id = Symbol('video-avatar')
    return { id, stop: () => {} }
  }
  const id = Symbol('video-avatar')
  registry.set(id, {
    el: source.el,
    host: source.host,
    getLevel: source.level,
    getStatus: source.status,
    isDisabled: source.disabled
  })
  startListening()
  scheduleRefresh()
  const stop = () => {
    registry.delete(id)
    if (activeItem.value?.id === id) clearActive()
    if (!registry.size) stopListening()
    scheduleRefresh()
  }
  return { id, stop }
}

/** Re-evaluate the active video (e.g. after its `disabled` state changed). */
export function refreshVideoAvatar(): void {
  scheduleRefresh()
}

export function useVideoAvatarPortal() {
  const target = computed<HTMLElement | null>(() => activeItem.value?.host ?? null)
  const level = computed(() => (activeItem.value ? Number(activeItem.value.getLevel() || 0) : 0))
  const status = computed(() => activeItem.value?.getStatus() || 'idle')
  return { target, level, status, activeId }
}
