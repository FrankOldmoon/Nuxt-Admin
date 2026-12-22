<script setup lang="ts">
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const { t } = useI18n()

const isOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value)
})
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :title="t('notifications.title')"
    :description="t('notifications.subtitle')"
    :ui="{ content: 'max-w-2xl' }"
    scrollable
  >
    <template #body>
      <AppNotificationsInbox v-if="isOpen" />
    </template>
  </UModal>
</template>
