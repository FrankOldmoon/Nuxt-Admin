import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { clearNuxtData, useNuxtApp } from '#app'
import { useSmsChat, useSmsConversations } from '../../../modules/sms/app/composables/useSmsChat'
import { useAgentComponents } from '../../../app/composables/useAgentComponents'
import type { PublicUser } from '../../../app/types/auth'

const { requestFetch, auth } = vi.hoisted(() => ({
  requestFetch: vi.fn(),
  auth: { user: null as unknown as ReturnType<typeof ref<PublicUser | null>> }
}))

mockNuxtImport('useAuth', () => () => auth)
mockNuxtImport('useRequestFetch', () => () => requestFetch)

const user = (id: number) => ({
  id,
  role: { id: 1, name: 'teacher', permissions: ['sms.students.read'] }
}) as PublicUser

const history = (id: number, content: string) => ({
  id,
  title: `Conversation ${id}`,
  messages: [{ role: 'assistant', content }]
})

const wrappers: Array<{ unmount: () => void }> = []

beforeEach(() => {
  clearNuxtData()
  requestFetch.mockReset()
  auth.user = ref<PublicUser | null>(user(1))
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  clearNuxtData()
})

describe('SMS initial chat data', () => {
  it('loads history before rendering and restores a pending approval without a write', async () => {
    requestFetch.mockResolvedValue({
      ...history(7, '请确认'),
      messages: [{ role: 'assistant', content: '请确认', ui: { kind: 'approval', batchId: 'approval-7', calls: [] } }]
    })
    let chat!: ReturnType<typeof useSmsChat>
    const wrapper = await mountSuspended(defineComponent({
      async setup() {
        chat = useSmsChat(ref(7))
        await chat.ready
        return () => h('div', chat.messages.value.map(message => message.content).join(''))
      }
    }))
    wrappers.push(wrapper)

    expect(wrapper.text()).toBe('请确认')
    expect(chat.pendingApproval.value?.batchId).toBe('approval-7')
    expect(requestFetch).toHaveBeenCalledTimes(1)
    expect(requestFetch).toHaveBeenCalledWith('/api/agent/conversations/7', { signal: expect.any(AbortSignal) })
    await chat.init()
    expect(requestFetch).toHaveBeenCalledTimes(1)
  })

  it('reuses the SSR history payload on hydration without fetching it again', async () => {
    const nuxtApp = useNuxtApp()
    const actor = JSON.stringify([1, 1, ['sms.students.read']])
    nuxtApp.payload.data[`sms:chat:${actor}:8`] = {
      actor,
      conversationId: 8,
      conversation: history(8, '首屏历史')
    }
    const wasHydrating = nuxtApp.isHydrating
    nuxtApp.isHydrating = true
    try {
      const wrapper = await mountSuspended(defineComponent({
        async setup() {
          const chat = useSmsChat(ref(8))
          await chat.ready
          return () => h('div', chat.messages.value.map(message => message.content).join(''))
        }
      }))
      wrappers.push(wrapper)
      expect(wrapper.text()).toBe('首屏历史')
      expect(requestFetch).not.toHaveBeenCalled()
    } finally {
      nuxtApp.isHydrating = wasHydrating
    }
  })

  it('clears a previous conversation immediately and ignores its late chat response', async () => {
    let resolveSend!: (value: unknown) => void
    let resolveHistory!: (value: unknown) => void
    requestFetch.mockImplementation((url: string) => {
      if (url === '/api/agent/conversations/7') return Promise.resolve(history(7, '旧会话'))
      if (url === '/api/agent/conversations/9') {
        return new Promise((resolve) => {
          resolveHistory = resolve
        })
      }
      return new Promise((resolve) => {
        resolveSend = resolve
      })
    })
    const conversationId = ref(7)
    let chat!: ReturnType<typeof useSmsChat>
    const wrapper = await mountSuspended(defineComponent({
      async setup() {
        chat = useSmsChat(conversationId)
        await chat.ready
        return () => h('div', chat.messages.value.map(message => message.content).join(''))
      }
    }))
    wrappers.push(wrapper)

    const sending = chat.send('旧会话中的消息')
    conversationId.value = 9
    expect(chat.messages.value).toEqual([])
    await vi.waitFor(() => expect(resolveHistory).toBeTypeOf('function'))
    resolveSend({ conversationId: 7, status: 'completed', message: { role: 'assistant', content: '迟到的旧回复' }, toolCalls: [] })
    await sending
    expect(chat.messages.value).toEqual([])

    resolveHistory(history(9, '新会话'))
    await vi.waitFor(() => expect(chat.messages.value[0]?.content).toBe('新会话'))
    expect(chat.currentId.value).toBe(9)
    expect(chat.messages.value).toHaveLength(1)
  })

  it('hides previous-account history, list and catalog while new requests are pending', async () => {
    requestFetch.mockImplementation((url: string) => {
      if (url === '/api/agent/conversations/7') return Promise.resolve(history(7, '账号一的历史'))
      if (url === '/api/agent/conversations') return Promise.resolve({ items: [{ id: 7, title: '账号一的会话' }] })
      return Promise.resolve({ components: [{ id: 'sms.student-table', interactions: { detail: true, edit: false } }] })
    })
    let chat!: ReturnType<typeof useSmsChat>
    let list!: ReturnType<typeof useSmsConversations>
    let catalog!: ReturnType<typeof useAgentComponents>
    const wrapper = await mountSuspended(defineComponent({
      async setup() {
        chat = useSmsChat(ref(7))
        list = useSmsConversations()
        catalog = useAgentComponents({ server: true })
        await Promise.all([chat.ready, list.ready, catalog.ready])
        return () => h('div')
      }
    }))
    wrappers.push(wrapper)
    expect(chat.messages.value).toHaveLength(1)
    expect(list.items.value).toHaveLength(1)
    expect(catalog.loaded.value).toBe(true)

    requestFetch.mockImplementation(() => new Promise(() => {}))
    auth.user.value = user(2)
    expect(chat.messages.value).toEqual([])
    expect(list.items.value).toEqual([])
    expect(catalog.components.value).toEqual([])
    expect(catalog.loaded.value).toBe(false)
    await nextTick()
    expect(chat.messages.value).toEqual([])
  })

  it('does not create a conversation when rendering an empty chat', async () => {
    const wrapper = await mountSuspended(defineComponent({
      async setup() {
        const chat = useSmsChat(ref(null))
        await chat.ready
        return () => h('div', chat.title.value)
      }
    }))
    wrappers.push(wrapper)
    expect(wrapper.text()).toBe('新对话')
    expect(requestFetch).not.toHaveBeenCalled()
  })
})
