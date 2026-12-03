<script setup lang="ts">
import { useDialogOpeningClick } from '~/composables/useDialogOpeningClick'

const props = withDefaults(defineProps<{
  modalOpen?: boolean
  modalTitle?: string
  modalUi?: Record<string, string>
  saving?: boolean
  submitDisabled?: boolean
  loading?: boolean
  canSave?: boolean
  unconfirmed?: boolean
  canRecheck?: boolean
  errorMsg?: string
}>(), { canSave: true })

const emit = defineEmits<{
  'update:modalOpen': [boolean]
  'save': []
  'cancel': []
}>()

const { t } = useI18n()
const content = useDialogOpeningClick(() => props.modalOpen)
</script>

<template>
  <UModal
    :open="modalOpen"
    :title="modalTitle"
    :content="content"
    :ui="modalUi"
    :dismissible="!saving"
    :close="!saving"
    @update:open="!saving && emit('update:modalOpen', $event)"
  >
    <template #body>
      <UAlert
        v-if="errorMsg"
        color="error"
        variant="subtle"
        :description="errorMsg"
        class="mb-4"
      />
      <p
        v-if="loading"
        class="py-4 text-muted"
        role="status"
      >
        {{ t('dashboard.crud.loadingDetail') }}
      </p>
      <form
        v-else
        class="space-y-4"
        @submit.prevent="canSave !== false && !saving && !submitDisabled && emit('save')"
      >
        <fieldset
          v-if="canSave !== false"
          :disabled="saving || unconfirmed"
          class="min-w-0"
        >
          <slot name="form" />
        </fieldset>
        <div class="flex justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            :label="t('common.cancel')"
            :disabled="saving"
            @click="emit('cancel')"
          />
          <UButton
            v-if="canSave !== false"
            type="submit"
            :loading="saving"
            :disabled="saving || submitDisabled || (unconfirmed && !canRecheck)"
            :label="t(unconfirmed && canRecheck ? 'dashboard.crud.checkResult' : 'common.save')"
          />
        </div>
      </form>
    </template>
  </UModal>
</template>
