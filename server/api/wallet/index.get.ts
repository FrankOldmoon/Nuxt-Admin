import { getQuery } from 'h3'
import { requireUser } from '../../utils/auth'
import { getWalletBalance, listWalletTransactions, requireWalletEnabled } from '../../utils/wallet'

/**
 * GET /api/wallet — balance and ledger of the signed-in user.
 * `?limit=` caps the number of ledger rows (default 50, max 200).
 */
export default defineEventHandler(async (event) => {
  await requireWalletEnabled()
  const ctx = await requireUser(event)
  const limit = Number(getQuery(event).limit) || 50
  const [balanceCents, transactions] = await Promise.all([
    getWalletBalance(ctx.user.id),
    listWalletTransactions(ctx.user.id, limit)
  ])
  return { balanceCents, currency: 'cny', transactions }
})
