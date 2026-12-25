<script setup lang="ts">
/**
 * Batch import users (teachers / students / editors) from a Univer sheet.
 * Columns: username, name, email, password, role (student / teacher / editor).
 * Admin only — opened from the user menu.
 */
import { useUniverSheet } from '~/composables/useUniverSheet'

const { t } = useI18n()
const toast = useToast()
const open = defineModel<boolean>('open', { default: false })

const importing = ref(false)
interface ImportError { row: number, username: string, error: string }
interface ImportResult { total: number, succeeded: number, failed: number, errors: ImportError[] }
const importResult = ref<ImportResult | null>(null)

const importHeaders = ['username', 'name', 'email', 'password', 'role']
const importColWidths: Record<string, number> = { 0: 150, 1: 170, 2: 220, 3: 150, 4: 130 }
const { sheetContainer, getRows } = useUniverSheet(
  () => importHeaders,
  () => importColWidths,
  () => 50,
  () => open.value,
  () => false,
  () => false,
  () => false,
  () => null,
  () => {}
)

async function submitImport() {
  if (importing.value) return
  const rows = getRows()
  if (!rows.length) {
    toast.add({ title: t('usersImport.noRows'), color: 'error' })
    return
  }
  const users = rows.map(r => ({
    username: r[0] ?? '',
    name: r[1] || undefined,
    email: r[2] ?? '',
    password: r[3] || undefined,
    role: r[4] || 'student'
  }))
  importing.value = true
  importResult.value = null
  try {
    const res = await cPost<ImportResult>('/api/admin/users/import', { users })
    importResult.value = res
    toast.add({
      title: t('usersImport.result', { succeeded: res.succeeded, total: res.total, failed: res.failed }),
      color: res.failed > 0 ? 'warning' : 'success'
    })
  } catch (e: unknown) {
    toast.add({
      title: t('usersImport.failed'),
      description: (e as { data?: { message?: string } })?.data?.message,
      color: 'error'
    })
  } finally {
    importing.value = false
  }
}

watch(open, (value) => {
  if (value) importResult.value = null
})
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('usersImport.title')"
    :description="t('usersImport.subtitle')"
    fullscreen
  >
    <template #body>
      <div class="space-y-3">
        <UAlert color="info" variant="subtle" :description="t('usersImport.hint')" />
        <div ref="sheetContainer" class="h-96 w-full overflow-hidden rounded border border-default" />
        <div
          v-if="importResult && importResult.errors.length"
          class="max-h-48 overflow-auto rounded border border-error/30 bg-error/5 p-2"
        >
          <table class="w-full text-sm">
            <thead>
              <tr class="text-left text-muted">
                <th class="px-2 py-1">{{ t('usersImport.row') }}</th>
                <th class="px-2 py-1">{{ t('usersImport.username') }}</th>
                <th class="px-2 py-1">{{ t('common.detail') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="err in importResult.errors" :key="err.row" class="border-t border-default">
                <td class="px-2 py-1 text-muted">{{ err.row }}</td>
                <td class="px-2 py-1">{{ err.username || '-' }}</td>
                <td class="px-2 py-1 text-error">{{ err.error }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full items-center justify-between gap-3">
        <span v-if="importResult" class="text-sm text-muted">
          {{ t('usersImport.result', { succeeded: importResult.succeeded, total: importResult.total, failed: importResult.failed }) }}
        </span>
        <span v-else />
        <div class="flex gap-2">
          <UButton variant="ghost" :label="t('common.close')" @click="open = false" />
          <UButton icon="i-lucide-upload" color="primary" :label="t('usersImport.submit')" :loading="importing" @click="submitImport" />
        </div>
      </div>
    </template>
  </UModal>
</template>
