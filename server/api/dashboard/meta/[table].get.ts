// GET /api/dashboard/meta/[table]
// Returns TableMeta + preloaded relation option lists for `select` / `relation` fields.
// Requires the registered table read permission, including module permissions.

import { createError, getRouterParams } from 'h3'
import { requireDashboardAccess } from '~~/server/utils/auth'
import { getExposedTableMeta } from '~~/server/utils/dashboard/tables'
import { getTableHandler } from '~~/server/utils/dashboard/tableOverrides'
import { attachOptions, loadRelationOptions, toDataScopeActor } from '~~/server/utils/dashboard/crudService'
import type { TableMeta, TableMetaWithOptions } from '~/types/dashboard'

export default defineEventHandler(async (event): Promise<TableMetaWithOptions> => {
  const params = getRouterParams(event) as { table: string }
  const actor = await requireDashboardAccess(event, params.table, 'read')
  const tableName = params.table
  const meta: TableMeta | undefined = getExposedTableMeta(tableName)
  if (!meta) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: `Unknown table: ${tableName}` })
  }
  const options = await loadRelationOptions(meta, toDataScopeActor(actor))
  const features = { ...meta.features, mutationReceipts: !meta.custom && !getTableHandler(tableName) }
  return attachOptions({ ...meta, features }, options)
})
