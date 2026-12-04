<template>
  <div v-if="minuteChartModel" class="minute-layout">
    <div ref="minuteChartPanelRef" class="minute-chart-panel">
      <svg
        ref="svgRef"
        class="chart-svg minute-chart-svg"
        :viewBox="`0 0 ${minuteChartModel.viewWidth} ${minuteChartModel.geometry.viewHeight}`"
        preserveAspectRatio="none"
        @mousemove="scheduleHover"
        @mouseleave="clearHover"
      >
        <line
          v-for="(tick, tickIdx) in minuteChartModel.yTicks"
          :key="`my-${tickIdx}`"
          class="cl-chart__grid grid-line"
          :x1="CHART_PADDING.left"
          :x2="minuteChartModel.viewWidth - CHART_PADDING.right"
          :y1="tick.y"
          :y2="tick.y"
        />
        <text
          v-for="(tick, tickIdx) in minuteChartModel.yTicks"
          :key="`my-t-${tickIdx}`"
          :class="['cl-chart__axis axis-label', minuteAxisLabelClass]"
          :x="14"
          :y="tick.y + 4"
        >
          {{ tick.label }}
        </text>
        <template v-if="minuteChartModel.signAreas.length > 0">
          <path
            v-for="(area, areaIndex) in minuteChartModel.signAreas"
            :key="`minute-area-${areaIndex}`"
            class="cl-chart__area minute-area"
            :class="area.tone"
            :d="area.path"
          />
        </template>
        <path v-else-if="minuteChartModel.areaPath" class="cl-chart__area area-fill" :d="minuteChartModel.areaPath" />
        <line
          class="minute-volume-divider"
          :x1="CHART_PADDING.left"
          :x2="minuteChartModel.viewWidth - CHART_PADDING.right"
          :y1="minuteChartModel.geometry.volumeTop - 10"
          :y2="minuteChartModel.geometry.volumeTop - 10"
        />
        <text class="minute-volume-title" :x="CHART_PADDING.left" :y="minuteChartModel.geometry.volumeTop + 9">分时量</text>
        <text
          class="minute-volume-value"
          :x="minuteChartModel.viewWidth - CHART_PADDING.right"
          :y="minuteChartModel.geometry.volumeTop + 9"
          text-anchor="end"
        >{{ formatOrderBookVolume(minuteChartModel.latestVolume) }}</text>
        <rect
          v-for="bar in minuteChartModel.volumeBars"
          :key="bar.key"
          class="minute-volume-bar"
          :class="[bar.tone, VOLUME_BAR_CLASS[bar.tone]]"
          :x="bar.x"
          :y="bar.y"
          :width="bar.width"
          :height="bar.height"
        />
        <template v-if="minuteChartModel.signPaths.length > 0">
          <polyline
            v-for="(segment, segmentIndex) in minuteChartModel.signPaths"
            :key="`minute-segment-${segmentIndex}`"
            class="cl-chart__line chart-line minute-line"
            :class="segment.tone"
            :points="segment.points"
          />
        </template>
        <circle
          v-else-if="minuteChartModel.singlePoint"
          class="cl-chart__point"
          :style="{ fill: lineTone }"
          :cx="minuteChartModel.singlePoint.x"
          :cy="minuteChartModel.singlePoint.y"
          r="3.2"
        />
        <polyline v-else class="cl-chart__line chart-line chart-line-latest" :points="minuteChartModel.latestPath" />
        <polyline class="cl-chart__line chart-line chart-line-avg" :points="minuteChartModel.avgPath" />
        <template v-if="minuteChartModel.zeroY !== null">
          <line
            class="cl-chart__baseline chart-zero-line"
            :x1="CHART_PADDING.left"
            :x2="minuteChartModel.viewWidth - CHART_PADDING.right"
            :y1="minuteChartModel.zeroY"
            :y2="minuteChartModel.zeroY"
          />
        </template>
        <template v-if="minuteHover">
          <line class="cl-chart__hover hover-line" :x1="minuteHover.x" :x2="minuteHover.x" :y1="CHART_PADDING.top" :y2="minuteChartModel.geometry.volumeBottom" />
          <line class="cl-chart__hover hover-line" :x1="CHART_PADDING.left" :x2="minuteChartModel.viewWidth - CHART_PADDING.right" :y1="minuteHover.latestY" :y2="minuteHover.latestY" />
          <circle class="cl-chart__point hover-point latest" :style="{ fill: lineTone }" :cx="minuteHover.x" :cy="minuteHover.latestY" r="3.4" />
          <circle class="cl-chart__point hover-point avg" :cx="minuteHover.x" :cy="minuteHover.avgY" r="2.8" />
          <rect class="cl-chart__tag hover-price-bg" x="2" :y="minuteHover.latestY - 12" width="54" height="24" rx="6" />
          <text class="cl-chart__tag-text hover-label-text" x="29" :y="minuteHover.latestY + 4" text-anchor="middle">
            {{ minuteHover.latestPrice.toFixed(2) }}
          </text>
          <rect
            class="cl-chart__tag cl-chart__tag--muted hover-time-bg"
            :x="clamp(minuteHover.x - 24, CHART_PADDING.left, minuteChartModel.viewWidth - CHART_PADDING.right - 48)"
            :y="minuteChartModel.geometry.hoverTimeBoxY"
            width="48"
            height="18"
            rx="4"
          />
          <text
            class="cl-chart__tag-text hover-label-text"
            :x="clamp(minuteHover.x, CHART_PADDING.left + 24, minuteChartModel.viewWidth - CHART_PADDING.right - 24)"
            :y="minuteChartModel.geometry.hoverTimeTextY"
            text-anchor="middle"
          >
            {{ minuteHover.time }}
          </text>
        </template>
        <text
          v-for="(tick, tickIdx) in minuteChartModel.xTicks"
          :key="`mx-${tickIdx}`"
          :class="['cl-chart__axis axis-label', minuteAxisLabelClass]"
          :x="tick.x"
          :y="minuteChartModel.geometry.xAxisY"
          text-anchor="middle"
        >
          {{ tick.label }}
        </text>
      </svg>

      <div
        v-if="minuteHover"
        class="cl-tooltip-card chart-tooltip"
        :style="{ left: `${minuteHover.tooltipLeft}px`, top: `${minuteHover.tooltipTop}px` }"
      >
        <div class="cl-tooltip-card__title chart-tooltip-title">{{ minuteHover.time }}</div>
        <div v-if="minuteHover.change !== null" class="cl-tooltip-card__row chart-tooltip-row">
          <span class="cl-tooltip-card__key tooltip-key">涨跌</span>
          <strong :class="getChangeToneClass(minuteHover.change)">
            {{ formatSigned(minuteHover.change) }} {{ formatSignedPercent(minuteHover.changePercent ?? 0) }}
          </strong>
        </div>
        <div class="cl-tooltip-card__row chart-tooltip-row">
          <span class="cl-tooltip-card__key tooltip-key"><span class="tooltip-dot latest" :style="{ background: lineTone }"></span>最新</span>
          <strong>{{ minuteHover.latestPrice.toFixed(2) }}</strong>
        </div>
        <div class="cl-tooltip-card__row chart-tooltip-row">
          <span class="cl-tooltip-card__key tooltip-key"><span class="tooltip-dot avg"></span>均价</span>
          <strong>{{ minuteHover.avgPrice.toFixed(3) }}</strong>
        </div>
        <div class="cl-tooltip-card__row chart-tooltip-row">
          <span class="cl-tooltip-card__key tooltip-key">分时量</span>
          <strong>{{ formatOrderBookVolume(minuteHover.volume) }}</strong>
        </div>
      </div>
    </div>

    <slot name="orderbook" />
  </div>

  <div v-else class="cl-empty chart-empty">暂无图表数据</div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { MinutePoint } from '../../api/stock'
import { createMinuteChartGeometry, getRange, getRobustVolumeCeiling, type MinuteChartGeometry } from '../../utils/chart'
import {
  CHART_PADDING,
  CHART_WIDTH,
  clamp,
  createMinuteAreaPath,
  createMinutePolyline,
  createMinuteSignAreas,
  createMinuteSignPaths,
  createMinuteYTicks,
  createXTicks,
  getHoverIndexFromClientX,
  getMinuteY,
  getPlotWidth,
  getSmartTooltipPosition,
  getX,
  type MinuteSignArea,
  type MinuteSignPath,
  type MinuteVolumeBar,
  type XTick,
  type YTick
} from '../../utils/detailChart'
import { formatOrderBookVolume, formatSigned, formatSignedPercent, getSignedChangeTone } from '../../utils/format'

interface MinuteChartModel {
  viewWidth: number
  geometry: MinuteChartGeometry
  points: MinutePoint[]
  avgPrices: number[]
  minPrice: number
  maxPrice: number
  latestPrice: number
  avgPrice: number
  zeroPrice: number | null
  zeroY: number | null
  latestPath: string
  signPaths: MinuteSignPath[]
  signAreas: MinuteSignArea[]
  singlePoint: { x: number; y: number } | null
  avgPath: string
  areaPath: string
  yTicks: YTick[]
  xTicks: XTick[]
  latestVolume: number
  volumeBars: MinuteVolumeBar[]
}

interface MinuteHoverState {
  x: number
  latestY: number
  avgY: number
  time: string
  latestPrice: number
  avgPrice: number
  volume: number
  change: number | null
  changePercent: number | null
  tooltipLeft: number
  tooltipTop: number
}

const VOLUME_BAR_CLASS = { up: 'cl-chart__bar--rise', down: 'cl-chart__bar--fall', flat: 'cl-chart__bar--flat' } as const

const props = defineProps<{
  points: MinutePoint[]
  prevClose: number
  lineTone: string
}>()

const minuteChartPanelRef = ref<HTMLElement | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)
const minuteChartPanelWidth = ref(0)
const minuteChartPanelHeight = ref(0)
const minuteHover = ref<MinuteHoverState | null>(null)

let resizeObserver: ResizeObserver | null = null
let hoverRafId: number | null = null
let pendingClientX = 0

const minuteXTickCount = computed(() => {
  if (minuteChartPanelWidth.value <= 0) return 6
  if (minuteChartPanelWidth.value < 360) return 3
  if (minuteChartPanelWidth.value < 440) return 4
  if (minuteChartPanelWidth.value < 560) return 5
  return 6
})
const minuteYTickCount = computed(() => minuteChartPanelWidth.value < 440 ? 3 : 4)
const minuteAxisLabelClass = computed(() => minuteChartPanelWidth.value < 440 ? 'cl-chart__axis--sm axis-label-compact' : '')
const minuteChartViewWidth = computed(() => Math.max(Math.round(minuteChartPanelWidth.value || CHART_WIDTH), 320))

const minuteChartModel = computed<MinuteChartModel | null>(() => {
  const points = props.points
  if (points.length === 0) return null

  let cumulativeAmount = 0
  let cumulativeVolume = 0
  const avgPrices = points.map((point) => {
    if (point.averagePrice && Number.isFinite(point.averagePrice) && point.averagePrice > 0) {
      return point.averagePrice
    }
    cumulativeAmount += point.price * point.volume
    cumulativeVolume += point.volume
    return cumulativeVolume > 0 ? cumulativeAmount / cumulativeVolume : point.price
  })

  const zeroPrice = Number.isFinite(props.prevClose) && props.prevClose > 0 ? props.prevClose : null
  const prices = points.map((point) => point.price)
  const [minPrice, maxPrice] = getRange([...prices, ...avgPrices, ...(zeroPrice === null ? [] : [zeroPrice])])
  const viewWidth = minuteChartViewWidth.value
  const geometry = createMinuteChartGeometry(minuteChartPanelHeight.value)
  const volumeCeiling = getRobustVolumeCeiling(points.map((point) => point.volume))
  const barStep = getPlotWidth(viewWidth) / Math.max(points.length - 1, 1)
  const barWidth = clamp(barStep * 0.72, 1, 5)
  const volumeHeight = geometry.volumeBottom - geometry.volumeTop - 14
  const volumeBars = points.map((point, index): MinuteVolumeBar => {
    const previousPrice = index === 0 ? (zeroPrice ?? point.price) : points[index - 1].price
    const height = point.volume <= 0
      ? 0
      : Math.max(1, Math.min(point.volume / volumeCeiling, 1) * volumeHeight)
    return {
      key: `${point.time}-${index}`,
      x: getX(index, points.length, viewWidth) - barWidth / 2,
      y: geometry.volumeBottom - height,
      width: barWidth,
      height,
      tone: point.price > previousPrice ? 'up' : point.price < previousPrice ? 'down' : 'flat'
    }
  })

  const signPaths = zeroPrice === null
    ? []
    : createMinuteSignPaths(prices, zeroPrice, minPrice, maxPrice, viewWidth, geometry)
  const signAreas = zeroPrice === null
    ? []
    : createMinuteSignAreas(prices, zeroPrice, minPrice, maxPrice, viewWidth, geometry, signPaths)

  const singlePoint = points.length === 1
    ? { x: getX(0, 1, viewWidth), y: getMinuteY(points[0].price, minPrice, maxPrice, geometry) }
    : null

  return {
    viewWidth,
    geometry,
    points,
    avgPrices,
    minPrice,
    maxPrice,
    latestPrice: points[points.length - 1].price,
    avgPrice: avgPrices[avgPrices.length - 1],
    zeroPrice,
    zeroY: zeroPrice === null ? null : getMinuteY(zeroPrice, minPrice, maxPrice, geometry),
    latestPath: signPaths.length > 0 ? '' : createMinutePolyline(prices, minPrice, maxPrice, viewWidth, geometry),
    signPaths,
    signAreas,
    singlePoint,
    avgPath: createMinutePolyline(avgPrices, minPrice, maxPrice, viewWidth, geometry),
    areaPath: signAreas.length > 0 ? '' : createMinuteAreaPath(prices, minPrice, maxPrice, viewWidth, geometry),
    yTicks: createMinuteYTicks(minPrice, maxPrice, minuteYTickCount.value, geometry),
    xTicks: createXTicks(points.map((point) => point.time), minuteXTickCount.value, viewWidth),
    latestVolume: [...points].reverse().find((point) => point.volume > 0)?.volume ?? 0,
    volumeBars
  }
})

function syncPanelSize() {
  minuteChartPanelWidth.value = minuteChartPanelRef.value?.clientWidth ?? 0
  minuteChartPanelHeight.value = minuteChartPanelRef.value?.clientHeight ?? 0
}

function getChangeToneClass(value: number | null): string {
  const tone = getSignedChangeTone(value)
  return tone === 'up' ? 'cl-rise' : tone === 'down' ? 'cl-fall' : ''
}

function computeHover(clientX: number) {
  const model = minuteChartModel.value
  const svg = svgRef.value
  if (!model || !svg) return
  const rect = svg.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  const hit = getHoverIndexFromClientX(clientX, rect, model.points.length, model.viewWidth)
  if (!hit) return

  const point = model.points[hit.index]
  const avgPrice = model.avgPrices[hit.index]
  const geometry = model.geometry
  const zeroPrice = model.zeroPrice
  const change = zeroPrice === null ? null : point.price - zeroPrice
  const changePercent = zeroPrice === null || zeroPrice <= 0 ? null : ((point.price - zeroPrice) / zeroPrice) * 100
  const latestY = getMinuteY(point.price, model.minPrice, model.maxPrice, geometry)
  const avgY = getMinuteY(avgPrice, model.minPrice, model.maxPrice, geometry)
  const tooltip = getSmartTooltipPosition(
    rect,
    hit.pointX,
    latestY,
    146,
    change === null ? 108 : 126,
    model.viewWidth,
    geometry.viewHeight
  )

  minuteHover.value = {
    x: hit.pointX,
    latestY,
    avgY,
    time: point.time,
    latestPrice: point.price,
    avgPrice,
    volume: point.volume,
    change,
    changePercent,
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
  minuteHover.value = null
}

watch(minuteChartPanelRef, (panel) => {
  resizeObserver?.disconnect()
  if (typeof ResizeObserver !== 'undefined' && panel) {
    resizeObserver ??= new ResizeObserver(syncPanelSize)
    resizeObserver.observe(panel)
  }
  syncPanelSize()
}, { flush: 'post' })

watch(() => props.points, () => {
  if (props.points.length === 0) clearHover()
})

onUnmounted(() => {
  if (hoverRafId !== null) window.cancelAnimationFrame(hoverRafId)
  resizeObserver?.disconnect()
  resizeObserver = null
})

defineExpose({
  syncPanelSize,
  clearHover,
  summary: computed(() => minuteChartModel.value
    ? { latestPrice: minuteChartModel.value.latestPrice, avgPrice: minuteChartModel.value.avgPrice }
    : null)
})
</script>

<style scoped>
.minute-layout {
  display: flex;
  align-items: stretch;
  gap: 16px;
  min-height: 320px;
  height: 100%;
}

.minute-chart-panel {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 320px;
  height: 100%;
}

.chart-svg {
  width: 100%;
  height: 100%;
  display: block;
  min-height: 320px;
}

.minute-volume-divider {
  stroke: var(--chart-grid);
  stroke-width: 1;
}

.minute-volume-title,
.minute-volume-value {
  fill: var(--chart-axis);
  font-size: var(--fs-xs);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.chart-line-latest {
  stroke: var(--accent);
}

.minute-line {
  stroke-width: 1.6;
}

.minute-line.up {
  stroke: var(--rise);
}

.minute-line.down {
  stroke: var(--fall);
}

.minute-line.flat {
  stroke: var(--text-muted);
}

.minute-area.up {
  fill: var(--rise);
  opacity: 0.14;
}

.minute-area.down {
  fill: var(--fall);
  opacity: 0.14;
}

.chart-line-avg {
  stroke: var(--series-avg);
  stroke-dasharray: 4 3;
  opacity: 0.85;
}

.hover-point.avg {
  fill: var(--series-avg);
}

.chart-tooltip {
  width: 146px;
}

.tooltip-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  display: inline-block;
  flex-shrink: 0;
}

.tooltip-dot.avg {
  background: var(--series-avg);
}

@media (max-width: 560px) {
  .minute-layout {
    flex-direction: column;
    gap: 10px;
  }

  .minute-layout :deep(.orderbook-panel) {
    width: 100%;
    flex: 0 0 auto;
    padding: 10px 0 0;
    border-left: 0;
    border-top: 1px solid var(--divider-color);
  }
}
</style>
