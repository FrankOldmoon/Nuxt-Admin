import { createHash } from 'node:crypto'
import { eq, lt } from 'drizzle-orm'
import { createError, getHeader, type H3Event } from 'h3'
import { db, type Database } from '../../database'
import { crudMutationReceipts } from '../../database/schema'

export type CrudTransaction = Parameters<Parameters<Database['transaction']>[0]>[0]
export type PreparedWrite<T> = (tx: CrudTransaction) => Promise<T>
type Receipt = Pick<typeof crudMutationReceipts.$inferSelect, 'recordId' | 'affected'>
type StoredReceipt = typeof crudMutationReceipts.$inferSelect

interface MutationOptions<T, R> {
  idempotencyKey?: string
  actor: { userId: number, organizationId?: number, tenantId?: number }
  operation: string
  body: unknown
  expectedUpdatedAt?: string
  prepare: () => Promise<PreparedWrite<T>>
  result: (value: T) => R
  receipt: (value: T) => Receipt
  replay: (receipt: Receipt) => Promise<R> | R
}

function digest(value: unknown): string {
  // JSON request objects have no key order. Keep array order for form fields.
  const stable = JSON.stringify(value, (_, part: unknown) => {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return part
    const obj = part as Record<string, unknown>
    return Object.fromEntries(Object.keys(obj).sort().map(key => [key, obj[key]]))
  })
  return createHash('sha256').update(stable).digest('hex')
}

function assertSameRequest(row: StoredReceipt, hash: string): Receipt {
  if (row.requestHash !== hash) {
    throw createError({ statusCode: 409, message: 'This operation key was used for a different request', data: { code: 'IDEMPOTENCY_KEY_REUSED' } })
  }
  return row
}

function throwDatabaseError(error: unknown): never {
  let cause = error
  while (cause && typeof cause === 'object') {
    const item = cause as { code?: string, cause?: unknown }
    if (item.code === '23505') throw createError({ statusCode: 409, message: 'A record with these values already exists', data: { code: 'DUPLICATE_RECORD' } })
    if (item.code === '23503') throw createError({ statusCode: 409, message: 'A related record is missing or is still in use', data: { code: 'RELATED_RECORD' } })
    cause = item.cause
  }
  throw error
}

let nextCleanup = 0
function cleanupOldReceipts(): void {
  const now = Date.now()
  if (now < nextCleanup) return
  nextCleanup = now + 60 * 60 * 1000
  void db.delete(crudMutationReceipts)
    .where(lt(crudMutationReceipts.createdAt, new Date(now - 7 * 24 * 60 * 60 * 1000)))
    .catch(() => { nextCleanup = 0 })
}

// Validation and scope resolution may use the connection pool. Finish both
// before leasing a transaction connection, including on low-capacity pools.
export async function runDashboardMutation<T, R>(event: H3Event, options: MutationOptions<T, R>): Promise<R> {
  try {
    const key = options.idempotencyKey ?? getHeader(event, 'idempotency-key')
    if (key === undefined) {
      const write = await options.prepare()
      return options.result(await db.transaction(write))
    }
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) {
      throw createError({ statusCode: 400, message: 'Idempotency-Key must be a UUID' })
    }

    const { userId, tenantId, organizationId } = options.actor
    const operationKey = digest([userId, tenantId, organizationId, key.toLowerCase()])
    const requestHash = digest([options.operation, options.body, options.expectedUpdatedAt])
    const where = eq(crudMutationReceipts.operationKey, operationKey)
    const findReceipt = async () => (await db.select().from(crudMutationReceipts).where(where).limit(1))[0]
    cleanupOldReceipts()
    const existing = await findReceipt()
    if (existing) return await options.replay(assertSameRequest(existing, requestHash))

    let write: PreparedWrite<T>
    try {
      write = await options.prepare()
    } catch (error) {
      // Validation can fail because a simultaneous copy just committed.
      const committed = await findReceipt()
      if (committed) return await options.replay(assertSameRequest(committed, requestHash))
      throw error
    }

    const result = await db.transaction(async (tx) => {
      // The unique key makes concurrent copies wait for commit/rollback.
      const claim = await tx.insert(crudMutationReceipts).values({ operationKey, requestHash })
        .onConflictDoNothing().returning({ key: crudMutationReceipts.operationKey })
      if (!claim.length) {
        const [row] = await tx.select().from(crudMutationReceipts).where(where).limit(1)
        if (!row) throw createError({ statusCode: 503, message: 'Retry this operation with the same key' })
        return { replay: true, receipt: assertSameRequest(row, requestHash) } as const
      }
      const value = await write(tx)
      await tx.update(crudMutationReceipts).set(options.receipt(value)).where(where)
      return { replay: false, value } as const
    })
    return result.replay ? await options.replay(result.receipt) : options.result(result.value)
  } catch (error) {
    throwDatabaseError(error)
  }
}
