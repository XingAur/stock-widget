<template>
  <section class="income-card">
    <div class="income-header">
      <div>
        <span>累计收益</span>
        <strong :class="profitClass(currentTotalProfit)">{{ formatMoney(currentTotalProfit, true) }}</strong>
      </div>
      <small>仅按已确认净值计算</small>
    </div>

    <div ref="stageRef" class="income-chart">
      <div v-if="loading" class="cl-empty income-state"><span class="cl-spinner"></span>正在重建收益曲线...</div>
      <div v-else-if="error" class="cl-empty income-state error">{{ error }}</div>
      <div v-else-if="series.length < 2" class="cl-empty income-state">交易日数据不足，暂无收益曲线</div>
      <template v-else>
        <svg
          ref="svgRef"
          :viewBox="`0 0 ${chartWidth} ${SVG_HEIGHT}`"
          preserveAspectRatio="none"
          aria-label="累计收益曲线"
          @mousemove="scheduleHover"
          @mouseleave="clearHover"
        >
          <defs>
            <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
              <stop class="income-stop" offset="0" stop-opacity=".24" />
              <stop class="income-stop" offset="1" stop-opacity="0" />
            </linearGradient>
          </defs>
          <line
            v-for="ratio in [0, 0.5, 1]"
            :key="ratio"
            class="cl-chart__grid grid-line"
            :x1="PADDING"
            :x2="plotRight"
            :y1="PADDING + ratio * PLOT_SPAN"
            :y2="PADDING + ratio * PLOT_SPAN"
          />
          <path class="income-area" :style="{ fill: `url(#${gradientId})` }" :d="areaPath" />
          <path class="income-line" :d="linePath" />
          <line class="cl-chart__baseline income-zero-line" :x1="PADDING" :x2="plotRight" :y1="zeroY" :y2="zeroY" />
          <template v-if="hover">
            <line class="cl-chart__hover" :x1="hover.x" :x2="hover.x" :y1="PADDING" :y2="PLOT_BOTTOM" />
            <circle class="cl-chart__point hover-dot-income" :cx="hover.x" :cy="hover.y" r="3.4" />
          </template>
          <text class="cl-chart__axis cl-chart__axis--sm axis-label" :x="PADDING" y="18">{{ formatCompact(maxValue) }}</text>
          <text class="cl-chart__axis cl-chart__axis--sm axis-label" :x="PADDING" y="132">{{ formatCompact(minValue) }}</text>
          <text class="cl-chart__axis cl-chart__axis--sm axis-label" :x="PADDING" y="146">{{ shortDateLabel(series[0]?.date) }}</text>
          <text class="cl-chart__axis cl-chart__axis--sm axis-label end" :x="plotRight" y="146">{{ shortDateLabel(series[series.length - 1]?.date) }}</text>
        </svg>

        <div
          v-if="hover"
          class="cl-tooltip-card income-tooltip"
          :style="{ left: `${hover.tooltipLeft}px`, top: `${hover.tooltipTop}px` }"
        >
          <div class="cl-tooltip-card__title">{{ hover.date }}</div>
          <div class="cl-tooltip-card__row">
            <span class="cl-tooltip-card__key">累计收益</span>
            <strong :class="profitClass(hover.totalProfit)">{{ formatMoney(hover.totalProfit, true) }}</strong>
          </div>
          <div v-if="hover.dailyProfit !== null" class="cl-tooltip-card__row">
            <span class="cl-tooltip-card__key">当日收益</span>
            <strong :class="profitClass(hover.dailyProfit)">{{ formatMoney(hover.dailyProfit, true) }}</strong>
          </div>
        </div>
      </template>
    </div>

    <div class="cl-segmented cl-segmented--ghost cl-segmented--block range-switch" role="group" aria-label="收益时间范围">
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

    <div class="details-head"><span>收益明细</span><small>日期 / 收益</small></div>
    <div v-if="detailRows.length" class="cl-divided cl-divided--soft income-list">
      <div v-for="row in visibleDetailRows" :key="row.date" class="income-row">
        <span class="income-date">{{ row.date }}</span>
        <small v-if="row.hasAdjustment" class="cl-badge cl-badge--accent">调仓日</small>
        <strong v-else-if="row.dailyProfit !== null" :class="profitClass(row.dailyProfit)">{{ formatMoney(row.dailyProfit, true) }}</strong>
        <strong v-else>--</strong>
      </div>
      <button
        v-if="detailRows.length > visibleLimit"
        class="cl-btn cl-btn--ghost cl-btn--block cl-btn--sm load-more-btn"
        type="button"
        @click="visibleLimit += 60"
      >
        展开更多收益明细（剩余 {{ detailRows.length - visibleLimit }} 条）
      </button>
    </div>
    <div v-else class="cl-empty detail-empty">暂无收益明细</div>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { FundDailySnapshot } from '../../utils/fundLedger'
import { createIncomeSeries, createLinePath, type FundChartRange } from '../../utils/fundChart'
import { getRange } from '../../utils/chart'
import { getSmartTooltipPosition } from '../../utils/detailChart'
import { formatMoney, getSignedChangeTone } from '../../utils/format'

let incomeChartSeq = 0

interface IncomeHover {
  x: number
  y: number
  date: string
  totalProfit: number
  dailyProfit: number | null
  tooltipLeft: number
  tooltipTop: number
}

const DEFAULT_WIDTH = 520
const PLOT_HEIGHT = 144
const SVG_HEIGHT = 150
const PADDING = 24
const PLOT_SPAN = PLOT_HEIGHT - PADDING * 2
const PLOT_BOTTOM = PLOT_HEIGHT - PADDING

const props = withDefaults(defineProps<{
  snapshots: FundDailySnapshot[]
  range: FundChartRange
  currentTotalProfit: number
  loading?: boolean
  error?: string
}>(), {
  loading: false,
  error: ''
})

const emit = defineEmits<{ 'update:range': [value: FundChartRange] }>()
const ranges: Array<{ value: FundChartRange; label: string }> = [
  { value: '1m', label: '近1月' },
  { value: '3m', label: '近3月' },
  { value: '6m', label: '近6月' },
  { value: 'all', label: '全部' }
]

const gradientId = `income-fill-${++incomeChartSeq}`
const stageRef = ref<HTMLElement | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)
const stageWidth = ref(0)
const hover = ref<IncomeHover | null>(null)
const visibleLimit = ref(60)

let resizeObserver: ResizeObserver | null = null
let hoverRafId: number | null = null
let pendingClientX = 0

const chartWidth = computed(() => Math.max(Math.round(stageWidth.value || DEFAULT_WIDTH), 260))
const plotRight = computed(() => chartWidth.value - PADDING)

const series = computed(() => createIncomeSeries(props.snapshots, props.range))
const snapshotByDate = computed(() => new Map(props.snapshots.map((row) => [row.date, row])))
const domain = computed(() => getRange([...series.value.map((item) => item.value), 0]))
const minValue = computed(() => domain.value[0])
const maxValue = computed(() => domain.value[1])
const zeroY = computed(() => PADDING + maxValue.value / (maxValue.value - minValue.value) * PLOT_SPAN)
const linePath = computed(() => createLinePath(series.value, chartWidth.value, PLOT_HEIGHT, PADDING, minValue.value, maxValue.value))
const areaPath = computed(() => linePath.value
  ? `${linePath.value} L ${plotRight.value.toFixed(2)} ${zeroY.value.toFixed(2)} L ${PADDING} ${zeroY.value.toFixed(2)} Z`
  : '')

const detailRows = computed(() => {
  const allowedDates = props.range === 'all' ? null : new Set(series.value.map((point) => point.date))
  return [...props.snapshots]
    .filter((row) => !allowedDates || allowedDates.has(row.date))
    .sort((left, right) => right.date.localeCompare(left.date))
})
const visibleDetailRows = computed(() => detailRows.value.slice(0, visibleLimit.value))

function shortDateLabel(date?: string): string {
  return date && date.length >= 10 ? date.slice(5, 10).replace('-', '/') : (date || '')
}

function formatCompact(value: number): string {
  const absolute = Math.abs(value)
  if (absolute >= 10_000) return `${(value / 10_000).toFixed(1)}万`
  return value.toFixed(0)
}

function profitClass(value: number): string {
  return getSignedChangeTone(value)
}

function computeHover(clientX: number) {
  const points = series.value
  const svg = svgRef.value
  if (points.length < 2 || !svg) return
  const rect = svg.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  const width = chartWidth.value
  const plotSpanX = Math.max(width - PADDING * 2, 1)
  const viewX = ((clientX - rect.left) / rect.width) * width
  const ratio = Math.min(1, Math.max(0, (viewX - PADDING) / plotSpanX))
  const index = Math.round(ratio * (points.length - 1))
  const point = points[index]
  if (!point) return

  const x = PADDING + (index / (points.length - 1)) * plotSpanX
  const spanY = maxValue.value - minValue.value || 1
  const y = PADDING + ((maxValue.value - point.value) / spanY) * PLOT_SPAN
  const snapshot = snapshotByDate.value.get(point.date)
  const dailyProfit = snapshot?.dailyProfit ?? null
  const tooltip = getSmartTooltipPosition(rect, x, y, 152, dailyProfit !== null ? 74 : 54, width, SVG_HEIGHT)

  hover.value = {
    x,
    y,
    date: point.date,
    totalProfit: point.value,
    dailyProfit,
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
.income-card { --line-income: var(--series-1); min-height: 276px; }
.income-header { display: flex; align-items: end; justify-content: space-between; }
.income-header > div { display: flex; align-items: baseline; gap: 8px; }
.income-header span { color: var(--text-muted); font-size: var(--fs-xs); }
.income-header strong { color: var(--text-primary); font-size: 18px; font-weight: 680; font-variant-numeric: tabular-nums; }
.income-header small { color: var(--text-muted); font-size: var(--fs-xs); }
.income-header strong.up, .income-row strong.up, .income-tooltip .up { color: var(--rise); }
.income-header strong.down, .income-row strong.down, .income-tooltip .down { color: var(--fall); }
.income-chart { position: relative; height: 150px; margin-top: 3px; }
.income-chart svg { width: 100%; height: 100%; overflow: visible; }
.income-state { height: 100%; flex-direction: row; padding: 0; font-size: var(--fs-xs); }
.income-state.error { color: var(--c-amber); }
.income-stop { stop-color: var(--line-income); }
.income-line { fill: none; stroke: var(--line-income); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linecap: round; stroke-linejoin: round; }
.hover-dot-income { fill: var(--line-income); }
.income-tooltip { width: 152px; }
.axis-label.end { text-anchor: end; }
.range-switch { margin: 1px 0 9px; }
.range-switch .cl-segmented__item { height: 26px; font-size: var(--fs-xs); }
.details-head { display: flex; justify-content: space-between; padding: 8px 0 4px; border-top: 1px solid var(--divider-color); color: var(--text-secondary); font-size: var(--fs-xs); }
.details-head small { color: var(--text-muted); font-size: var(--fs-xs); }
.income-list { display: grid; align-content: start; padding-bottom: 8px; }
.income-row { display: grid; grid-template-columns: 1fr auto; align-items: center; min-height: 26px; color: var(--text-secondary); font-size: var(--fs-xs); }
.income-date { font-variant-numeric: tabular-nums; }
.income-row small { height: 18px; font-size: var(--fs-2xs); font-weight: 500; }
.income-row strong { color: var(--text-primary); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
.load-more-btn { margin-top: 6px; }
.detail-empty { padding: 13px 0; font-size: var(--fs-xs); }
</style>
