<script setup lang="ts">
/**
 * Notifications page view — the shared notification inbox wrapped in the page
 * frame. Used by `/notifications` and the dashboard's custom notifications page.
 */
const { t } = useI18n()
</script>

<template>
  <UContainer class="py-10">
    <div class="mb-6">
      <h1 class="text-2xl font-bold text-highlighted">
        {{ t('notifications.title') }}
      </h1>
      <p class="text-muted">
        {{ t('notifications.subtitle') }}
      </p>
    </div>

    <AppNotificationsInbox />
  </UContainer>
</template>
