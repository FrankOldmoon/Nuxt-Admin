/**
 * Host — order fulfilment hook for business modules.
 *
 * The gateway callbacks (`alipay` / `wx` / `stripe` notify endpoints) own the
 * order tables and the built-in membership / credits fulfilment. Modules that
 * sell their own goods (course wallet top-ups, for example) register a fulfiller
 * for their `bizType` here instead of patching the callbacks.
 *
 * A registered fulfiller must be idempotent: gateways retry their callbacks and
 * the retry arrives after the order row was already marked paid.
 */

export interface OrderFulfilmentInput {
  /** alipay | wxpay | stripe */
  channel: string
  outTradeNo: string
  userId: number | null
  /** Order amount in cents (fen for CNY gateways). */
  amountCents: number
  bizRefId?: number | null
}

export type OrderFulfiller = (input: OrderFulfilmentInput) => Promise<void>

const fulfillers = new Map<string, OrderFulfiller>()

/** Register the fulfilment of one `bizType`. Call it from a module's Nitro plugin. */
export function registerOrderFulfiller(bizType: string, fulfiller: OrderFulfiller): void {
  fulfillers.set(bizType, fulfiller)
}

/**
 * Run the fulfiller registered for a paid order. Returns false when no module
 * handles that `bizType`. Failures are logged, never thrown: the gateway must
 * still get its acknowledgement, and the order row stays the source of truth a
 * module can reconcile against.
 */
export async function fulfilRegisteredOrder(
  bizType: string | null | undefined,
  input: OrderFulfilmentInput
): Promise<boolean> {
  if (!bizType) return false
  const fulfiller = fulfillers.get(bizType)
  if (!fulfiller) return false
  try {
    await fulfiller(input)
    return true
  } catch (error) {
    console.error(`[orders] fulfilment failed | bizType: ${bizType} | outTradeNo: ${input.outTradeNo}`, error)
    return false
  }
}
