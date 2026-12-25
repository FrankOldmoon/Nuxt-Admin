import type { PoolClient } from 'pg'
import { createError } from 'h3'
import { pool } from '../database'
import { getConfig } from './configs'

/**
 * Host wallet: a ledger of signed cent amounts, never a stored balance.
 *
 * Every write goes through one transaction that first takes a per-user
 * advisory lock, so a recharge callback and a purchase can never race each
 * other, and `ref_id` makes each write idempotent (gateways retry their
 * callbacks).
 *
 * The wallet is off by default (`wallet.enabled` = false). Modules that sell
 * against the balance read it through the SDK and write their debits with
 * `runWalletTransaction` + `insertWalletLedgerRow`, so a purchase and its
 * ledger row commit together.
 */

export type WalletTxKind = 'recharge' | 'purchase' | 'refund' | 'adjust'

/** Order `bizType` of wallet top-ups placed on the host's gateway order tables. */
export const WALLET_BIZ_TYPE = 'wallet.recharge'

/** Config key that turns the wallet on. */
export const WALLET_ENABLED_KEY = 'wallet.enabled'

/** Advisory-lock namespace for wallet writes. */
const WALLET_LOCK_NAMESPACE = 770_001

export interface WalletTransactionRow {
  id: number
  amountCents: number
  kind: string
  refId: string
  bizType: string | null
  bizRefId: number | null
  outTradeNo: string | null
  note: string
  createdAt: string
}

export interface WalletLedgerInput {
  userId: number
  amountCents: number
  kind: WalletTxKind
  /** Idempotency key of this row. */
  refId: string
  /** Business that owns the row (`wallet.recharge` for top-ups). */
  bizType?: string | null
  bizRefId?: number | null
  outTradeNo?: string | null
  note?: string
  operatorId?: number | null
}

/** A pooled client or a transaction client — both can run the ledger queries. */
export type WalletQueryClient = Pick<PoolClient, 'query'>

/** Is the wallet switched on? Defaults to off when the config row is missing. */
export async function isWalletEnabled(): Promise<boolean> {
  const row = await getConfig(WALLET_ENABLED_KEY)
  const value = row?.value ?? 'false'
  return value === 'true' || value === '1'
}

/** Guard for wallet endpoints: 403 while the feature is switched off. */
export async function requireWalletEnabled(): Promise<void> {
  if (!(await isWalletEnabled())) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'The wallet is disabled' })
  }
}

/** Balance of one user, read through the given client (or the pool). */
export async function readWalletBalance(client: WalletQueryClient, userId: number): Promise<number> {
  const { rows } = await client.query(
    'SELECT COALESCE(SUM(amount_cents), 0)::int AS balance FROM wallet_transactions WHERE user_id = $1',
    [userId]
  )
  return Number(rows[0]?.balance ?? 0)
}

export async function getWalletBalance(userId: number): Promise<number> {
  return readWalletBalance(pool, userId)
}

export async function listWalletTransactions(userId: number, limit = 50): Promise<WalletTransactionRow[]> {
  const { rows } = await pool.query(
    `SELECT id, amount_cents, kind, ref_id, biz_type, biz_ref_id, out_trade_no, note, created_at
       FROM wallet_transactions
      WHERE user_id = $1
      ORDER BY created_at DESC, id DESC
      LIMIT $2`,
    [userId, Math.min(200, Math.max(1, limit))]
  )
  return rows.map(row => ({
    id: Number(row.id),
    amountCents: Number(row.amount_cents),
    kind: String(row.kind),
    refId: String(row.ref_id),
    bizType: row.biz_type == null ? null : String(row.biz_type),
    bizRefId: row.biz_ref_id == null ? null : Number(row.biz_ref_id),
    outTradeNo: row.out_trade_no == null ? null : String(row.out_trade_no),
    note: String(row.note ?? ''),
    createdAt: String(row.created_at)
  }))
}

/** Insert one ledger row (idempotent on `refId`). Returns false when it already existed. */
export async function insertWalletLedgerRow(client: WalletQueryClient, input: WalletLedgerInput): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO wallet_transactions
       (user_id, amount_cents, kind, ref_id, biz_type, biz_ref_id, out_trade_no, note, operator_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (ref_id) DO NOTHING`,
    [
      input.userId,
      input.amountCents,
      input.kind,
      input.refId,
      input.bizType ?? null,
      input.bizRefId ?? null,
      input.outTradeNo ?? null,
      input.note ?? '',
      input.operatorId ?? null
    ]
  )
  return (result.rowCount ?? 0) > 0
}

/**
 * Run `fn` inside one wallet transaction for `userId`: the per-user advisory
 * lock is taken first, so concurrent spends of the same balance serialize.
 * Everything `fn` writes through the given client commits or rolls back
 * together with the ledger rows.
 */
export async function runWalletTransaction<T>(
  userId: number,
  fn: (client: WalletQueryClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [WALLET_LOCK_NAMESPACE, userId])
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/** Credit the wallet (recharge callback, refund, admin top-up). */
export async function creditWallet(input: WalletLedgerInput): Promise<{ applied: boolean, balanceCents: number }> {
  return runWalletTransaction(input.userId, async (client) => {
    const applied = await insertWalletLedgerRow(client, input)
    return { applied, balanceCents: await readWalletBalance(client, input.userId) }
  })
}

/** Admin balance adjustment (positive or negative). */
export async function adjustWallet(input: {
  userId: number
  amountCents: number
  note: string
  operatorId: number | null
}): Promise<{ applied: boolean, balanceCents: number }> {
  const refId = `adjust:${input.operatorId ?? 0}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`
  return creditWallet({
    userId: input.userId,
    amountCents: input.amountCents,
    kind: 'adjust',
    refId,
    bizType: 'wallet.adjust',
    note: input.note,
    operatorId: input.operatorId
  })
}
