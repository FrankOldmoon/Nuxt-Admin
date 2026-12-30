<script setup lang="ts">
/**
 * Shared user info + dropdown menu (avatar button → profile / notifications /
 * wallet / admin tools / logout). Used in the home page header and the
 * dashboard sidebar so both stay in sync. Profile, notifications and the user
 * import open as modals instead of navigating away.
 */
withDefaults(defineProps<{
  /** Dropdown alignment / anchor */
  align?: 'start' | 'end'
  /** Show the user's name next to the avatar (vs icon-only avatar) */
  showLabel?: boolean
  /** Fit content width (compact, wrapped around the button). Default (false)
   *  stretches to fill the parent (used in the dashboard sidebar account card). */
  fit?: boolean
}>(), {
  align: 'start',
  showLabel: true,
  fit: false
})

import { getAppMenuItems } from '~/composables/useAppMenuExtensions'

const { t } = useI18n()
const { user, isLoggedIn, isAdmin, logout } = useAuth()
const { data: publicConfig } = usePublicConfig()
const localePath = useLocalePath()

const profileOpen = ref(false)
const notificationsOpen = ref(false)
const usersImportOpen = ref(false)

const displayName = computed(() => user.value?.name || user.value?.username || '')
const avatarSrc = computed(() =>
  user.value?.avatarPath ? `/api/files/serve/${user.value.avatarPath}` : undefined
)

/** The wallet is off by default; a module turns it on through `wallet.enabled`. */
const walletEnabled = computed(() => {
  const raw = publicConfig.value?.configs?.['wallet.enabled']
  return raw === 'true' || raw === '1'
})

// Extra entries contributed by business modules through the host registry.
const extensionMenuItems = computed(() => getAppMenuItems({ isAdmin: isAdmin.value }).map(item => ({
  label: t(item.labelKey),
  ...(item.icon ? { icon: item.icon } : {}),
  ...(item.to ? { to: localePath(item.to) } : {}),
  ...(item.onSelect ? { onSelect: item.onSelect } : {})
})))

const items = computed(() => [
  [
    { label: t('nav.profile'), icon: 'i-lucide-user-circle', onSelect: () => { profileOpen.value = true } },
    { label: t('nav.notifications'), icon: 'i-lucide-bell', onSelect: () => { notificationsOpen.value = true } },
    ...(walletEnabled.value
      ? [{ label: t('wallet.title'), icon: 'i-lucide-wallet', to: localePath('/wallet') }]
      : []),
    ...(isAdmin.value
      ? [
          { label: t('usersImport.button'), icon: 'i-lucide-user-plus', onSelect: () => { usersImportOpen.value = true } },
          { label: 'Admin Dashboard', to: '/dashboard', icon: 'i-lucide-layout-dashboard' },
          ...extensionMenuItems.value
        ]
      : [])
  ],
  [
    { label: t('auth.logout.title'), icon: 'i-lucide-log-out', onSelect: () => logout() }
  ]
])
</script>

<template>
  <UDropdownMenu
    v-if="isLoggedIn"
    :items="items"
    mode="hover"
    :content="{ align }"
    :class="fit ? 'inline-block' : 'w-full'"
  >
    <UButton
      :avatar="{ src: avatarSrc, alt: displayName, size: 'sm' }"
      color="neutral"
      variant="ghost"
      :label="showLabel ? displayName : undefined"
      :trailing-icon="showLabel ? 'i-lucide-chevron-down' : undefined"
      :title="displayName"
      :class="[fit ? 'inline-flex items-center justify-center px-2.5' : 'w-full justify-center items-center', 'app-user-menu-btn']"
      :aria-label="displayName"
    />
  </UDropdownMenu>

  <AppProfileModal v-if="isLoggedIn" v-model:open="profileOpen" />
  <AppNotificationsModal v-if="isLoggedIn" v-model:open="notificationsOpen" />
  <AppUsersImportModal v-if="isAdmin" v-model:open="usersImportOpen" />
</template>

<style>
@media (max-width: 639px) {
  .app-user-menu-btn [data-slot="label"],
  .app-user-menu-btn [data-slot="trailingIcon"] {
    display: none;
  }

  .app-user-menu-btn {
    padding-left: 0.375rem;
    padding-right: 0.375rem;
  }
}
</style>
