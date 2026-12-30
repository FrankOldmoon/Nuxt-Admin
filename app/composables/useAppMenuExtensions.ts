/**
 * Host-owned user menu extension point.
 *
 * Business modules register extra dropdown entries from their Nuxt plugin so
 * the shared user menu never hardcodes module-specific routes or labels.
 * Registration is keyed by `id` to stay idempotent across SSR requests.
 */
export interface AppMenuExtensionItem {
  id: string
  /** i18n key resolved by the menu with the host translator. */
  labelKey: string
  icon?: string
  /** Route path; the menu applies the active locale prefix. */
  to?: string
  onSelect?: () => void
  /** Only show this entry to administrators. */
  adminOnly?: boolean
}

const registry = new Map<string, AppMenuExtensionItem>()

export function registerAppMenuItem(item: AppMenuExtensionItem): void {
  if (!item?.id || !item.labelKey) return
  registry.set(item.id, item)
}

export function getAppMenuItems(options: { isAdmin: boolean }): AppMenuExtensionItem[] {
  return [...registry.values()].filter(item => !item.adminOnly || options.isAdmin)
}
