import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { clearNuxtData, clearNuxtState } from '#app'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import AttendanceRoster from '../../../modules/sms/app/components/sms/AttendanceRoster.vue'
import GradeEntrySheet from '../../../modules/sms/app/components/sms/GradeEntrySheet.vue'
import LeaveTable from '../../../modules/sms/app/components/sms/LeaveTable.vue'
import TimetableGrid from '../../../modules/sms/app/components/sms/TimetableGrid.vue'
import { useSmsCardRefresh } from '../../../modules/sms/app/composables/useSmsCardRefresh'
import { smsTranslate } from '../../../modules/sms/app/utils/smsLocale'
import type { PublicUser } from '../../../app/types/auth'

vi.mock('../../../app/components/dashboard/crud/form.vue', () => ({
  default: { name: 'DashboardCrudForm', template: '<div />' }
}))

const { requestFetch, auth, locale } = vi.hoisted(() => ({
  requestFetch: vi.fn(),
  auth: { user: null as unknown as ReturnType<typeof ref<PublicUser | null>> },
  locale: { current: null as unknown as ReturnType<typeof ref<string>> }
}))
mockNuxtImport('useAuth', () => () => auth)
mockNuxtImport('useRequestFetch', () => () => requestFetch)
mockNuxtImport('useSmsPermission', () => () => ({ can: () => true }))
mockNuxtImport('useSmsLocale', () => () => ({
  s: (message: string, params?: Record<string, unknown>) => smsTranslate(locale.current.value, message, params),
  dateLocale: computed(() => locale.current.value === 'zh-CN' ? 'zh-CN' : 'en-GB')
}))

const Button = defineComponent({
  inheritAttrs: false,
  props: ['loading'],
  setup(_, { attrs, slots }) {
    return () => h('button', attrs, slots.default?.())
  }
})
const stubs = { UButton: Button, UIcon: true, UModal: true, SmsRecordDialog: true, SmsStudentTable: true }
const wrappers: Array<{ unmount: () => void }> = []
const classes = [{ id: 7, name: '7I' }, { id: 8, name: '8I' }, { id: 9, name: '9I' }]
const roster = (classId = 7, studentName = 'Alice') => ({
  classId, className: `${classId}I`, date: '2026-11-25', session: 'full_day',
  rows: [{ studentId: classId * 10, studentName, studentNo: `S${classId}`, recordId: null, status: null, remark: null }]
})
const sheet = (id = 1, studentName = 'Alice') => ({
  exam: { id, name: `Exam ${id}`, className: '7I', subjectName: 'Maths', examDate: '2026-11-25', fullScore: 100, status: 'draft' },
  rows: [{ studentId: id * 10, studentName, studentNo: `S${id}`, scoreId: id, score: 50, absent: false, remark: null }]
})
const leave = {
  id: 21, studentId: 70, studentName: 'Alice', studentNo: 'S7', className: '7I', type: 'sick',
  startAt: '2026-11-25T08:00:00Z', endAt: '2026-11-25T16:00:00Z', days: 1, reason: 'Fever', status: 'pending', decisionNote: null
}
const entry = { id: 1, classId: 7, className: '7I', subjectName: 'Maths', teacherName: 'Ms Chan', weekday: 1, periodNo: 1, room: '701', status: 'published' }
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
  requestFetch.mockReset()
  auth.user = ref({ id: 1, role: { id: 1, name: 'admin', permissions: ['*'] } } as PublicUser)
  locale.current = ref('en')
})
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
})

describe('SMS cards retain server-loaded data while refreshing', () => {
  it('uses the initial default class without a second fetch and keeps attendance rows mounted during refresh', async () => {
    const pending = deferred<ReturnType<typeof roster>>()
    let rosterRequests = 0
    requestFetch.mockImplementation((url: string) => {
      if (url === '/api/dashboard/data/classes') return Promise.resolve({ items: classes })
      return ++rosterRequests === 1 ? Promise.resolve(roster()) : pending.promise
    })
    const wrapper = await mountSuspended(AttendanceRoster, { props: { date: '2026-11-25' }, global: { stubs } })
    wrappers.push(wrapper)
    await flushPromises()
    expect(rosterRequests).toBe(1)
    const attendance = wrapper.find('select[aria-label="Attendance status for Alice"]')
    const originalElement = attendance.element
    await wrapper.findAll('button').find(button => button.text() === 'Refresh')!.trigger('click')
    expect(wrapper.find('select[aria-label="Attendance status for Alice"]').element).toBe(originalElement)
    expect(attendance.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Updating data…')
    pending.resolve(roster())
    await flushPromises()
    expect(attendance.attributes('disabled')).toBeUndefined()
    expect(rosterRequests).toBe(2)

    // Validation failures must not lock the editor or be misreported as failed fetches.
    await wrapper.findAll('button').find(button => button.text() === 'Save attendance')!.trigger('click')
    expect(wrapper.text()).toContain('No changes to save')
    expect(attendance.attributes('disabled')).toBeUndefined()
  })

  it('ignores an older class response without resetting the selector or issuing a request loop', async () => {
    const older = deferred<ReturnType<typeof roster>>()
    const newest = deferred<ReturnType<typeof roster>>()
    requestFetch.mockImplementation((url: string, options?: { query?: { classId?: number } }) => {
      if (url === '/api/dashboard/data/classes') return Promise.resolve({ items: classes })
      if (options?.query?.classId === 8) return older.promise
      if (options?.query?.classId === 9) return newest.promise
      return Promise.resolve(roster())
    })
    const wrapper = await mountSuspended(AttendanceRoster, { props: { classId: 7, date: '2026-11-25' }, global: { stubs } })
    wrappers.push(wrapper)
    const selector = wrapper.find('select[aria-label="Class"]')
    await selector.setValue('8')
    expect(wrapper.text()).toContain('Alice')
    await selector.setValue('9')
    newest.resolve(roster(9, 'Carol'))
    await flushPromises()
    older.resolve(roster(8, 'Bob'))
    await flushPromises()
    expect((selector.element as HTMLSelectElement).value).toBe('9')
    expect(wrapper.text()).toContain('Carol')
    expect(wrapper.text()).not.toContain('Bob')
    expect(requestFetch.mock.calls.filter(([url]) => url.endsWith('/roster'))).toHaveLength(3)
  })

  it('writes only changed attendance and checks the roster once when the response is lost', async () => {
    let writes = 0
    const before = roster()
    const unchanged = { ...before.rows[0]!, studentId: 77, studentName: 'Bob', status: 'present' }
    requestFetch.mockImplementation((url: string, options?: { method: string, body: { entries: unknown[] } }) => {
      if (url.endsWith('/classes')) return Promise.resolve({ items: classes })
      if (options?.method === 'POST') {
        writes++
        expect(options.body.entries).toEqual([{ studentId: 70, status: 'late' }])
        return Promise.reject(new Error('Reply lost after commit'))
      }
      return Promise.resolve({ ...before, rows: [{ ...before.rows[0], status: writes ? 'late' : null }, unchanged] })
    })
    const wrapper = await mountSuspended(AttendanceRoster, { props: { classId: 7, date: '2026-11-25' }, global: { stubs } })
    wrappers.push(wrapper)
    await wrapper.get('select[aria-label="Attendance status for Alice"]').setValue('late')
    await wrapper.findAll('button').find(button => button.text() === 'Save attendance')!.trigger('click')
    await flushPromises()
    expect(writes).toBe(1)
    expect(requestFetch.mock.calls.filter(([url]) => url.endsWith('/roster'))).toHaveLength(2)
    expect(wrapper.text()).toContain('The records match your submitted changes')
  })

  it('keeps the grade inputs mounted but disables stale writes until the selected exam has loaded', async () => {
    const pending = deferred<ReturnType<typeof sheet>>()
    requestFetch.mockImplementation((url: string, options?: { method?: string, query?: { examId: number } }) => {
      if (options?.method === 'POST') return Promise.resolve({ created: 0, corrected: 1 })
      return options?.query?.examId === 2 ? pending.promise : Promise.resolve(sheet())
    })
    const wrapper = await mountSuspended(GradeEntrySheet, { props: { examId: 1 }, global: { stubs } })
    wrappers.push(wrapper)
    const input = wrapper.find('input[type="number"]')
    const originalElement = input.element
    await input.setValue(60)
    await wrapper.setProps({ examId: 2 })
    expect(wrapper.find('input[type="number"]').element).toBe(originalElement)
    expect(input.attributes('disabled')).toBeDefined()
    const save = wrapper.findAll('button').find(button => button.text() === 'Save scores')!
    expect(save.attributes('disabled')).toBeDefined()
    await save.trigger('click')
    expect(requestFetch.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
    pending.resolve(sheet(2, 'Bob'))
    await flushPromises()
    const newInput = wrapper.find('input[aria-label="Score for Bob"]')
    expect(newInput.attributes('disabled')).toBeUndefined()
    await newInput.setValue(70)
    await save.trigger('click')
    await flushPromises()
    expect(requestFetch).toHaveBeenCalledWith('/api/modules/sms/scores', expect.objectContaining({
      method: 'POST', body: { examId: 2, entries: [{ studentId: 20, score: 70, absent: false }] }
    }))
    expect(wrapper.text()).toContain('Saved: 0 added, 1 corrected')
    locale.current.value = 'zh-CN'
    await nextTick()
    expect(wrapper.text()).toContain('已保存：新增 0 条，更正 1 条')
  })

  it('preserves leave results and disables approval when the new filter fails, then allows a retry', async () => {
    const pending = deferred<typeof leave[]>()
    let calls = 0
    requestFetch.mockImplementation(() => ++calls === 1 ? Promise.resolve([leave]) : pending.promise)
    const wrapper = await mountSuspended(LeaveTable, { global: { stubs } })
    wrappers.push(wrapper)
    const originalTable = wrapper.find('table').element
    await wrapper.findAll('button').find(button => button.text() === 'Alice')!.trigger('click')
    await wrapper.find('select[aria-label="Leave status"]').setValue('approved')
    expect(wrapper.find('table').element).toBe(originalTable)
    const approve = wrapper.findAll('button').find(button => button.text() === 'Approve')!
    expect(approve.attributes('disabled')).toBeDefined()
    pending.reject(new Error('Network unavailable'))
    await flushPromises()
    expect(wrapper.find('table').element).toBe(originalTable)
    expect(wrapper.text()).toContain('Update failed. Showing the previous result: Network unavailable')
    expect(approve.attributes('disabled')).toBeDefined()
    await approve.trigger('click')
    expect(requestFetch.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
    requestFetch.mockResolvedValue([{ ...leave, status: 'approved' }])
    await wrapper.findAll('button').find(button => button.text() === 'Retry')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Network unavailable')
    expect(wrapper.findAll('button').some(button => button.text() === 'Approve')).toBe(false)
  })

  it('keeps timetable rows while filtering and switches translated labels without refetching', async () => {
    const pending = deferred<typeof entry[]>()
    let timetableRequests = 0
    requestFetch.mockImplementation((url: string) => {
      if (url === '/api/dashboard/data/classes') return Promise.resolve({ items: classes })
      return ++timetableRequests === 1 ? Promise.resolve([entry]) : pending.promise
    })
    const wrapper = await mountSuspended(TimetableGrid, { props: { classId: 7 }, global: { stubs } })
    wrappers.push(wrapper)
    expect(wrapper.text()).toContain('Monday')
    expect(wrapper.text()).toContain('Period 1')
    const originalRow = wrapper.findAll('p').find(node => node.text() === 'Monday')!.element
    await wrapper.find('select[aria-label="Timetable status"]').setValue('draft')
    expect(wrapper.findAll('p').find(node => node.text() === 'Monday')!.element).toBe(originalRow)
    expect(wrapper.text()).toContain('Maths')
    locale.current.value = 'zh-CN'
    await nextTick()
    expect(wrapper.text()).toContain('周一')
    expect(wrapper.text()).toContain('第1节')
    expect(wrapper.text()).toContain('Maths')
    pending.resolve([{ ...entry, subjectName: 'Science', status: 'draft' }])
    await flushPromises()
    locale.current.value = 'en'
    await nextTick()
    expect(wrapper.text()).toContain('Monday')
    expect(wrapper.text()).toContain('Science')
    expect(timetableRequests).toBe(2)
  })
})

describe('SMS refresh concurrency', () => {
  it('aborts superseded requests, ignores their results, and never applies a result after unmount', async () => {
    const queries = ref(1)
    const first = deferred<string>()
    const second = deferred<string>()
    const third = deferred<string>()
    const apply = vi.fn()
    const request = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise)
    let card!: ReturnType<typeof useSmsCardRefresh<string, { id: number }>>
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        card = useSmsCardRefresh(() => ({ id: queries.value }), { request, apply, errorMessage: String, initialData: true })
        return () => h('div')
      }
    }))
    const firstRun = card.refresh()
    const firstSignal = request.mock.calls[0]![1] as AbortSignal
    queries.value = 2
    expect(firstSignal.aborted).toBe(true)
    expect(card.canAct.value).toBe(false)
    await nextTick()
    second.resolve('new result')
    await flushPromises()
    first.resolve('old result')
    await firstRun
    expect(apply).toHaveBeenCalledExactlyOnceWith('new result')
    expect(card.canAct.value).toBe(true)
    const thirdRun = card.refresh()
    wrapper.unmount()
    expect((request.mock.calls[2]![1] as AbortSignal).aborted).toBe(true)
    third.resolve('after unmount')
    await thirdRun
    expect(apply).toHaveBeenCalledTimes(1)
  })
})
