import { randomInt } from 'node:crypto'
import { createError, readBody } from 'h3'
import { pool } from '../../database'
import { buildAlipayPagePayUrl, getAlipayConfig, isAlipayEnabled } from '../../utils/alipay'
import { requireUser } from '../../utils/auth'
import { resolveSiteOrigin } from '../../utils/site'
import { createCheckoutSession, getStripeConfig, isStripeEnabled } from '../../utils/stripe'
import { requireWalletEnabled, WALLET_BIZ_TYPE } from '../../utils/wallet'
import { createNativeOrder, isWxPayEnabled } from '../../utils/wxPay'

/**
 * POST /api/wallet/recharge — top up the wallet.
 *
 * body: `{ amountCents: number, channel: 'alipay' | 'wxpay' | 'stripe' }`
 *
 * The order is written to the host's gateway order table with
 * `bizType = 'wallet.recharge'`; the gateway callback (or the reconciliation in
 * GET /api/wallet/recharge) credits the wallet exactly once.
 */
const MIN_CENTS = 100
const MAX_CENTS = 5_000_000
const RETURN_PATH = '/wallet'

function newOutTradeNo(maxLength: number): string {
  return `${Date.now()}${String(randomInt(0, 10_000)).padStart(4, '0')}`.slice(0, maxLength)
}

export default defineEventHandler(async (event) => {
  await requireWalletEnabled()
  const ctx = await requireUser(event)
  const body = await readBody<{ amountCents?: number, channel?: string }>(event)
  const amountCents = Math.floor(Number(body?.amountCents))
  const channel = String(body?.channel ?? '')

  if (!Number.isSafeInteger(amountCents) || amountCents < MIN_CENTS || amountCents > MAX_CENTS) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `amountCents must be between ${MIN_CENTS} and ${MAX_CENTS}`
    })
  }

  const origin = await resolveSiteOrigin(event)
  const description = `Wallet recharge ${(amountCents / 100).toFixed(2)} CNY`

  if (channel === 'alipay') {
    if (!(await isAlipayEnabled())) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'Alipay is not enabled' })
    }
    const cfg = await getAlipayConfig()
    const outTradeNo = newOutTradeNo(64)
    const { rows } = await pool.query(
      `INSERT INTO alipay_orders (out_trade_no, user_id, amount, description, status, biz_type)
       VALUES ($1, $2, $3, $4, 'pending', $5)
       RETURNING id`,
      [outTradeNo, ctx.user.id, amountCents, description.slice(0, 255), WALLET_BIZ_TYPE]
    )
    const orderId = Number(rows[0]?.id)
    try {
      const payUrl = await buildAlipayPagePayUrl({
        outTradeNo,
        subject: description,
        amountFen: amountCents,
        notifyUrl: cfg.notifyUrl || `${origin}/api/alipay/pay/notify`,
        returnUrl: `${origin}${RETURN_PATH}?outTradeNo=${encodeURIComponent(outTradeNo)}&channel=alipay`
      })
      return { outTradeNo, channel, payUrl, amountCents, currency: 'cny' }
    } catch (error) {
      await pool.query(`UPDATE alipay_orders SET status = 'closed', updated_at = now() WHERE id = $1`, [orderId])
      throw error
    }
  }

  if (channel === 'wxpay') {
    if (!(await isWxPayEnabled())) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'WeChat Pay is not enabled' })
    }
    const outTradeNo = newOutTradeNo(32)
    const { rows } = await pool.query(
      `INSERT INTO wx_pay_orders (out_trade_no, user_id, amount, description, status, biz_type)
       VALUES ($1, $2, $3, $4, 'pending', $5)
       RETURNING id`,
      [outTradeNo, ctx.user.id, amountCents, description.slice(0, 127), WALLET_BIZ_TYPE]
    )
    const orderId = Number(rows[0]?.id)
    try {
      const { codeUrl } = await createNativeOrder({ outTradeNo, description, amountFen: amountCents })
      return { outTradeNo, channel, codeUrl, amountCents, currency: 'cny' }
    } catch (error) {
      await pool.query(`UPDATE wx_pay_orders SET status = 'closed', updated_at = now() WHERE id = $1`, [orderId])
      throw error
    }
  }

  if (channel === 'stripe') {
    if (!(await isStripeEnabled())) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: 'Stripe is not enabled' })
    }
    const cfg = await getStripeConfig()
    const currency = (cfg.currency || 'cny').toLowerCase()
    const outTradeNo = newOutTradeNo(64)
    const email = ctx.user.email?.slice(0, 255) ?? null
    const { rows } = await pool.query(
      `INSERT INTO stripe_orders (out_trade_no, user_id, email, amount, currency, description, status, biz_type)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
       RETURNING id`,
      [outTradeNo, ctx.user.id, email, amountCents, currency, description.slice(0, 255), WALLET_BIZ_TYPE]
    )
    const orderId = Number(rows[0]?.id)
    try {
      const result = await createCheckoutSession({
        outTradeNo,
        description,
        amountCents,
        currency,
        customerEmail: email,
        successUrl: `${origin}${RETURN_PATH}?outTradeNo=${encodeURIComponent(outTradeNo)}&channel=stripe`,
        cancelUrl: `${origin}${RETURN_PATH}`,
        secretKey: cfg.secretKey,
        metadata: { bizType: WALLET_BIZ_TYPE, userId: ctx.user.id }
      })
      await pool.query(`UPDATE stripe_orders SET session_id = $1, updated_at = now() WHERE id = $2`, [result.sessionId, orderId])
      return { outTradeNo, channel, url: result.url, sessionId: result.sessionId, amountCents, currency }
    } catch (error) {
      await pool.query(`UPDATE stripe_orders SET status = 'closed', updated_at = now() WHERE id = $1`, [orderId])
      throw error
    }
  }

  throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'channel must be alipay, wxpay or stripe' })
})
