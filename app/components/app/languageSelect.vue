<script setup lang="ts">
/**
 * Shared language switcher — a globe button (optionally with the current
 * language name) that opens the locale dropdown. Used by the home page header
 * and the dashboard sidebar.
 */
const props = withDefaults(defineProps<{
  /** Show the current locale name next to the globe icon */
  showLabel?: boolean
  /** Restrict the selector to languages supported by the current module. */
  codes?: string[]
}>(), { showLabel: false })

const { t, locale, locales, setLocale } = useI18n()
const savedLocale = useCookie<string | null>('i18n_locale', { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 })
const switching = ref(false)
const available = computed(() =>
  (locales.value as Array<{ code: string, name: string }>).filter(l => !props.codes || props.codes.includes(l.code))
)

const current = computed(() =>
  available.value.find(l => l.code === locale.value)?.name || available.value.find(l => l.code === 'en')?.name || ''
)

async function chooseLocale(code: string): Promise<void> {
  if (switching.value) return
  switching.value = true
  const previous = savedLocale.value
  savedLocale.value = code
  try {
    // Nuxt i18n preserves the route params, query and hash when switching.
    await setLocale(code as typeof locale.value)
  } catch (error) {
    savedLocale.value = previous
    throw error
  } finally {
    switching.value = false
  }
}

const items = computed(() =>
  available.value.map(l => ({
    label: l.name,
    icon: l.code === locale.value ? 'i-lucide-check' : undefined,
    onSelect: () => chooseLocale(l.code)
  }))
)
</script>

<template>
  <UDropdownMenu
    :items="items"
    :content="{ align: 'start' }"
  >
    <UButton
      icon="i-lucide-languages"
      color="neutral"
      variant="ghost"
      class="min-h-11 min-w-11"
      :label="showLabel ? current : undefined"
      :aria-label="t('nav.language')"
      :title="t('nav.language')"
      :loading="switching"
    />
  </UDropdownMenu>
</template>
