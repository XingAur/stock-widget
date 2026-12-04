<template>
  <!-- 拖动统一由 App.vue 根节点的全局 mousedown 处理（事件冒泡到此），
       这里不再单独绑定，避免同一按下触发两次 start_drag 导致顶部拖动失效 -->
  <header class="cl-titlebar title-bar">
    <div class="cl-traffic window-controls">
      <button class="cl-traffic__btn cl-traffic__btn--close traffic-btn traffic-close" type="button" title="关闭窗口" aria-label="关闭窗口" @click.stop="$emit('close')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
      <button class="cl-traffic__btn cl-traffic__btn--min traffic-btn traffic-minimize" type="button" title="最小化窗口" aria-label="最小化窗口" @click.stop="$emit('minimize')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>
      <button class="cl-traffic__btn cl-traffic__btn--settings traffic-btn traffic-settings" type="button" title="打开设置" aria-label="打开设置" @click.stop="$emit('settings')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      <button class="cl-titlebar__title app-title" type="button" title="切换股票/基金" aria-label="切换股票与基金列表" @click.stop="$emit('toggleAssetType')">
        <span v-if="title.startsWith('A+')" class="brand-prefix">A<span class="brand-plus">+</span></span>{{ displayTitle }}
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  title: string
}>()

defineEmits<{
  close: []
  minimize: []
  settings: []
  toggleAssetType: []
}>()

// 恢复量化功能加入前的整段标题；单独包裹加号仅用于着色。
const displayTitle = computed(() => props.title.replace(/^A\+/, '').trim() || props.title)
</script>

<style scoped>
/* A+ 与标题合为同一个股票/基金切换入口，不使用可交互徽标样式。 */
.window-controls {
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.brand-plus {
  display: inline-block;
  margin-inline: 2px;
  color: var(--c-red);
}

.app-title {
  margin-left: 10px;
  padding: 2px 4px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
