<template>
  <UContainer class="max-w-3xl py-8">
    <div>
      <h1 class="text-2xl font-bold">{{ $t('wallet.title') }}</h1>
      <p class="mt-1 text-sm text-muted">{{ $t('wallet.subtitle') }}</p>
    </div>

    <UAlert
      v-if="!walletEnabled"
      class="mt-6"
      color="neutral"
      variant="subtle"
      :title="$t('wallet.disabled')"
    />

    <UAlert
      v-else-if="!isLoggedIn"
      class="mt-6"
      color="info"
      variant="subtle"
      :title="$t('wallet.loginRequired')"
    >
      <template #actions>
        <UButton
          color="primary"
          size="xs"
          :to="`${localePath('/login')}?redirect=${encodeURIComponent(route.fullPath)}`"
        >
          {{ $t('wallet.signIn') }}
        </UButton>
      </template>
    </UAlert>

    <template v-else>
      <!-- Balance -->
      <section class="mt-6 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-6 text-white shadow-sm">
        <div class="text-xs uppercase tracking-wide text-white/80">{{ $t('wallet.balance') }}</div>
        <div class="mt-2 text-4xl font-extrabold">{{ formatMoney(balanceCents ?? 0, 'cny') }}</div>
      </section>

      <!-- Top up -->
      <section class="mt-6 rounded-2xl border border-default bg-default p-5">
        <h2 class="font-bold text-highlighted">{{ $t('wallet.rechargeTitle') }}</h2>

        <div class="mt-4 flex flex-wrap gap-2">
          <UButton
            v-for="preset in PRESETS"
            :key="preset"
            size="sm"
            :color="amountYuan === preset ? 'primary' : 'neutral'"
            :variant="amountYuan === preset ? 'solid' : 'outline'"
            @click="amountYuan = preset"
          >
            {{ formatMoney(preset * 100, 'cny') }}
          </UButton>
        </div>

        <div class="mt-4 flex items-center gap-2">
          <UInput
            v-model.number="amountYuan"
            type="number"
            min="1"
            max="50000"
            step="1"
            class="w-40"
          />
          <span class="text-sm text-muted">CNY</span>
        </div>

        <div class="mt-4 flex flex-wrap gap-2">
          <UButton
            color="info"
            icon="i-lucide-credit-card"
            :loading="busyChannel === 'alipay'"
            @click="recharge('alipay')"
          >
            {{ $t('wallet.alipay') }}
          </UButton>
          <UButton
            color="success"
            icon="i-lucide-qr-code"
            :loading="busyChannel === 'wxpay'"
            @click="recharge('wxpay')"
          >
            {{ $t('wallet.wxpay') }}
          </UButton>
          <UButton
            color="secondary"
            icon="i-lucide-globe"
            :loading="busyChannel === 'stripe'"
            @click="recharge('stripe')"
          >
            {{ $t('wallet.stripe') }}
          </UButton>
        </div>

        <UAlert
          v-if="errorMessage"
          class="mt-4"
          color="error"
          variant="subtle"
          :title="errorMessage"
        />
      </section>

      <!-- Ledger -->
      <section class="mt-6 rounded-2xl border border-default bg-default p-5">
        <h2 class="font-bold text-highlighted">{{ $t('wallet.ledgerTitle') }}</h2>

        <div v-if="pending" class="mt-4 space-y-2">
          <USkeleton class="h-10 rounded-xl" />
          <USkeleton class="h-10 rounded-xl" />
        </div>
        <p v-else-if="!transactions.length" class="mt-4 text-sm text-muted">
          {{ $t('wallet.empty') }}
        </p>
        <ul v-else class="mt-4 divide-y divide-default">
          <li
            v-for="tx in transactions"
            :key="tx.id"
            class="flex items-center gap-3 py-2.5 text-sm"
          >
            <UBadge :color="tx.amountCents >= 0 ? 'success' : 'neutral'" variant="subtle" size="sm">
              {{ $t(`wallet.kind.${tx.kind}`) }}
            </UBadge>
            <span class="min-w-0 flex-1 truncate text-muted">{{ tx.note || tx.refId }}</span>
            <span class="font-semibold" :class="tx.amountCents >= 0 ? 'text-success' : 'text-default'">
              {{ tx.amountCents >= 0 ? '+' : '-' }}{{ formatMoney(Math.abs(tx.amountCents), 'cny') }}
            </span>
            <span class="shrink-0 text-xs text-dimmed">{{ formatDate(tx.createdAt) }}</span>
          </li>
        </ul>
      </section>
    </template>
  </UContainer>

  <!-- WeChat Pay: scan the QR, the page polls until the order settles. -->
  <UModal v-model:open="wxOpen" :title="$t('wallet.wxpay')">
    <template #body>
      <div class="flex flex-col items-center gap-3 py-4">
        <img v-if="wxQrDataUrl" :src="wxQrDataUrl" alt="QR" class="size-56">
        <p class="text-sm text-muted">
          {{ wxStatus === 'paid' ? $t('wallet.paid') : $t('wallet.scanToPay') }}
        </p>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
/**
 * Wallet page: balance, top-up through the host's payment gateways and the
 * ledger of every credit / debit.
 *
 * Top-ups are written as host gateway orders (`bizType = wallet.recharge`); the
 * wallet is credited by the gateway callback, or by the reconciliation below
 * when the browser comes back from the cashier.
 *
 * The whole feature is behind the `wallet.enabled` config (off by default), so
 * the page also answers for a deployment that has not switched it on.
 */
import QRCode from 'qrcode'
import { formatMoney } from '~/utils/money'

interface WalletTransaction {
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

const PRESETS = [10, 50, 100, 200, 500]
const MIN_YUAN = 1
const MAX_YUAN = 50_000

const { t, locale } = useI18n()
const { isLoggedIn } = useAuth()
const { data: publicConfig } = usePublicConfig()
const localePath = useLocalePath()
const route = useRoute()
const toast = useToast()
const { balanceCents, refresh: refreshBalance } = useWalletBalance()

const walletEnabled = computed(() => {
  const raw = publicConfig.value?.configs?.['wallet.enabled']
  return raw === 'true' || raw === '1'
})

const { data, pending, refresh } = await useAsyncData<{ balanceCents: number, transactions: WalletTransaction[] } | null>(
  'wallet',
  () => (isLoggedIn.value && walletEnabled.value
    ? cGet<{ balanceCents: number, transactions: WalletTransaction[] }>('/api/wallet')
    : Promise.resolve(null))
)

const transactions = computed(() => data.value?.transactions ?? [])

const amountYuan = ref<number>(50)
const busyChannel = ref<string>('')
const errorMessage = ref('')

const wxOpen = ref(false)
const wxQrDataUrl = ref('')
const wxOutTradeNo = ref('')
const wxStatus = ref<'pending' | 'paid' | 'closed'>('pending')
let wxPollTimer: ReturnType<typeof setInterval> | null = null

function stopWxPolling(): void {
  if (wxPollTimer) {
    clearInterval(wxPollTimer)
    wxPollTimer = null
  }
}

async function reconcile(outTradeNo: string, channel: string | null): Promise<string> {
  const res = await cGet<{ status: string }>('/api/wallet/recharge', {
    outTradeNo,
    ...(channel ? { channel } : {})
  })
  return res.status
}

async function refreshAll(): Promise<void> {
  await Promise.all([refresh(), refreshBalance()])
}

async function recharge(channel: 'alipay' | 'wxpay' | 'stripe'): Promise<void> {
  if (busyChannel.value) return
  const amountCents = Math.round(Number(amountYuan.value) * 100)
  if (!Number.isSafeInteger(amountCents) || amountCents < MIN_YUAN * 100 || amountCents > MAX_YUAN * 100) {
    errorMessage.value = t('wallet.invalidAmount', { min: MIN_YUAN, max: MAX_YUAN })
    return
  }

  busyChannel.value = channel
  errorMessage.value = ''
  try {
    const res = await cPost<{ outTradeNo: string, payUrl?: string, url?: string, codeUrl?: string }>(
      '/api/wallet/recharge',
      { amountCents, channel }
    )

    if (channel === 'alipay' && res.payUrl) {
      window.location.href = res.payUrl
      return
    }
    if (channel === 'stripe' && res.url) {
      window.location.href = res.url
      return
    }
    if (channel === 'wxpay' && res.codeUrl) {
      wxOutTradeNo.value = res.outTradeNo
      wxStatus.value = 'pending'
      wxQrDataUrl.value = await QRCode.toDataURL(res.codeUrl, { width: 240, margin: 1 })
      wxOpen.value = true
      startWxPolling()
    }
  } catch (error) {
    errorMessage.value = extractErrorMessage(error, t('wallet.rechargeFailed'))
  } finally {
    busyChannel.value = ''
  }
}

function startWxPolling(): void {
  stopWxPolling()
  wxPollTimer = setInterval(async () => {
    const outTradeNo = wxOutTradeNo.value
    if (!outTradeNo) return
    const status = await reconcile(outTradeNo, 'wxpay').catch(() => 'pending')
    if (status === 'paid') {
      wxStatus.value = 'paid'
      stopWxPolling()
      wxOpen.value = false
      toast.add({ title: t('wallet.paid'), color: 'success', icon: 'i-lucide-circle-check-big' })
      await refreshAll()
    } else if (status === 'closed') {
      wxStatus.value = 'closed'
      stopWxPolling()
    }
  }, 3000)
}

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(String(locale.value), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

onMounted(async () => {
  // Back from the Alipay / Stripe cashier: settle the order before showing the
  // balance, in case the gateway callback has not arrived yet.
  const outTradeNo = String(route.query.outTradeNo ?? '').trim()
  if (!outTradeNo || !isLoggedIn.value || !walletEnabled.value) return
  const channel = route.query.channel ? String(route.query.channel) : null
  const status = await reconcile(outTradeNo, channel).catch(() => 'pending')
  if (status === 'paid') {
    toast.add({ title: t('wallet.paid'), color: 'success', icon: 'i-lucide-circle-check-big' })
  }
  await refreshAll()
})

onBeforeUnmount(stopWxPolling)

usePageMeta({ title: () => t('wallet.title'), indexable: false })
</script>
