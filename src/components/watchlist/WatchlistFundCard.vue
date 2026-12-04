<template>
  <WatchlistCardShell
    asset-type="fund"
    extra-class="cl-card--tall fund-card"
    :name="fund.name"
    :index="index"
    :selected="selected"
    :dragging="dragging"
    :drag-over="dragOver"
    :has-position="Boolean(metrics)"
    :strip-class="stripClass"
    @open="$emit('open')"
    @drag-enter="$emit('drag-enter')"
    @contextmenu="$emit('contextmenu', $event)"
    @start-drag="$emit('start-drag', $event)"
    @remove="$emit('remove')"
  >
    <template #main>
      <div class="cl-card__main cl-card__main--stack fund-main-list">
        <div class="cl-card__title fund-title" :title="fund.name">{{ fund.name }}</div>
        <div class="cl-card__row fund-code-line">
          <span class="cl-card__sub stock-code">{{ fund.code }}</span>
          <div v-if="showSparkline && historyPrices.length >= 2" class="cl-card__chart fund-sparkline">
            <WatchlistSparkline
              :prices="historyPrices"
              :reference="historyPrices[0]"
              :tone="sparklineTone"
              label="近20个交易日净值走势，虚线表示区间首日净值；右侧涨幅为当日涨幅"
            />
          </div>
        </div>
      </div>
    </template>

    <template #side>
      <div class="cl-card__side fund-quote-side">
        <div class="cl-card__figure fund-change-value" :class="figureClass">{{ changeText }}</div>
        <div class="cl-card__value cl-card__value--sm fund-estimate-value">{{ navText }}</div>
        <div class="cl-card__meta fund-quote-meta" :class="{ 'is-estimate': quote.source === 'estimate' }" :title="meta">{{ meta }}</div>
      </div>
    </template>

    <template #strip>
      <span>持有 {{ formatOptionalNumber(metrics?.currentValue, 2) }}</span>
      <span>成本 {{ formatOptionalNumber(metrics?.costAmount, 2) }}</span>
      <strong>盈亏 {{ formatOptionalNumber(metrics?.profit, 2) }} / {{ formatSignedOptionalPercent(metrics?.profitPercent) }}</strong>
    </template>
  </WatchlistCardShell>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { fetchFundHistory, type FundNavPoint, type FundQuote } from '../../api/stock'
import { readFundDetailCache, shouldRefreshFundHistory, writeFundDetailCache } from '../../utils/fundCache'
import WatchlistCardShell from './WatchlistCardShell.vue'
import WatchlistSparkline from './WatchlistSparkline.vue'
import { formatOptionalNumber, formatSignedOptionalPercent, getSignedChangeTone } from '../../utils/format'
import { getProfitTone, type PositionMetrics } from '../../utils/positions'
import type { FundDisplayQuote } from '../../utils/fundQuote'
import { changeToneToTrend, profitToneToTrend } from '../../utils/tone'

// 轻量并发队列，避免首次展开长基金列表时同时并发过多历史净值请求
const MAX_CONCURRENT_HISTORY_REQUESTS = 4
let activeHistoryRequests = 0
const historyQueue: (() => void)[] = []

function enqueueHistoryFetch<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const run = () => {
      activeHistoryRequests += 1
      task()
        .then(resolve, reject)
        .finally(() => {
          activeHistoryRequests -= 1
          historyQueue.shift()?.()
        })
    }
    if (activeHistoryRequests < MAX_CONCURRENT_HISTORY_REQUESTS) {
      run()
    } else {
      historyQueue.push(run)
    }
  })
}

const props = defineProps<{
  fund: FundQuote
  index: number
  selected: boolean
  dragging: boolean
  dragOver: boolean
  hasPosition: boolean
  showSparkline: boolean
  quote: FundDisplayQuote
  meta: string
  metrics: PositionMetrics | null
}>()

defineEmits<{
  open: []
  'drag-enter': []
  contextmenu: [event: MouseEvent]
  'start-drag': [event: PointerEvent]
  remove: []
}>()

const figureClass = computed(() => {
  const trend = changeToneToTrend(getSignedChangeTone(props.quote.changePercent))
  return trend ? `cl-${trend}` : ''
})
const changeText = computed(() => formatSignedOptionalPercent(props.quote.changePercent))
const navText = computed(() => formatOptionalNumber(props.quote.nav, 4))
const stripClass = computed(() => `is-${profitToneToTrend(getProfitTone(props.metrics?.profit ?? 0))}`)

const history = ref<FundNavPoint[]>([])
const historyPrices = computed(() => [...history.value]
  .filter((point) => Number.isFinite(point.nav) && point.nav > 0)
  .sort((left, right) => left.date.localeCompare(right.date))
  .slice(-21)
  .map((point) => point.nav))

const sparklineTone = computed<'up' | 'down' | 'flat'>(() => {
  const prices = historyPrices.value
  if (prices.length < 2) return 'flat'
  return getSignedChangeTone(prices[prices.length - 1] - prices[0]) || 'flat'
})

let historyRequest = 0

// 使用独立 getter 数组而非返回新数组的单一 getter，避免每次 30s 行情对象刷新都重复解析 localStorage 和重绘 SVG
watch(
  [() => props.fund.code, () => props.fund.navDate, () => props.showSparkline],
  async ([code, navDate, showSparkline]) => {
    const request = ++historyRequest
    if (!showSparkline) return
    const cache = readFundDetailCache<FundNavPoint[]>('history-v2', code, 6 * 60 * 60 * 1000)
    history.value = cache?.value ?? []
    if (!shouldRefreshFundHistory(cache, navDate)) return
    try {
      const points = await enqueueHistoryFetch(() => fetchFundHistory(code))
      if (request !== historyRequest) return
      history.value = points
      if (points.length > 0) writeFundDetailCache('history-v2', code, points)
    } catch {
      // 历史净值不可用时保留已有真实缓存，不影响列表行情。
    }
  },
  { immediate: true }
)
</script>
