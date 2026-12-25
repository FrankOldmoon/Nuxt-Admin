import { createError, readBody } from 'h3'
import { requireAdmin } from '../../utils/auth'
import { adjustWallet, requireWalletEnabled } from '../../utils/wallet'

/**
 * POST /api/wallet/adjust — admin balance adjustment.
 *
 * body: `{ userId: number, amountCents: number, note?: string }`
 * `amountCents` is signed: positive tops the wallet up, negative takes money
 * back. The row is written to the ledger, never to a stored balance.
 */
export default defineEventHandler(async (event) => {
  await requireWalletEnabled()
  const admin = await requireAdmin(event)
  const body = await readBody<{ userId?: number, amountCents?: number, note?: string }>(event)

  const userId = Math.floor(Number(body?.userId))
  const amountCents = Math.floor(Number(body?.amountCents))
  const note = String(body?.note ?? '').trim().slice(0, 200)

  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'userId is required' })
  }
  if (!Number.isSafeInteger(amountCents) || amountCents === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'amountCents must be a non-zero integer' })
  }

  const result = await adjustWallet({
    userId,
    amountCents,
    note: note || `Admin adjustment by #${admin.user.id}`,
    operatorId: admin.user.id
  })

  return { userId, amountCents, balanceCents: result.balanceCents, applied: result.applied }
})
