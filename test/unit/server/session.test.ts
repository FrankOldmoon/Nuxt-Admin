import { describe, it, expect, vi } from 'vitest'

const cookieMocks = vi.hoisted(() => ({
  setCookie: vi.fn(),
  deleteCookie: vi.fn(),
  getCookie: vi.fn()
}))

// `server/utils/session.ts` imports the cookie helpers directly from h3, so
// `vi.stubGlobal` cannot intercept them — mock the h3 module instead and keep
// the real `getRequestProtocol` used to derive the Secure flag.
vi.mock('h3', async (importOriginal) => {
  const actual = await importOriginal<typeof import('h3')>()
  return {
    ...actual,
    setCookie: cookieMocks.setCookie,
    deleteCookie: cookieMocks.deleteCookie,
    getCookie: cookieMocks.getCookie
  }
})

import { setSessionCookie, clearSessionCookie, readSessionToken, SESSION_COOKIE_NAME } from '../../../server/utils/session'

const { setCookie, deleteCookie, getCookie } = cookieMocks

/**
 * Minimal H3Event stand-in. `setSessionCookie` calls h3's
 * `getRequestProtocol`, which reads `event.node.req.headers`, so an empty
 * object is not enough.
 */
function fakeEvent(headers: Record<string, string> = {}): never {
  return { node: { req: { headers, connection: {} } } } as never
}

describe('setSessionCookie', () => {
  it('writes the httpOnly + lax session cookie', () => {
    const event = fakeEvent()
    setSessionCookie(event, 'tok123')
    expect(setCookie).toHaveBeenCalledWith(event, 'session', 'tok123', {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: 60 * 60 * 24 * 7
    })
  })

  it('sets Secure only when the request arrived over HTTPS', () => {
    const event = fakeEvent({ 'x-forwarded-proto': 'https' })
    setSessionCookie(event, 'tok123')
    expect(setCookie).toHaveBeenLastCalledWith(event, 'session', 'tok123', expect.objectContaining({ secure: true }))
  })
})

describe('clearSessionCookie', () => {
  it('deletes the session cookie', () => {
    const event = fakeEvent()
    clearSessionCookie(event)
    expect(deleteCookie).toHaveBeenCalledWith(event, 'session', { path: '/' })
  })
})

describe('readSessionToken', () => {
  it('reads the token from the cookie', () => {
    const event = fakeEvent()
    getCookie.mockReturnValue('tok')
    expect(readSessionToken(event)).toBe('tok')
    expect(getCookie).toHaveBeenCalledWith(event, 'session')
  })
})

it('SESSION_COOKIE_NAME is "session"', () => {
  expect(SESSION_COOKIE_NAME).toBe('session')
})
