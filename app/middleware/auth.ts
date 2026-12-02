export default defineNuxtRouteMiddleware(async (to) => {
  const { user, fetchUser } = useAuth()

  // Ensure user is loaded once
  if (user.value === null) {
    // Distinguish "checked" from "not checked"
    const nuxtApp = useNuxtApp()
    if (!nuxtApp.payload.data.__authChecked) {
      await fetchUser()
      nuxtApp.payload.data.__authChecked = true
    }
  }

  if (!user.value) {
    const localePath = useLocalePath()
    // Read the destination prefix: authentication can run before the current
    // route's locale has finished switching.
    const locale = to.path.match(/^\/(zh-CN|zh-TW|ja|ko|fr|es|de|ar)(?:\/|$)/)?.[1] ?? 'en'
    return navigateTo(localePath({ path: '/login', query: { redirect: to.fullPath } }, locale as Parameters<typeof localePath>[1]))
  }
})
