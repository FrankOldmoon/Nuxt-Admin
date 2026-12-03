import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { clearNuxtData, clearNuxtState, useNuxtApp } from '#app'
import { useSmsChildren } from '../../../modules/sms/app/composables/useSmsChildren'
import type { SmsGuardianChild } from '../../../modules/sms/app/composables/useSmsChildren'
import type { PublicUser } from '../../../app/types/auth'

const { requestFetch, auth } = vi.hoisted(() => ({
  requestFetch: vi.fn(),
  auth: { user: null as unknown as ReturnType<typeof ref<PublicUser | null>> }
}))

mockNuxtImport('useAuth', () => () => auth)
mockNuxtImport('useRequestFetch', () => () => requestFetch)

const user = (id: number, role = 'guardian') => ({
  id,
  role: { id: role === 'guardian' ? 4 : 3, name: role, permissions: ['sms.students.read'] }
}) as PublicUser

const children: SmsGuardianChild[] = [
  { id: 11, name: '关联子女一', studentNo: 'S011', classId: 7, className: '7I', status: 'active' },
  { id: 22, name: '关联子女二', studentNo: 'S022', classId: 8, className: '8I', status: 'active' }
]
const wrappers: Array<{ unmount: () => void }> = []

async function mountSelection() {
  let selection!: ReturnType<typeof useSmsChildren>
  const wrapper = await mountSuspended(defineComponent({
    async setup() {
      selection = useSmsChildren()
      await selection.ready
      return () => h('div', selection.selectedChild.value?.name ?? '没有关联子女')
    }
  }))
  wrappers.push(wrapper)
  return { wrapper, selection }
}

beforeEach(() => {
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
  document.cookie = 'sms-child-1=; Max-Age=0; Path=/'
  requestFetch.mockReset()
  auth.user = ref<PublicUser | null>(user(1))
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  clearNuxtData(key => key.startsWith('sms:'))
  clearNuxtState(key => key.startsWith('sms:'))
  document.cookie = 'sms-child-1=; Max-Age=0; Path=/'
})

describe('SMS guardian selection during initial rendering', () => {
  it('renders a linked child from the cookie and only accepts linked children when switching', async () => {
    document.cookie = 'sms-child-1=22; Path=/'
    requestFetch.mockResolvedValue(children)
    const { wrapper, selection } = await mountSelection()

    expect(wrapper.text()).toBe('关联子女二')
    expect(selection.selectedId.value).toBe(22)
    expect(requestFetch).toHaveBeenCalledExactlyOnceWith('/api/modules/sms/guardian/children')

    selection.selectedId.value = 11
    await nextTick()
    expect(wrapper.text()).toBe('关联子女一')

    selection.selectedId.value = 9999
    await nextTick()
    expect(selection.selectedId.value).toBe(11)
    expect(selection.selectedChild.value).toEqual(children[0])
    expect(requestFetch).toHaveBeenCalledTimes(1)
  })

  it('falls back to the first linked child when the supplied cookie is outside the guardian scope', async () => {
    document.cookie = 'sms-child-1=9999; Path=/'
    requestFetch.mockResolvedValue(children)
    const { wrapper, selection } = await mountSelection()

    expect(wrapper.text()).toBe('关联子女一')
    expect(selection.selectedId.value).toBe(11)
    expect(selection.children.value).toEqual(children)
    expect(selection.children.value.some(child => child.id === 9999)).toBe(false)
  })

  it('reuses the SSR payload for the page and selector without another children request', async () => {
    const nuxtApp = useNuxtApp()
    nuxtApp.payload.data['sms:children:1'] = children
    document.cookie = 'sms-child-1=22; Path=/'
    const wasHydrating = nuxtApp.isHydrating
    nuxtApp.isHydrating = true
    try {
      const page = await mountSelection()
      const selector = await mountSelection()
      expect(page.wrapper.text()).toBe('关联子女二')
      expect(selector.wrapper.text()).toBe('关联子女二')
      expect(requestFetch).not.toHaveBeenCalled()

      selector.selection.selectedId.value = 11
      await nextTick()
      expect(page.selection.selectedId.value).toBe(11)
      expect(page.wrapper.text()).toBe('关联子女一')
      expect(requestFetch).not.toHaveBeenCalled()
    } finally {
      nuxtApp.isHydrating = wasHydrating
    }
  })

  it('shares the already loaded child list with a subsequently mounted selector', async () => {
    requestFetch.mockResolvedValue(children)
    const page = await mountSelection()
    const selector = await mountSelection()
    expect(page.selection.children.value).toEqual(children)
    expect(selector.selection.children.value).toEqual(children)
    expect(requestFetch).toHaveBeenCalledTimes(1)
  })

  it('does not request guardian data or select a cookie value for a teacher', async () => {
    auth.user.value = user(1, 'teacher')
    document.cookie = 'sms-child-1=22; Path=/'
    const { wrapper, selection } = await mountSelection()
    expect(wrapper.text()).toBe('没有关联子女')
    expect(selection.children.value).toEqual([])
    expect(selection.selectedId.value).toBeNull()
    expect(requestFetch).not.toHaveBeenCalled()
  })
})
