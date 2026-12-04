<template>
  <section class="fund-chart-card">
    <div class="cl-legend chart-legend">
      <span class="legend-fund">本基金 <strong :class="valueClass(latestFund)">{{ formatPercent(latestFund) }}</strong></span>
      <span class="legend-benchmark">沪深300 <strong :class="valueClass(latestBenchmark)">{{ formatPercent(latestBenchmark) }}</strong></span>
      <span v-if="costReturn !== null" class="cost-legend">成本收益 {{ formatPercent(costReturn) }}</span>
    </div>

    <div ref="stageRef" class="chart-stage">
      <div v-if="loading" class="cl-empty chart-state"><span class="cl-spinner"></span>正在加载业绩走势...</div>
      <div v-else-if="error && !model" class="cl-empty chart-state error">{{ error }}</div>
      <div v-else-if="!model" class="cl-empty chart-state">暂无可对齐的业绩数据</div>
      <template v-else>
        <svg
          ref="svgRef"
          :viewBox="`0 0 ${chartWidth} ${SVG_HEIGHT}`"
          preserveAspectRatio="none"
          aria-label="基金和沪深300业绩对比图"
          @mousemove="scheduleHover"
          @mouseleave="clearHover"
        >
          <line
            v-for="ratio in gridRatios"
            :key="ratio"
            class="cl-chart__grid grid-line"
            :x1="PADDING"
            :x2="plotRight"
            :y1="gridY(ratio)"
            :y2="gridY(ratio)"
          />
          <line
            v-if="zeroY !== null"
            class="cl-chart__baseline zero-line"
            :x1="PADDING"
            :x2="plotRight"
            :y1="zeroY"
            :y2="zeroY"
          />
          <path v-if="costPath" class="cost-line" :d="costPath" />
          <path class="series-line benchmark" :d="benchmarkPath" />
          <path class="series-line fund" :d="fundPath" />

          <template v-if="hover">
            <line class="cl-chart__hover" :x1="hover.x" :x2="hover.x" :y1="PADDING" :y2="PLOT_BOTTOM" />
            <circle class="cl-chart__point hover-dot-fund" :cx="hover.x" :cy="hover.fundY" r="3.4" />
            <circle v-if="hover.benchmarkY !== null" class="cl-chart__point hover-dot-benchmark" :cx="hover.x" :cy="hover.benchmarkY" r="2.8" />
          </template>

          <text class="cl-chart__axis cl-chart__axis--sm axis-label" :x="PADDING" y="200">{{ firstDate }}</text>
          <text class="cl-chart__axis cl-chart__axis--sm axis-label end" :x="plotRight" y="200">{{ lastDate }}</text>
          <text class="cl-chart__axis cl-chart__axis--sm axis-label" :x="PADDING" y="20">{{ formatAxis(domainMax) }}</text>
          <text class="cl-chart__axis cl-chart__axis--sm axis-label" :x="PADDING" y="176">{{ formatAxis(domainMin) }}</text>
        </svg>

        <div
          v-if="hover"
          class="cl-tooltip-card fund-tooltip"
          :style="{ left: `${hover.tooltipLeft}px`, top: `${hover.tooltipTop}px` }"
        >
          <div class="cl-tooltip-card__title">{{ hover.date }}</div>
          <div class="cl-tooltip-card__row">
            <span class="cl-tooltip-card__key"><span class="tip-dot fund" />本基金</span>
            <strong :class="valueClass(hover.fundValue)">{{ formatPercent(hover.fundValue) }}</strong>
          </div>
          <div v-if="hover.benchmarkValue !== null" class="cl-tooltip-card__row">
            <span class="cl-tooltip-card__key"><span class="tip-dot benchmark" />沪深300</span>
            <strong :class="valueClass(hover.benchmarkValue)">{{ formatPercent(hover.benchmarkValue) }}</strong>
          </div>
        </div>
      </template>
    </div>
    <p v-if="error && model" class="cl-hint cache-warning">{{ error }}</p>

    <div class="cl-segmented cl-segmented--ghost cl-segmented--block range-switch" role="group" aria-label="业绩时间范围">
      <button
        v-for="item in ranges"
        :key="item.value"
        class="cl-segmented__item"
        type="button"
        :class="{ active: range === item.value }"
        :aria-pressed="range === item.value"
        @click="emit('update:range', item.value)"
      >{{ item.label }}</button>
    </div>

    <div class="cl-table-wrap cl-table-wrap--plain">
      <table class="cl-table cl-table--compact nav-history-table">
        <thead>
          <tr><th>日期</th><th class="is-num">单位净值</th><th class="is-num">累计净值</th><th class="is-num">日涨幅</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in visibleHistoryRows" :key="row.date" class="nav-history-row">
            <td>{{ row.date }}</td>
            <td class="is-num">{{ row.nav.toFixed(4) }}</td>
            <td class="is-num">{{ row.accumulatedNav.toFixed(4) }}</td>
            <td class="is-num" :class="valueClass(row.changePercent ?? null)">{{ formatChange(row.changePercent) }}</td>
          </tr>
        </tbody>
      </table>
      <button
        v-if="hasMoreHistory"
        class="cl-btn cl-btn--ghost cl-btn--block cl-btn--sm load-more-btn"
        type="button"
        @click="visibleLimit += 60"
      >
        展开更多历史净值（剩余 {{ historyRows.length - visibleHistoryRows.length }} 条）
      </button>
      <div v-if="!historyRows.length" class="cl-empty nav-history-empty"><span class="cl-empty__desc">暂无历史净值</span></div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { FundNavPoint } from '../../api/stock'
import { getRange } from '../../utils/chart'
import { getSmartTooltipPosition } from '../../utils/detailChart'
import { formatSignedOptionalPercent, getSignedChangeTone } from '../../utils/format'
import {
  createLinePath,
  filterFundNavPointsByRange,
  type FundChartRange,
  type FundPerformanceSeries
} from '../../utils/fundChart'

interface PerformanceHover {
  x: number
  fundY: number
  benchmarkY: number | null
  date: string
  fundValue: number
  benchmarkValue: number | null
  tooltipLeft: number
  tooltipTop: number
}

const DEFAULT_WIDTH = 520
const PLOT_HEIGHT = 190
const SVG_HEIGHT = 210
const PADDING = 28
const PLOT_BOTTOM = PLOT_HEIGHT - PADDING

const props = withDefaults(defineProps<{
  model: FundPerformanceSeries | null
  history: FundNavPoint[]
  range: FundChartRange
  loading?: boolean
  error?: string
  costReturn?: number | null
}>(), {
  loading: false,
  error: '',
  costReturn: null
})

const emit = defineEmits<{ 'update:range': [value: FundChartRange] }>()

const ranges: Array<{ value: FundChartRange; label: string }> = [
  { value: '1m', label: '近1月' },
  { value: '3m', label: '近3月' },
  { value: '6m', label: '近6月' },
  { value: '1y', label: '近1年' },
  { value: 'all', label: '全部' }
]
const gridRatios = [0, 0.33, 0.66, 1]

const stageRef = ref<HTMLElement | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)
const stageWidth = ref(0)
const hover = ref<PerformanceHover | null>(null)
const visibleLimit = ref(60)

let resizeObserver: ResizeObserver | null = null
let hoverRafId: number | null = null
let pendingClientX = 0

const chartWidth = computed(() => Math.max(Math.round(stageWidth.value || DEFAULT_WIDTH), 260))
const plotRight = computed(() => chartWidth.value - PADDING)

const historyRows = computed(() => filterFundNavPointsByRange(props.history, props.range).reverse())
const visibleHistoryRows = computed(() => historyRows.value.slice(0, visibleLimit.value))
const hasMoreHistory = computed(() => historyRows.value.length > visibleLimit.value)

const domain = computed(() => getRange([
  ...(props.model?.fund ?? []).map((point) => point.value),
  ...(props.model?.benchmark ?? []).map((point) => point.value),
  ...(props.costReturn === null ? [] : [props.costReturn]),
  0
]))
const domainMin = computed(() => domain.value[0])
const domainMax = computed(() => domain.value[1])

const fundPath = computed(() => props.model
  ? createLinePath(props.model.fund, chartWidth.value, PLOT_HEIGHT, PADDING, domainMin.value, domainMax.value)
  : '')
const benchmarkPath = computed(() => props.model
  ? createLinePath(props.model.benchmark, chartWidth.value, PLOT_HEIGHT, PADDING, domainMin.value, domainMax.value)
  : '')
const costPath = computed(() => {
  if (props.costReturn === null || !props.model) return ''
  const firstDate = props.model.fund[0]?.date ?? ''
  const lastDate = props.model.fund[props.model.fund.length - 1]?.date ?? ''
  return createLinePath(
    [{ date: firstDate, value: props.costReturn }, { date: lastDate, value: props.costReturn }],
    chartWidth.value,
    PLOT_HEIGHT,
    PADDING,
    domainMin.value,
    domainMax.value
  )
})
const latestFund = computed(() => {
  const points = props.model?.fund ?? []
  return points[points.length - 1]?.value ?? null
})
const latestBenchmark = computed(() => {
  const points = props.model?.benchmark ?? []
  return points[points.length - 1]?.value ?? null
})
const firstDate = computed(() => shortDate(props.model?.fund[0]?.date ?? ''))
const lastDate = computed(() => {
  const points = props.model?.fund ?? []
  return shortDate(points[points.length - 1]?.date ?? '')
})
const zeroY = computed(() => {
  const span = domainMax.value - domainMin.value
  if (!props.model || span <= 0 || domainMin.value > 0 || domainMax.value < 0) return null
  return PADDING + (domainMax.value / span) * (PLOT_HEIGHT - PADDING * 2)
})

function valueToY(value: number): number {
  const span = domainMax.value - domainMin.value || 1
  return PADDING + ((domainMax.value - value) / span) * (PLOT_HEIGHT - PADDING * 2)
}

function gridY(ratio: number): number {
  return PADDING + ratio * (PLOT_HEIGHT - PADDING * 2)
}

function shortDate(date: string): string {
  return date.length >= 10 ? date.slice(5).replace('-', '/') : date
}

function formatAxis(value: number): string {
  return `${value.toFixed(1)}%`
}

function formatPercent(value: number | null): string {
  return formatSignedOptionalPercent(value)
}

function formatChange(value: number | null | undefined): string {
  return formatSignedOptionalPercent(value)
}

function valueClass(value: number | null): string {
  return getSignedChangeTone(value)
}

function computeHover(clientX: number) {
  const model = props.model
  const svg = svgRef.value
  if (!model || model.fund.length === 0 || !svg) return
  const rect = svg.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  const width = chartWidth.value
  const plotSpan = Math.max(width - PADDING * 2, 1)
  const viewX = ((clientX - rect.left) / rect.width) * width
  const ratio = Math.min(1, Math.max(0, (viewX - PADDING) / plotSpan))
  const total = model.fund.length
  const index = total <= 1 ? 0 : Math.round(ratio * (total - 1))
  const fundPoint = model.fund[index]
  if (!fundPoint) return

  const benchPoint = model.benchmark[index] ?? null
  const x = total <= 1 ? width / 2 : PADDING + (index / (total - 1)) * plotSpan
  const fundY = valueToY(fundPoint.value)
  const benchmarkY = benchPoint ? valueToY(benchPoint.value) : null
  const tooltip = getSmartTooltipPosition(rect, x, fundY, 152, benchPoint ? 76 : 56, width, SVG_HEIGHT)

  hover.value = {
    x,
    fundY,
    benchmarkY,
    date: fundPoint.date,
    fundValue: fundPoint.value,
    benchmarkValue: benchPoint?.value ?? null,
    tooltipLeft: tooltip.left,
    tooltipTop: tooltip.top
  }
}

function scheduleHover(event: MouseEvent) {
  pendingClientX = event.clientX
  if (hoverRafId !== null) return
  hoverRafId = window.requestAnimationFrame(() => {
    hoverRafId = null
    computeHover(pendingClientX)
  })
}

function clearHover() {
  if (hoverRafId !== null) {
    window.cancelAnimationFrame(hoverRafId)
    hoverRafId = null
  }
  hover.value = null
}

function syncWidth() {
  stageWidth.value = stageRef.value?.clientWidth ?? 0
}

watch(stageRef, (stage) => {
  resizeObserver?.disconnect()
  if (typeof ResizeObserver !== 'undefined' && stage) {
    resizeObserver ??= new ResizeObserver(syncWidth)
    resizeObserver.observe(stage)
  }
  syncWidth()
}, { flush: 'post' })

watch(() => props.range, () => {
  visibleLimit.value = 60
  clearHover()
})

onUnmounted(() => {
  if (hoverRafId !== null) window.cancelAnimationFrame(hoverRafId)
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<style scoped>
/* 本基金用系列色 1、沪深300 用系列色 4，与股票详情的均线配色一致；涨跌色跟随 data-trend */
.fund-chart-card { --line-fund: var(--series-1); --line-benchmark: var(--series-4); min-height: 238px; }
.chart-legend { gap: 8px 18px; min-height: 24px; color: var(--text-secondary); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
.chart-legend > span::before { width: 14px; height: 2px; border-radius: 999px; }
.legend-fund { --c: var(--line-fund); }
.legend-benchmark { --c: var(--line-benchmark); }
.chart-legend > .cost-legend { color: var(--text-muted); }
.chart-legend > .cost-legend::before { height: 0; border-top: 1px dashed var(--text-muted); background: transparent; }
.chart-legend strong { font-weight: 650; color: var(--text-primary); }
.chart-legend strong.up, .nav-history-table .up, .fund-tooltip .up { color: var(--rise); }
.chart-legend strong.down, .nav-history-table .down, .fund-tooltip .down { color: var(--fall); }
.chart-stage { position: relative; height: 190px; margin-top: 5px; }
.chart-stage svg { width: 100%; height: 100%; overflow: visible; }
.chart-state { height: 100%; flex-direction: row; padding: 0; font-size: var(--fs-sm); }
.chart-state.error, .cache-warning { color: var(--c-amber); }
.cache-warning { margin-top: -2px; }
.series-line, .cost-line { fill: none; vector-effect: non-scaling-stroke; stroke-linecap: round; stroke-linejoin: round; }
.series-line { stroke-width: 2; }
.series-line.fund { stroke: var(--line-fund); }
.series-line.benchmark { stroke: var(--line-benchmark); stroke-width: 1.55; }
.cost-line { stroke: var(--text-muted); stroke-width: 1; stroke-dasharray: 5 5; }
.hover-dot-fund { fill: var(--line-fund); }
.hover-dot-benchmark { fill: var(--line-benchmark); }
.fund-tooltip { width: 152px; }
.tip-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.tip-dot.fund { background: var(--line-fund); }
.tip-dot.benchmark { background: var(--line-benchmark); }
.axis-label.end { text-anchor: end; }
.range-switch { margin-top: 3px; }
.range-switch .cl-segmented__item { height: 26px; font-size: var(--fs-xs); }
.cl-table-wrap--plain { margin-top: 8px; padding-bottom: 10px; }
.load-more-btn { margin-top: 6px; }
.nav-history-empty { padding: 22px 0; }
</style>
