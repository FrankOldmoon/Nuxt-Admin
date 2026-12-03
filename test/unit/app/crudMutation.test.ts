import { describe, expect, it, vi } from 'vitest'
import { createCrudMutation, isCrudOutcomeUnknown } from '../../../app/utils/crudMutation'

const options = { method: 'POST' as const, body: { name: 'Sample' }, receipts: true }

describe('lost CRUD responses', () => {
  it('coalesces double submit and recovers a lost reply with the same operation key', async () => {
    const complete = { item: { id: 7 } }
    const fetcher = vi.fn().mockRejectedValueOnce(new TypeError('connection lost')).mockResolvedValue(complete)
    const mutation = createCrudMutation()
    const results = await Promise.all([mutation.run(fetcher, '/students', options), mutation.run(fetcher, '/students', options)])
    expect(results).toEqual([complete, complete])
    expect(fetcher).toHaveBeenCalledTimes(2)
    const first = fetcher.mock.calls[0]![1]
    expect(first.headers['Idempotency-Key']).toBeTruthy()
    expect(fetcher.mock.calls[1]![1]).toEqual(first)
  })

  it('after two failed responses permits checking only the original operation', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce({ status: 504 }).mockRejectedValueOnce(new TypeError()).mockResolvedValue({ item: { id: 7 } })
    const mutation = createCrudMutation()
    expect(await mutation.run(fetcher, '/students', options).catch(isCrudOutcomeUnknown)).toBe(true)
    expect(await mutation.run(fetcher, '/students', { ...options, body: { name: 'Different' } }).catch(isCrudOutcomeUnknown)).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(2)
    await mutation.run(fetcher, '/students', options)
    const keys = fetcher.mock.calls.map(([, req]) => req.headers['Idempotency-Key'])
    expect(new Set(keys).size).toBe(1)
  })

  it('never resends an unconfirmed write to a custom endpoint and preserves definitive validation errors', async () => {
    const mutation = createCrudMutation()
    const fetcher = vi.fn().mockRejectedValueOnce(new TypeError())
    const custom = { ...options, receipts: false }
    expect(await mutation.run(fetcher, '/custom', custom).catch(isCrudOutcomeUnknown)).toBe(true)
    expect(await mutation.run(fetcher, '/custom', custom).catch(isCrudOutcomeUnknown)).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    mutation.reset()
    const conflict = { status: 409 }
    fetcher.mockRejectedValueOnce(conflict)
    await expect(mutation.run(fetcher, '/students/1', { ...options, method: 'PUT', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })).rejects.toBe(conflict)
    expect(fetcher.mock.calls[1]![1].headers['X-Expected-Updated-At']).toBe('2026-01-01T00:00:00.000Z')
  })

  it('surfaces a definitive stale-version rejection returned during a same-key check', async () => {
    const stale = { status: 409, data: { data: { code: 'STALE_RECORD' } } }
    const fetcher = vi.fn().mockRejectedValueOnce(new TypeError()).mockRejectedValueOnce(stale)
    await expect(createCrudMutation().run(fetcher, '/students/1', { ...options, method: 'PUT', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })).rejects.toBe(stale)
  })
})
