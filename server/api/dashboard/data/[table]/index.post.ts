// POST /api/dashboard/data/[table]
import { createError, getRouterParams, readBody } from 'h3'
import { requireDashboardAccess } from '~~/server/utils/auth'
import { getExposedTableMeta } from '~~/server/utils/dashboard/tables'
import { getTableHandler } from '~~/server/utils/dashboard/tableOverrides'
import { toDataScopeActor } from '~~/server/utils/dashboard/crudService'
import { writeDashboardRecord } from '~~/server/utils/dashboard/writeDashboardRecord'

export default defineEventHandler(async (event) => {
  const params = getRouterParams(event) as { table: string }
  const handler = getTableHandler(params.table)
  if (handler?.create) return handler.create(event)

  const actor = await requireDashboardAccess(event, params.table, 'create')
  const meta = getExposedTableMeta(params.table)
  if (!meta) throw createError({ statusCode: 404, message: `Unknown table: ${params.table}` })
  if (meta.custom) {
    throw createError({ statusCode: 405, message: `Custom table "${params.table}" not allowed via generic API` })
  }
  const body = await readBody<Record<string, unknown>>(event) ?? {}
  return writeDashboardRecord(event, meta, toDataScopeActor(actor), body)
})
