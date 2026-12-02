import { createError, getHeader, type H3Event } from 'h3'
import type { TableMeta } from '~/types/dashboard'
import { authorize } from '../../core/permissions'
import { getById, prepareInsertRow, prepareUpdateRow, type DataScopeActor } from './crudService'
import { runDashboardMutation } from './crudMutation'

interface RecordResult {
  item: Record<string, unknown> | null
  recordId?: number | string | null
  committed?: true
  replayed?: true
}

export async function writeDashboardRecord(
  event: H3Event, meta: TableMeta, actor: DataScopeActor | undefined, body: Record<string, unknown>, id?: number | string, idempotencyKey?: string
): Promise<RecordResult> {
  if (!actor) throw createError({ statusCode: 403, message: 'A permission context is required' })
  const expectedUpdatedAt = id === undefined ? undefined : getHeader(event, 'x-expected-updated-at')
  return runDashboardMutation<Record<string, unknown>, RecordResult>(event, {
    actor, body, expectedUpdatedAt, idempotencyKey,
    operation: id === undefined ? JSON.stringify(['create', meta.table]) : JSON.stringify(['update', meta.table, id]),
    prepare: async () => {
      if (id === undefined) return prepareInsertRow(meta, { ...body }, actor)
      const update = await prepareUpdateRow(meta, id, { ...body }, actor, expectedUpdatedAt)
      return async (tx) => {
        const row = await update(tx)
        if (!row) throw createError({ statusCode: 404, message: 'Record not found' })
        return row
      }
    },
    receipt: row => ({ recordId: (row.id ?? id) as number | string, affected: 1 }),
    result: item => ({ item }),
    replay: async ({ recordId }) => {
      let item: Record<string, unknown> | null = null
      if (recordId != null && authorize(actor, { table: meta.table, action: 'read', permissions: meta.permissions }).allowed) {
        // The receipt confirms commit even if the user has since lost row access or the row was removed.
        const current = await getById<Record<string, unknown>>(meta, recordId, actor).catch(() => null)
        if (current && current.deletedAt == null) item = current
      }
      return { item, recordId, committed: true, replayed: true }
    }
  })
}
