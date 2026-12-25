<script setup lang="ts">
/**
 * Main metadata-driven CRUD page.
 *
 * Composes atomic dashboard-level building blocks:
 *   - DashboardCrudHeader + DashboardCrudFilters for the search/title bar
 *   - DashboardCrudTable for list view (which in turn wraps CrudTableBase
 *     + DashboardCrudRowActions + DashboardCellRenderer)
 *   - DashboardCrudFormModal (form) + DashboardCrudDetailModal (detail)
 *
 * Per-field slots are forwarded to inner components with a matching name
 * (e.g. `#table-id`, `#form-name`, `#detail-description`, `#toolbar`, etc.).
 */
import type { AdvancedFilterCondition, BatchAction, TableMetaWithOptions } from '~/types/dashboard'
import { createCrudMutation, isCrudOutcomeUnknown } from '~/utils/crudMutation'
import { watch, onBeforeUnmount } from 'vue'

type FormRef = Ref<any>

const props = withDefaults(defineProps<{
  meta: TableMetaWithOptions
  /** Optional transformer: convert custom form state to API payload before POST/PUT */
  transformPayload?: (formValue: any, mode: 'create' | 'update', editing: Record<string, unknown> | null) => Record<string, unknown>
  /** Override the base URL prefix for data APIs; defaults to the main project's generic path.
   *  The component appends `/${meta.table}` (and /${id}, /batch, etc.) to this base.
   *  Example: '/api/dashboard/data' (module-specific generic CRUD namespace) */
  apiBase?: string
  /** Show a "Export JSON" button in the toolbar (uses /export?format=json with current filters) */
  jsonExport?: boolean
  compact?: boolean
  allowImport?: boolean
  allowSeed?: boolean
  initialFilters?: Record<string, string>
  showRecord?: (id: number) => void
  initialDetailId?: number
  /** Render the initial page of rows on the server and hydrate its payload. */
  serverData?: boolean
  submitDisabled?: boolean
}>(), {
  transformPayload: undefined,
  apiBase: '/api/dashboard/data',
  jsonExport: false,
  compact: false,
  allowImport: true,
  allowSeed: true,
  serverData: false,
  initialFilters: () => ({})
})

const emit = defineEmits<{
  /** Fired right before the create modal opens; parent can mutate `form.value` for custom form state */
  'before-create': [form: FormRef]
  /** Fired right before the edit modal opens; parent can mutate `form.value` for custom form state */
  'before-edit': [item: Record<string, unknown>, form: FormRef]
  /** Fired after a successful create/update with the raw API response, so a
   *  page can surface one-time data (e.g. a generated OAuth client secret). */
  'saved': [payload: { mode: 'create' | 'update', item: Record<string, unknown> | null, response: unknown }]
}>()

const { t, locale } = useI18n()
const toast = useToast()
if (props.serverData) provide('crud:date-format', computed(() => ({ locale: locale.value === 'zh-CN' ? 'zh-CN' : 'en-GB', timeZone: 'Asia/Shanghai' })))
const { fieldLabel, tableLabel } = useDashboardLabels()
const { can } = usePermission()

const filters = ref<Record<string, string>>({ ...props.initialFilters })
const conditions = ref<AdvancedFilterCondition[]>([])
const sort = ref<{ field: string, order: 'asc' | 'desc' } | null>(null)

// ---- Column visibility (persisted to localStorage per table) ----
const storageKey = computed(() => `crud-columns-${props.meta.table}`)
const allTableFields = computed(() => props.meta.fields.filter(f => f.showInTable))

const hiddenKeys = ref<Set<string>>(new Set())
function loadHiddenKeys() {
  if (import.meta.server) return
  try {
    const raw = localStorage.getItem(storageKey.value)
    if (raw) {
      const arr = JSON.parse(raw)
      if (Array.isArray(arr)) hiddenKeys.value = new Set(arr.filter((x: unknown) => typeof x === 'string'))
    }
  } catch { /* ignore */ }
}
function saveHiddenKeys() {
  if (import.meta.server) return
  try {
    localStorage.setItem(storageKey.value, JSON.stringify([...hiddenKeys.value]))
  } catch { /* ignore */ }
}
function toggleColumn(key: string) {
  const next = new Set(hiddenKeys.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  hiddenKeys.value = next
  saveHiddenKeys()
}
function showAllColumns() {
  hiddenKeys.value = new Set()
  saveHiddenKeys()
}

onMounted(loadHiddenKeys)

const visibleFields = computed(() => allTableFields.value.filter(f => !hiddenKeys.value.has(f.key)))
const columnToggleItems = computed(() =>
  allTableFields.value.map(f => ({
    key: f.key,
    label: fieldLabel(props.meta.table, f),
    visible: !hiddenKeys.value.has(f.key)
  }))
)

const baseUrl = computed(() => `${props.apiBase.replace(/\/$/, '')}/${props.meta.table}`)
const receipts = computed(() => props.meta.features.mutationReceipts === true && props.apiBase.replace(/\/$/, '') === '/api/dashboard/data')
const {
  initialRead, data, pending, current, error: listError, page, pageSize, pagination, trashed, sort: sortState, setTrashed, setPage, setPageSize, setSort, refresh
} = usePagedResource<{ items: Record<string, unknown>[], pagination: any }>(
  `${props.serverData ? 'sms' : 'dashboard'}:list:${props.meta.table}`,
  baseUrl.value,
  filters,
  conditions,
  sort,
  10,
  { server: props.serverData }
)
const items = computed(() => (data.value as any)?.items ?? [])

async function reloadList(committed = false) {
  try {
    await refresh(true)
    if (listError.value) throw listError.value
    return true
  } catch (error) {
    toast.add({ title: committed ? t('dashboard.crud.committedRefreshFailed') : extractErrorMessage(error, t('dashboard.table.loadFailed')), color: 'warning' })
    return false
  }
}

async function doRefresh() {
  if (await reloadList()) toast.add({ title: t('common.refreshed'), color: 'primary' })
}

// Removing the last row on the last page must leave pagination reachable.
watch(pagination, (result) => {
  if (result && current.value && result.page === page.value && page.value > result.totalPages) setPage(result.totalPages)
})

// --- Excel import / export UI ---
const importOpen = ref(false)
const { exporting, exportTableExcel } = useExcelExport()

async function runExport() {
  await exportTableExcel(props.meta, baseUrl.value, filters.value, trashed.value, undefined, conditions.value, sort.value)
}

// --- Seed UI ---
const seedOpen = ref(false)
const seedCount = ref(10)
const seeding = ref(false)
const seedUnconfirmed = ref(false)

async function runSeed() {
  if (seeding.value || seedUnconfirmed.value) return
  try {
    seeding.value = true
    const res = await createCrudMutation().run<{ ok: boolean, inserted: number }>(cRequest, `${baseUrl.value}/seed`, {
      method: 'POST', body: { count: seedCount.value }, receipts: false
    })
    toast.add({ title: t('dashboard.crud.seedDone', { count: res.inserted }), color: 'success' })
    seedOpen.value = false
    await reloadList(true)
  } catch (e) {
    if (isCrudOutcomeUnknown(e)) {
      seedUnconfirmed.value = true
      toast.add({ title: t('dashboard.crud.operationUnconfirmed'), color: 'warning' })
      await reloadList()
    } else {
      toast.add({ title: extractErrorMessage(e, t('dashboard.crud.seedFailed')), color: 'error' })
    }
  } finally {
    seeding.value = false
  }
}

/** Export all data under the current filters as a JSON file (button only appears when jsonExport is enabled) */
async function exportJson() {
  try {
    exporting.value = true
    const params = new URLSearchParams()
    if (trashed.value) params.set('trashed', 'true')
    for (const [k, v] of Object.entries(filters.value || {})) {
      if (v !== '' && v != null) params.set(k, String(v))
    }
    if (conditions.value && conditions.value.length > 0) {
      params.set('conditions', JSON.stringify(conditions.value))
    }
    if (sort.value) {
      params.set('sort', sort.value.field)
      params.set('order', sort.value.order)
    }
    params.set('format', 'json')
    const url = `${baseUrl.value}/export?${params.toString()}`
    const blob = await cRequest<Blob>(url, { method: 'GET', responseType: 'blob' })
    const objectUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = `${props.meta.table}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(objectUrl)
    toast.add({ title: t('dashboard.crud.jsonExported'), color: 'success' })
  } catch (e) {
    toast.add({ title: extractErrorMessage(e, t('dashboard.crud.jsonExportFailed')), color: 'error' })
  } finally {
    exporting.value = false
  }
}

// --- Form / Modal state ---
const modalOpen = ref(false)
const modalMode = ref<'create' | 'update'>('create')
const editing = ref<Record<string, unknown> | null>(null)
/** Typed as `any` to support custom form state shapes (e.g. QuestionFormState). */
const form = ref<any>({})
const saving = ref(false)
const editLoading = ref(false)
const unconfirmedForm = ref(false)
const formMutation = createCrudMutation()
let recordRead = 0
onBeforeUnmount(() => {
  recordRead++
})
const errorMsg = ref('')
const fieldErrors = ref<Record<string, string>>({})

function initCreateForm() {
  const payload: Record<string, unknown> = {}
  for (const f of props.meta.fields) {
    if (!f.showInForm) continue
    if (f.type === 'boolean') payload[f.key] = (f.validation?.required ?? true) ? true : false
    else if (f.nullable) payload[f.key] = null
    else if (f.type === 'number') payload[f.key] = 0
    else payload[f.key] = ''
  }
  form.value = payload
}

function openCreate() {
  if (saving.value) return
  if (unconfirmedForm.value) {
    modalOpen.value = true
    return
  }
  recordRead++
  editLoading.value = false
  formMutation.reset()
  modalMode.value = 'create'
  editing.value = null
  initCreateForm()
  errorMsg.value = ''
  fieldErrors.value = {}
  // Allow parent to override form state for fully custom forms
  // eslint-disable-next-line vue/no-ref-as-operand -- Public hook receives the Ref so consumers can replace form.value.
  emit('before-create', form)
  modalOpen.value = true
}

async function openEdit(row: Record<string, unknown>) {
  if (saving.value || !current.value) return
  if (unconfirmedForm.value || (modalOpen.value && editing.value?.id === row.id)) {
    modalOpen.value = true
    return
  }
  const read = ++recordRead
  detailOpen.value = false
  formMutation.reset()
  modalMode.value = 'update'
  editing.value = row
  form.value = {}
  errorMsg.value = ''
  fieldErrors.value = {}
  editLoading.value = true
  modalOpen.value = true
  try {
    const fullRow = await readRecord(row)
    if (read !== recordRead) return
    for (const f of props.meta.fields) {
      if (f.type === 'password') fullRow[f.key] = ''
    }
    editing.value = fullRow
    form.value = structuredClone(fullRow)
    // eslint-disable-next-line vue/no-ref-as-operand -- Preserve the mutable Ref hook.
    emit('before-edit', row, form)
  } catch (error) {
    if (read !== recordRead) return
    editing.value = null
    errorMsg.value = extractErrorMessage(error, t('dashboard.table.loadFailed'))
  } finally {
    if (read === recordRead) editLoading.value = false
  }
}

async function readRecord(row: Record<string, unknown>) {
  const id = String(row.id)
  const res = await cGet<{ item: Record<string, unknown> }>(`${baseUrl.value}/${encodeURIComponent(id)}`, undefined, { retry: 0, timeout: 15_000 })
  if (!res?.item || String(res.item.id) !== id) throw new Error(t('dashboard.table.loadFailed'))
  return res.item
}

async function save() {
  if (saving.value || !modalOpen.value || editLoading.value || (unconfirmedForm.value && !receipts.value)) return
  if (modalMode.value === 'update' && !editing.value) return
  try {
    saving.value = true
    errorMsg.value = ''
    fieldErrors.value = {}
    // Apply payload transformer (if any) to convert custom form state → API format
    let payload: Record<string, unknown>
    if (props.transformPayload) {
      payload = props.transformPayload(form.value, modalMode.value, editing.value)
    } else {
      payload = {}
      for (const f of props.meta.fields) {
        if (!f.showInForm || (editing.value && !f.editable) || !(f.key in form.value)) continue
        const value = form.value[f.key]
        if (editing.value && (JSON.stringify(value) === JSON.stringify(editing.value[f.key]) || (f.type === 'password' && !value))) continue
        payload[f.key] = value
      }
    }
    // Apply each field's custom setter (if registered) so the form value is
    // re-shaped to its storage/API format before validation + persist.
    for (const f of props.meta.fields) {
      if (!f.setter) continue
      if (!(f.key in payload)) continue
      payload[f.key] = applyFieldSetter(f.setter, payload[f.key])
    }
    // Client-side validation against meta.validation (mirrors the backend).
    const errs = validateForm(props.meta, payload, modalMode.value)
    if (Object.keys(errs).length > 0) {
      fieldErrors.value = errs
      errorMsg.value = Object.values(errs).join('; ')
      return
    }
    const edit = modalMode.value === 'update'
    if (edit && !Object.keys(payload).length) {
      modalOpen.value = false
      return
    }
    const url = edit ? `${baseUrl.value}/${encodeURIComponent(String(editing.value!.id))}` : baseUrl.value
    const stamp = edit && receipts.value ? editing.value?.updatedAt : undefined
    const res = await formMutation.run<{ item?: Record<string, unknown> }>(cRequest, url, {
      method: edit ? 'PUT' : 'POST', body: payload, receipts: receipts.value,
      expectedUpdatedAt: typeof stamp === 'string' ? stamp : undefined
    })
    unconfirmedForm.value = false
    modalOpen.value = false
    // Reflect confirmed edits immediately, even if refreshing the list fails.
    // Preserve enriched list-only properties and projection/field restrictions.
    if (edit && res?.item && current.value) {
      const row = data.value?.items.find((row: Record<string, unknown>) => String(row.id) === String(res.item?.id))
      if (row) {
        for (const key of Object.keys(payload)) {
          if (Object.hasOwn(row, key) && Object.hasOwn(res.item, key)) row[key] = res.item[key]
        }
      }
    }
    emit('saved', { mode: modalMode.value, item: res?.item ?? null, response: res })
    toast.add({ title: t(edit ? 'dashboard.crud.updateSuccess' : 'dashboard.crud.createSuccess'), color: 'success' })
    await reloadList(true)
  } catch (e) {
    unconfirmedForm.value = isCrudOutcomeUnknown(e)
    errorMsg.value = unconfirmedForm.value ? t('dashboard.crud.operationUnconfirmed') : extractErrorMessage(e, t('dashboard.crud.saveFailed'))
  } finally {
    saving.value = false
  }
}

function cancel() {
  if (saving.value) return
  recordRead++
  editLoading.value = false
  modalOpen.value = false
  if (unconfirmedForm.value) {
    void reloadList()
    return
  }
  editing.value = null
}

// --- Detail modal ---
const detailOpen = ref(false)
const detailItem = ref<Record<string, unknown> | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
let detailId: unknown

async function openDetail(row: Record<string, unknown>) {
  if (!current.value || saving.value || modalOpen.value) return
  if (props.showRecord) return props.showRecord(Number(row.id))
  if (detailOpen.value && detailId === row.id) return
  const read = ++recordRead
  detailId = row.id
  detailError.value = ''
  detailItem.value = null
  detailOpen.value = true
  detailLoading.value = true
  try {
    const fullRow = await readRecord(row)
    if (read === recordRead) detailItem.value = fullRow
  } catch (error) {
    if (read === recordRead) detailError.value = extractErrorMessage(error, t('dashboard.table.loadFailed'))
  } finally {
    if (read === recordRead) detailLoading.value = false
  }
}

onMounted(() => {
  if (props.initialDetailId && Number.isSafeInteger(props.initialDetailId) && props.initialDetailId > 0) void openDetail({ id: props.initialDetailId })
})

const batchBusy = ref(false)
const unconfirmedBatch = ref<BatchAction | null>(null)
const batchMutation = createCrudMutation()
const selectionVersion = ref(0)
const actionsDisabled = computed(() => !current.value || batchBusy.value || !!unconfirmedBatch.value)
const batchSuccess = { 'soft-delete': 'dashboard.crud.deleted', 'restore': 'dashboard.crud.restored', 'permanent-delete': 'dashboard.crud.permanentDeleted' }

async function onBatchAction(action: BatchAction['action'], ids: BatchAction['ids']) {
  if (actionsDisabled.value || !ids.length) return
  batchMutation.reset()
  const batch: BatchAction = { action, ids: [...new Set(ids)] }
  if (action === 'permanent-delete' && receipts.value && props.meta.features.softDelete) {
    batch.expectedState = trashed.value ? 'trashed' : 'active'
  }
  await runBatch(batch)
}
async function runBatch(batch: BatchAction) {
  if (batchBusy.value) return
  batchBusy.value = true
  try {
    const res = await batchMutation.run<{ affected?: number }>(cRequest, `${baseUrl.value}/batch`, {
      method: 'POST', body: { ...batch }, receipts: receipts.value
    })
    unconfirmedBatch.value = null
    selectionVersion.value++
    const count = res?.affected
    const total = batch.ids.length
    if (typeof count === 'number' && count !== total) {
      toast.add({ title: t('dashboard.crud.batchPartial', { count, total }), color: 'warning' })
    } else {
      toast.add({ title: t(total === 1 ? batchSuccess[batch.action] : 'dashboard.crud.batchDone', { count: count ?? total }), color: 'success' })
    }
    await reloadList(true)
  } catch (error) {
    if (isCrudOutcomeUnknown(error)) {
      unconfirmedBatch.value = batch
      toast.add({ title: t('dashboard.crud.operationUnconfirmed'), color: 'warning' })
      await reloadList()
    } else {
      unconfirmedBatch.value = null
      toast.add({ title: extractErrorMessage(error, t('dashboard.crud.batchFailed')), color: 'error' })
    }
  } finally {
    batchBusy.value = false
  }
}

function finishReview() {
  if (saving.value || batchBusy.value) return
  if (unconfirmedBatch.value) {
    unconfirmedBatch.value = null
    batchMutation.reset()
    selectionVersion.value++
  } else {
    unconfirmedForm.value = false
    formMutation.reset()
    editing.value = null
  }
}

const slots = useSlots()

defineExpose({ refresh })

// Keep the current Nuxt page visible until the destination's first rows (or read error) are ready.
if (initialRead) await initialRead
</script>

<template>
  <UContainer :class="compact ? 'py-4' : 'py-10'">
    <DashboardCrudHeader
      :title="tableLabel(meta.table, meta.label)"
      :create-label="t('dashboard.crud.createLabel', { name: tableLabel(meta.table, meta.label) })"
      :trashed="trashed"
      :compact="compact"
      :show-trash="meta.features.softDelete"
      @create="openCreate"
      @update:trashed="setTrashed"
    >
      <template #header-actions>
        <slot
          name="toolbar"
          :filters="filters"
          :conditions="conditions"
          :sort="sort"
          :refresh="doRefresh"
          :trashed="trashed"
          :open-create="openCreate"
        >
          <div class="flex items-center gap-2">
            <UButton
              v-if="props.jsonExport && can(meta, 'read')"
              icon="i-lucide-file-json"
              variant="ghost"
              color="warning"
              :label="t('dashboard.crud.jsonExport')"
              :loading="exporting"
              @click="exportJson"
            />
            <UButton
              v-if="can(meta, 'read')"
              icon="i-lucide-download"
              variant="ghost"
              color="warning"
              :label="t('dashboard.excel.export')"
              :loading="exporting"
              @click="runExport"
            />
            <UButton
              v-if="allowSeed && !trashed && can(meta, 'create')"
              icon="i-lucide-wand-2"
              variant="ghost"
              color="success"
              :label="t('dashboard.crud.seed')"
              @click="seedUnconfirmed = false; seedOpen = true"
            />
            <UButton
              v-if="allowImport && can(meta, 'create')"
              icon="i-lucide-upload"
              variant="ghost"
              color="primary"
              :label="t('dashboard.excel.import')"
              @click="importOpen = true"
            />
            <UButton
              v-if="!trashed && can(meta, 'create')"
              icon="i-lucide-plus"
              color="primary"
              :label="t('dashboard.crud.createLabel', { name: tableLabel(meta.table, meta.label) })"
              @click="openCreate"
            />
          </div>
        </slot>
        <slot
          name="toolbar-append"
          :trashed="trashed"
          :refresh="doRefresh"
        />
      </template>
    </DashboardCrudHeader>

    <DashboardCrudFilters
      v-model:filters="filters"
      v-model:conditions="conditions"
      :meta="meta"
    >
      <template #default="{ set, filters: currentFilters }">
        <slot
          name="filters"
          :set="set"
          :filters="currentFilters"
        />
      </template>

      <!-- Columns toggle (right of search bar) -->
      <template #right>
        <UButton
          size="sm"
          variant="ghost"
          color="neutral"
          icon="i-lucide-refresh-cw"
          :aria-label="t('common.refresh')"
          :title="t('common.refresh')"
          @click="doRefresh"
        />
        <details class="group relative">
          <summary class="inline-flex cursor-pointer list-none items-center gap-1 rounded px-2 py-1.5 text-sm text-muted transition hover:bg-elevated">
            <UIcon name="i-lucide-columns-3" />
            <span>{{ t('dashboard.crud.columns') }}</span>
            <UIcon
              name="i-lucide-chevron-down"
              class="transition group-open:rotate-180"
            />
          </summary>
          <div class="absolute right-0 z-50 mt-1 min-w-56 rounded border border-default bg-default shadow-lg">
            <div class="flex items-center justify-between border-b border-default px-3 py-2">
              <span class="text-xs font-medium text-muted">{{ t('dashboard.crud.columnVisibility') }}</span>
              <UButton
                size="xs"
                variant="ghost"
                :label="t('dashboard.crud.showAllColumns')"
                @click="showAllColumns"
              />
            </div>
            <div class="max-h-64 overflow-y-auto p-2">
              <label
                v-for="col in columnToggleItems"
                :key="col.key"
                class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-elevated"
              >
                <UCheckbox
                  :model-value="col.visible"
                  @update:model-value="toggleColumn(col.key)"
                />
                <span>{{ col.label }}</span>
              </label>
            </div>
          </div>
        </details>
      </template>
    </DashboardCrudFilters>

    <UAlert
      v-if="listError"
      color="error"
      :description="extractErrorMessage(listError, t('dashboard.table.loadFailed'))"
      class="mb-4"
    />

    <DashboardCrudTable
      :meta="meta"
      :items="items"
      :visible-fields="visibleFields"
      :pending="pending"
      :trashed="trashed"
      :pagination="pagination"
      :page="page"
      :page-size="pageSize"
      :sort="sortState"
      :actions-disabled="actionsDisabled"
      :selection-version="selectionVersion"
      :selection-scope="JSON.stringify([filters, conditions, trashed])"
      @detail="openDetail"
      @edit="openEdit"
      @delete="(row) => onBatchAction('soft-delete', [row.id as string | number])"
      @restore="(row) => onBatchAction('restore', [row.id as string | number])"
      @permanent-delete="(row) => onBatchAction('permanent-delete', [row.id as string | number])"
      @batch-action="onBatchAction"
      @update:page="setPage"
      @update:page-size="setPageSize"
      @sort="setSort"
    >
      <template
        v-for="f in meta.fields.filter(f => f.showInTable && slots[`table-${f.key}`])"
        :key="`slot-table-${f.key}`"
        #[`table-${f.key}`]="scoped"
      >
        <slot
          :name="`table-${f.key}`"
          v-bind="scoped"
        />
      </template>
      <template #table-actions-prepend="scoped">
        <slot
          name="table-actions-prepend"
          v-bind="scoped"
        />
      </template>
    </DashboardCrudTable>

    <div
      v-if="unconfirmedBatch || (unconfirmedForm && !modalOpen)"
      class="mt-3 flex flex-wrap items-center gap-2"
    >
      <span role="status">{{ t('dashboard.crud.operationUnconfirmed') }}</span>
      <UButton
        v-if="receipts"
        :label="t('dashboard.crud.checkResult')"
        :loading="batchBusy"
        @click="unconfirmedBatch ? runBatch(unconfirmedBatch) : modalOpen = true"
      />
      <UButton
        variant="outline"
        :disabled="batchBusy || saving || !current"
        :label="t('dashboard.crud.reviewedOutcome')"
        @click="finishReview"
      />
    </div>
    <DashboardCrudFormModal
      :modal-open="modalOpen"
      :modal-title="modalMode === 'create' ? t('dashboard.crud.createLabel', { name: tableLabel(meta.table, meta.label) }) : t('dashboard.crud.editLabel', { name: tableLabel(meta.table, meta.label) })"
      :saving="saving"
      :submit-disabled="submitDisabled"
      :loading="editLoading"
      :can-save="modalMode === 'create' || !!editing"
      :unconfirmed="unconfirmedForm"
      :can-recheck="receipts"
      :error-msg="errorMsg"
      @update:modal-open="(v) => { if (!v) cancel() }"
      @save="save"
      @cancel="cancel"
    >
      <template #form>
        <!-- Full form override slot: when provided, completely replaces DashboardCrudForm -->
        <slot
          v-if="slots['form-override']"
          name="form-override"
          :form="form"
          :mode="modalMode"
          :errors="fieldErrors"
          :editing="editing"
        />
        <DashboardCrudForm
          v-else
          v-model="form"
          :meta="meta"
          :mode="modalMode"
          :errors="fieldErrors"
        >
          <template
            v-for="f in meta.fields.filter(f => f.showInForm && slots[`form-${f.key}`])"
            :key="`slot-form-${f.key}`"
            #[`form-${f.key}`]="scoped"
          >
            <slot
              :name="`form-${f.key}`"
              v-bind="scoped"
            />
          </template>
          <template #form-before="scoped">
            <slot
              name="form-before"
              v-bind="scoped"
            />
          </template>
          <template #form-after="scoped">
            <slot
              name="form-after"
              v-bind="scoped"
            />
          </template>
        </DashboardCrudForm>
      </template>
    </DashboardCrudFormModal>

    <DashboardCrudDetailModal
      :detail-open="detailOpen"
      :detail-title="t('dashboard.crud.detailLabel', { name: tableLabel(meta.table, meta.label) })"
      @update:detail-open="(v) => { detailOpen = v; if (!v) { recordRead++; detailItem = null } }"
    >
      <template #detail>
        <!-- Full detail override slot: when provided, completely replaces DashboardCrudDetail -->
        <UAlert
          v-if="detailError"
          color="error"
          :description="detailError"
        />
        <slot
          v-else-if="slots['detail-override']"
          name="detail-override"
          :item="detailItem"
          :loading="detailLoading"
        />
        <DashboardCrudDetail
          v-else
          :meta="meta"
          :item="detailItem"
          :loading="detailLoading"
        >
          <template
            v-for="f in meta.fields.filter(f => f.showInDetail && slots[`detail-${f.key}`])"
            :key="`slot-detail-${f.key}`"
            #[`detail-${f.key}`]="scoped"
          >
            <slot
              :name="`detail-${f.key}`"
              v-bind="scoped"
            />
          </template>
          <template #detail-before="scoped">
            <slot
              name="detail-before"
              v-bind="scoped"
            />
          </template>
          <template #detail-after="scoped">
            <slot
              name="detail-after"
              v-bind="scoped"
            />
          </template>
        </DashboardCrudDetail>
      </template>
    </DashboardCrudDetailModal>

    <DashboardCrudExcelImportModal
      v-model:open="importOpen"
      :meta="meta"
      :api-base="apiBase"
      @imported="refresh"
      @unconfirmed="reloadList()"
    />

    <!-- Seed modal: insert N generated rows -->
    <UModal
      :open="seedOpen"
      :close="!seeding"
      :dismissible="!seeding"
      :title="t('dashboard.crud.seedTitle', { name: tableLabel(meta.table, meta.label) })"
      @update:open="!seeding && (seedOpen = $event)"
    >
      <template #body>
        <div class="space-y-4">
          <p class="text-sm text-muted">
            {{ t('dashboard.crud.seedDescription') }}
          </p>
          <div class="flex items-center gap-3">
            <span class="shrink-0 text-sm">{{ t('dashboard.crud.seedCount') }}</span>
            <UInput
              v-model.number="seedCount"
              type="number"
              min="1"
              max="100"
              class="w-32"
            />
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            :label="t('common.cancel')"
            :disabled="seeding"
            @click="seedOpen = false"
          />
          <UButton
            color="success"
            :label="t('dashboard.crud.seed')"
            :disabled="seeding || seedUnconfirmed"
            :loading="seeding"
            @click="runSeed"
          />
        </div>
      </template>
    </UModal>
  </UContainer>
</template>
