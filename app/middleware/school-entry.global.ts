import type { RouteLocationNormalized } from 'vue-router'

export function schoolEntryDestination(to: Pick<RouteLocationNormalized, 'path' | 'query' | 'hash'>, saved?: string | null) {
  const home = to.path.match(/^\/(?:(zh-CN|zh-TW|ja|ko|fr|es|de|ar)\/?)?$/)
  if (home) {
    const supported = ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'fr', 'es', 'de', 'ar']
    const locale = home[1] || (saved && supported.includes(saved) ? saved : 'en')
    return {
      path: locale === 'en' ? '/sms/chat' : `/${locale}/sms/chat`,
      query: to.query,
      hash: to.hash
    }
  }
}

// The school deployment opens SMS when visitors enter the server address.
export default defineNuxtRouteMiddleware((to) => {
  const destination = schoolEntryDestination(to, useCookie<string | null>('i18n_locale').value)
  if (destination && useRouter().getRoutes().some(route => route.path === destination.path)) {
    return navigateTo(destination, { replace: true })
  }
})
