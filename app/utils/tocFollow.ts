/**
 * Table-of-contents helpers shared by the doc reader TOCs.
 *
 * - `findActiveHeadingId` works out which heading the reader is currently at
 *   from the actual scroll position (not just IntersectionObserver callbacks),
 *   so the highlight follows the article in both continuous scroll and
 *   paged/short trailing sections.
 * - `ensureTocItemVisible` keeps the highlighted TOC row inside the TOC's own
 *   scroll column by scrolling only that column, under the TOC's sticky header.
 */

/** Is `el` a scroll box that currently has overflow? */
function isScrollable(el: HTMLElement): boolean {
  const style = getComputedStyle(el)
  return /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1
}

/**
 * Id of the heading the reader is currently looking at.
 *
 * `rootEl` is the article container (`.doc-article`). On wide screens it is its
 * own scroll box; on narrow screens the window scrolls, so both cases are
 * handled. `topOffset` is the reading line below the top of that scroll box.
 */
export function findActiveHeadingId(
  rootEl: HTMLElement,
  headingIds: string[],
  options: { topOffset?: number } = {}
): string {
  if (!headingIds.length) return ''
  const topOffset = options.topOffset ?? 96
  const articleScrolls = isScrollable(rootEl)
  const readingLine = articleScrolls
    ? rootEl.getBoundingClientRect().top + topOffset
    : topOffset

  let activeId = headingIds[0]!
  for (const id of headingIds) {
    const el = rootEl.querySelector<HTMLElement>(`#${id}`) ?? document.getElementById(id)
    if (!el) continue
    if (el.getBoundingClientRect().top <= readingLine) activeId = id
    else break
  }

  // Reached the very bottom: trailing headings may never cross the reading
  // line, so highlight the last heading instead of leaving an earlier one on.
  const atBottom = articleScrolls
    ? rootEl.scrollTop + rootEl.clientHeight >= rootEl.scrollHeight - 4
    : window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
  if (atBottom) activeId = headingIds[headingIds.length - 1]!

  return activeId
}

/**
 * Scroll the TOC's own scroll container just enough to bring `itemEl` into
 * view, keeping the sticky TOC header out of the way. Does nothing when the
 * TOC is not inside a scroll box (e.g. a short list).
 */
export function ensureTocItemVisible(
  navEl: HTMLElement | null | undefined,
  itemEl: HTMLElement | null | undefined,
  options: { stickySelector?: string, padding?: number } = {}
): void {
  if (!navEl || !itemEl) return
  const stickySelector = options.stickySelector ?? '.toc-sticky, .igclass-toc-sticky'
  const padding = options.padding ?? 10

  let scroller: HTMLElement | null = navEl.parentElement
  while (scroller && scroller !== document.body && scroller !== document.documentElement) {
    if (isScrollable(scroller)) break
    scroller = scroller.parentElement
  }
  if (!scroller || scroller === document.body || scroller === document.documentElement) return

  const box = scroller.getBoundingClientRect()
  const sticky = navEl.querySelector<HTMLElement>(stickySelector)
  const visibleTop = Math.max(box.top, sticky ? sticky.getBoundingClientRect().bottom : box.top) + padding
  const visibleBottom = box.bottom - padding

  const rect = itemEl.getBoundingClientRect()
  let delta = 0
  if (rect.top < visibleTop) delta = rect.top - visibleTop
  else if (rect.bottom > visibleBottom) delta = rect.bottom - visibleBottom
  if (!delta) return

  scroller.scrollTo({
    top: Math.max(0, scroller.scrollTop + delta),
    behavior: 'smooth'
  })
}
