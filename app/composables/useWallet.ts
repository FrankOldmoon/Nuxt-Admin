/**
 * Wallet balance of the signed-in user, shared by the user-menu entry, buy
 * boxes and the wallet page. The server owns the ledger; this only caches the
 * last known balance and refetches on demand.
 */
export function useWalletBalance() {
  const { isLoggedIn } = useAuth()
  const balanceCents = useState<number | null>('wallet:balance', () => null)

  async function refresh(): Promise<void> {
    if (!isLoggedIn.value) {
      balanceCents.value = null
      return
    }
    const wallet = await cGet<{ balanceCents: number }>('/api/wallet').catch(() => null)
    if (wallet) balanceCents.value = wallet.balanceCents
  }

  return { balanceCents, refresh }
}
