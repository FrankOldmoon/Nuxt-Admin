import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useCookie, useRouter } from '#app'
import { useI18n, useLocalePath, useSwitchLocalePath } from '#imports'
import LanguageSelect from '../../../app/components/app/languageSelect.vue'

const { auth } = vi.hoisted(() => ({ auth: { user: null as unknown } }))
mockNuxtImport('useAuth', () => () => auth)
auth.user = ref({ id: 1, role: { name: 'admin', permissions: ['*'] } })
const wrappers: Array<{ unmount: () => void }> = []
const removeRoutes: Array<() => void> = []
// Nuxt test-utils starts with its test pages. Register the same locale route
// names used by the application so the real i18n router can exercise switching.
beforeAll(() => {
  const router = useRouter()
  for (const code of ['en', 'zh-CN']) {
    const prefix = code === 'en' ? '' : `/${code}`
    for (const [name, path] of [['sms', '/sms'], ['sms-chat-id', '/sms/chat/:id'], ['sms-students', '/sms/students']]) {
      removeRoutes.push(router.addRoute({ name: `${name}___${code}`, path: `${prefix}${path}`, component: { template: '<div />' } }))
    }
  }
})
afterEach(() => wrappers.splice(0).forEach(wrapper => wrapper.unmount()))
afterAll(() => removeRoutes.splice(0).forEach(remove => remove()))

const Dropdown = defineComponent({
  props: ['items'],
  setup(_, { slots }) { return () => h('div', slots.default?.()) }
})

describe('SMS localized navigation', () => {
  it('switches the same conversation without losing parameters, filters or fragment and saves the choice', async () => {
    const wrapper = await mountSuspended(LanguageSelect, {
      props: { codes: ['en', 'zh-CN'], showLabel: true },
      route: '/sms/chat/42?classId=8&filter=active&filter=pending#attendance',
      global: { stubs: { UDropdownMenu: Dropdown, UButton: { template: '<button><slot /></button>' } } }
    })
    wrappers.push(wrapper)
    const menu = wrapper.findComponent(Dropdown)
    const items = menu.props('items') as Array<{ label: string, onSelect: () => Promise<void> }>
    expect(items.map(item => item.label)).toEqual(['English', '简体中文'])
    await items[1]!.onSelect()
    const router = useRouter()
    expect(router.currentRoute.value.path).toBe('/zh-CN/sms/chat/42')
    expect(router.currentRoute.value.params.id).toBe('42')
    expect(router.currentRoute.value.query).toEqual({ classId: '8', filter: ['active', 'pending'] })
    expect(router.currentRoute.value.hash).toBe('#attendance')
    expect(useCookie('i18n_locale').value).toBe('zh-CN')
    await items[0]!.onSelect()
    expect(router.currentRoute.value.path).toBe('/sms/chat/42')
    expect(router.currentRoute.value.hash).toBe('#attendance')
    expect(useCookie('i18n_locale').value).toBe('en')
  })

  it('localizes SMS links with their query strings and keeps conversation history routes stable', async () => {
    let paths!: { student: string, conversation: string, switchBack: string }
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        const localePath = useLocalePath()
        const switchLocalePath = useSwitchLocalePath()
        const { locale } = useI18n()
        paths = {
          student: localePath('/sms/students?studentId=42#details', 'zh-CN'),
          conversation: localePath('/sms/chat/42', 'zh-CN'),
          switchBack: switchLocalePath('en')
        }
        return () => h('span', locale.value)
      }
    }), { route: '/zh-CN/sms/chat/42?studentId=42#details' })
    wrappers.push(wrapper)
    expect(paths).toEqual({
      student: '/zh-CN/sms/students?studentId=42#details',
      conversation: '/zh-CN/sms/chat/42',
      switchBack: '/sms/chat/42?studentId=42#details'
    })
  })
})
