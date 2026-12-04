<template>
  <div class="detail-view">
    <div v-if="refreshError && quote" class="cl-alert cl-alert--warning detail-refresh-notice" role="status">
      {{ refreshError }}
    </div>

    <div v-if="loading && !quote" class="cl-empty detail-empty">
      <button class="cl-close detail-close-btn detail-empty-close" type="button" aria-label="关闭美股详情" title="关闭详情 (Esc)" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
      <span class="cl-spinner"></span>加载美股行情中...
    </div>

    <div v-else-if="quote" class="detail-body cl-scroll">
      <DetailQuoteHeader
        :name="quote.name"
        :code="quote.code"
        :exchange-label="exchangeLabel"
        :price-text="`$${quote.price.toFixed(2)}`"
        :change-text="formatSignedPercent(quote.changePercent)"
        :tone="getSignedChangeTone(quote.changePercent)"
        :items="overviewItems"
        @close="emit('close')"
      />

      <div v-if="extendedQuote" class="extended-strip">
        <span class="extended-tag">{{ extendedLabel }}</span>
        <strong class="extended-price">${{ extendedQuote.price.toFixed(2) }}</strong>
        <span class="extended-change" :class="extendedToneClass">
          {{ formatSignedPercent(extendedQuote.changePercent) }}
        </span>
        <span v-if="extendedQuote.time" class="extended-time">{{ extendedQuote.time }}</span>
      </div>

      <section class="chart-card">
        <DetailChartToolbar :tabs="tabs" :active-tab="activeTab" @switch="onTabSwitch">
          <div class="cl-legend cl-legend--dot chart-meta-slot">
            <template v-if="activeTab === 'minute' && minuteLegend">
              <span class="legend-item" :style="{ '--c': minuteLineTone }">最新 ${{ minuteLegend.latestPrice.toFixed(2) }}</span>
              <span class="legend-item" style="--c: var(--series-avg)">均价 ${{ minuteLegend.avgPrice.toFixed(2) }}</span>
            </template>
            <template v-else-if="activeTab !== 'minute' && klineLegend">
              <span class="legend-item" style="--c: var(--accent)">收盘 {{ formatPrice(klineLegend.latestClose) }}</span>
              <span class="legend-item" style="--c: var(--series-1)">MA5 {{ formatMA(klineLegend.latestMA5) }}</span>
              <span class="legend-item" style="--c: var(--series-2)">MA10 {{ formatMA(klineLegend.latestMA10) }}</span>
              <span class="legend-item" style="--c: var(--series-3)">MA20 {{ formatMA(klineLegend.latestMA20) }}</span>
            </template>
          </div>
        </DetailChartToolbar>

        <div class="chart-area">
          <div v-if="chartLoading && !hasActiveChartData" class="cl-empty chart-empty">
            <span class="cl-spinner"></span>加载图表中...
          </div>

          <DetailMinuteChart
            v-else-if="activeTab === 'minute'"
            ref="minuteChartRef"
            :points="minutePoints"
            :prev-close="quote.prevClose"
            :line-tone="minuteLineTone"
          />

          <DetailKlineChart
            v-else
            ref="klineChartRef"
            :tab-key="activeTab"
            :tab-label="activeTabLabel"
            :points="currentKlinePoints"
            :viewport="activeViewport"
            @update:viewport="setActiveViewport"
          />
        </div>
      </section>
    </div>

    <div v-else class="cl-empty detail-empty">
      <button class="cl-close detail-close-btn detail-empty-close" type="button" aria-label="关闭美股详情" title="关闭详情 (Esc)" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
      <span>{{ refreshError || '暂无美股详情数据' }}</span>
      <button class="cl-btn cl-btn--ghost cl-btn--sm detail-retry-btn" type="button" @click="void loadAll()">重新加载</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import DetailQuoteHeader, { type DetailStatItem } from '../components/detail/DetailQuoteHeader.vue'
import DetailChartToolbar from '../components/detail/DetailChartToolbar.vue'
import DetailMinuteChart from '../components/detail/DetailMinuteChart.vue'
import DetailKlineChart from '../components/detail/DetailKlineChart.vue'
import type { KlinePoint, MinutePoint } from '../api/stock'
import {
  fetchUsKline,
  fetchUsMinute,
  fetchUsStocks,
  type UsExtendedQuote,
  type UsStockQuote
} from '../api/globalAssets'
import { useUsStockStore } from '../stores/usStock'
import type { KlineViewport } from '../utils/detailChart'
import { formatMA, formatPrice, formatSignedPercent, getSignedChangeTone } from '../utils/format'
import { formatCryptoCompactVolume, formatUsdCompact, formatUsdMarketCapYi } from '../utils/globalFormat'
import { isPageVisible, onPageVisibilityChange } from '../utils/windowLifecycle'

type UsTabKey = 'minute' | 'day' | 'week' | 'month'
type UsKlineTab = Exclude<UsTabKey, 'minute'>

const props = defineProps<{ code: string }>()
const emit = defineEmits<{ close: [] }>()

const usStore = useUsStockStore()

const tabs: { key: UsTabKey; label: string }[] = [
  { key: 'minute', label: '分时' },
  { key: 'day', label: '日K' },
  { key: 'week', label: '周K' },
  { key: 'month', label: '月K' }
]

const localQuote = ref<UsStockQuote | null>(null)
const minutePoints = ref<MinutePoint[]>([])
const klineCache = ref<Partial<Record<UsKlineTab, KlinePoint[]>>>({})
const viewports = ref<Partial<Record<UsKlineTab, KlineViewport>>>({})
const extendedFromKline = ref<UsExtendedQuote | null>(null)
const activeTab = ref<UsTabKey>('minute')
const loading = ref(false)
const chartLoading = ref(false)
const refreshError = ref('')

const minuteChartRef = ref<InstanceType<typeof DetailMinuteChart> | null>(null)
const klineChartRef = ref<InstanceType<typeof DetailKlineChart> | null>(null)

let refreshTimer: number | null = null
let stopVisibility: (() => void) | null = null
let requestSeq = 0

const quote = computed(() => localQuote.value ?? usStore.getQuote(props.code) ?? null)

const exchangeLabel = computed(() => {
  const q = quote.value
  if (!q) return '美股'
  const parts = [q.exchange]
  if (q.assetClass === 'GP-ETF') parts.push('ETF')
  return parts.filter(Boolean).join(' · ') || '美股'
})

const extendedQuote = computed<UsExtendedQuote | null>(() => (
  extendedFromKline.value ?? quote.value?.extended ?? null
))

const extendedLabel = computed(() => {
  const tag = extendedQuote.value?.tag
  if (tag === 'pre') return '盘前'
  if (tag === 'after') return '盘后'
  return '盘前/后'
})

const extendedToneClass = computed(() => {
  const tone = getSignedChangeTone(extendedQuote.value?.changePercent ?? 0)
  return tone === 'up' ? 'is-rise' : tone === 'down' ? 'is-fall' : ''
})

const activeTabLabel = computed(() => tabs.find((tab) => tab.key === activeTab.value)?.label ?? 'K线')
const currentKlinePoints = computed(() => (
  activeTab.value === 'minute' ? [] : (klineCache.value[activeTab.value] ?? [])
))
const activeViewport = computed(() => (
  activeTab.value === 'minute' ? undefined : viewports.value[activeTab.value]
))
const hasActiveChartData = computed(() => (
  activeTab.value === 'minute' ? minutePoints.value.length > 0 : currentKlinePoints.value.length > 0
))
const minuteLegend = computed(() => minuteChartRef.value?.summary ?? null)
const klineLegend = computed(() => klineChartRef.value?.summary ?? null)

const minuteLineTone = computed(() => {
  const pct = quote.value?.changePercent ?? 0
  return pct > 0 ? 'var(--rise-strong)' : pct < 0 ? 'var(--fall-strong)' : 'var(--accent)'
})

const overviewItems = computed<DetailStatItem[]>(() => {
  const q = quote.value
  if (!q) return []
  return [
    { label: '最高', value: `$${q.high.toFixed(2)}` },
    { label: '今开', value: `$${q.open.toFixed(2)}` },
    { label: '成交量', value: formatCryptoCompactVolume(q.volume) },
    { label: '总市值', value: formatUsdMarketCapYi(q.totalMarketCap), compact: true },
    { label: '最低', value: `$${q.low.toFixed(2)}` },
    { label: '昨收', value: `$${q.prevClose.toFixed(2)}` },
    { label: '成交额', value: formatUsdCompact(q.amount) },
    { label: '换手率', value: q.turnoverRate > 0 ? `${q.turnoverRate.toFixed(2)}%` : '--' }
  ]
})

function setActiveViewport(viewport: KlineViewport | undefined) {
  if (activeTab.value === 'minute') return
  viewports.value = {
    ...viewports.value,
    [activeTab.value]: viewport
  }
}

async function loadKlineTab(tab: UsKlineTab, seq: number) {
  chartLoading.value = true
  try {
    const payload = await fetchUsKline(props.code, tab)
    if (seq !== requestSeq) return
    klineCache.value = {
      ...klineCache.value,
      [tab]: payload.points
    }
    if (payload.extended) {
      extendedFromKline.value = payload.extended
    }
  } finally {
    if (seq === requestSeq) {
      chartLoading.value = false
    }
  }
}

async function loadAll() {
  const seq = ++requestSeq
  loading.value = !quote.value
  try {
    const [quotes, minute, dayPayload] = await Promise.all([
      fetchUsStocks([props.code]),
      fetchUsMinute(props.code),
      fetchUsKline(props.code, 'day')
    ])
    if (seq !== requestSeq) return
    if (quotes.length > 0) {
      localQuote.value = quotes[0]
      refreshError.value = ''
    } else if (!quote.value) {
      refreshError.value = '美股行情未返回数据，请稍后重试'
    }
    minutePoints.value = minute
    klineCache.value = {
      ...klineCache.value,
      day: dayPayload.points
    }
    extendedFromKline.value = dayPayload.extended ?? null
  } catch (error) {
    if (seq !== requestSeq) return
    refreshError.value = error instanceof Error ? error.message : String(error)
  } finally {
    if (seq === requestSeq) {
      loading.value = false
    }
  }

  if (activeTab.value !== 'minute' && activeTab.value !== 'day' && !klineCache.value[activeTab.value]) {
    await loadKlineTab(activeTab.value, seq)
  }
}

function onTabSwitch(tabKey: string) {
  const next = tabKey as UsTabKey
  if (next === activeTab.value) return
  activeTab.value = next
  if (next !== 'minute' && !klineCache.value[next]) {
    void loadKlineTab(next, requestSeq)
  }
}

function startPolling() {
  if (refreshTimer !== null) return
  refreshTimer = window.setInterval(() => {
    if (isPageVisible()) {
      void loadAll()
    }
  }, 20_000)
}

function stopPolling() {
  if (refreshTimer !== null) {
    window.clearInterval(refreshTimer)
    refreshTimer = null
  }
}

watch(() => props.code, () => {
  localQuote.value = usStore.getQuote(props.code) ?? null
  minutePoints.value = []
  klineCache.value = {}
  viewports.value = {}
  extendedFromKline.value = null
  refreshError.value = ''
  void loadAll()
})

onMounted(() => {
  void loadAll()
  startPolling()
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
  stopPolling()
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

.extended-strip {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
  width: fit-content;
}

.extended-tag {
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: var(--fs-xs);
  font-weight: 700;
}

.extended-price {
  color: var(--text-primary);
  font-weight: 700;
}

.extended-change.is-rise {
  color: var(--rise-text);
}

.extended-change.is-fall {
  color: var(--fall-text);
}

.extended-time {
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

.chart-card {
  flex: 1 0 auto;
  min-height: 400px;
  display: flex;
  flex-direction: column;
  padding-top: 6px;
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
</style>
