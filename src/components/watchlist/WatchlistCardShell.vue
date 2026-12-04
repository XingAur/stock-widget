<template>
  <div
    class="cl-card stock-card"
    :class="[
      extraClass,
      {
        'is-selected': selected,
        'is-dragging': dragging,
        'is-drop-target': dragOver,
        'with-position': hasPosition
      }
    ]"
    role="listitem"
    tabindex="0"
    :title="openTitle"
    :aria-label="openTitle"
    data-drag-card="true"
    :data-asset-type="assetType"
    :data-index="index"
    @click.stop="$emit('open')"
    @keydown.enter.self.prevent="$emit('open')"
    @keydown.space.self.prevent="$emit('open')"
    @pointerenter="$emit('drag-enter')"
    @contextmenu.prevent.stop="$emit('contextmenu', $event)"
  >
    <button
      class="cl-card__handle drag-handle"
      type="button"
      title="拖动排序"
      :aria-label="`拖动排序 ${name}`"
      @click.stop
      @keydown.enter.stop
      @keydown.space.stop
      @pointerdown.stop.prevent="handlePointerDown"
    >
      <span></span>
      <span></span>
      <span></span>
    </button>

    <slot name="main" />
    <slot name="side" />

    <div v-if="hasPosition" class="cl-card__strip position-strip" :class="stripClass">
      <slot name="strip" />
    </div>

    <button
      class="cl-card__remove remove-btn"
      type="button"
      title="删除"
      :aria-label="`删除 ${name}`"
      @keydown.enter.stop
      @keydown.space.stop
      @click.stop="$emit('remove')"
    >
      <X aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { X } from 'lucide-vue-next'
import type { AssetType } from '../../api/stock'

const props = withDefaults(defineProps<{
  assetType: AssetType
  name: string
  index: number
  selected: boolean
  dragging: boolean
  dragOver: boolean
  hasPosition?: boolean
  stripClass?: string
  extraClass?: string
}>(), {
  hasPosition: false,
  stripClass: '',
  extraClass: ''
})

const emit = defineEmits<{
  open: []
  'drag-enter': []
  contextmenu: [event: MouseEvent]
  'start-drag': [event: PointerEvent]
  remove: []
}>()

const openTitle = computed(() => `打开 ${props.name} 详情`)

function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  emit('start-drag', event)
}
</script>

<style scoped>
/* 边缘操作只显示轻图标；背景仅在控件本身悬停时出现，不叠不透明色块 */
.cl-card__handle,
.cl-card__remove {
  width: 18px;
  height: 22px;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  box-shadow: none;
}

.cl-card__handle span {
  width: 8px;
}

.cl-card__handle:hover {
  background: var(--surface-3);
  color: var(--text-primary);
}

.cl-card__remove:hover {
  background: var(--c-red-soft);
  color: var(--c-red);
}

.cl-card__remove svg {
  width: 11px;
  height: 11px;
}

.cl-card__remove:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
</style>
