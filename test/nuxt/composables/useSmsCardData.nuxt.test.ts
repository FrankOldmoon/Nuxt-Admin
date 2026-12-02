import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { clearNuxtData, useNuxtApp } from '#app'
import { hash } from 'ohash'
import { useSmsCardData } from '../../../modules/sms/app/composables/useSmsCardData'
import type { PublicUser } from '../../../app/types/auth'

const { auth } = vi.hoisted(() => ({ auth: { user: null as unknown as ReturnType<typeof ref<PublicUser | null>> } }))
mockNuxtImport('useAuth', () => () => auth)
mockNuxtImport('useRoute', () => () => ({ path: '/sms/chat/1' }))

const wrappers: Array<{ unmount: () => void }> = []
const actor = (id: number) => ({ id, role: undefined, permissions: [] })
const key = (id: number, classId: number) => `sms:card:${hash(actor(id))}:students:${hash({ path: '/sms/chat/1', scope: { classId } })}`

beforeEach(() => {
  clearNuxtData()
  auth.user = ref({ id: 1 } as PublicUser)
})
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  clearNuxtData()
})

async function mountCard(classId: number, load: () => Promise<{ name: string }>) {
  const wrapper = await mountSuspended(defineComponent({
    async setup() {
      const data = await useSmsCardData('students', load, { classId })
      return () => h('div', data.data.value?.name ?? '')
    }
  }))
  wrappers.push(wrapper)
  return wrapper
}

describe('SMS dynamic card hydration', () => {
  it('uses server payload for repeated lazy cards independent of component mount order', async () => {
    const app = useNuxtApp()
    app.payload.data[key(1, 8)] = { name: '8I students' }
    app.payload.data[key(1, 7)] = { name: '7I students' }
    const wasHydrating = app.isHydrating
    app.isHydrating = true
    const load = vi.fn()
    try {
      expect((await mountCard(7, load)).text()).toBe('7I students')
      expect((await mountCard(8, load)).text()).toBe('8I students')
      expect((await mountCard(7, load)).text()).toBe('7I students')
      expect(load).not.toHaveBeenCalled()
    } finally {
      app.isHydrating = wasHydrating
    }
  })

  it('does not reuse another actor’s card data for the same class', async () => {
    const app = useNuxtApp()
    app.payload.data[key(1, 8)] = { name: 'private actor 1 rows' }
    auth.user.value = { id: 2 } as PublicUser
    const load = vi.fn().mockResolvedValue({ name: 'actor 2 rows' })
    expect((await mountCard(8, load)).text()).toBe('actor 2 rows')
    expect(load).toHaveBeenCalledTimes(1)
  })
})
