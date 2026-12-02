import { describe, expect, it } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import { schoolEntryDestination } from '../../../app/middleware/school-entry.global'

function visit(path: string, saved?: string | null, query: Record<string, string | string[]> = {}, hash = '') {
  const route = { path, query, hash } as unknown as RouteLocationNormalized
  return schoolEntryDestination(route, saved)
}

describe('school language entry', () => {
  it('opens SMS in English for a new visitor', () => {
    expect(visit('/')).toEqual({ path: '/sms/chat', query: {}, hash: '' })
  })

  it.each(['zh-CN', 'en'])('respects a saved manual choice of %s', (locale) => {
    expect(visit('/', locale)).toEqual({ path: locale === 'en' ? '/sms/chat' : `/${locale}/sms/chat`, query: {}, hash: '' })
  })

  it('keeps an explicit locale ahead of the cookie and retains query/hash', () => {
    const query = { filter: ['active', 'pending'], classId: '8' }
    expect(visit('/zh-CN/', 'en', query, '#attendance')).toEqual({ path: '/zh-CN/sms/chat', query, hash: '#attendance' })
  })

  it('ignores unsupported cookie values', () => {
    expect(visit('/', '//example.com')).toEqual({ path: '/sms/chat', query: {}, hash: '' })
  })

  it.each(['/sms', '/sms/chat/42', '/zh-CN/sms/chat/42', '/dashboard', '/login'])('does not redirect an existing page %s', (path) => {
    expect(visit(path, 'zh-CN')).toBeUndefined()
  })
})
