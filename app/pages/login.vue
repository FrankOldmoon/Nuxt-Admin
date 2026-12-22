<script setup lang="ts">
const { t } = useI18n()

definePageMeta({ layout: false, middleware: 'guest' })
usePageMeta({ title: () => t('auth.login.title'), indexable: false })

const route = useRoute()
const localePath = useLocalePath()

const careerFlow = computed(() => {
  const redirect = route.query.redirect?.toString() || ''
  return redirect.includes('/aicareer')
})
const careerHome = computed(() => localePath('/aicareer'))

function onSuccess() {
  const redirect = route.query.redirect?.toString()
  navigateTo(redirect || '/')
}
</script>

<template>
  <UContainer class="flex min-h-[calc(100vh-120px)] items-center justify-center py-12">
    <div class="w-full max-w-md">
      <!-- When redirected from the AI Career module, keep its brand and a way back. -->
      <div v-if="careerFlow" class="mb-5 flex items-center justify-between gap-3">
        <NuxtLink :to="careerHome" class="flex min-h-11 items-center gap-2.5">
          <span class="flex size-9 items-center justify-center rounded-xl bg-primary text-inverted shadow-sm">
            <UIcon name="i-lucide-compass" class="size-5" />
          </span>
          <span class="text-lg font-extrabold tracking-tight text-highlighted">AI Career</span>
        </NuxtLink>
        <UButton
          variant="ghost"
          color="neutral"
          icon="i-lucide-arrow-left"
          :to="careerHome"
          :label="t('aicareer.nav.backToHome')"
        />
      </div>

      <UCard class="w-full">
        <AuthForm
          mode="login"
          @success="onSuccess"
        />
      </UCard>
    </div>
  </UContainer>
</template>
