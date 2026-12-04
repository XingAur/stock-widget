<template>
  <div ref="tablistRef" class="cl-tabs tab-bar" role="tablist" aria-label="图表周期" @keydown="handleKeydown">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      class="cl-tabs__item tab-btn"
      :class="{ active: activeTab === tab.key }"
      role="tab"
      :tabindex="activeTab === tab.key ? 0 : -1"
      :aria-selected="activeTab === tab.key"
      type="button"
      @click="$emit('switch', tab.key)"
    >
      {{ tab.label }}
    </button>
  </div>
  <div class="chart-meta">
    <slot />
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'

const props = defineProps<{
  tabs: { key: string; label: string }[]
  activeTab: string
}>()

const emit = defineEmits<{
  switch: [key: string]
}>()

const tablistRef = ref<HTMLElement | null>(null)

function focusTabByIndex(index: number) {
  const nextTab = props.tabs[index]
  if (!nextTab) return
  emit('switch', nextTab.key)
  void nextTick(() => {
    const buttons = tablistRef.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    buttons?.[index]?.focus()
  })
}

function handleKeydown(event: KeyboardEvent) {
  const currentIndex = props.tabs.findIndex((tab) => tab.key === props.activeTab)
  if (currentIndex < 0) return

  if (event.key === 'ArrowRight') {
    event.preventDefault()
    focusTabByIndex((currentIndex + 1) % props.tabs.length)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    focusTabByIndex((currentIndex - 1 + props.tabs.length) % props.tabs.length)
  } else if (event.key === 'Home') {
    event.preventDefault()
    focusTabByIndex(0)
  } else if (event.key === 'End') {
    event.preventDefault()
    focusTabByIndex(props.tabs.length - 1)
  }
}
</script>

<style scoped>
/* 标签页外观来自 coolove-ui 的 cl-tabs；详情页标签更宽松一些 */
.tab-bar {
  gap: 12px;
  flex-shrink: 0;
}

.tab-btn {
  font-size: var(--fs-lg);
}

.chart-meta {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 12px;
  min-height: 28px;
  padding: 10px 0 8px;
  color: var(--text-secondary);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
  flex-wrap: wrap;
}

.chart-meta :deep(.cl-legend) {
  flex-wrap: wrap;
  gap: 6px 12px;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
</style>
