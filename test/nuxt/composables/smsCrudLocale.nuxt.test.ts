import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearNuxtData, clearNuxtState } from '#app'
import { useI18n } from '#imports'
import { defineComponent, h, ref, Suspense } from 'vue'
import { flushPromises } from '@vue/test-utils'
import SmsCrudPage from '../../../modules/sms/app/components/sms/CrudPage.vue'
import DashboardCrudPage from '../../../app/components/dashboard/crud/page.vue'
import DashboardCrudFilters from '../../../app/components/dashboard/crud/filters.vue'
import type { PublicUser } from '../../../app/types/auth'
import type { TableMetaWithOptions } from '../../../app/types/dashboard'

vi.mock('@umoteam/editor', () => ({ UmoEditor: { template: '<div />' } }))
vi.mock('../../../app/components/dashboard/crud/form.vue', () => ({
  default: { name: 'DashboardCrudForm', template: '<div />' }
}))

const { requestFetch, auth } = vi.hoisted(() => ({
  requestFetch: vi.fn(),
  auth: { user: null as unknown as ReturnType<typeof ref<PublicUser | null>> }
}))
mockNuxtImport('useAuth', () => () => auth)
mockNuxtImport('useRequestFetch', () => () => requestFetch)
mockNuxtImport('useSmsPermission', () => () => ({ can: () => true }))
mockNuxtImport('usePermission', () => () => ({ can: () => true }))

const Button = defineComponent({
  props: ['label'],
  setup(props, { attrs, slots }) { return () => h('button', attrs, props.label ?? slots.default?.()) }
})
const Input = defineComponent({
  props: ['modelValue'],
  emits: ['update:modelValue'],
  setup(props, { attrs, emit }) {
    return () => h('input', { ...attrs, value: props.modelValue, onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value) })
  }
})
const Form = defineComponent({
  name: 'DashboardCrudForm',
  props: ['modelValue', 'meta'],
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('label', [
      props.meta.fields.find((field: { key: string }) => field.key === 'name').label,
      h('input', {
        'data-testid': 'draft-name',
        'value': props.modelValue.name,
        'onInput': (event: Event) => emit('update:modelValue', { ...props.modelValue, name: (event.target as HTMLInputElement).value })
      })
    ])
  }
})
const Table = defineComponent({
  name: 'DashboardCrudTable',
  props: ['items', 'page', 'sort', 'meta'],
  emits: ['edit', 'update:page'],
  setup(props, { emit }) {
    return () => h('div', { 'data-testid': 'records' }, [
      h('span', `Page ${props.page}`),
      ...(props.items ?? []).map((item: { id: number, name: string }) => h('button', { onClick: () => emit('edit', item) }, item.name))
    ])
  }
})
const stubs = {
  UContainer: { template: '<main><slot /></main>' },
  UButton: Button,
  UInput: Input,
  UIcon: true,
  UCheckbox: true,
  USelect: true,
  USelectMenu: true,
  UModal: true,
  UBadge: true,
  UAlert: true,
  SmsChildSwitcher: true,
  DashboardCrudHeader: { props: ['title'], template: '<header>{{ title }}<slot name="header-actions" /></header>' },
  DashboardCrudTable: Table,
  DashboardCrudFormModal: { props: ['modalOpen', 'modalTitle'], template: '<section v-if="modalOpen" role="dialog"><h2>{{ modalTitle }}</h2><slot name="form" /></section>' },
  DashboardCrudForm: Form,
  DashboardCrudDetailModal: true,
  DashboardCrudDetail: true,
  DashboardCrudExcelImportModal: true
}
const student = { id: 11, name: '学生甲', studentNo: 'S011', classId: 7, status: 'active' }
const meta: TableMetaWithOptions = {
  table: 'students', label: '学生', icon: 'i-lucide-users', custom: false,
  features: { softDelete: false, search: ['name', 'studentNo'] },
  fields: [
    { key: 'name', label: '姓名', type: 'text', nullable: false, showInTable: true, showInForm: true, showInDetail: true, editable: true },
    { key: 'status', label: '状态', type: 'select', nullable: false, showInTable: true, showInForm: true, showInDetail: true, editable: true, options: [{ label: '在读', value: 'active' }] },
    { key: 'classId', label: '班级', type: 'relation', nullable: true, showInTable: true, showInForm: true, showInDetail: true, editable: true }
  ],
  relationOptions: { classId: [{ label: '七年级甲班', value: 7 }], status: [{ label: '在读', value: 'active' }] }
}
const wrappers: Array<{ unmount: () => void }> = []
let activeLocale: ReturnType<typeof ref<string>>

beforeEach(async () => {
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
  requestFetch.mockReset()
  auth.user = ref({ id: 1, role: { id: 1, name: 'admin', permissions: ['*'] } } as PublicUser)
  requestFetch.mockImplementation((url: string) => {
    if (url === '/api/dashboard/meta/students') return Promise.resolve(meta)
    if (url === '/api/dashboard/data/students/11') return Promise.resolve({ item: { ...student } })
    if (url.startsWith('/api/dashboard/data/students?')) {
      const page = Number(new URL(url, 'http://school.test').searchParams.get('page'))
      return Promise.resolve({ items: [{ ...student }], pagination: { page, pageSize: 10, total: 40, totalPages: 4 } })
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  wrappers.push(await mountSuspended(defineComponent({ setup() {
    activeLocale = useI18n().locale
    activeLocale.value = 'en'
    return () => h('div')
  } })))
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
})

describe('SMS CRUD pages', () => {
  it.each([
    ['students', 'classes'],
    ['classes', 'students']
  ])('keeps %s visible until the first %s rows resolve', async (previous, destination) => {
    const table = ref(previous)
    let resolveRows!: (result: unknown) => void
    let destinationReads = 0
    const rows = (name: string) => ({ items: [{ id: 1, name }], pagination: { page: 1, pageSize: 10, total: 1 } })
    requestFetch.mockImplementation((url: string) => {
      if (url.startsWith('/api/dashboard/meta/')) return Promise.resolve({ ...meta, table: url.split('/').at(-1) })
      if (url.startsWith(`/api/dashboard/data/${previous}?`)) return Promise.resolve(rows(previous))
      if (url.startsWith(`/api/dashboard/data/${destination}?`)) {
        destinationReads++
        return new Promise((resolve) => {
          resolveRows = resolve
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })
    const wrapper = await mountSuspended(defineComponent({
      setup: () => () => h(Suspense, null, { default: () => h(SmsCrudPage, { key: table.value, table: table.value }) })
    }), { global: { components: { DashboardCrudPage, DashboardCrudFilters }, stubs } })
    wrappers.push(wrapper)
    const record = () => wrapper.get('[data-testid="records"] button')
    await vi.waitFor(() => expect(record().text()).toBe(previous))
    const previousRow = record().element
    table.value = destination
    await vi.waitFor(() => expect(destinationReads).toBe(1))
    await flushPromises()
    expect(record().element).toBe(previousRow)
    resolveRows(rows(destination))
    await vi.waitFor(() => expect(record().text()).toBe(destination))
    expect(destinationReads).toBe(1)
  })

  it('keeps filters, pagination, data, and an unsaved editor while translating labels without requests', async () => {
    const wrapper = await mountSuspended(SmsCrudPage, {
      props: { table: 'students' },
      global: { components: { DashboardCrudPage, DashboardCrudFilters }, stubs }
    })
    wrappers.push(wrapper)
    await flushPromises()
    const filters = wrapper.findComponent(DashboardCrudFilters)
    filters.vm.$emit('update:filters', { search: '学生甲', classId: '7' })
    filters.vm.$emit('update:conditions', [{ logic: 'AND', field: 'status', op: 'eq', value: 'active' }])
    await flushPromises()
    // Let the real filter component finish its search debounce before counting
    // requests caused specifically by a locale change.
    await new Promise(resolve => setTimeout(resolve, 350))
    await flushPromises()
    const table = wrapper.findComponent(Table)
    table.vm.$emit('update:page', 3)
    await flushPromises()
    await table.find('button').trigger('click')
    await flushPromises()
    const editor = wrapper.find('[data-testid="draft-name"]')
    await editor.setValue('未保存的新名字')
    const host = wrapper.findComponent(DashboardCrudPage).vm.$
    const requestCount = requestFetch.mock.calls.length

    for (const locale of ['zh-CN', 'en']) {
      activeLocale.value = locale
      await flushPromises()
      expect(wrapper.findComponent(DashboardCrudPage).vm.$).toBe(host)
      expect(filters.props('filters')).toEqual({ search: '学生甲', classId: '7' })
      expect(filters.props('conditions')).toEqual([{ logic: 'AND', field: 'status', op: 'eq', value: 'active' }])
      expect(table.props('page')).toBe(3)
      expect(table.props('items')).toEqual([student])
      expect(wrapper.find('[data-testid="draft-name"]').element).toBe(editor.element)
      expect((editor.element as HTMLInputElement).value).toBe('未保存的新名字')
      expect(wrapper.findComponent(Form).props('meta').fields.find((field: { key: string }) => field.key === 'name').label).toBe(locale === 'zh-CN' ? '姓名' : 'Name')
      expect(wrapper.findComponent(Form).props('meta').relationOptions.status).toEqual([{ label: locale === 'zh-CN' ? '在读' : 'Enrolled', value: 'active' }])
      expect(wrapper.findComponent(Form).props('meta').relationOptions.classId).toEqual([{ label: '七年级甲班', value: 7 }])
      expect(requestFetch.mock.calls.length).toBe(requestCount)
      expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    }
  })
})
