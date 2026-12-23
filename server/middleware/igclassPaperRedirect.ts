/**
 * Legacy past-paper URLs used to live under `/igclass/paper/:paperId`.
 * They now live at `/paper/:paperId`; keep old bookmarks and seeded doc links
 * working with a permanent redirect while preserving the locale prefix.
 */
const LEGACY_PAPER_PATH = /^\/((?:[a-z]{2}(?:-[A-Z]{2})?\/)?)igclass\/paper(\/.*)?$/

export default defineEventHandler((event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  const url = getRequestURL(event)
  const match = url.pathname.match(LEGACY_PAPER_PATH)
  if (!match) return
  const prefix = match[1] ?? ''
  const rest = match[2] ?? ''
  return sendRedirect(event, `/${prefix}paper${rest}${url.search}`, 301)
})
