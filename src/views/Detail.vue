<template>
  <div class="detail-view">
    <DetailIndicesStrip v-if="settingsStore.settings.showIndices" :indices="indices" />

    <div v-if="detailRefreshError && detail" class="cl-alert cl-alert--warning detail-refresh-notice" role="status">
      {{ detailRefreshError }}
    </div>

    <div v-if="loading && !detail" class="cl-empty detail-empty">
      <button class="cl-close detail-close-btn detail-empty-close" type="button" aria-label="关闭股票详情" title="关闭详情 (Esc)" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
      <span class="cl-spinner"></span>加载中...
    </div>

    <div v-else-if="detail" class="detail-body cl-scroll">
      <DetailQuoteHeader
        :name="detail.name"
        :code="code"
        :exchange-label="exchangeLabel"
        :price-text="detail.price.toFixed(2)"
        :change-text="formatSignedPercent(detail.changePercent)"
        :tone="getSignedChangeTone(detail.changePercent)"
        :items="overviewItems"
        :tags="headerTags"
        @tags-click="scrollToCompanyInfo"
        @close="emit('close')"
      />

      <section class="chart-card">
        <DetailChartToolbar :tabs="tabs" :active-tab="activeTab" @switch="onChartTabSwitch">
          <div class="cl-legend cl-legend--dot chart-meta-slot">
            <template v-if="activeTab === 'minute' && minuteLegend">
              <span class="legend-item" :style="{ '--c': minuteLineTone }">最新 {{ minuteLegend.latestPrice.toFixed(2) }}</span>
              <span class="legend-item" style="--c: var(--series-avg)">均价 {{ minuteLegend.avgPrice.toFixed(2) }}</span>
            </template>
            <template v-else-if="activeTab !== 'minute' && activeTab !== 'estimate' && klineLegend">
              <span class="legend-item" style="--c: var(--accent)">收盘 {{ formatPrice(klineLegend.latestClose) }}</span>
              <span class="legend-item" style="--c: var(--series-1)">MA5 {{ formatMA(klineLegend.latestMA5) }}</span>
              <span class="legend-item" style="--c: var(--series-2)">MA10 {{ formatMA(klineLegend.latestMA10) }}</span>
              <span class="legend-item" style="--c: var(--series-3)">MA20 {{ formatMA(klineLegend.latestMA20) }}</span>
              <span class="legend-item" style="--c: var(--series-4)">MA30 {{ formatMA(klineLegend.latestMA30) }}</span>
            </template>
          </div>
        </DetailChartToolbar>

        <div class="chart-area">
          <template v-if="activeTab === 'estimate'">
            <div class="estimate-tab">
              <DetailMoveEstimate
                :code="code"
                :name="detail.name"
                :price="detail.price"
                :change-percent="detail.changePercent"
                :prev-close="detail.prevClose"
                :volume="detail.volume"
                :turnover-rate="detail.turnoverRate"
                :limit-up="detail.limitUp"
                :limit-down="detail.limitDown"
                :has-price-limit="detail.hasPriceLimit"
                :listing-date="companyProfile?.listingDate"
                :announcements="companyProfile?.announcements"
                :day-points="moveKline.length ? moveKline : klineCache.day ?? []"
                :index-points="indexKline"
                :quote-time="detail.time"
                :loading="moveLoading"
                @refresh="refreshMoveEstimate"
              />
            </div>
          </template>

          <div v-else-if="chartLoading && !hasActiveChartData" class="cl-empty chart-empty">
            <span class="cl-spinner"></span>加载图表中...
          </div>

          <DetailMinuteChart
            v-else-if="activeTab === 'minute'"
            ref="minuteChartRef"
            :points="detail.minute ?? []"
            :prev-close="detail.prevClose"
            :line-tone="minuteLineTone"
          >
            <template #orderbook>
              <DetailOrderBook
                :sell-rows="sellOrderBookRows"
                :buy-rows="buyOrderBookRows"
                :tone="orderBookToneClass"
                :buy-percent="orderBookBalance.buyPercent"
                :sell-percent="orderBookBalance.sellPercent"
              />
            </template>
          </DetailMinuteChart>

          <DetailKlineChart
            v-else
            ref="klineChartRef"
            :tab-key="activeTab"
            :tab-label="activeTabLabel"
            :points="currentKlinePoints"
            :viewport="activeKlineViewport"
            @update:viewport="setActiveKlineViewport"
          />
        </div>
      </section>

      <DetailCompanyInfo
        ref="companyInfoRef"
        :profile="companyProfile"
        :loading="companyLoading"
        :error="companyError"
      />
    </div>

    <div v-else class="cl-empty detail-empty">
      <button class="cl-close detail-close-btn detail-empty-close" type="button" aria-label="关闭股票详情" title="关闭详情 (Esc)" @click="emit('close')">
        <X aria-hidden="true" />
      </button>
      <span>{{ detailRefreshError || '暂无详情数据' }}</span>
      <button class="cl-btn cl-btn--ghost cl-btn--sm detail-retry-btn" type="button" @click="void loadAll()">重新加载</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import DetailIndicesStrip from '../components/detail/DetailIndicesStrip.vue'
import DetailQuoteHeader, { type DetailStatItem } from '../components/detail/DetailQuoteHeader.vue'
import DetailOrderBook from '../components/detail/DetailOrderBook.vue'
import DetailChartToolbar from '../components/detail/DetailChartToolbar.vue'
import DetailCompanyInfo from '../components/detail/DetailCompanyInfo.vue'
import DetailMoveEstimate from '../components/detail/DetailMoveEstimate.vue'
import DetailMinuteChart from '../components/detail/DetailMinuteChart.vue'
import DetailKlineChart from '../components/detail/DetailKlineChart.vue'
import {
  fetchIndices,
  fetchKlineData,
  fetchMoveKline,
  fetchStockDetail,
  fetchStockProfile,
  type StockProfile,
  type ChartPeriod,
  type IndexData,
  type KlinePoint,
  type StockDetail
} from '../api/stock'
import { useSettingsStore } from '../stores/settings'
import { boardProfile } from '../utils/moveEstimate'
import { aggregateKlines } from '../utils/chart'
import { createOrderBookRows, type KlineViewport } from '../utils/detailChart'
import {
  formatAmountParts,
  formatMA,
  formatMarketCapParts,
  formatPrice,
  formatSignedPercent,
  formatVolumeParts,
  getSignedChangeTone
} from '../utils/format'
import { isPageVisible, onPageVisibilityChange } from '../utils/windowLifecycle'

type TabKey = 'minute' | 'estimate' | 'day' | 'week' | 'month' | 'quarter' | 'year'
type KlineTab = Exclude<TabKey, 'minute' | 'estimate'>

interface TabItem {
  key: TabKey
  label: string
  period?: ChartPeriod
}

// K 线是历史数据，无需跟着 30 秒行情节奏全量重拉；5 分钟同步一次足够。
const KLINE_REFRESH_INTERVAL_MS = 5 * 60 * 1000

const tabs: TabItem[] = [
  { key: 'minute', label: '分时' },
  { key: 'day', label: '日K', period: 'day' },
  { key: 'week', label: '周K', period: 'week' },
  { key: 'month', label: '月K', period: 'month' },
  { key: 'quarter', label: '季K', period: 'month' },
  { key: 'year', label: '年K', period: 'month' },
  { key: 'estimate', label: '异动测算' }
]

const props = defineProps<{ code: string }>()
const emit = defineEmits<{ close: [] }>()

const settingsStore = useSettingsStore()

const detail = ref<StockDetail | null>(null)
const indices = ref<IndexData[]>([])
const detailRefreshError = ref('')
const activeTab = ref<TabKey>('minute')
const loading = ref(false)
const chartLoading = ref(false)
const klineCache = ref<Partial<Record<KlineTab, KlinePoint[]>>>({})
const klineViewports = ref<Partial<Record<KlineTab, KlineViewport>>>({})

const minuteChartRef = ref<InstanceType<typeof DetailMinuteChart> | null>(null)
const klineChartRef = ref<InstanceType<typeof DetailKlineChart> | null>(null)
const companyInfoRef = ref<InstanceType<typeof DetailCompanyInfo> | null>(null)

let refreshTimer: number | null = null
let lastKlineLoadedAt = 0
let baseDetailSeq = 0
let klineSeq = 0
let companyRequestId = 0
let moveRequestId = 0
let stopVisibility: (() => void) | null = null

const exchangeLabel = computed(() => {
  if (props.code.startsWith('6')) return '沪A'
  if (props.code.startsWith('0') || props.code.startsWith('3')) return '深A'
  return '市场'
})

const activeTabLabel = computed(() => tabs.find((tab) => tab.key === activeTab.value)?.label ?? 'K线')

const overviewItems = computed<DetailStatItem[]>(() => {
  if (!detail.value) return []
  const volume = formatVolumeParts(detail.value.volume)
  const amount = formatAmountParts(detail.value.amount)
  const totalCap = formatMarketCapParts(detail.value.totalMarketCap)
  const circCap = formatMarketCapParts(detail.value.circulationMarketCap)

  return [
    { label: '最高', value: detail.value.high.toFixed(2) },
    { label: '今开', value: detail.value.open.toFixed(2) },
    { label: '成交量', value: volume.value, unit: volume.unit },
    { label: '总市值', value: totalCap.value, unit: totalCap.unit, compact: true },
    { label: '最低', value: detail.value.low.toFixed(2) },
    { label: '昨收', value: detail.value.prevClose.toFixed(2) },
    { label: '成交额', value: amount.value, unit: amount.unit },
    { label: '流通市值', value: circCap.value, unit: circCap.unit, compact: true }
  ]
})

const orderBookMaxVolume = computed(() => Math.max(
  1,
  ...(detail.value?.orderBook?.asks ?? []).map((level) => level.volume),
  ...(detail.value?.orderBook?.bids ?? []).map((level) => level.volume)
))
const sellOrderBookRows = computed(() => createOrderBookRows(
  detail.value?.orderBook?.asks ?? [],
  'sell',
  orderBookMaxVolume.value
))
const buyOrderBookRows = computed(() => createOrderBookRows(
  detail.value?.orderBook?.bids ?? [],
  'buy',
  orderBookMaxVolume.value
))
const orderBookToneClass = computed(() => {
  const change = detail.value?.changePercent ?? 0
  return change > 0 ? 'up' : change < 0 ? 'down' : 'flat'
})
const orderBookBalance = computed(() => {
  const buyVolume = (detail.value?.orderBook?.bids ?? []).reduce((total, level) => total + level.volume, 0)
  const sellVolume = (detail.value?.orderBook?.asks ?? []).reduce((total, level) => total + level.volume, 0)
  const total = buyVolume + sellVolume
  if (total <= 0) return { buyPercent: 50, sellPercent: 50 }
  const buyPercent = Number((buyVolume / total * 100).toFixed(2))
  return { buyPercent, sellPercent: 100 - buyPercent }
})

const currentKlinePoints = computed(() => {
  if (activeTab.value === 'minute' || activeTab.value === 'estimate') return []

  const dayPoints = klineCache.value.day ?? []
  const weekPoints = klineCache.value.week?.length ? klineCache.value.week : aggregateKlines(dayPoints, 'week')
  const monthPoints = klineCache.value.month?.length ? klineCache.value.month : aggregateKlines(dayPoints, 'month')

  switch (activeTab.value) {
    case 'day':
      return dayPoints
    case 'week':
      return weekPoints
    case 'month':
      return monthPoints
    case 'quarter':
      return aggregateKlines(monthPoints.length ? monthPoints : dayPoints, 'quarter')
    case 'year':
      return aggregateKlines(monthPoints.length ? monthPoints : dayPoints, 'year')
    default:
      return []
  }
})

const hasActiveChartData = computed(() => (
  activeTab.value === 'minute'
    ? (detail.value?.minute?.length ?? 0) > 0
    : currentKlinePoints.value.length > 0
))

const activeKlineViewport = computed(() => (
  activeTab.value === 'minute' || activeTab.value === 'estimate'
    ? undefined
    : klineViewports.value[activeTab.value]
))

function setActiveKlineViewport(viewport: KlineViewport | undefined) {
  if (activeTab.value === 'minute' || activeTab.value === 'estimate') return
  const next = { ...klineViewports.value }
  if (!viewport) {
    delete next[activeTab.value]
  } else {
    next[activeTab.value] = viewport
  }
  klineViewports.value = next
}

const minuteLineTone = computed(() => {
  const current = detail.value
  if (!current || !Number.isFinite(current.price) || !Number.isFinite(current.prevClose) || current.prevClose <= 0) {
    return 'var(--accent)'
  }
  if (current.price > current.prevClose) return 'var(--rise)'
  if (current.price < current.prevClose) return 'var(--fall)'
  return 'var(--text-muted)'
})

const minuteLegend = computed(() => minuteChartRef.value?.summary ?? null)
const klineLegend = computed(() => klineChartRef.value?.summary ?? null)

// 公司资料（所属板块、简介、公告）变化很慢，每只股票只在进入详情时加载一次
const companyProfile = ref<StockProfile | null>(null)
const companyLoading = ref(false)
const companyError = ref('')

const headerTags = computed(() => {
  const profile = companyProfile.value
  if (!profile) return []
  const industry = profile.industry.split('-').filter(Boolean).pop() ?? ''
  const tags = industry ? [industry] : []
  for (const board of profile.boards) {
    if (tags.length >= 3) break
    if (!tags.includes(board)) tags.push(board)
  }
  return tags
})

async function loadIndices() {
  if (!settingsStore.settings.showIndices) {
    indices.value = []
    return
  }
  try {
    indices.value = await fetchIndices()
  } catch (error) {
    console.error('Load detail indices error:', error)
  }
}

async function loadCompanyProfile() {
  const requestId = ++companyRequestId
  const code = props.code
  companyLoading.value = true
  companyError.value = ''
  try {
    const profile = await fetchStockProfile(code)
    if (requestId !== companyRequestId) return
    companyProfile.value = profile
  } catch (error) {
    if (requestId !== companyRequestId) return
    companyError.value = '公司资料加载失败，请稍后重试'
    console.error('Load stock profile error:', error)
  } finally {
    if (requestId === companyRequestId) companyLoading.value = false
  }
}

function scrollToCompanyInfo() {
  const element = (companyInfoRef.value as { $el?: HTMLElement } | null)?.$el
  element?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const indexKline = ref<KlinePoint[]>([])
const moveKline = ref<KlinePoint[]>([])
const moveLoading = ref(false)

async function loadMoveEstimate() {
  if (moveLoading.value) return
  const requestId = ++moveRequestId
  const code = props.code
  const { indexCode } = boardProfile(code, detail.value?.name ?? '')
  moveLoading.value = true
  try {
    const [stock, index] = await Promise.all([
      fetchMoveKline(code),
      fetchMoveKline(indexCode).then((points) => points.length ? points : fetchKlineData(indexCode))
    ])
    if (requestId !== moveRequestId) return
    if (stock.length) moveKline.value = stock
    if (index.length) indexKline.value = index
  } finally {
    if (requestId === moveRequestId) moveLoading.value = false
  }
}

async function refreshMoveEstimate() {
  await Promise.all([loadBaseDetail(), loadMoveEstimate(), loadCompanyProfile()])
}

async function loadBaseDetail() {
  const code = props.code
  const seq = ++baseDetailSeq
  try {
    const nextDetail = await fetchStockDetail(code)
    if (props.code !== code || seq !== baseDetailSeq) return
    if (nextDetail) {
      detail.value = nextDetail
      detailRefreshError.value = ''
      return
    }
    detailRefreshError.value = detail.value
      ? '股票详情刷新失败，正在显示上次结果'
      : '股票详情刷新失败，请稍后重试'
  } catch (error) {
    if (props.code !== code || seq !== baseDetailSeq) return
    detailRefreshError.value = detail.value
      ? '股票详情刷新失败，正在显示上次结果'
      : '股票详情刷新失败，请稍后重试'
    console.error('Refresh stock detail error:', error)
  }
}

async function loadKline(tab: KlineTab) {
  const code = props.code
  const seq = ++klineSeq
  chartLoading.value = true
  try {
    const period = tabs.find((item) => item.key === tab)?.period ?? 'day'
    const result = await fetchKlineData(code, period)
    if (props.code !== code || seq !== klineSeq) return
    const normalizedResult = result.length || period === 'day'
      ? result
      : tab === 'week'
        ? aggregateKlines(klineCache.value.day ?? [], 'week')
        : aggregateKlines(klineCache.value.day ?? [], 'month')
    const nextCache = {
      ...klineCache.value,
      [tab]: normalizedResult
    }

    if (tab === 'month' || tab === 'quarter' || tab === 'year') {
      nextCache.month = normalizedResult
      nextCache.quarter = normalizedResult
      nextCache.year = normalizedResult
    }

    klineCache.value = nextCache
  } finally {
    if (props.code === code && seq === klineSeq) chartLoading.value = false
  }
}

async function preloadKlines() {
  const code = props.code
  const seq = ++klineSeq
  chartLoading.value = true
  try {
    const [day, week, month] = await Promise.all([
      fetchKlineData(code, 'day'),
      fetchKlineData(code, 'week'),
      fetchKlineData(code, 'month')
    ])
    if (props.code !== code || seq !== klineSeq) return
    const normalizedDay = day.length ? day : detail.value?.kline ?? []
    const normalizedWeek = week.length ? week : aggregateKlines(normalizedDay, 'week')
    const normalizedMonth = month.length ? month : aggregateKlines(normalizedDay, 'month')

    klineCache.value = {
      day: normalizedDay,
      week: normalizedWeek,
      month: normalizedMonth,
      quarter: normalizedMonth,
      year: normalizedMonth
    }
  } finally {
    if (props.code === code && seq === klineSeq) chartLoading.value = false
  }
}

async function loadAll() {
  loading.value = true
  const tasks: Promise<void>[] = [loadBaseDetail(), loadIndices()]
  if (activeTab.value === 'estimate') tasks.push(loadMoveEstimate())
  if (Date.now() - lastKlineLoadedAt >= KLINE_REFRESH_INTERVAL_MS) {
    tasks.push(reloadKlines())
  }
  try {
    await Promise.all(tasks)
  } finally {
    loading.value = false
  }
}

async function reloadKlines() {
  lastKlineLoadedAt = Date.now()
  await preloadKlines()
}

function onChartTabSwitch(key: string) {
  void switchTab(key as TabKey)
}

async function switchTab(tab: TabKey) {
  if (activeTab.value === tab) return
  activeTab.value = tab
  minuteChartRef.value?.clearHover()
  klineChartRef.value?.clearHover()

  if (tab === 'estimate') {
    await loadMoveEstimate()
    return
  }

  if (tab !== 'minute' && !currentKlinePoints.value.length) {
    await loadKline(tab)
  }
}

watch(() => props.code, async () => {
  activeTab.value = 'minute'
  detail.value = null
  detailRefreshError.value = ''
  klineCache.value = {}
  klineViewports.value = {}
  indexKline.value = []
  moveKline.value = []
  moveLoading.value = false
  moveRequestId += 1
  lastKlineLoadedAt = 0
  companyProfile.value = null
  void loadCompanyProfile()
  await loadAll()
})

watch(() => settingsStore.settings.showIndices, () => {
  void loadIndices()
})

onMounted(async () => {
  refreshTimer = window.setInterval(() => {
    if (!isPageVisible() || loading.value) return
    void loadAll()
  }, 30000)
  stopVisibility = onPageVisibilityChange((visible) => {
    if (visible && !loading.value) {
      void loadAll()
      minuteChartRef.value?.syncPanelSize()
    }
  })
  void loadCompanyProfile()
  await loadAll()
  minuteChartRef.value?.syncPanelSize()
})

onUnmounted(() => {
  stopVisibility?.()
  if (refreshTimer) clearInterval(refreshTimer)
})
</script>

<style scoped>
/* 颜色全部来自 coolove-ui 的 token（图表：--chart-* / --series-* / --rise / --fall），深浅色主题无需单独覆盖 */
.detail-view {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 14px 18px 16px;
}

.detail-empty {
  position: relative;
  flex: 1;
  gap: 10px;
}

.detail-empty-close {
  position: absolute;
  top: 0;
  right: 0;
}

.detail-refresh-notice {
  flex: 0 0 auto;
  margin-top: 8px;
  padding: 4px 10px;
  border-radius: var(--radius-xs);
  font-size: var(--fs-xs);
}

.detail-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-x: hidden;
  padding-right: 4px;
}

.chart-card {
  flex: 1;
  min-height: 400px;
  display: flex;
  flex-direction: column;
  padding-top: 8px;
}

.legend-item {
  white-space: nowrap;
  flex: 0 0 auto;
}

.chart-area {
  flex: 1;
  min-height: 320px;
  position: relative;
}

.estimate-tab {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding-top: 6px;
}
</style>
