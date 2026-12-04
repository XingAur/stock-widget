<template>
  <WatchlistCardShell
    asset-type="us"
    :name="quote.name"
    :index="index"
    :selected="selected"
    :dragging="dragging"
    :drag-over="dragOver"
    @open="$emit('open')"
    @drag-enter="$emit('drag-enter')"
    @contextmenu="$emit('contextmenu', $event)"
    @start-drag="$emit('start-drag', $event)"
    @remove="$emit('remove')"
  >
    <template #main>
      <div class="cl-card__main us-main">
        <div class="cl-card__info us-info">
          <div class="cl-card__title us-name" :title="quote.name">{{ quote.name }}</div>
          <div class="cl-card__sub us-meta">
            <span>{{ quote.code }}</span>
            <span v-if="quote.assetClass === 'GP-ETF'" class="us-tag">ETF</span>
          </div>
        </div>
        <div v-if="showSparkline && prices.length >= 2" class="cl-card__chart us-sparkline-wrap">
          <WatchlistSparkline
            :prices="prices"
            :reference="quote.prevClose > 0 ? quote.prevClose : null"
            :tone="sparklineTone"
            label="美股分时走势，虚线表示昨收价"
          />
        </div>
      </div>
    </template>

    <template #side>
      <div class="cl-card__side us-side">
        <div class="cl-pill change-pill" :class="pillClass">
          {{ changeText }}
        </div>
        <div class="cl-card__value us-price">${{ quote.price.toFixed(2) }}</div>
      </div>
    </template>
  </WatchlistCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import WatchlistCardShell from './WatchlistCardShell.vue'
import WatchlistSparkline from './WatchlistSparkline.vue'
import type { UsStockQuote } from '../../api/globalAssets'
import { formatSignedOptionalPercent, getSignedChangeTone } from '../../utils/format'
import { changeToneToTrend } from '../../utils/tone'

const props = defineProps<{
  quote: UsStockQuote
  index: number
  selected: boolean
  dragging: boolean
  dragOver: boolean
  showSparkline: boolean
  prices: readonly number[]
}>()

defineEmits<{
  open: []
  'drag-enter': []
  contextmenu: [event: MouseEvent]
  'start-drag': [event: PointerEvent]
  remove: []
}>()

const changeText = computed(() => formatSignedOptionalPercent(props.quote.changePercent))
const changeTone = computed(() => getSignedChangeTone(props.quote.changePercent))
const sparklineTone = computed<'up' | 'down' | 'flat'>(() => changeTone.value || 'flat')
const pillClass = computed(() => {
  const trend = changeToneToTrend(changeTone.value)
  return trend ? `cl-pill--${trend}` : ''
})
</script>

<style scoped>
.us-meta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.us-tag {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: var(--radius-xs);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: var(--fs-2xs);
  line-height: 13px;
  font-weight: 700;
}
</style>
