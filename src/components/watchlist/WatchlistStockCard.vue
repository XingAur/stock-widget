<template>
  <WatchlistCardShell
    asset-type="stock"
    :name="stock.name"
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
      <div class="cl-card__main stock-main">
        <div class="cl-card__info stock-info">
          <div class="cl-card__title stock-name" :title="stock.name">{{ stock.name }}</div>
          <div class="cl-card__sub stock-code">
            <span>{{ stock.code }}</span>
            <span
              v-if="freshness && freshness.level !== 'live'"
              class="stock-freshness"
              :class="`is-${freshness.level}`"
              :data-freshness="freshness.level"
              :title="freshness.label || '行情源时间落后'"
            >{{ freshnessShortLabel }}</span>
          </div>
        </div>
        <div v-if="showSparkline && prices.length >= 2" class="cl-card__chart stock-sparkline-wrap">
          <WatchlistSparkline
            :prices="prices"
            :reference="stock.prevClose > 0 ? stock.prevClose : null"
            :tone="sparklineTone"
            label="当日分时走势，虚线表示昨收价"
          />
        </div>
      </div>
    </template>

    <template #side>
      <div class="cl-card__side stock-side">
        <div class="cl-pill change-pill" :class="pillClass">
          {{ changeText }}
        </div>
        <div class="cl-card__value stock-price">{{ stock.price.toFixed(2) }}</div>
      </div>
    </template>

    <template #strip>
      <span>成本 {{ formatOptionalNumber(metrics?.costAmount, 2) }}</span>
      <span>市值 {{ formatOptionalNumber(metrics?.currentValue, 2) }}</span>
      <strong>盈亏 {{ formatOptionalNumber(metrics?.profit, 2) }} / {{ formatSignedOptionalPercent(metrics?.profitPercent) }}</strong>
    </template>
  </WatchlistCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import WatchlistCardShell from './WatchlistCardShell.vue'
import WatchlistSparkline from './WatchlistSparkline.vue'
import type { Stock } from '../../api/stock'
import { formatOptionalNumber, formatSignedOptionalPercent, getSignedChangeTone } from '../../utils/format'
import { getProfitTone, type PositionMetrics } from '../../utils/positions'
import type { QuoteFreshness } from '../../utils/quoteFreshness'
import { changeToneToTrend, profitToneToTrend } from '../../utils/tone'

const props = defineProps<{
  stock: Stock
  index: number
  selected: boolean
  dragging: boolean
  dragOver: boolean
  showSparkline: boolean
  prices: readonly number[]
  metrics: PositionMetrics | null
  freshness?: QuoteFreshness | null
}>()

defineEmits<{
  open: []
  'drag-enter': []
  contextmenu: [event: MouseEvent]
  'start-drag': [event: PointerEvent]
  remove: []
}>()

const stripClass = computed(() => `is-${profitToneToTrend(getProfitTone(props.metrics?.profit ?? 0))}`)
const changeText = computed(() => formatSignedOptionalPercent(props.stock.changePercent))
const changeTone = computed(() => getSignedChangeTone(props.stock.changePercent))
const sparklineTone = computed<'up' | 'down' | 'flat'>(() => changeTone.value || 'flat')
const freshnessShortLabel = computed(() => {
  if (!props.freshness || props.freshness.level === 'live') return ''
  return props.freshness.level === 'delayed' ? '延迟' : '陈旧'
})
const pillClass = computed(() => {
  const trend = changeToneToTrend(changeTone.value)
  return trend ? `cl-pill--${trend}` : ''
})
</script>

<style scoped>
.stock-code {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.stock-freshness {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: var(--radius-xs);
  font-size: var(--fs-2xs);
  line-height: 13px;
  font-weight: 700;
}

.stock-freshness.is-delayed {
  background: var(--c-amber-soft);
  color: var(--c-amber);
}

.stock-freshness.is-stale {
  background: var(--c-red-soft);
  color: var(--c-err-text);
}
</style>
