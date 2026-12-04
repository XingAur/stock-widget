<template>
  <WatchlistCardShell
    asset-type="crypto"
    :name="displayName"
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
      <div class="cl-card__main crypto-main">
        <div class="cl-card__info crypto-info">
          <div class="cl-card__title crypto-name" :title="displayName">{{ displayName }}</div>
          <div class="cl-card__sub crypto-meta">
            <span class="crypto-kind-tag" :class="quote.marketType === 'um' ? 'is-um' : 'is-spot'">
              {{ quote.marketType === 'um' ? '永续' : '现货' }}
            </span>
            <span v-if="staleText" class="crypto-stale" :title="staleText" :aria-label="staleText">延迟</span>
            <span v-else-if="fundingText" class="crypto-funding" title="当前资金费率">{{ fundingText }}</span>
            <span v-else class="crypto-symbol">{{ quote.symbol }}</span>
          </div>
        </div>
        <div v-if="showSparkline && prices.length >= 2" class="cl-card__chart crypto-sparkline-wrap">
          <WatchlistSparkline
            :prices="prices"
            :reference="sparklineReference"
            :tone="sparklineTone"
            label="24 小时价格走势"
          />
        </div>
      </div>
    </template>

    <template #side>
      <div class="cl-card__side crypto-side">
        <div class="cl-pill change-pill" :class="pillClass">
          {{ changeText }}
        </div>
        <div class="cl-card__value crypto-price">{{ formatCryptoPrice(quote.price) }}</div>
      </div>
    </template>
  </WatchlistCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import WatchlistCardShell from './WatchlistCardShell.vue'
import WatchlistSparkline from './WatchlistSparkline.vue'
import type { CryptoQuote } from '../../api/globalAssets'
import { formatSignedOptionalPercent, getSignedChangeTone } from '../../utils/format'
import { formatCryptoPairName, formatCryptoPrice, formatFundingRate } from '../../utils/globalFormat'
import { changeToneToTrend } from '../../utils/tone'

const props = defineProps<{
  staleText: string
  quote: CryptoQuote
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

const displayName = computed(() => formatCryptoPairName(props.quote))

const fundingText = computed(() => {
  if (props.quote.marketType !== 'um' || props.quote.fundingRate == null) return ''
  return formatFundingRate(props.quote.fundingRate)
})

const changeText = computed(() => formatSignedOptionalPercent(props.quote.changePercent))
const changeTone = computed(() => getSignedChangeTone(props.quote.changePercent))
const sparklineTone = computed<'up' | 'down' | 'flat'>(() => changeTone.value || 'flat')
const sparklineReference = computed(() => {
  const open24h = props.quote.price - props.quote.change
  return open24h > 0 ? open24h : (props.prices[0] ?? null)
})
const pillClass = computed(() => {
  const trend = changeToneToTrend(changeTone.value)
  return trend ? `cl-pill--${trend}` : ''
})
</script>

<style scoped>
.crypto-stale {
  color: var(--c-amber);
}

.crypto-meta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.crypto-kind-tag {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: var(--radius-xs);
  font-size: var(--fs-2xs);
  line-height: 13px;
  font-weight: 700;
}

.crypto-kind-tag.is-spot {
  background: var(--accent-soft);
  color: var(--accent-text);
}

.crypto-kind-tag.is-um {
  background: var(--c-amber-soft);
  color: var(--c-amber);
}

.crypto-funding,
.crypto-symbol {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
