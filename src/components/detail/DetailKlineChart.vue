<template>
  <div v-if="klineChartModel" ref="panelRef" class="kline-chart-panel">
    <div class="kline-zoom-controls" aria-label="K线缩放控制">
      <button class="cl-iconbtn kline-zoom-btn" type="button" title="放大 (Ctrl + 滚轮)" aria-label="放大 K 线" :disabled="!canZoomIn" @click="zoomBy(0.8)">+</button>
      <button class="cl-iconbtn kline-zoom-btn" type="button" title="缩小 (Ctrl + 滚轮)" aria-label="缩小 K 线" :disabled="!canZoomOut" @click="zoomBy(1.25)">−</button>
      <button v-if="isZoomed" class="cl-btn cl-btn--ghost cl-btn--sm kline-reset-btn" type="button" @click="resetViewport">重置</button>
    </div>

    <svg
      ref="svgRef"
      class="chart-svg chart-svg-kline"
      :class="{ dragging: Boolean(panState) }"
      :viewBox="`0 0 ${klineChartModel.viewWidth} ${klineChartModel.viewHeight}`"
      preserveAspectRatio="none"
      @wheel="handleWheel"
      @pointerdown.prevent="handlePanStart"
      @pointermove="handlePanMove"
      @pointerup="handlePanEnd"
      @pointercancel="handlePanEnd"
      @lostpointercapture="handlePanEnd"
      @mousemove="scheduleHover"
      @mouseleave="handlePointerLeave"
    >
      <line
        v-for="(tick, tickIdx) in klineChartModel.yTicks"
        :key="`ky-${tickIdx}`"
        class="cl-chart__grid grid-line"
        :x1="CHART_PADDING.left"
        :x2="klineChartModel.viewWidth - CHART_PADDING.right"
        :y1="tick.y"
        :y2="tick.y"
      />
      <text
        v-for="(tick, tickIdx) in klineChartModel.yTicks"
        :key="`ky-t-${tickIdx}`"
        class="cl-chart__axis axis-label"
        :x="14"
        :y="tick.y + 4"
      >
        {{ tick.label }}
      </text>

      <template v-for="(candle, index) in klineChartModel.candles" :key="`${klineChartModel.points[index].time}-candle`">
        <line
          class="k-candle-wick"
          :class="candle.isUp ? 'up' : 'down'"
          :x1="candle.x"
          :x2="candle.x"
          :y1="candle.wickTop"
          :y2="candle.wickBottom"
        />
        <rect
          class="k-candle-body"
          :class="candle.isUp ? 'up' : 'down'"
          :x="candle.x - candle.bodyWidth / 2"
          :y="candle.bodyY"
          :width="candle.bodyWidth"
          :height="candle.bodyHeight"
          rx="1"
        />
      </template>

      <polyline class="cl-chart__line chart-line ma5-line" :points="klineChartModel.ma5Path" />
      <polyline class="cl-chart__line chart-line ma10-line" :points="klineChartModel.ma10Path" />
      <polyline class="cl-chart__line chart-line ma20-line" :points="klineChartModel.ma20Path" />
      <polyline class="cl-chart__line chart-line ma30-line" :points="klineChartModel.ma30Path" />

      <template v-if="klineHover">
        <line class="cl-chart__hover hover-line" :x1="klineHover.x" :x2="klineHover.x" :y1="CHART_PADDING.top" :y2="klineChartModel.viewHeight - CHART_PADDING.bottom" />
        <line class="cl-chart__hover hover-line" :x1="CHART_PADDING.left" :x2="klineChartModel.viewWidth - CHART_PADDING.right" :y1="klineHover.closeY" :y2="klineHover.closeY" />
        <circle class="cl-chart__point hover-point latest" :cx="klineHover.x" :cy="klineHover.closeY" r="3.4" />
        <rect class="cl-chart__tag hover-price-bg" x="2" :y="klineHover.closeY - 12" width="60" height="24" rx="6" />
        <text class="cl-chart__tag-text hover-label-text" x="32" :y="klineHover.closeY + 4" text-anchor="middle">
          {{ displayPrice(klineHover.close) }}
        </text>
        <rect
          class="cl-chart__tag cl-chart__tag--muted hover-time-bg"
          :x="hoverTimeBoxX"
          :y="klineChartModel.viewHeight - 20"
          width="76"
          height="18"
          rx="4"
        />
        <text
          class="cl-chart__tag-text hover-label-text"
          :x="hoverTimeBoxX + 38"
          :y="klineChartModel.viewHeight - 7"
          text-anchor="middle"
        >
          {{ klineHover.time }}
        </text>
      </template>

      <text
        v-for="(tick, tickIdx) in klineChartModel.xTicks"
        :key="`kx-${tickIdx}`"
        class="cl-chart__axis axis-label"
        :x="tick.x"
        :y="klineChartModel.viewHeight - 22"
        text-anchor="middle"
      >
        {{ tick.label }}
      </text>
    </svg>

    <div
      v-if="klineHover"
      class="cl-tooltip-card chart-tooltip chart-tooltip-kline"
      :style="{ left: `${klineHover.tooltipLeft}px`, top: `${klineHover.tooltipTop}px` }"
    >
      <div class="cl-tooltip-card__title chart-tooltip-title">{{ klineHover.time }}</div>
      <div class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline chart-tooltip-row-single">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline rise"></span>
          <span class="tooltip-label">{{ tabLabel }}</span>
        </div>
      </div>
      <div class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline tooltip-dot-placeholder"></span>
          <span class="tooltip-label">开盘</span>
        </div>
        <strong class="tooltip-value">{{ displayPrice(klineHover.open) }}</strong>
      </div>
      <div class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline tooltip-dot-placeholder"></span>
          <span class="tooltip-label">收盘</span>
        </div>
        <strong class="tooltip-value">{{ displayPrice(klineHover.close) }}</strong>
      </div>
      <div class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline tooltip-dot-placeholder"></span>
          <span class="tooltip-label">最低</span>
        </div>
        <strong class="tooltip-value">{{ displayPrice(klineHover.low) }}</strong>
      </div>
      <div class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline tooltip-dot-placeholder"></span>
          <span class="tooltip-label">最高</span>
        </div>
        <strong class="tooltip-value">{{ displayPrice(klineHover.high) }}</strong>
      </div>
      <div v-if="displayMA(klineHover.ma5) !== '--'" class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline dot-ma5"></span>
          <span class="tooltip-label">MA5</span>
        </div>
        <strong class="tooltip-value">{{ displayMA(klineHover.ma5) }}</strong>
      </div>
      <div v-if="displayMA(klineHover.ma10) !== '--'" class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline dot-ma10"></span>
          <span class="tooltip-label">MA10</span>
        </div>
        <strong class="tooltip-value">{{ displayMA(klineHover.ma10) }}</strong>
      </div>
      <div v-if="displayMA(klineHover.ma20) !== '--'" class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline dot-ma20"></span>
          <span class="tooltip-label">MA20</span>
        </div>
        <strong class="tooltip-value">{{ displayMA(klineHover.ma20) }}</strong>
      </div>
      <div v-if="displayMA(klineHover.ma30) !== '--'" class="cl-tooltip-card__row chart-tooltip-row chart-tooltip-row-kline">
        <div class="tooltip-key-kline">
          <span class="tooltip-dot tooltip-dot-kline dot-ma30"></span>
          <span class="tooltip-label">MA30</span>
        </div>
        <strong class="tooltip-value">{{ displayMA(klineHover.ma30) }}</strong>
      </div>
    </div>
  </div>

  <div v-else class="cl-empty chart-empty">暂无图表数据</div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { KlinePoint } from '../../api/stock'
import { createMovingAverage, getRange } from '../../utils/chart'
import {
  CHART_HEIGHT,
  CHART_PADDING,
  CHART_WIDTH,
  MIN_VISIBLE_KLINE_POINTS,
  clamp,
  createCandles,
  createPolyline,
  createXTicks,
  createYTicks,
  getDefaultKlineViewport,
  getHoverIndexFromClientX,
  getKlineYTickCount,
  getPlotWidth,
  getSmartTooltipPosition,
  getY,
  type CandleBar,
  type KlineViewport,
  type XTick,
  type YTick
} from '../../utils/detailChart'
import { formatMA, formatPrice } from '../../utils/format'

interface KlineChartModel {
  viewWidth: number
  viewHeight: number
  points: KlinePoint[]
  candles: CandleBar[]
  minPrice: number
  maxPrice: number
  ma5Values: number[]
  ma10Values: number[]
  ma20Values: number[]
  ma30Values: number[]
  latestClose: number
  latestMA5: number
  latestMA10: number
  latestMA20: number
  latestMA30: number
  ma5Path: string
  ma10Path: string
  ma20Path: string
  ma30Path: string
  yTicks: YTick[]
  xTicks: XTick[]
}

interface KlineHoverState {
  x: number
  closeY: number
  time: string
  open: number
  close: number
  high: number
  low: number
  ma5: number
  ma10: number
  ma20: number
  ma30: number
  tooltipLeft: number
  tooltipTop: number
}

interface KlinePanState {
  pointerId: number
  startClientX: number
  startViewport: KlineViewport
  visibleCount: number
  renderedPlotWidth: number
}

const props = defineProps<{
  tabKey: string
  tabLabel: string
  points: KlinePoint[]
  viewport?: KlineViewport
  priceFormatter?: (value: number) => string
}>()

function displayPrice(value: number): string {
  return props.priceFormatter ? props.priceFormatter(value) : formatPrice(value)
}

function displayMA(value: number): string {
  if (Number.isNaN(value)) return '--'
  return props.priceFormatter ? props.priceFormatter(value) : formatMA(value)
}

const emit = defineEmits<{
  'update:viewport': [viewport: KlineViewport | undefined]
}>()

const panelRef = ref<HTMLElement | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)
const panelWidth = ref(0)
const panelHeight = ref(0)
const klineHover = ref<KlineHoverState | null>(null)
const panState = ref<KlinePanState | null>(null)

let resizeObserver: ResizeObserver | null = null
let hoverRafId: number | null = null
let pendingClientX = 0

const viewWidth = computed(() => Math.max(Math.round(panelWidth.value || CHART_WIDTH), 320))
const viewHeight = computed(() => Math.max(Math.round(panelHeight.value || CHART_HEIGHT), 280))

// 仅在全量 K 线数据变化时计算一次均线，缩放与拖拽只做区间切片，避免每帧重复计算
const fullIndicators = computed(() => {
  const closes = props.points.map((point) => point.close)
  return {
    closes,
    ma5: createMovingAverage(closes, 5),
    ma10: createMovingAverage(closes, 10),
    ma20: createMovingAverage(closes, 20),
    ma30: createMovingAverage(closes, 30)
  }
})

const resolvedViewport = computed<KlineViewport>(() => {
  const total = props.points.length
  if (!props.viewport) return getDefaultKlineViewport(total)
  const start = clamp(Math.round(props.viewport.start), 0, Math.max(total - 1, 0))
  const end = clamp(Math.round(props.viewport.end), start + 1, total)
  return { start, end }
})

const isZoomed = computed(() => {
  const vp = resolvedViewport.value
  return props.points.length > 0 && (vp.end - vp.start) < props.points.length
})

const canZoomIn = computed(() => {
  const vp = resolvedViewport.value
  return (vp.end - vp.start) > MIN_VISIBLE_KLINE_POINTS
})

const canZoomOut = computed(() => isZoomed.value)

const klineChartModel = computed<KlineChartModel | null>(() => {
  const allPoints = props.points
  if (allPoints.length === 0) return null

  const { start, end } = resolvedViewport.value
  const points = allPoints.slice(start, end)
  if (points.length === 0) return null

  const { closes, ma5: allMa5, ma10: allMa10, ma20: allMa20, ma30: allMa30 } = fullIndicators.value
  const ma5 = allMa5.slice(start, end)
  const ma10 = allMa10.slice(start, end)
  const ma20 = allMa20.slice(start, end)
  const ma30 = allMa30.slice(start, end)
  const [minPrice, maxPrice] = getRange([
    ...points.flatMap((point) => [point.open, point.close, point.high, point.low]),
    ...ma5.filter((value) => !Number.isNaN(value)),
    ...ma10.filter((value) => !Number.isNaN(value)),
    ...ma20.filter((value) => !Number.isNaN(value)),
    ...ma30.filter((value) => !Number.isNaN(value))
  ])
  const width = viewWidth.value
  const height = viewHeight.value
  const yTickCount = getKlineYTickCount(props.tabKey)

  return {
    viewWidth: width,
    viewHeight: height,
    points,
    candles: createCandles(points, minPrice, maxPrice, width, height),
    minPrice,
    maxPrice,
    ma5Values: ma5,
    ma10Values: ma10,
    ma20Values: ma20,
    ma30Values: ma30,
    latestClose: closes[closes.length - 1],
    latestMA5: ma5[ma5.length - 1],
    latestMA10: ma10[ma10.length - 1],
    latestMA20: ma20[ma20.length - 1],
    latestMA30: ma30[ma30.length - 1],
    ma5Path: createPolyline(ma5, minPrice, maxPrice, width, height),
    ma10Path: createPolyline(ma10, minPrice, maxPrice, width, height),
    ma20Path: createPolyline(ma20, minPrice, maxPrice, width, height),
    ma30Path: createPolyline(ma30, minPrice, maxPrice, width, height),
    yTicks: createYTicks(minPrice, maxPrice, yTickCount, height, props.priceFormatter),
    xTicks: createXTicks(points.map((point) => point.time), width < 440 ? 2 : 3, width)
  }
})

const hoverTimeBoxX = computed(() => {
  if (!klineHover.value || !klineChartModel.value) return CHART_PADDING.left
  return clamp(
    klineHover.value.x - 38,
    CHART_PADDING.left,
    klineChartModel.value.viewWidth - CHART_PADDING.right - 76
  )
})

function syncPanelSize() {
  panelWidth.value = panelRef.value?.clientWidth ?? 0
  panelHeight.value = panelRef.value?.clientHeight ?? 0
}

function updateViewport(nextStart: number, visibleCount: number) {
  const total = props.points.length
  if (visibleCount >= total) {
    emit('update:viewport', undefined)
    return
  }
  const start = clamp(Math.round(nextStart), 0, Math.max(total - visibleCount, 0))
  emit('update:viewport', { start, end: start + visibleCount })
}

function resetViewport() {
  emit('update:viewport', undefined)
  clearHover()
}

function zoomBy(factor: number, anchorRatio = 1) {
  const total = props.points.length
  if (total <= MIN_VISIBLE_KLINE_POINTS) return false
  const vp = resolvedViewport.value
  const visibleCount = vp.end - vp.start
  const nextVisibleCount = clamp(Math.round(visibleCount * factor), MIN_VISIBLE_KLINE_POINTS, total)
  if (nextVisibleCount === visibleCount) return false

  const anchorGlobal = vp.start + anchorRatio * Math.max(visibleCount - 1, 0)
  const nextStart = Math.round(anchorGlobal - anchorRatio * Math.max(nextVisibleCount - 1, 0))
  updateViewport(nextStart, nextVisibleCount)
  clearHover()
  return true
}

function handleWheel(event: WheelEvent) {
  // 普通纵向滚轮交给详情页滚动，仅按住 Ctrl / Cmd 时缩放 K 线（亦可用右上角缩放按钮）
  if (!event.ctrlKey && !event.metaKey) return
  const total = props.points.length
  if (total <= MIN_VISIBLE_KLINE_POINTS) return
  const vp = resolvedViewport.value
  const visibleCount = vp.end - vp.start
  const zoomFactor = event.deltaY < 0 ? 0.8 : 1.25
  const nextVisibleCount = clamp(Math.round(visibleCount * zoomFactor), MIN_VISIBLE_KLINE_POINTS, total)

  if (nextVisibleCount === visibleCount) return
  event.preventDefault()

  let anchorRatio = 1
  if (svgRef.value) {
    const rect = svgRef.value.getBoundingClientRect()
    const hit = getHoverIndexFromClientX(event.clientX, rect, visibleCount, viewWidth.value)
    if (hit && visibleCount > 1) {
      anchorRatio = hit.index / (visibleCount - 1)
    }
  }
  zoomBy(zoomFactor, anchorRatio)
}

function handlePanStart(event: PointerEvent) {
  if (event.button !== 0 || !klineChartModel.value) return
  const total = props.points.length
  const vp = resolvedViewport.value
  const visibleCount = vp.end - vp.start
  if (visibleCount >= total) return

  const svg = svgRef.value
  if (!svg) return
  const rect = svg.getBoundingClientRect()
  const plotRatio = getPlotWidth(viewWidth.value) / viewWidth.value
  const renderedPlotWidth = Math.max(rect.width * plotRatio, 1)

  svg.setPointerCapture(event.pointerId)
  panState.value = {
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startViewport: vp,
    visibleCount,
    renderedPlotWidth
  }
  clearHover()
}

function handlePanMove(event: PointerEvent) {
  const state = panState.value
  if (!state || event.pointerId !== state.pointerId) return
  const deltaX = event.clientX - state.startClientX
  const deltaPoints = Math.round((deltaX / state.renderedPlotWidth) * state.visibleCount)
  updateViewport(state.startViewport.start - deltaPoints, state.visibleCount)
  clearHover()
}

function handlePanEnd(event: PointerEvent) {
  const state = panState.value
  if (!state || event.pointerId !== state.pointerId) return
  const svg = svgRef.value
  if (svg?.hasPointerCapture(event.pointerId)) {
    svg.releasePointerCapture(event.pointerId)
  }
  panState.value = null
}

function computeHover(clientX: number) {
  if (panState.value) return
  const model = klineChartModel.value
  const svg = svgRef.value
  if (!model || !svg) return
  const rect = svg.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  const hit = getHoverIndexFromClientX(clientX, rect, model.points.length, model.viewWidth)
  if (!hit) return

  const point = model.points[hit.index]
  const closeY = getY(point.close, model.minPrice, model.maxPrice, model.viewHeight)
  const tooltip = getSmartTooltipPosition(rect, hit.pointX, closeY, 220, 214, model.viewWidth, model.viewHeight)

  klineHover.value = {
    x: hit.pointX,
    closeY,
    time: point.time,
    open: point.open,
    close: point.close,
    high: point.high,
    low: point.low,
    ma5: model.ma5Values[hit.index],
    ma10: model.ma10Values[hit.index],
    ma20: model.ma20Values[hit.index],
    ma30: model.ma30Values[hit.index],
    tooltipLeft: tooltip.left,
    tooltipTop: tooltip.top
  }
}

function scheduleHover(event: MouseEvent) {
  if (panState.value) return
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
  klineHover.value = null
}

function handlePointerLeave() {
  if (!panState.value) {
    clearHover()
  }
}

watch(panelRef, (panel) => {
  resizeObserver?.disconnect()
  if (typeof ResizeObserver !== 'undefined' && panel) {
    resizeObserver ??= new ResizeObserver(syncPanelSize)
    resizeObserver.observe(panel)
  }
  syncPanelSize()
}, { flush: 'post' })

watch(() => props.tabKey, () => {
  clearHover()
})

onUnmounted(() => {
  if (hoverRafId !== null) window.cancelAnimationFrame(hoverRafId)
  resizeObserver?.disconnect()
  resizeObserver = null
})

defineExpose({
  clearHover,
  summary: computed(() => klineChartModel.value
    ? {
        latestClose: klineChartModel.value.latestClose,
        latestMA5: klineChartModel.value.latestMA5,
        latestMA10: klineChartModel.value.latestMA10,
        latestMA20: klineChartModel.value.latestMA20,
        latestMA30: klineChartModel.value.latestMA30
      }
    : null)
})
</script>

<style scoped>
.kline-chart-panel {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 320px;
}

.kline-zoom-controls {
  position: absolute;
  top: 4px;
  right: 8px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  opacity: 0.72;
  transition: opacity var(--ease);
}

.kline-chart-panel:hover .kline-zoom-controls,
.kline-zoom-controls:focus-within {
  opacity: 1;
}

.kline-zoom-btn {
  width: 22px;
  height: 22px;
  font-size: var(--fs-md);
  font-weight: 700;
  border: 1px solid var(--border-color);
  background: var(--overlay-bg);
}

.kline-reset-btn {
  height: 22px;
  padding: 0 7px;
  font-size: var(--fs-xs);
  border: 1px solid var(--border-color);
  background: var(--overlay-bg);
}

.chart-svg {
  width: 100%;
  height: 100%;
  display: block;
  min-height: 320px;
}

.chart-svg-kline {
  cursor: grab;
  touch-action: none;
}

.chart-svg-kline.dragging {
  cursor: grabbing;
}

.ma5-line { stroke: var(--series-1); }
.ma10-line { stroke: var(--series-2); }
.ma20-line { stroke: var(--series-3); }
.ma30-line { stroke: var(--series-4); }

.k-candle-wick { stroke-width: 1.2; }
.k-candle-wick.up { stroke: var(--rise-strong); }
.k-candle-wick.down { stroke: var(--fall-strong); }
.k-candle-body.up { fill: var(--rise-strong); }
.k-candle-body.down { fill: var(--fall-strong); }

.hover-point.latest { fill: var(--accent); }

.chart-tooltip-kline {
  width: 220px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.chart-tooltip-row-single { justify-content: flex-start; }
.chart-tooltip-row-kline { min-height: 20px; justify-content: flex-start; gap: 0; }
.tooltip-key-kline {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 78px;
  min-width: 78px;
  flex: 0 0 78px;
  color: var(--text-secondary);
}
.tooltip-value {
  margin-left: auto;
  min-width: 48px;
  text-align: right;
  font-weight: 700;
  flex: 0 0 auto;
  font-variant-numeric: tabular-nums;
}
.tooltip-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  display: inline-block;
  flex-shrink: 0;
}
.tooltip-dot-placeholder { visibility: hidden; }
.tooltip-dot.rise { background: var(--rise-strong); }
.tooltip-dot.dot-ma5 { background: var(--series-1); }
.tooltip-dot.dot-ma10 { background: var(--series-2); }
.tooltip-dot.dot-ma20 { background: var(--series-3); }
.tooltip-dot.dot-ma30 { background: var(--series-4); }
</style>
