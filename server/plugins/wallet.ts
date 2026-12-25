import { createError } from 'h3'
import type { TableMeta } from '../../app/types/dashboard'
import { walletTransactions } from '../database/schema'
import { registerDashboardTable } from '../utils/dashboard/tables'
import { registerTableHandler } from '../utils/dashboard/tableOverrides'
import { registerOrderFulfiller } from '../utils/orderFulfilment'
import { creditWallet, WALLET_BIZ_TYPE } from '../utils/wallet'

/**
 * Host wallet plugin.
 *
 * 1. Gateway callbacks for `wallet.recharge` orders credit the wallet exactly
 *    once per order.
 * 2. The ledger is exposed in the dashboard as read-only audit data; balances
 *    are never edited by hand (use POST /api/wallet/adjust instead).
 */

const walletTransactionMeta: TableMeta = {
  table: 'walletTransactions',
  label: 'Wallet Ledger',
  icon: 'i-lucide-wallet',
  custom: false,
  fields: [
    { key: 'id', label: 'ID', type: 'number', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'userId', label: 'User', type: 'relation', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false, relation: { table: 'users', labelKey: 'username', valueKey: 'id' } },
    { key: 'amountCents', label: 'Amount (cents)', type: 'number', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false, helpText: 'Signed: positive credits the wallet, negative debits it.' },
    {
      key: 'kind',
      label: 'Kind',
      type: 'select',
      nullable: false,
      showInForm: false,
      showInTable: true,
      showInDetail: true,
      editable: false,
      options: [
        { label: 'Recharge', value: 'recharge' },
        { label: 'Purchase', value: 'purchase' },
        { label: 'Refund', value: 'refund' },
        { label: 'Adjust', value: 'adjust' }
      ]
    },
    { key: 'refId', label: 'Reference', type: 'text', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false, helpText: 'Idempotency key of this ledger row.' },
    { key: 'bizType', label: 'Business', type: 'text', nullable: true, showInForm: false, showInTable: true, showInDetail: true, editable: false, helpText: 'Who wrote the row: wallet.recharge for top-ups, a module id otherwise.' },
    { key: 'bizRefId', label: 'Business reference', type: 'number', nullable: true, showInForm: false, showInTable: false, showInDetail: true, editable: false },
    { key: 'outTradeNo', label: 'Gateway order', type: 'text', nullable: true, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'note', label: 'Note', type: 'text', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'operatorId', label: 'Operator', type: 'number', nullable: true, showInForm: false, showInTable: false, showInDetail: true, editable: false },
    { key: 'createdAt', label: 'Created at', type: 'datetime', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false }
  ],
  features: {
    softDelete: false,
    search: ['refId', 'outTradeNo', 'note', 'bizType'],
    defaultSort: { field: 'id', order: 'desc' },
    detail: true
  }
}

export default defineNitroPlugin(() => {
  registerOrderFulfiller(WALLET_BIZ_TYPE, async ({ channel, outTradeNo, userId, amountCents }) => {
    if (!userId) {
      console.error('[wallet] recharge order without a user:', outTradeNo)
      return
    }
    const result = await creditWallet({
      userId,
      amountCents,
      kind: 'recharge',
      refId: `${channel}:${outTradeNo}`,
      bizType: WALLET_BIZ_TYPE,
      outTradeNo,
      note: `Wallet recharge (${channel})`
    })
    console.log(
      `[wallet] recharge ${result.applied ? 'credited' : 'already credited'} | order: ${outTradeNo} | balance: ${result.balanceCents}`
    )
  })

  registerDashboardTable(
    { meta: walletTransactionMeta, getTable: () => walletTransactions },
    { menuOrder: 49, exposure: 'generic-crud' }
  )

  // The generic CRUD API would happily insert / edit / delete ledger rows,
  // which would break the "balance = SUM(rows)" invariant. Reading stays
  // generic; every write goes through the wallet helpers instead.
  const readOnly = () => {
    throw createError({
      statusCode: 405,
      statusMessage: 'Method Not Allowed',
      message: 'The wallet ledger is read-only: rows come from recharge callbacks, purchases and POST /api/wallet/adjust'
    })
  }
  registerTableHandler({
    table: 'walletTransactions',
    create: readOnly,
    update: readOnly,
    batch: readOnly,
    import: readOnly,
    upload: readOnly,
    seed: readOnly
  })
})
