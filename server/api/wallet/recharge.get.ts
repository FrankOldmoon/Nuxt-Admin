import { createError, getQuery } from 'h3'
import { pool } from '../../database'
import { queryAlipayOrderByOutTradeNo } from '../../utils/alipay'
import { requireUser } from '../../utils/auth'
import { getStripeConfig, retrieveStripeSession } from '../../utils/stripe'
import { creditWallet, getWalletBalance, requireWalletEnabled, WALLET_BIZ_TYPE } from '../../utils/wallet'
import { queryWxPayOrderByOutTradeNo } from '../../utils/wxPay'

/**
 * GET /api/wallet/recharge?outTradeNo=…&channel=alipay|wxpay|stripe
 *
 * Reconciliation for a wallet top-up: the gateway callback may be delayed or
 * lost, so the page polls this endpoint after returning from the cashier. It
 * re-queries the gateway when the order is still pending and credits the wallet
 * exactly once (same `refId` as the callback path).
 */
interface GatewayOrder {
  channel: 'alipay' | 'wxpay' | 'stripe'
  status: string
  amountCents: number
  sessionId: string | null
}

const PAID_STATUS: Record<GatewayOrder['channel'], string> = {
  alipay: 'success',
  wxpay: 'success',
  stripe: 'paid'
}

async function findOrder(userId: number, outTradeNo: string, channel: string | null): Promise<GatewayOrder | null> {
  const queries: Array<{ channel: GatewayOrder['channel'], sql: string }> = [
    {
      channel: 'alipay',
      sql: `SELECT status, amount, NULL::text AS session_id FROM alipay_orders
             WHERE out_trade_no = $1 AND user_id = $2 AND biz_type = $3`
    },
    {
      channel: 'wxpay',
      sql: `SELECT status, amount, NULL::text AS session_id FROM wx_pay_orders
             WHERE out_trade_no = $1 AND user_id = $2 AND biz_type = $3`
    },
    {
      channel: 'stripe',
      sql: `SELECT status, amount, session_id FROM stripe_orders
             WHERE out_trade_no = $1 AND user_id = $2 AND biz_type = $3`
    }
  ]

  for (const query of queries) {
    if (channel && channel !== query.channel) continue
    const { rows } = await pool.query(query.sql, [outTradeNo, userId, WALLET_BIZ_TYPE])
    const row = rows[0]
    if (row) {
      return {
        channel: query.channel,
        status: String(row.status),
        amountCents: Number(row.amount),
        sessionId: row.session_id == null ? null : String(row.session_id)
      }
    }
  }
  return null
}

/** Ask the gateway whether a still-pending order was in fact paid. */
async function queryGateway(order: GatewayOrder, outTradeNo: string): Promise<boolean> {
  if (order.channel === 'alipay') {
    const result = await queryAlipayOrderByOutTradeNo(outTradeNo)
    return result.tradeStatus === 'TRADE_SUCCESS' || result.tradeStatus === 'TRADE_FINISHED'
  }
  if (order.channel === 'wxpay') {
    const result = await queryWxPayOrderByOutTradeNo(outTradeNo)
    return result.tradeState === 'SUCCESS'
  }
  if (!order.sessionId) return false
  const cfg = await getStripeConfig()
  const result = await retrieveStripeSession(order.sessionId, cfg.secretKey)
  return result.paymentStatus === 'paid'
}

async function markPaid(order: GatewayOrder, outTradeNo: string): Promise<void> {
  const table = order.channel === 'alipay' ? 'alipay_orders' : order.channel === 'wxpay' ? 'wx_pay_orders' : 'stripe_orders'
  await pool.query(
    `UPDATE ${table} SET status = $1, paid_at = now(), updated_at = now() WHERE out_trade_no = $2`,
    [PAID_STATUS[order.channel], outTradeNo]
  )
}

export default defineEventHandler(async (event) => {
  await requireWalletEnabled()
  const ctx = await requireUser(event)
  const query = getQuery(event)
  const outTradeNo = String(query.outTradeNo ?? '').trim()
  const channel = query.channel ? String(query.channel) : null
  if (!outTradeNo) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'outTradeNo is required' })
  }

  const order = await findOrder(ctx.user.id, outTradeNo, channel)
  if (!order) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: 'Recharge order not found' })
  }

  let paid = order.status === PAID_STATUS[order.channel]
  if (!paid && order.status === 'pending') {
    paid = await queryGateway(order, outTradeNo).catch((error) => {
      console.warn('[wallet] recharge reconciliation failed | order:', outTradeNo, error)
      return false
    })
    if (paid) await markPaid(order, outTradeNo)
  }

  if (paid) {
    await creditWallet({
      userId: ctx.user.id,
      amountCents: order.amountCents,
      kind: 'recharge',
      refId: `${order.channel}:${outTradeNo}`,
      bizType: WALLET_BIZ_TYPE,
      outTradeNo,
      note: `Wallet recharge (${order.channel})`
    })
  }

  return {
    outTradeNo,
    channel: order.channel,
    status: paid ? 'paid' : order.status,
    amountCents: order.amountCents,
    balanceCents: await getWalletBalance(ctx.user.id)
  }
})
