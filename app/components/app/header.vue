<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'
import type { AuthMode } from '~/components/auth/form.vue'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { isLoggedIn } = useAuth()
const { unreadNotifications } = useWebSocket()
const headerActions = useHeaderActions()
const headerSearches = useHeaderSearch()

// Header navigation links from site.navigation config
const { data: publicConfig } = usePublicConfig()

/** Header brand, from the site.title* configs (same fallback chain as the title). */
const brand = computed(() => {
  const configs = publicConfig.value?.configs ?? {}
  const code = String(locale.value).toLowerCase()
  const localized = code.startsWith('zh-tw')
    ? (configs['site.titleZhTw'] || configs['site.titleZh'])
    : code.startsWith('zh') ? configs['site.titleZh'] : ''
  return localized || configs['site.title'] || 'admin'
})

// The credit balance button is opt-in: `site.credits.enabled` = false hides it.
const creditsEnabled = computed(() => {
  const raw = publicConfig.value?.configs?.['site.credits.enabled']
  return raw === undefined || raw === 'true' || raw === '1'
})

// Header navigation links from site.navigation config
interface HeaderNavItem {
  label: string
  url: string
  icon?: string
  description?: string
  order?: number
  hidden?: boolean
  parentId?: string | null
}

/** Internal menu entries keep the active language; external ones stay absolute. */
function navTo(url: string): string {
  return /^https?:\/\//i.test(url) ? url : localePath(url)
}
const navItems = computed<HeaderNavItem[]>(() => {
  const raw = publicConfig.value?.configs?.['site.navigation']
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed as HeaderNavItem[] : []
  } catch {
    return []
  }
})

// Convert flat stored items into the nested structure UNavigationMenu expects.
// parentId stores the parent item's label; build children lists accordingly.
const menuItems = computed<NavigationMenuItem[]>(() => {
  const visible = navItems.value.filter(i => !i.hidden)
  const byLabel = new Map<string, HeaderNavItem>()
  for (const item of visible) byLabel.set(item.label, item)

  const childrenOf = new Map<string, NavigationMenuItem[]>()
  const roots: NavigationMenuItem[] = []

  const nodeOf = (item: HeaderNavItem): NavigationMenuItem => ({
    label: item.label,
    icon: item.icon,
    to: navTo(item.url),
    description: item.description
  })

  for (const item of visible) {
    const node = nodeOf(item)
    if (item.parentId && byLabel.has(item.parentId)) {
      const arr = childrenOf.get(item.parentId) ?? []
      arr.push(node)
      childrenOf.set(item.parentId, arr)
    } else {
      roots.push(node)
    }
  }

  // Attach children to parents (skip cycles by limiting depth)
  const attach = (node: NavigationMenuItem, depth: number) => {
    if (depth > 10) return
    const children = node.label ? childrenOf.get(node.label) : undefined
    if (children?.length) {
      node.children = children
      // A parent (category) only expands its dropdown — it is not a link.
      if (node.children?.length) delete node.to
    }
  }
  const walk = (nodes: NavigationMenuItem[], depth: number) => {
    for (const n of nodes) {
      attach(n, depth)
      if (n.children) walk(n.children, depth + 1)
    }
  }
  walk(roots, 0)
  return roots
})

const authModalOpen = ref(false)
const authModalMode = ref<AuthMode>('login')
const notificationsModalOpen = ref(false)

function openAuth(mode: AuthMode = 'login') {
  authModalMode.value = mode
  authModalOpen.value = true
}
</script>

<template>
  <UHeader>
    <template #left>
      <NuxtLink
        :to="localePath('/')"
        class="flex items-center gap-2"
      >
        <span class="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
          <UIcon name="i-lucide-graduation-cap" class="size-4" />
        </span>
        <span class="font-bold text-highlighted">{{ brand }}</span>
      </NuxtLink>

      <AppLanguageSelect />
    </template>

    <template #right>
      <component
        :is="search.component"
        v-for="search in headerSearches"
        :key="search.key"
      />
      <UColorModeButton />

      <template v-if="isLoggedIn">
        <component
          :is="action.component"
          v-for="action in headerActions"
          :key="action.key"
        />
        <UButton
          icon="i-lucide-bell"
          color="neutral"
          variant="ghost"
          class="relative"
          :aria-label="t('nav.notifications')"
          @click="notificationsModalOpen = true"
        >
          <template v-if="unreadNotifications > 0">
            <UBadge
              color="error"
              size="sm"
              :label="String(unreadNotifications > 99 ? '99+' : unreadNotifications)"
              class="absolute -right-1 -top-1"
            />
          </template>
        </UButton>

        <!-- Compact: still shows avatar + name, but wraps its own width
             instead of stretching across the header -->
        <BaseCreditsBadge v-if="creditsEnabled" />
        <AppUserMenu
          align="end"
          fit
        />
      </template>

      <template v-else>
        <UButton
          :label="t('auth.login.title')"
          icon="i-lucide-log-in"
          color="primary"
          variant="soft"
          @click="openAuth('login')"
        />
      </template>
    </template>

    <!-- Center area: navigation menu from site.navigation config -->
    <UNavigationMenu
      v-if="menuItems.length"
      :items="menuItems"
      content-orientation="vertical"
      :ui="{
        // Grow with the content instead of the fixed `w-72` that clipped long
        // document titles/descriptions in the doc-module dropdown.
        content: 'w-auto min-w-72 max-w-[32rem]',
        viewport: 'w-auto min-w-72 max-w-[32rem]'
      }"
      class="hidden lg:flex"
    />

    <!-- Mobile menu body: re-exposes the nav links hidden on small screens -->
    <template #body>
      <div class="flex flex-col gap-1 p-3">
        <ULink
          v-for="item in navItems.filter(i => !i.hidden)"
          :key="item.label + item.url"
          :to="navTo(item.url)"
          class="px-3 py-2 rounded-md text-sm font-medium text-muted hover:text-primary hover:bg-muted/50 transition-colors"
        >
          <span
            v-if="item.icon"
            class="inline-flex items-center gap-1.5"
          >
            <UIcon
              :name="item.icon"
              class="size-4 shrink-0"
            />
            {{ item.label }}
          </span>
          <template v-else>{{ item.label }}</template>
        </ULink>
      </div>
    </template>
  </UHeader>

  <AuthModal
    v-model:open="authModalOpen"
    v-model:mode="authModalMode"
  />

  <AppNotificationsModal v-model:open="notificationsModalOpen" />
</template>
