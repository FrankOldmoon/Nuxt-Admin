// POST /api/dashboard/data/[table]/batch
// body: { action: 'soft-delete' | 'restore' | 'permanent-delete', ids: [] }
import { createError, getRouterParams, readBody } from 'h3'
import { requireDashboardAccess, type TableAction } from '~~/server/utils/auth'
import { getExposedTableMeta } from '~~/server/utils/dashboard/tables'
import { getTableHandler } from '~~/server/utils/dashboard/tableOverrides'
import { prepareBatch, toDataScopeActor } from '~~/server/utils/dashboard/crudService'
import { runDashboardMutation } from '~~/server/utils/dashboard/crudMutation'
import type { BatchAction } from '~/types/dashboard'

export default defineEventHandler(async (event) => {
  const params = getRouterParams(event) as { table: string }
  const handler = getTableHandler(params.table)
  if (handler?.batch) return handler.batch(event)

  const body = (await readBody(event) ?? {}) as Partial<BatchAction> & { expectedState?: 'active' | 'trashed' }
  const action = body.action
  if (!action || !['soft-delete', 'restore', 'permanent-delete'].includes(action)) {
    throw createError({ statusCode: 400, message: 'Invalid batch action' })
  }
  // restore is an update operation; delete-type actions map to delete
  const permAction: TableAction = action === 'restore' ? 'update' : 'delete'
  const actor = await requireDashboardAccess(event, params.table, permAction)
  const meta = getExposedTableMeta(params.table)
  if (!meta) throw createError({ statusCode: 404, message: `Unknown table: ${params.table}` })
  if (meta.custom) {
    throw createError({ statusCode: 405, message: `Custom table "${params.table}" not allowed via generic API` })
  }
  const { expectedState } = body
  if (expectedState !== undefined && (action !== 'permanent-delete' || !['active', 'trashed'].includes(expectedState) || (expectedState === 'trashed' && !meta.features.softDelete))) {
    throw createError({ statusCode: 400, message: 'Invalid expected state for this batch action' })
  }
  const ids = body.ids
  if (!Array.isArray(ids) || !ids.length || !ids.every(id => typeof id === 'string' || (typeof id === 'number' && Number.isSafeInteger(id)))) {
    throw createError({ statusCode: 400, message: 'A non-empty list of record IDs is required' })
  }
  const scope = toDataScopeActor(actor)
  if (!scope) throw createError({ statusCode: 403, message: 'A permission context is required' })
  return runDashboardMutation(event, {
    actor: scope, body, operation: JSON.stringify([action, meta.table]),
    prepare: () => prepareBatch(meta, action, ids, scope, expectedState),
    receipt: affected => ({ recordId: null, affected }),
    result: affected => ({ ok: true, action, affected }),
    replay: receipt => ({ ok: true, action, affected: receipt.affected ?? 0, committed: true, replayed: true })
  })
})
