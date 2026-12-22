<script setup lang="ts">
const { t } = useI18n()

definePageMeta({
  middleware: 'auth'
})
usePageMeta({ title: () => t('profile.title'), indexable: false })
</script>

<template>
  <UContainer class="max-w-2xl py-10">
    <div class="mb-6">
      <h1 class="text-3xl font-bold text-highlighted">
        {{ t('profile.title') }}
      </h1>
      <p class="mt-1 text-sm text-muted">
        {{ t('profile.subtitle') }}
      </p>
    </div>

    <AppProfileSettings />
  </UContainer>
</template>
