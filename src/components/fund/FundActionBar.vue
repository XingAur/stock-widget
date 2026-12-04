<template>
  <footer class="cl-actionbar fund-actions" @click.stop>
    <button
      v-for="action in actions"
      :key="action.value"
      class="cl-actionbar__item"
      type="button"
      :aria-label="action.label"
      :aria-haspopup="action.value === 'more' ? 'menu' : undefined"
      :aria-expanded="action.value === 'more' ? showMore : undefined"
      @click="emit('action', action.value, $event)"
    >
      <component :is="action.icon" class="fund-action-icon" aria-hidden="true" />
      <small>{{ action.label }}</small>
    </button>
    <div v-if="showMore" class="cl-menu more-menu" role="menu" aria-label="更多操作">
      <button class="cl-menu__item" type="button" role="menuitem" @click="emit('refresh')">刷新数据</button>
      <button class="cl-menu__item cl-menu__item--danger danger" type="button" role="menuitem" @click="emit('clear-position')">删除持仓</button>
    </div>
  </footer>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import { Ellipsis, History, Minus, Pencil, Plus } from 'lucide-vue-next'

export type FundActionKey = 'buy' | 'sell' | 'records' | 'adjust' | 'more'

const actions: Array<{ value: FundActionKey; label: string; icon: Component }> = [
  { value: 'buy', label: '加仓', icon: Plus },
  { value: 'sell', label: '减仓', icon: Minus },
  { value: 'records', label: '交易记录', icon: History },
  { value: 'adjust', label: '修改持仓', icon: Pencil },
  { value: 'more', label: '更多', icon: Ellipsis }
]

defineProps<{
  showMore: boolean
}>()

const emit = defineEmits<{
  action: [action: FundActionKey, event: MouseEvent]
  refresh: []
  'clear-position': []
}>()
</script>

<style scoped>
.fund-actions {
  background: var(--surface-1);
}

.more-menu {
  min-width: 98px;
}
</style>
