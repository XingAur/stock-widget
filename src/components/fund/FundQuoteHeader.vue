<template>
  <header class="fund-header">
    <div class="identity-block">
      <button class="cl-btn cl-btn--icon cl-btn--sm close-btn" type="button" aria-label="返回基金列表" title="关闭详情 (Esc)" @click="emit('close')">
        <ArrowLeft aria-hidden="true" />
      </button>
      <div class="fund-identity">
        <div class="identity-line">
          <h2>{{ fundName }}</h2>
          <span class="cl-badge cl-badge--accent cl-mono code-chip">{{ code }}</span>
        </div>
        <div class="fund-tags">
          <span class="cl-tag">{{ fundType || '基金' }}</span>
          <span class="cl-tag">{{ riskLevel || '风险等级待更新' }}</span>
          <span v-if="updatedAt" class="cl-tag">更新 {{ updatedAt }}</span>
        </div>
      </div>
    </div>

    <div class="nav-block">
      <span class="nav-source" :class="{ estimate: isEstimate }">{{ isEstimate ? '持仓估算' : '已确认净值' }}</span>
      <div class="nav-line">
        <strong>{{ formatOptionalNumber(displayNav, 4) }}</strong>
        <span :class="getSignedChangeTone(dayChange)">{{ formatSignedOptionalPercent(dayChange) }}</span>
      </div>
      <small>{{ displayDate || '--' }}</small>
    </div>

    <div class="cl-stat-grid remote-metrics">
      <div class="cl-stat cl-stat--compact">
        <span class="cl-stat__label">近一年</span>
        <strong class="cl-stat__value" :class="getSignedChangeTone(oneYearReturn)">{{ formatSignedOptionalPercent(oneYearReturn) }}</strong>
      </div>
      <div class="cl-stat cl-stat--compact">
        <span class="cl-stat__label">同类排名</span>
        <strong class="cl-stat__value">{{ rankText }}</strong>
      </div>
      <div class="cl-stat cl-stat--compact">
        <span class="cl-stat__label">持仓占比</span>
        <strong class="cl-stat__value">{{ positionPercentText }}</strong>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ArrowLeft } from 'lucide-vue-next'
import { formatOptionalNumber, formatSignedOptionalPercent, getSignedChangeTone } from '../../utils/format'

const props = defineProps<{
  code: string
  fundName: string
  fundType?: string
  riskLevel?: string
  updatedAt: string
  isEstimate: boolean
  displayNav: number | null
  dayChange: number | null
  displayDate: string
  oneYearReturn: number | null
  rankText: string
  positionPercent?: number | null
}>()

const emit = defineEmits<{ close: [] }>()

const positionPercentText = computed(() => {
  const value = props.positionPercent
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  return `${value.toFixed(2)}%`
})
</script>

<style scoped>
/* 中间列宽度随内容（净值 + 涨幅），避免在 620px 详情宽度下与右侧指标重叠 */
.fund-header {
  flex: 0 0 auto;
  min-height: 92px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(200px, 0.9fr);
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-bottom: 1px solid var(--divider-color);
  background: linear-gradient(115deg, var(--accent-soft), transparent 58%);
}

.identity-block {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 11px;
}

.fund-identity {
  min-width: 0;
}

.identity-line {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 7px;
}

.identity-line h2 {
  overflow: hidden;
  color: var(--text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-xl);
  font-weight: 680;
  letter-spacing: 0;
}

.code-chip {
  flex: 0 0 auto;
}

.fund-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 7px;
}

.fund-tags .cl-tag {
  height: 20px;
  padding: 0 6px;
  border-radius: var(--radius-xs);
  font-size: var(--fs-xs);
  color: var(--text-muted);
}

.nav-block {
  min-width: 0;
  padding-left: 14px;
  border-left: 1px solid var(--divider-color);
}

.nav-source {
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

.nav-source.estimate {
  color: var(--c-amber);
}

.nav-line {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin: 2px 0;
  white-space: nowrap;
}

.nav-line strong {
  font-size: var(--fs-2xl);
  font-weight: 710;
  font-variant-numeric: tabular-nums;
}

.nav-line span {
  font-size: var(--fs-xs);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.nav-block small {
  color: var(--text-muted);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.remote-metrics {
  --cols: 3;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.up {
  color: var(--rise);
}

.down {
  color: var(--fall);
}

@media (max-width: 600px) {
  .fund-header {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }

  .nav-block {
    padding-left: 0;
    border-left: 0;
    border-top: 1px solid var(--divider-color);
    padding-top: 8px;
  }
}
</style>
