<template>
  <div
    v-if="visible"
    ref="menuEl"
    class="cl-menu context-menu"
    role="menu"
    aria-label="标的操作菜单"
    data-no-window-drag
    :style="{ left: position.left + 'px', top: position.top + 'px' }"
    @click.stop
    @keydown="handleKeydown"
  >
    <button
      v-for="action in actions"
      :key="action.key"
      class="cl-menu__item context-menu-item"
      type="button"
      role="menuitem"
      :disabled="action.disabled"
      @click="$emit('action', action.key)"
    >
      {{ action.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

export interface ContextMenuAction {
  key: string
  label: string
  disabled?: boolean
}

const props = defineProps<{
  visible: boolean
  x: number
  y: number
  actions: ContextMenuAction[]
}>()

const emit = defineEmits<{
  action: [key: string]
  close: []
}>()

/** 菜单与窗口边缘的最小间距 */
const EDGE_GAP = 8
const menuEl = ref<HTMLElement | null>(null)
const position = ref({ left: props.x, top: props.y })

function getEnabledItems(): HTMLButtonElement[] {
  if (!menuEl.value) return []
  return Array.from(menuEl.value.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled])'))
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }

  const items = getEnabledItems()
  if (items.length === 0) return
  const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    items[(currentIndex + 1 + items.length) % items.length].focus()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    items[(currentIndex - 1 + items.length) % items.length].focus()
  } else if (event.key === 'Home') {
    event.preventDefault()
    items[0].focus()
  } else if (event.key === 'End') {
    event.preventDefault()
    items[items.length - 1].focus()
  }
}

watch(
  [() => props.visible, () => props.x, () => props.y, () => props.actions.length],
  async ([visible, x, y]) => {
    position.value = { left: x, top: y }
    if (!visible) return
    await nextTick()
    const rect = menuEl.value?.getBoundingClientRect()
    if (rect) {
      position.value = {
        left: Math.max(EDGE_GAP, Math.min(x, window.innerWidth - rect.width - EDGE_GAP)),
        top: Math.max(EDGE_GAP, Math.min(y, window.innerHeight - rect.height - EDGE_GAP))
      }
    }
    getEnabledItems()[0]?.focus()
  },
  { immediate: true }
)
</script>
