<template>
  <aside class="position-panel cl-scroll">
    <div class="position-title">
      <div>
        <span class="cl-eyebrow cl-eyebrow--accent">MY POSITION</span>
        <h3>持仓摘要</h3>
      </div>
      <button class="cl-btn cl-btn--ghost cl-btn--sm records-link" type="button" @click="emit('open-records', $event)">
        收益明细 <ChevronRight aria-hidden="true" />
      </button>
    </div>

    <template v-if="position">
      <div class="cl-panel hero-position">
        <span>持有金额</span>
        <strong>{{ formatMoney(position.currentValue) }}</strong>
        <small>{{ position.shares.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) }} 份</small>
      </div>
      <div class="position-grid">
        <div>
          <span>持有收益</span>
          <strong :class="getSignedChangeTone(position.holdingProfit)">{{ formatMoney(position.holdingProfit, true) }}</strong>
        </div>
        <div>
          <span>收益率</span>
          <strong :class="getSignedChangeTone(position.holdingProfitPercent)">{{ formatSignedOptionalPercent(position.holdingProfitPercent) }}</strong>
        </div>
        <div>
          <span>昨日收益</span>
          <strong :class="getSignedChangeTone(yesterdayProfit)">{{ yesterdayProfit === null ? '--' : formatMoney(yesterdayProfit, true) }}</strong>
        </div>
        <div>
          <span>持仓成本</span>
          <strong>{{ position.costNav?.toFixed(4) || '--' }}</strong>
        </div>
        <div>
          <span>持有天数</span>
          <strong>{{ position.holdingDays }} 天</strong>
        </div>
        <div>
          <span>已实现</span>
          <strong :class="getSignedChangeTone(position.realizedProfit)">{{ formatMoney(position.realizedProfit, true) }}</strong>
        </div>
      </div>
    </template>

    <div v-else class="cl-empty no-position">
      <span class="cl-empty__icon empty-ring">¥</span>
      <strong class="cl-empty__title">尚未记录持仓</strong>
      <p class="cl-empty__desc">点击“加仓”或“修改持仓”建立本地账本</p>
    </div>

    <div class="data-footnote">
      <span class="cl-dot" :class="isEstimate ? 'cl-dot--warn live' : 'cl-dot--live'" />
      {{ isEstimate ? '持仓估算仅用于当前展示，不写入收益' : '收益按官方净值更新' }}
    </div>
  </aside>
</template>

<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'
import type { FundPositionView } from '../../utils/fundLedger'
import { formatMoney, formatSignedOptionalPercent, getSignedChangeTone } from '../../utils/format'

defineProps<{
  position: FundPositionView | null
  yesterdayProfit: number | null
  isEstimate: boolean
}>()

const emit = defineEmits<{
  'open-records': [event: MouseEvent]
}>()
</script>

<style scoped>
.position-panel {
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 12px 14px 7px;
  border-left: 1px solid var(--divider-color);
  background: var(--surface-1);
}

.position-title {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 6px;
}

.position-title h3 {
  margin-top: 2px;
  font-size: var(--fs-sm);
}

.records-link {
  height: 22px;
  padding: 0 4px;
  gap: 1px;
  font-size: var(--fs-xs);
  color: var(--accent-text);
}

.records-link svg {
  width: 12px;
  height: 12px;
}

.hero-position {
  margin: 12px 0 10px;
  padding: 10px;
  border-color: color-mix(in srgb, var(--accent) 14%, transparent);
  border-radius: calc(10px * var(--r));
  background: linear-gradient(135deg, var(--accent-soft), color-mix(in srgb, var(--accent) 3%, transparent));
}

.hero-position span,
.hero-position strong,
.hero-position small {
  display: block;
}

.hero-position span {
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

.hero-position strong {
  margin-top: 3px;
  font-size: 17px;
  font-variant-numeric: tabular-nums;
}

.hero-position small {
  margin-top: 3px;
  color: var(--text-muted);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.position-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px 7px;
}

.position-grid div {
  min-width: 0;
}

.position-grid span,
.position-grid strong {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.position-grid span {
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

.position-grid strong {
  margin-top: 2px;
  color: var(--text-primary);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.position-grid strong.up {
  color: var(--rise);
}

.position-grid strong.down {
  color: var(--fall);
}

.no-position {
  flex: 1;
  padding: 8px 0;
}

.empty-ring {
  border-radius: 50%;
  color: var(--accent-text);
  font-weight: 700;
}

.no-position .cl-empty__title,
.no-position .cl-empty__desc {
  font-size: var(--fs-xs);
}

.no-position .cl-empty__desc {
  max-width: 140px;
}

.data-footnote {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: auto;
  padding-top: 7px;
  border-top: 1px solid var(--divider-color);
  color: var(--text-muted);
  font-size: var(--fs-xs);
  line-height: 1.35;
}

.data-footnote .cl-dot {
  width: 5px;
  height: 5px;
}

@media (max-width: 600px) {
  .position-panel {
    border-left: 0;
    border-top: 1px solid var(--divider-color);
    overflow-y: visible;
  }
}
</style>
