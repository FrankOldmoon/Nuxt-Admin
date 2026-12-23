/**
 * Legacy igclass pages used to live under `/igclass/*` (subject, paper,
 * favorites, mistakes, records, embed). They now live at the site root; keep
 * old bookmarks and seeded doc links working with a permanent redirect while
 * preserving the locale prefix.
 */
const LEGACY_IGCLASS_PATH = /^\/((?:[a-z]{2}(?:-[A-Z]{2})?\/)?)igclass\/(paper|subject|favorites|mistakes|records|embed)(\/.*)?$/

export default defineEventHandler((event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  const url = getRequestURL(event)
  const match = url.pathname.match(LEGACY_IGCLASS_PATH)
  if (!match) return
  const prefix = match[1] ?? ''
  const section = match[2] ?? ''
  const rest = match[3] ?? ''
  return sendRedirect(event, `/${prefix}${section}${rest}${url.search}`, 301)
})
