/**
 * Scroll to a heading element inside the reader. On desktop the article is its
 * own scroll box (the page itself must not move), so scroll that box when it is
 * scrollable; otherwise let the browser scroll the window.
 */
export function scrollToHeading(id: string, behavior: ScrollBehavior = 'smooth'): HTMLElement | null {
  if (typeof document === 'undefined' || !id) return null
  let el = document.getElementById(id)
  if (!el) {
    // Fallback: accept a heading title hash (e.g. `#Key terms`) as well.
    const headings = Array.from(
      document.querySelectorAll('.doc-article h1, .doc-article h2, .doc-article h3, .doc-article h4')
    ) as HTMLElement[]
    el = headings.find(node => (node.textContent || '').replace(/\s+/g, ' ').trim() === id.replace(/\s+/g, ' ').trim()) ?? null
  }
  if (!el) return null
  const box = el.closest('.doc-article') as HTMLElement | null
  if (box && /auto|scroll/.test(getComputedStyle(box).overflowY)) {
    const top = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 16
    box.scrollTo({ top: Math.max(0, top), behavior })
  } else {
    el.scrollIntoView({ behavior, block: 'start' })
  }
  return el
}

/** Put `#id` in the address bar. */
export function setHeadingHash(id: string, mode: 'push' | 'replace' = 'replace') {
  if (typeof window === 'undefined') return
  if (!id) {
    clearHeadingHash(mode)
    return
  }
  const url = `${window.location.pathname}${window.location.search}#${id}`
  if (mode === 'push') window.history.pushState(null, '', url)
  else window.history.replaceState(null, '', url)
}

/** Remove the `#hash` from the address bar. */
export function clearHeadingHash(mode: 'push' | 'replace' = 'replace') {
  if (typeof window === 'undefined' || !window.location.hash) return
  const url = `${window.location.pathname}${window.location.search}`
  if (mode === 'push') window.history.pushState(null, '', url)
  else window.history.replaceState(null, '', url)
}

/** The heading id in the current URL hash (decoded), or an empty string. */
export function readHeadingHash(): string {
  if (typeof window === 'undefined') return ''
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw) return ''
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}
