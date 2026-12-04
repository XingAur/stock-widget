<template>
  <div class="cl-stat-grid account-summary fund-account-summary">
    <div v-for="card in cards" :key="card.label" class="cl-stat cl-stat--compact account-summary-card fund-account-card">
      <span class="cl-stat__label">{{ card.label }}</span>
      <strong class="cl-stat__value" :class="toneOf(card.toneClass)" :title="card.title">{{ card.value }}</strong>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  cards: { label: string; value: string; title: string; toneClass?: string }[]
}>()

function toneOf(toneClass?: string): string {
  if (toneClass === 'rise' || toneClass === 'position-profit') return 'cl-rise'
  if (toneClass === 'fall' || toneClass === 'position-loss') return 'cl-fall'
  return toneClass === 'flat' || toneClass === 'position-flat' ? 'cl-secondary' : ''
}
</script>

<style scoped>
.account-summary {
  margin-bottom: 2px;
}
</style>
