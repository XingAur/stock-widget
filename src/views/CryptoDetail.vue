<template>
  <div class="detail-view">
    <div v-if="refreshError && quote" class="cl-alert cl-alert--warning detail-refresh-notice" role="status">
      {{ refreshError }}
    </div>

    <div v-if="loading && !quote" class="cl-empty detail-empty">
      <button class="cl-close detail-close-btn detail-empty-close" type="button" aria-label="关闭币安详情" title="关闭详情 (Esc)" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
      <span class="cl-spinner"></span>加载币安行情中...
    </div>

    <div v-else-if="quote" class="detail-body cl-scroll">
      <DetailQuoteHeader
        :name="displayName"
        :code="quote.symbol"
        :exchange-label="marketLabel"
        :price-text="formatCryptoPrice(quote.price)"
        :change-text="formatSignedPercent(quote.changePercent)"
        :tone="getSignedChangeTone(quote.changePercent)"
        :items="overviewItems"
        @close="emit('close')"
      />

      <section class="chart-card">
        <DetailChartToolbar :tabs="tabs" :active-tab="activeInterval" @switch="onTabSwitch">
          <div class="cl-legend cl-legend--dot chart-meta-slot">
            <template v-if="klineLegend">
              <span class="legend-item" style="--c: var(--accent)">收盘 {{ formatCryptoPrice(klineLegend.latestClose) }}</span>
              <span class="legend-item" style="--c: var(--series-1)">MA5 {{ formatCryptoPrice(klineLegend.latestMA5) }}</span>
              <span class="legend-item" style="--c: var(--series-2)">MA10 {{ formatCryptoPrice(klineLegend.latestMA10) }}</span>
              <span class="legend-item" style="--c: var(--series-3)">MA20 {{ formatCryptoPrice(klineLegend.latestMA20) }}</span>
            </template>
          </div>
        </DetailChartToolbar>

        <div class="crypto-chart-layout">
          <div class="chart-area">
            <div v-if="chartLoading && currentPoints.length === 0" class="cl-empty chart-empty">
              <span class="cl-spinner"></span>加载 K 线中...
            </div>
            <DetailKlineChart
              v-else
              ref="klineChartRef"
              :tab-key="activeInterval"
              :tab-label="activeTabLabel"
              :points="currentPoints"
              :viewport="activeViewport"
              :price-formatter="formatCryptoPrice"
              @update:viewport="setActiveViewport"
            />
          </div>

          <DetailOrderBook
            :sell-rows="sellOrderBookRows"
            :buy-rows="buyOrderBookRows"
            :tone="orderBookTone"
            :buy-percent="orderBookBalance.buyPercent"
            :sell-percent="orderBookBalance.sellPercent"
          />
        </div>
      </section>
    </div>

    <div v-else class="cl-empty detail-empty">
      <button class="cl-close detail-close-btn detail-empty-close" type="button" aria-label="关闭币安详情" title="关闭详情 (Esc)" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
      <span>{{ refreshError || '暂无币安详情数据' }}</span>
      <button class="cl-btn cl-btn--ghost cl-btn--sm detail-retry-btn" type="button" @click="void loadAll()">重新加载</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import DetailQuoteHeader, { type DetailStatItem } from '../components/detail/DetailQuoteHeader.vue'
import DetailChartToolbar from '../components/detail/DetailChartToolbar.vue'
import DetailKlineChart from '../components/detail/DetailKlineChart.vue'
import DetailOrderBook from '../components/detail/DetailOrderBook.vue'
import type { KlinePoint } from '../api/stock'
import {
  fetchCryptoDepth,
  fetchCryptoKlines,
  fetchCryptoQuotes,
  type CryptoKlineInterval,
  type CryptoOrderBook,
  type CryptoQuote
} from '../api/globalAssets'
import { useCryptoStore } from '../stores/crypto'
import { clamp, type KlineViewport, type OrderBookDisplayRow } from '../utils/detailChart'
import { formatSignedPercent, getSignedChangeTone } from '../utils/format'
import {
  formatCryptoCompactVolume,
  formatCryptoPairName,
  formatCryptoPrice,
  formatFundingCountdown,
  formatFundingRate
} from '../utils/globalFormat'
import { isPageVisible, onPageVisibilityChange } from '../utils/windowLifecycle'

const props = defineProps<{ code: string }>()
const emit = defineEmits<{ close: [] }>()

const cryptoStore = useCryptoStore()

const tabs: { key: CryptoKlineInterval; label: string }[] = [
  { key: '1m', label: '1分' },
  { key: '5m', label: '5分' },
  { key: '15m', label: '15分' },
  { key: '1h', label: '1时' },
  { key: '4h', label: '4时' },
  { key: '1d', label: '日K' }
]

const localQuote = ref<CryptoQuote | null>(null)
const depth = ref<CryptoOrderBook>({ bids: [], asks: [] })
const activeInterval = ref<CryptoKlineInterval>('15m')
const klineCache = ref<Partial<Record<CryptoKlineInterval, KlinePoint[]>>>({})
const viewports = ref<Partial<Record<CryptoKlineInterval, KlineViewport>>>({})
type Resource = 'quote' | 'depth' | CryptoKlineInterval
const pending = ref(new Set<Resource>())
const failures = ref(new Map<Resource, string>())
const loading = computed(() => pending.value.has('quote'))
const chartLoading = computed(() => pending.value.has(activeInterval.value))
const refreshError = computed(() => [
  failures.value.get('quote'), failures.value.get('depth'), failures.value.get(activeInterval.value)
].filter(Boolean).join('；'))
const nowMs = ref(Date.now())
const klineChartRef = ref<InstanceType<typeof DetailKlineChart> | null>(null)

let refreshTimer: number | null = null
let countdownTimer: number | null = null
let stopVisibility: (() => void) | null = null

const quote = computed(() => localQuote.value ?? cryptoStore.getQuote(props.code) ?? null)

const displayName = computed(() => quote.value ? formatCryptoPairName(quote.value) : props.code)

const marketLabel = computed(() => (
  quote.value?.marketType === 'um' ? '币安 U本位永续' : '币安现货'
))

const activeTabLabel = computed(() => (
  tabs.find((tab) => tab.key === activeInterval.value)?.label ?? 'K线'
))

const currentPoints = computed(() => klineCache.value[activeInterval.value] ?? [])
const activeViewport = computed(() => viewports.value[activeInterval.value])
const klineLegend = computed(() => klineChartRef.value?.summary ?? null)

const overviewItems = computed<DetailStatItem[]>(() => {
  const q = quote.value
  if (!q) return []
  const items: DetailStatItem[] = [
    { label: '24h 最高', value: formatCryptoPrice(q.high24h) },
    { label: '24h 最低', value: formatCryptoPrice(q.low24h) },
    { label: `24h 量(${q.baseAsset})`, value: formatCryptoCompactVolume(q.volume24h) },
    { label: `24h 额(${q.quoteAsset})`, value: formatCryptoCompactVolume(q.quoteVolume24h) }
  ]

  if (q.marketType === 'um') {
    items.push(
      { label: '标记价格', value: formatCryptoPrice(q.markPrice) },
      { label: '指数价格', value: formatCryptoPrice(q.indexPrice) },
      { label: '资金费率', value: formatFundingRate(q.fundingRate) },
      { label: '下次结算', value: formatFundingCountdown(q.nextFundingTime, nowMs.value) }
    )
  }

  return items
})

const maxDepthQty = computed(() => Math.max(
  1e-9,
  ...depth.value.asks.map((l) => l.quantity),
  ...depth.value.bids.map((l) => l.quantity)
))

const sellOrderBookRows = computed<OrderBookDisplayRow[]>(() => {
  const labels = ['卖5', '卖4', '卖3', '卖2', '卖1']
  const ordered = [...Array.from({ length: 5 }, (_, i) => depth.value.asks[i] ?? null)].reverse()
  return labels.map((label, i) => {
    const level = ordered[i]
    return {
      label,
      priceText: level ? formatCryptoPrice(level.price) : '--',
      volumeText: level ? formatCryptoCompactVolume(level.quantity) : '--',
      side: 'sell',
      depthPercent: level ? clamp((level.quantity / maxDepthQty.value) * 100, 2, 100) : 0
    }
  })
})

const buyOrderBookRows = computed<OrderBookDisplayRow[]>(() => {
  const labels = ['买1', '买2', '买3', '买4', '买5']
  return labels.map((label, i) => {
    const level = depth.value.bids[i] ?? null
    return {
      label,
      priceText: level ? formatCryptoPrice(level.price) : '--',
      volumeText: level ? formatCryptoCompactVolume(level.quantity) : '--',
      side: 'buy',
      depthPercent: level ? clamp((level.quantity / maxDepthQty.value) * 100, 2, 100) : 0
    }
  })
})

const orderBookTone = computed(() => {
  const pct = quote.value?.changePercent ?? 0
  return pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'
})

const orderBookBalance = computed(() => {
  const buy = depth.value.bids.reduce((sum, l) => sum + l.quantity, 0)
  const sell = depth.value.asks.reduce((sum, l) => sum + l.quantity, 0)
  const total = buy + sell
  if (total <= 0) return { buyPercent: 50, sellPercent: 50 }
  const buyPercent = Math.round((buy / total) * 100)
  return { buyPercent, sellPercent: 100 - buyPercent }
})

function setActiveViewport(viewport: KlineViewport | undefined) {
  viewports.value = {
    ...viewports.value,
    [activeInterval.value]: viewport
  }
}

async function refreshResource<T>(
  key: Resource,
  load: () => Promise<T>,
  apply: (result: T) => boolean,
  failureText: string
) {
  const requests = pending.value
  if (requests.has(key)) return
  requests.add(key)
  try {
    const result = await load()
    if (pending.value !== requests) return
    if (apply(result)) failures.value.delete(key)
    else failures.value.set(key, failureText)
  } catch (error) {
    if (pending.value === requests) {
      failures.value.set(key, failureText + '：' + (error instanceof Error ? error.message : String(error)))
    }
  } finally {
    requests.delete(key)
  }
}

function loadKlines(interval: CryptoKlineInterval) {
  return refreshResource(interval, () => fetchCryptoKlines(props.code, interval, 120), (points) => {
    if (!points.length) return false
    klineCache.value[interval] = points
    return true
  }, '当前周期 K 线更新失败')
}

function loadAll() {
  return Promise.all([
    refreshResource('quote', () => fetchCryptoQuotes([props.code]), (quotes) => {
      const item = quotes.find((item) => item.id === props.code)
      if (!item) return false
      localQuote.value = item
      return true
    }, '币安报价更新失败'),
    refreshResource('depth', () => fetchCryptoDepth(props.code), (book) => {
      if (!book.bids.length && !book.asks.length) return false
      depth.value = book
      return true
    }, '盘口更新失败'),
    loadKlines(activeInterval.value)
  ])
}

function onTabSwitch(tabKey: string) {
  const next = tabKey as CryptoKlineInterval
  if (next === activeInterval.value) return
  activeInterval.value = next
  if (!klineCache.value[next]) {
    void loadKlines(next)
  }
}

function startPolling() {
  if (refreshTimer !== null) return
  refreshTimer = window.setInterval(() => {
    if (isPageVisible()) {
      void loadAll()
    }
  }, 10_000)
}

function stopPolling() {
  if (refreshTimer !== null) {
    window.clearInterval(refreshTimer)
    refreshTimer = null
  }
}

watch(() => props.code, () => {
  localQuote.value = cryptoStore.getQuote(props.code) ?? null
  depth.value = { bids: [], asks: [] }
  klineCache.value = {}
  viewports.value = {}
  pending.value = new Set()
  failures.value.clear()
  void loadAll()
})

onMounted(() => {
  void loadAll()
  startPolling()
  countdownTimer = window.setInterval(() => {
    nowMs.value = Date.now()
  }, 1000)
  stopVisibility = onPageVisibilityChange((visible) => {
    if (visible) {
      startPolling()
      void loadAll()
    } else {
      stopPolling()
    }
  })
})

onUnmounted(() => {
  pending.value = new Set()
  stopPolling()
  if (countdownTimer !== null) {
    window.clearInterval(countdownTimer)
    countdownTimer = null
  }
  stopVisibility?.()
})
</script>

<style scoped>
.detail-view {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 0 18px 14px;
  min-width: 0;
  position: relative;
}

.detail-refresh-notice {
  margin-top: 8px;
}

.detail-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.detail-empty {
  flex: 1;
  min-height: 260px;
  position: relative;
  gap: 10px;
}

.detail-empty-close {
  position: absolute;
  top: 12px;
  right: 0;
}

.chart-card {
  flex: 1 0 auto;
  min-height: 400px;
  display: flex;
  flex-direction: column;
  padding-top: 6px;
}

.crypto-chart-layout {
  flex: 1;
  min-height: 320px;
  display: flex;
  gap: 12px;
  min-width: 0;
}

.chart-area {
  flex: 1;
  min-width: 0;
  min-height: 320px;
  display: flex;
  flex-direction: column;
}

.chart-empty {
  flex: 1;
  min-height: 320px;
}

.chart-meta-slot {
  font-variant-numeric: tabular-nums;
}

@media (max-width: 620px) {
  .crypto-chart-layout {
    flex-direction: column;
  }
}
</style>
