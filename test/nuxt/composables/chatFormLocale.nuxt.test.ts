import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import { useI18n, useRouter } from '#imports'
import ChatFormCard from '../../../app/components/chat/ChatFormCard.vue'
import { localizeSmsForm } from '../../../modules/sms/app/utils/localizeSmsForm'
import { smsTranslate } from '../../../modules/sms/app/utils/smsLocale'
import type { SmsFormDescriptor } from '../../../modules/sms/app/composables/useSmsChat'

const wrappers: Array<{ unmount: () => void }> = []
const removeRoutes: Array<() => void> = []
beforeAll(() => {
  const router = useRouter()
  for (const code of ['en', 'zh-CN']) {
    removeRoutes.push(router.addRoute({ name: `sms___${code}`, path: code === 'en' ? '/sms' : `/${code}/sms`, component: { template: '<div />' } }))
  }
})
afterEach(() => wrappers.splice(0).forEach(wrapper => wrapper.unmount()))
afterAll(() => removeRoutes.splice(0).forEach(remove => remove()))

async function mountForm() {
  let changeLocale!: (code: 'en' | 'zh-CN') => Promise<void>
  const initial = ref<Record<string, unknown>>({ name: 'Original', amount: 1 })
  const raw: SmsFormDescriptor = {
    submitLabel: '保存修改', fields: [
      { key: 'name', label: '姓名', type: 'text', required: true },
      { key: 'amount', label: '金额', type: 'number', validation: { min: 1 } },
      { key: 'status', label: '状态', type: 'select', options: [{ label: '已通过', value: 'approved' }] },
      { key: 'studentId', label: '学生', type: 'select', options: [{ label: '姓名', value: 42 }] }
    ]
  }
  const wrapper = await mountSuspended(defineComponent({
    async setup() {
      const { locale, loadLocaleMessages } = useI18n()
      await loadLocaleMessages('en')
      await loadLocaleMessages('zh-CN')
      locale.value = 'en'
      changeLocale = async (code) => {
        locale.value = code
        await nextTick()
      }
      const schema = computed(() => localizeSmsForm(raw, message => smsTranslate(locale.value, message)))
      return () => h(ChatFormCard, { schema: schema.value, initial: initial.value })
    }
  }), {
    global: { stubs: { UIcon: true, UButton: { props: ['type'], template: '<button :type="type"><slot /></button>' } } }
  })
  wrappers.push(wrapper)
  return { wrapper, changeLocale, initial }
}

describe('chat form language changes', () => {
  it('keeps unfinished values, typed enum values and real relationship labels through a language change', async () => {
    const { wrapper, changeLocale } = await mountForm()
    await wrapper.get('#chat-form-name').setValue('张三的草稿')
    await wrapper.get('#chat-form-amount').setValue('25')
    await wrapper.get('#chat-form-status').setValue('approved')
    await wrapper.get('#chat-form-studentId').setValue('42')
    expect(wrapper.text()).toContain('Save changes')
    expect(wrapper.get('#chat-form-studentId').text()).toContain('姓名')
    await changeLocale('zh-CN')
    expect(wrapper.text()).toContain('保存修改')
    expect((wrapper.get('#chat-form-name').element as HTMLInputElement).value).toBe('张三的草稿')
    await changeLocale('en')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.findComponent(ChatFormCard).emitted('submit')?.[0]?.[0]).toEqual({ name: '张三的草稿', amount: 25, status: 'approved', studentId: 42 })
  })

  it('updates existing validation messages in the selected language and resets only when initial values change', async () => {
    const { wrapper, changeLocale, initial } = await mountForm()
    await wrapper.get('#chat-form-name').setValue('')
    await wrapper.get('#chat-form-amount').setValue('0')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('Please enter Name')
    expect(wrapper.text()).toContain('must be at least 1')
    await changeLocale('zh-CN')
    expect(wrapper.text()).toContain('请填写姓名')
    expect(wrapper.text()).toContain('不能小于 1')
    expect((wrapper.get('#chat-form-amount').element as HTMLInputElement).value).toBe('0')
    initial.value = { name: 'New record', amount: 12 }
    await nextTick()
    expect((wrapper.get('#chat-form-name').element as HTMLInputElement).value).toBe('New record')
    expect(wrapper.text()).not.toContain('请填写姓名')
  })
})
