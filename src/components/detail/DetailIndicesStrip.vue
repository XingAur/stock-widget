<template>
  <div v-if="indices.length > 0" class="detail-topbar">
    <div class="indices-strip">
      <div v-for="index in indices" :key="index.code" class="index-card">
        <span class="index-name">{{ index.name }}</span>
        <strong class="index-price">{{ index.price.toFixed(2) }}</strong>
        <span class="index-change" :class="changeClass(index.changePercent)">
          {{ formatSigned(index.change) }}({{ formatSignedPercent(index.changePercent) }})
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { IndexData } from '../../api/stock'
import { formatSigned, formatSignedPercent, getSignedChangeTone } from '../../utils/format'

defineProps<{
  indices: IndexData[]
}>()

function changeClass(value: number): string {
  const tone = getSignedChangeTone(value)
  return tone === 'up' ? 'up cl-rise' : tone === 'down' ? 'down cl-fall' : ''
}
</script>

<style scoped>
.detail-topbar {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--divider-color);
}

.indices-strip {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}

.index-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.index-name {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.index-price {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.index-change {
  font-size: var(--fs-xs);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 560px) {
  .indices-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 360px) {
  .indices-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
