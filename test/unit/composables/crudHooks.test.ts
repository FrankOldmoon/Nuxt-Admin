// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { computed, h, isRef, nextTick, ref, Suspense, useSlots } from 'vue'
import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import CrudPage from '../../../app/components/dashboard/crud/page.vue'
import FormModal from '../../../app/components/dashboard/crud/formModal.vue'
import { rememberDialogClick } from '../../../app/composables/useDialogOpeningClick'

afterEach(() => vi.unstubAllGlobals())

it('keeps a just-mounted editor open on the second press, while a later or different backdrop press dismisses it', async () => {
  vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
  const opener = document.createElement('button')
  document.body.append(opener)
  document.addEventListener('click', rememberDialogClick, true)
  const clickOpener = (detail = 1) => opener.dispatchEvent(new MouseEvent('click', { bubbles: true, detail, clientX: 30, clientY: 40 }))
  clickOpener()
  const modal = shallowMount(FormModal, { props: { modalOpen: true }, global: { stubs: { UModal: { name: 'UModal', props: ['content'], template: '<div />' } } } })
  const content = modal.getComponent({ name: 'UModal' }).props('content')
  const outside = (x: number, y: number) => {
    const event = new CustomEvent('pointerDownOutside', {
      cancelable: true,
      detail: { originalEvent: new PointerEvent('pointerdown', { clientX: x, clientY: y }) }
    })
    content.onPointerDownOutside(event)
    return event.defaultPrevented
  }
  try {
    expect(outside(30, 40)).toBe(true)
    expect(outside(30, 40)).toBe(false)
    await modal.setProps({ modalOpen: false })
    clickOpener()
    await modal.setProps({ modalOpen: true })
    expect(outside(60, 90)).toBe(false)
    await modal.setProps({ modalOpen: false })
    clickOpener(0)
    await modal.setProps({ modalOpen: true })
    expect(outside(30, 40)).toBe(false)
  } finally {
    modal.unmount()
    document.removeEventListener('click', rememberDialogClick, true)
    opener.remove()
  }
})

async function mountPage() {
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('useSlots', useSlots)
  vi.stubGlobal('onMounted', vi.fn())
  vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
  const notify = vi.fn()
  const refresh = vi.fn().mockResolvedValue(undefined)
  const read = vi.fn().mockResolvedValue({ item: { id: 1, scopes: 'openid' } })
  const data = ref({ items: [{ id: 2, name: 'Second', extra: 'label from list' }] })
  const write = vi.fn()
  vi.stubGlobal('useToast', () => ({ add: notify }))
  vi.stubGlobal('useDashboardLabels', () => ({ fieldLabel: (_table: string, field: { label: string }) => field.label, tableLabel: (_table: string, label: string) => label }))
  vi.stubGlobal('usePermission', () => ({ can: () => true }))
  vi.stubGlobal('useExcelExport', () => ({ exporting: ref(false), exportTableExcel: vi.fn() }))
  vi.stubGlobal('usePagedResource', () => ({ data, current: ref(true), pending: ref(false), error: ref(null), page: ref(1), pageSize: ref(20), pagination: ref(null), trashed: ref(false), sort: ref(null), setTrashed: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(), setSort: vi.fn(), refresh }))
  vi.stubGlobal('cGet', read)
  vi.stubGlobal('cRequest', write)
  vi.stubGlobal('extractErrorMessage', (err: Error) => err.message)
  vi.stubGlobal('validateForm', () => ({}))
  const host = mount({
    render: () => h(Suspense, null, { default: () => h(CrudPage, { meta: { table: 'students', label: 'Students', icon: '', fields: [
      { key: 'name', label: 'Name', type: 'text', showInForm: true, editable: true, showInTable: true, showInDetail: true, nullable: false }
    ], features: { search: [], softDelete: true, mutationReceipts: true }, custom: false, relationOptions: {} } }) })
  }, {
    global: { stubs: {
      UContainer: { template: '<div><slot /></div>' }, DashboardCrudHeader: true,
      DashboardCrudFilters: true, DashboardCrudTable: true,
      DashboardCrudFormModal: { name: 'DashboardCrudFormModal', props: ['modalOpen', 'errorMsg', 'loading', 'unconfirmed', 'canSave'], template: '<div />' },
      DashboardCrudDetailModal: true, DashboardCrudImport: true, UModal: true, UAlert: true,
      UButton: true, UIcon: true, UCheckbox: true, UInput: true, DashboardCrudForm: true
    } }
  })
  await flushPromises()
  const page = host.getComponent(CrudPage)
  return { page, host, read, write, refresh, notify, data, table: page.findComponent({ name: 'DashboardCrudTable' }), modal: page.findComponent({ name: 'DashboardCrudFormModal' }) }
}

it('preserves mutable form refs for existing create and edit hook consumers', async () => {
  const { page, host } = await mountPage()
  page.findComponent({ name: 'DashboardCrudHeader' }).vm.$emit('create')
  const createForm = page.emitted('before-create')?.[0]?.[0]
  expect(isRef(createForm)).toBe(true)
  if (!isRef(createForm)) throw Error('Expected a form ref')
  createForm.value = { scopes: 'openid profile email' }
  page.findComponent({ name: 'DashboardCrudTable' }).vm.$emit('edit', { id: 1 })
  await flushPromises()
  const editForm = page.emitted('before-edit')?.[0]?.[1]
  expect(editForm).toBe(createForm)
  expect(createForm.value).toEqual({ id: 1, scopes: 'openid' })
  host.unmount()
})

it('opens the latest complete record, deduplicates clicks and distinguishes a committed change from a failed list refresh', async () => {
  const { page, host, read, write, refresh, notify, data, table, modal } = await mountPage()
  let resolveFirst!: (value: unknown) => void
  read.mockImplementationOnce(() => new Promise((resolve) => {
    resolveFirst = resolve
  }))
    .mockResolvedValueOnce({ item: { id: 2, name: 'Second', updatedAt: '2026-01-01T00:00:00.000Z', extra: 'read-only' } })
  table.vm.$emit('edit', { id: 1 })
  table.vm.$emit('edit', { id: 1 })
  table.vm.$emit('edit', { id: 2 })
  await flushPromises()
  resolveFirst({ item: { id: 1, name: 'First' } })
  await flushPromises()
  expect(read).toHaveBeenCalledTimes(2)
  const attempts = page.emitted('before-edit')!
  expect(attempts).toHaveLength(1)
  const form = attempts[0]![1] as ReturnType<typeof ref<Record<string, unknown>>>
  expect(form.value?.name).toBe('Second')
  form.value!.name = 'Changed'
  write.mockResolvedValueOnce({ item: { id: 2, name: 'Changed' } })
  refresh.mockRejectedValueOnce(new Error('Timed out'))
  modal.vm.$emit('save')
  modal.vm.$emit('save')
  await flushPromises()
  expect(write).toHaveBeenCalledTimes(1)
  expect(write).toHaveBeenCalledWith('/api/dashboard/data/students/2', expect.objectContaining({
    method: 'PUT', body: { name: 'Changed' }, headers: { 'Idempotency-Key': expect.any(String), 'X-Expected-Updated-At': '2026-01-01T00:00:00.000Z' }
  }))
  expect(page.emitted('saved')).toHaveLength(1)
  expect(data.value.items).toEqual([{ id: 2, name: 'Changed', extra: 'label from list' }])
  expect(modal.props('modalOpen')).toBe(false)
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'dashboard.crud.committedRefreshFailed' }))
  host.unmount()
})

it('keeps incomplete rows out of editable forms and ignores a read completed after cancellation', async () => {
  const { page, host, table, modal, read, write } = await mountPage()
  read.mockRejectedValueOnce(new Error('timeout'))
  table.vm.$emit('edit', { id: 1, name: 'List snapshot' })
  await flushPromises()
  expect(modal.props('canSave')).toBe(false)
  expect(modal.props('errorMsg')).toBe('timeout')
  modal.vm.$emit('save')
  expect(write).not.toHaveBeenCalled()
  modal.vm.$emit('cancel')
  let resolve!: (value: unknown) => void
  read.mockImplementationOnce(() => new Promise((done) => {
    resolve = done
  }))
  table.vm.$emit('edit', { id: 2 })
  modal.vm.$emit('cancel')
  resolve({ item: { id: 2, name: 'Late' } })
  await flushPromises()
  expect(page.emitted('before-edit')).toBeUndefined()
  expect(modal.props('modalOpen')).toBe(false)
  host.unmount()
})

it('resumes an unconfirmed create using the same receipt even after closing and reopening the modal', async () => {
  const { page, host, modal, write } = await mountPage()
  const header = page.findComponent({ name: 'DashboardCrudHeader' })
  header.vm.$emit('create')
  const form = page.emitted('before-create')![0]![0] as ReturnType<typeof ref<Record<string, unknown>>>
  form.value!.name = 'New student'
  write.mockRejectedValueOnce(new TypeError('response lost')).mockRejectedValueOnce(new TypeError('offline'))
  modal.vm.$emit('save')
  await flushPromises()
  expect(modal.props('unconfirmed')).toBe(true)
  modal.vm.$emit('cancel')
  header.vm.$emit('create')
  expect(page.emitted('before-create')).toHaveLength(1)
  write.mockResolvedValueOnce({ item: { id: 3, name: 'New student' } })
  modal.vm.$emit('save')
  await flushPromises()
  expect(write).toHaveBeenCalledTimes(3)
  expect(new Set(write.mock.calls.map(([, request]) => request.headers['Idempotency-Key'])).size).toBe(1)
  expect(page.emitted('saved')).toHaveLength(1)
  expect(modal.props('modalOpen')).toBe(false)
  host.unmount()
})

it('deduplicates batch requests and reports the actual affected count', async () => {
  const { host, table, write, notify } = await mountPage()
  write.mockResolvedValueOnce({ affected: 1 })
  table.vm.$emit('batch-action', 'soft-delete', [4, 5])
  table.vm.$emit('batch-action', 'soft-delete', [4, 5])
  await nextTick()
  await flushPromises()
  expect(write).toHaveBeenCalledTimes(1)
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'dashboard.crud.batchPartial', color: 'warning' }))
  host.unmount()
})
