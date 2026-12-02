interface MutationOptions {
  method: 'POST' | 'PUT'
  body: Record<string, unknown>
  receipts: boolean
  expectedUpdatedAt?: string
}

type MutationFetch = (url: string, options: {
  method: 'POST' | 'PUT'
  body: Record<string, unknown>
  headers: Record<string, string>
  retry: 0
  timeout: number
}) => Promise<unknown>

class CrudOutcomeUnknown extends Error {}

export function isCrudOutcomeUnknown(error: unknown): boolean {
  return error instanceof CrudOutcomeUnknown
}

function couldHaveCommitted(error: unknown): boolean {
  const e = error as { status?: number, statusCode?: number, response?: { status?: number } } | null
  const status = e?.response?.status ?? e?.statusCode ?? e?.status
  return !status || status === 408 || status >= 500
}

interface Attempt {
  signature: string
  key?: string
  started: number
  uncertain: boolean
  running?: Promise<unknown>
}

/** One instance per editing session or batch. Keep only the same intent eligible for replay. */
export function createCrudMutation() {
  let last: Attempt | undefined

  async function run<T>(fetcher: MutationFetch, url: string, options: MutationOptions): Promise<T> {
    const { method, receipts, expectedUpdatedAt } = options
    // Snapshot the wire representation so edits to reactive fields can't change an in-flight retry.
    const body = JSON.stringify(options.body, (_key, value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
    })
    const signature = JSON.stringify([url, method, receipts, expectedUpdatedAt, body])
    if (last && last.signature !== signature) throw new CrudOutcomeUnknown('Check the previous operation first.')
    const attempt: Attempt = last ??= { signature, key: receipts ? crypto.randomUUID() : undefined, started: Date.now(), uncertain: false }
    if (attempt.running) return await attempt.running as T
    if (attempt.uncertain && (!attempt.key || Date.now() - attempt.started >= 86_400_000)) {
      throw new CrudOutcomeUnknown('Check the current records before submitting another change.')
    }
    const headers: Record<string, string> = {}
    if (attempt.key) headers['Idempotency-Key'] = attempt.key
    if (expectedUpdatedAt) headers['X-Expected-Updated-At'] = expectedUpdatedAt
    const send = () => fetcher(url, { method, body: JSON.parse(body), headers, retry: 0, timeout: 15_000 })
    const submit = async () => {
      try {
        return await send()
      } catch (firstError) {
        if (!couldHaveCommitted(firstError)) throw firstError
        attempt.uncertain = true
        if (attempt.key) return await send()
        throw firstError
      }
    }
    attempt.running = submit().then((result) => {
      if (last === attempt) last = undefined
      return result
    }).catch((error: unknown) => {
      // An auth change or gateway rejection on replay cannot disprove an earlier commit.
      const rejectedVersion = (error as { data?: { data?: { code?: string } } } | null)?.data?.data?.code === 'STALE_RECORD'
      if (attempt.uncertain && !(attempt.key && rejectedVersion)) {
        throw new CrudOutcomeUnknown('The server result could not be confirmed.', { cause: error })
      }
      if (last === attempt) last = undefined
      throw error
    }).finally(() => {
      attempt.running = undefined
    })
    return await attempt.running as T
  }

  function reset() {
    last = undefined
  }
  return { run, reset }
}
