import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearNuxtData, clearNuxtState, useNuxtApp } from '#app'
import { useI18n } from '#imports'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { flushPromises } from '@vue/test-utils'
import StudentTable from '../../../modules/sms/app/components/sms/StudentTable.vue'
import SmsLayout from '../../../modules/sms/app/layouts/sms.vue'
import TeacherTable from '../../../modules/sms/app/components/sms/TeacherTable.vue'
import ClassTable from '../../../modules/sms/app/components/sms/ClassTable.vue'
import type { PublicUser } from '../../../app/types/auth'
import { useChatRecord } from '../../../modules/sms/app/composables/useChatRecord'

// These cards use the shared form, but the rich editor is outside this interaction test.
vi.mock('../../../app/components/dashboard/crud/form.vue', () => ({
  default: { name: 'DashboardCrudForm', template: '<div />' }
}))

const { requestFetch, auth, permissions } = vi.hoisted(() => ({
  requestFetch: vi.fn(),
  auth: { user: null as unknown as ReturnType<typeof ref<PublicUser | null>> },
  permissions: { edit: true }
}))
mockNuxtImport('useAuth', () => () => auth)
// Mounted components have no Nuxt page outlet to publish route updates.
// Keep profile navigation reactive through a test-local Vue Router.
let profileRouter: ReturnType<typeof createRouter>
mockNuxtImport('useRouter', () => () => profileRouter ?? useNuxtApp().$router)
mockNuxtImport('useRoute', () => () => ({
  get query() { return (profileRouter ?? useNuxtApp().$router).currentRoute.value.query },
  get path() { return (profileRouter ?? useNuxtApp().$router).currentRoute.value.path },
  get hash() { return (profileRouter ?? useNuxtApp().$router).currentRoute.value.hash },
  get fullPath() { return (profileRouter ?? useNuxtApp().$router).currentRoute.value.fullPath }
}))
mockNuxtImport('useRequestFetch', () => () => requestFetch)
mockNuxtImport('useSmsPermission', () => () => ({ can: (_resource: string, action: string) => action === 'read' || permissions.edit }))

const Modal = defineComponent({
  props: { open: Boolean, title: String },
  setup(props, { slots }) {
    return () => props.open ? h('section', { 'role': 'dialog', 'aria-label': props.title }, [h('h2', props.title), slots.body?.()]) : null
  }
})
const Button = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('button', attrs, slots.default?.())
  }
})
const Form = defineComponent({
  name: 'DashboardCrudForm',
  props: ['modelValue', 'meta', 'errors'],
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('input', {
      'aria-label': '编辑姓名',
      'value': props.modelValue.name,
      'onInput': (event: Event) => emit('update:modelValue', { ...props.modelValue, name: (event.target as HTMLInputElement).value })
    })
  }
})
const stubs = {
  UModal: Modal,
  UButton: Button,
  UIcon: true,
  AppLanguageSelect: true,
  SmsConversationList: true,
  SmsCommandPalette: true,
  DashboardCrudForm: Form,
  DashboardCrudDetail: { props: ['item'], template: '<div>{{ item.name }}</div>' }
}
const wrappers: Array<{ unmount: () => void }> = []
const student = { id: 11, name: '学生甲', englishName: 'Student A', studentNo: 'S011', classId: 7, className: '7I', updatedAt: '2026-11-25T00:00:00Z' }

let activeLocale: ReturnType<typeof ref<string>>

beforeEach(async () => {
  profileRouter = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/sms/chat', component: { template: '<div />' } }]
  })
  await profileRouter.push('/sms/chat')
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
  requestFetch.mockReset()
  permissions.edit = true
  auth.user = ref({ id: 1, role: { id: 1, name: 'admin', permissions: ['*'] } } as PublicUser)
  vi.stubGlobal('$fetch', requestFetch)
  wrappers.push(await mountSuspended(defineComponent({ setup() {
    activeLocale = useI18n().locale
    activeLocale.value = 'en'
    return () => h('div')
  } })))
})
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
})

describe('SMS dynamic data card actions', () => {
  it('preserves the draft when switching language and returns to the card when direct editing is cancelled', async () => {
    requestFetch.mockImplementation((url: string) => {
      if (url === '/api/modules/sms/students') return Promise.resolve([student])
      if (url === '/api/dashboard/data/classes') return Promise.resolve({ items: [{ id: 7, name: '7I' }] })
      return Promise.resolve({ item: student })
    })
    const wrapper = await mountSuspended(StudentTable, { props: { studentId: 11 }, global: { stubs } })
    wrappers.push(wrapper)
    await wrapper.findAll('button').find(button => button.text() === 'Edit')!.trigger('click')
    await flushPromises()
    const input = wrapper.find('input[aria-label="编辑姓名"]')
    await input.setValue('未保存的修改')
    const requests = requestFetch.mock.calls.length
    activeLocale.value = 'zh-CN'
    await flushPromises()
    expect(wrapper.text()).toContain('查看表格')
    expect(wrapper.text()).toContain('保存')
    expect(wrapper.find('input[aria-label="编辑姓名"]').element).toBe(input.element)
    expect((input.element as HTMLInputElement).value).toBe('未保存的修改')
    expect(wrapper.text()).toContain('学生甲')
    activeLocale.value = 'en'
    await flushPromises()
    expect(wrapper.text()).toContain('View table')
    expect(wrapper.text()).toContain('Save')
    expect((input.element as HTMLInputElement).value).toBe('未保存的修改')
    expect(requestFetch.mock.calls.length).toBe(requests)
    await wrapper.get('[role="dialog"]').findAll('button').find(button => button.text() === 'Cancel')!.trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.get('table').text()).toContain('学生甲')
    expect(requestFetch.mock.calls.length).toBe(requests)

    await wrapper.findAll('button').find(button => button.text() === 'Edit')!.trigger('click')
    await flushPromises()
    expect((wrapper.get('input[aria-label="编辑姓名"]').element as HTMLInputElement).value).toBe(student.name)
  })

  it('keeps the student table mounted during a delayed refresh', async () => {
    requestFetch.mockResolvedValueOnce([student])
    const wrapper = await mountSuspended(StudentTable, { props: { studentId: 11 }, global: { stubs } })
    wrappers.push(wrapper)
    const table = wrapper.find('table').element
    let finish!: (value: unknown) => void
    requestFetch.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve
    }))
    await wrapper.findAll('button').find(button => button.text() === 'Refresh')!.trigger('click')
    expect(wrapper.find('table').element).toBe(table)
    expect(wrapper.text()).toContain('学生甲')
    finish([{ ...student, englishName: 'Updated name' }])
    await flushPromises()
    expect(wrapper.find('table').element).toBe(table)
    expect(wrapper.text()).toContain('Updated name')
  })

  it('keeps the filtered table open after viewing a row, editing it, and cancelling', async () => {
    requestFetch.mockImplementation((url: string) => {
      if (url === '/api/sms/profiles/students/11') return Promise.resolve({ label: student.name, fields: [], values: student, groups: [], links: [] })
      if (url === '/api/modules/sms/students') return Promise.resolve([student])
      if (url === '/api/dashboard/data/classes') return Promise.resolve({ items: [{ id: 7, name: '7I' }] })
      return Promise.resolve({ item: student })
    })
    const wrapper = await mountSuspended(SmsLayout, {
      slots: { default: () => h(StudentTable, { classId: 7, studentId: 11, cursor: 10, limit: 20 }) },
      global: { stubs }
    })
    wrappers.push(wrapper)
    expect(wrapper.text()).toContain('学生甲')
    expect(requestFetch).toHaveBeenCalledWith('/api/modules/sms/students', {
      query: { q: '', classId: 7, studentId: 11, cursor: 10, limit: 20 }
    })
    expect(requestFetch).toHaveBeenCalledTimes(1)
    await wrapper.findAll('button').find(button => button.text() === 'View table')!.trigger('click')
    const expandedTable = wrapper.get('[role="dialog"][aria-label="Students"]')
    await expandedTable.findAll('button').find(button => button.text() === 'View')!.trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.findAll('[role="dialog"]')).toHaveLength(2))
    const details = wrapper.findAll('[role="dialog"]').find(dialog => dialog.element !== expandedTable.element)!
    expect(details.text()).toContain(student.name)
    await details.findAll('button').find(button => button.text() === 'Edit')!.trigger('click')
    await wrapper.get('input[aria-label="编辑姓名"]').setValue('未保存的修改')
    await wrapper.findAll('button').find(button => button.text() === 'Cancel')!.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('[role="dialog"]').map(dialog => dialog.element)).toEqual([expandedTable.element]))
    expect(expandedTable.text()).toContain('学生甲')
    expect(requestFetch.mock.calls.some(([, options]) => options?.method)).toBe(false)
  })

  it('opens editing directly and saves only the chosen student through the checked record API', async () => {
    requestFetch.mockImplementation((url: string, options?: { method?: string, body?: Record<string, unknown> }) => {
      if (url === '/api/sms/students/11/awards') return Promise.resolve({ rows: [], more: false })
      if (url === '/api/modules/sms/students') return Promise.resolve([{ ...student }])
      if (url === '/api/dashboard/data/classes') return Promise.resolve({ items: [{ id: 7, name: '7I' }] })
      return Promise.resolve({ item: options?.method === 'PUT' ? { ...student, ...options.body } : { ...student } })
    })
    const wrapper = await mountSuspended(StudentTable, { props: { studentId: 11 }, global: { stubs } })
    wrappers.push(wrapper)
    await wrapper.findAll('button').find(button => button.text() === 'Edit')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('input[aria-label="编辑姓名"]').exists()).toBe(true)
    await wrapper.find('input[aria-label="编辑姓名"]').setValue('学生乙')
    await wrapper.findAll('button').find(button => button.text() === 'Save')!.trigger('click')
    await flushPromises()
    expect(requestFetch).toHaveBeenCalledWith('/api/dashboard/data/students/11', expect.objectContaining({
      method: 'PUT', body: expect.objectContaining({ name: '学生乙', studentNo: 'S011', classId: 7 }),
      headers: { 'X-Expected-Updated-At': student.updatedAt, 'Idempotency-Key': expect.any(String) }
    }))
    expect(wrapper.text()).toContain('学生乙')
    expect(wrapper.find('input[aria-label="编辑姓名"]').exists()).toBe(false)
  })

  it('does not display edit actions to a viewer without update permission', async () => {
    permissions.edit = false
    requestFetch.mockResolvedValue([student])
    const wrapper = await mountSuspended(StudentTable, { props: { classId: 7 }, global: { stubs } })
    wrappers.push(wrapper)
    expect(wrapper.findAll('button').some(button => button.text() === 'View')).toBe(true)
    expect(wrapper.findAll('button').some(button => button.text() === 'Edit')).toBe(false)
  })

  it('uses the teacher identity filters for the page and the expanded table pagination', async () => {
    requestFetch.mockResolvedValue({ items: [{ id: 5, userId: 25, name: '教师甲', employeeNo: 'T005' }], pagination: { total: 21, totalPages: 3 } })
    const wrapper = await mountSuspended(TeacherTable, { props: { teacherId: 5, userId: 25, limit: 10 }, global: { stubs } })
    wrappers.push(wrapper)
    expect(requestFetch).toHaveBeenCalledWith('/api/dashboard/data/teachers', { query: expect.objectContaining({ id: 5, userId: 25, page: 1, pageSize: 10 }) })
    await wrapper.findAll('button').find(button => button.text() === 'View table')!.trigger('click')
    await wrapper.find('[role="dialog"][aria-label="Teachers"]').findAll('button').find(button => button.text() === 'Next')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"][aria-label="Teachers"]').exists()).toBe(true)
    expect(requestFetch).toHaveBeenLastCalledWith('/api/dashboard/data/teachers', { query: expect.objectContaining({ id: 5, userId: 25, page: 2, pageSize: 10 }) })
    expect(wrapper.text()).toContain('Page 2 / 3')
  })

  it('opens a class profile and follows its student link', async () => {
    const row = { id: 7, name: '7I', gradeId: 1, academicYearId: 1, homeroom: '701', classTeacherNames: '班主任甲' }
    requestFetch.mockImplementation(async (url: string, options?: { query?: { include?: string } }) => {
      if (url === '/api/sms/profiles/classes/7') {
        expect(options?.query?.include).toBe('links')
        return { label: row.name, fields: [], values: row, groups: ['students'],
          links: [{ target: 'students', page: 1, rows: [{ id: student.id, label: student.name }], more: false }] }
      }
      if (url === '/api/sms/profiles/students/11') return { label: student.name, fields: [], values: student, groups: [], links: [] }
      return { items: [row], pagination: { total: 1, totalPages: 1 } }
    })
    const wrapper = await mountSuspended(SmsLayout, {
      slots: { default: () => h(ClassTable, { classId: 7 }) }, global: { stubs }
    })
    wrappers.push(wrapper)
    expect(wrapper.text()).toContain('701')
    await wrapper.findAll('button').find(button => button.text() === 'View')!.trigger('click')
    await flushPromises()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain(row.name)
    await dialog.findAll('button').find(button => button.text() === student.name)!.trigger('click')
    await flushPromises()
    expect(profileRouter.currentRoute.value.query.profile).toBe('students.11')
    expect(wrapper.get('[role="dialog"]').text()).toContain(student.name)
  })

  it('ignores an older detail response and refreshes a confirmed save without replacing the newly opened record', async () => {
    let resolveOldDetail!: (value: unknown) => void
    let resolveSave!: (value: unknown) => void
    const updated = vi.fn()
    let record!: ReturnType<typeof useChatRecord>
    requestFetch.mockImplementation((url: string, options?: { method?: string }) => {
      if (options?.method === 'PUT') return new Promise((resolve) => {
        resolveSave = resolve
      })
      if (url.endsWith('/11')) return new Promise((resolve) => {
        resolveOldDetail = resolve
      })
      return Promise.resolve({ item: { id: 22, name: '学生乙' } })
    })
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        record = useChatRecord({ table: 'students', fallbackError: '详情失败', onSaved: updated })
        return () => h('div', String(record.selected.value?.name ?? ''))
      }
    }))
    wrappers.push(wrapper)
    const oldDetail = record.open(11)
    await record.open(22)
    resolveOldDetail({ item: { id: 11, name: '迟到的学生甲' } })
    await oldDetail
    expect(record.selected.value?.id).toBe(22)

    const pendingSave = record.save({ name: '学生乙改名' })
    const nextDetail = record.open(11)
    resolveOldDetail({ item: { id: 11, name: '学生甲' } })
    await nextDetail
    resolveSave({ item: { id: 22, name: '学生乙改名' } })
    await pendingSave
    expect(record.selected.value).toEqual({ id: 11, name: '学生甲' })
    expect(updated).toHaveBeenCalledExactlyOnceWith({ id: 22, name: '学生乙改名' }, 22)
    expect(record.saving.value).toBe(false)
  })

  it('coalesces double clicks and confirms a lost student-save response with the original intent and version', async () => {
    let record!: ReturnType<typeof useChatRecord>
    let finishRead!: (value: unknown) => void
    const updated = vi.fn()
    const seenKeys = new Set<string>()
    let attempts = 0
    requestFetch.mockImplementation((_url: string, options?: { method: string, headers: Record<string, string>, body: unknown }) => {
      if (!options?.method) return new Promise((resolve) => {
        finishRead = resolve
      })
      seenKeys.add(options.headers['Idempotency-Key']!)
      expect(options.headers['X-Expected-Updated-At']).toBe(student.updatedAt)
      expect(options.body).toEqual({ name: 'New name' })
      if (++attempts <= 2) throw new Error('Response lost')
      return Promise.resolve({ item: { ...student, name: 'New name' }, committed: true, replayed: true })
    })
    wrappers.push(await mountSuspended(defineComponent({
      setup() {
        record = useChatRecord({ table: 'students', fallbackError: '详情失败', onSaved: updated })
        return () => h('div')
      }
    })))
    const first = record.open(11)
    await record.open(11)
    expect(requestFetch).toHaveBeenCalledTimes(1)
    finishRead({ item: student })
    await first
    const write = record.save({ name: 'New name' })
    await record.save({ name: 'Second click' })
    await write
    expect(record.unconfirmed.value).toBe(true)
    expect(updated).not.toHaveBeenCalled()
    await record.save({})
    expect(record.unconfirmed.value).toBe(false)
    expect(seenKeys.size).toBe(1)
    expect(record.selected.value?.name).toBe('New name')
    expect(updated).toHaveBeenCalledTimes(1)
  })

  it('recovers a failed detail read in the same student editor without sending a write', async () => {
    let reads = 0
    requestFetch.mockImplementation((url: string) => {
      if (url.endsWith('/students')) return Promise.resolve([student])
      if (url.endsWith('/classes')) return Promise.resolve({ items: [] })
      return ++reads === 1 ? Promise.reject(new Error('Timed out')) : Promise.resolve({ item: student })
    })
    const wrapper = await mountSuspended(StudentTable, { props: { studentId: 11 }, global: { stubs } })
    wrappers.push(wrapper)
    await wrapper.findAll('button').find(button => button.text() === 'Edit')!.trigger('click')
    await flushPromises()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain('Timed out')
    expect(dialog.text()).not.toContain('Save')
    await dialog.findAll('button').find(button => button.text() === 'Retry')!.trigger('click')
    await flushPromises()
    expect((dialog.get('input').element as HTMLInputElement).value).toBe(student.name)
    expect(requestFetch.mock.calls.some(([, options]) => options?.method)).toBe(false)
  })
})
