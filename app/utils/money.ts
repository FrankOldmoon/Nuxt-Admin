/**
 * Money formatting shared by every module that shows a price or a balance.
 * Amounts are integer cents everywhere; only display converts to a decimal.
 */

const CURRENCY_SYMBOLS: Record<string, string> = { cny: '¥', usd: '$', gbp: '£', eur: '€' }

/** `¥12` / `¥12.50` / `12.50 USD` for a cents amount. */
export function formatMoney(cents: number, currency = 'cny'): string {
  const amount = Number(cents || 0) / 100
  const text = Number.isInteger(amount) ? String(amount) : amount.toFixed(2)
  const code = String(currency || '').toLowerCase()
  const symbol = CURRENCY_SYMBOLS[code]
  return symbol ? `${symbol}${text}` : `${text} ${code.toUpperCase()}`
}
