import type { RouteLocationNormalized } from 'vue-router'

const SUPPORTED_LOCALES = ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'fr', 'es', 'de', 'ar']

function homeEntryDestination(
  to: Pick<RouteLocationNormalized, 'path' | 'query' | 'hash'>,
  saved: string | null | undefined,
  homePath: string
) {
  const home = to.path.match(/^\/(?:(zh-CN|zh-TW|ja|ko|fr|es|de|ar)\/?)?$/)
  if (!home) return
  const locale = home[1] || (saved && SUPPORTED_LOCALES.includes(saved) ? saved : 'en')
  return {
    path: locale === 'en' ? homePath : `/${locale}${homePath}`,
    query: to.query,
    hash: to.hash
  }
}

export function schoolEntryDestination(to: Pick<RouteLocationNormalized, 'path' | 'query' | 'hash'>, saved?: string | null) {
  return homeEntryDestination(to, saved, '/sms/chat')
}

export function aicareerEntryDestination(to: Pick<RouteLocationNormalized, 'path' | 'query' | 'hash'>, saved?: string | null) {
  return homeEntryDestination(to, saved, '/aicareer')
}

// The deployment opens its enabled business module (SMS first, then AI Career)
// when visitors enter the server address.
export default defineNuxtRouteMiddleware((to) => {
  const saved = useCookie<string | null>('i18n_locale').value
  const routes = useRouter().getRoutes()
  const candidates = [schoolEntryDestination(to, saved), aicareerEntryDestination(to, saved)]
  for (const destination of candidates) {
    if (destination && routes.some(route => route.path === destination.path)) {
      return navigateTo(destination, { replace: true })
    }
  }
})
