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
      <button
        class="cl-titlebar__title app-title"
        type="button"
        title="左键切换已开启的行情模块，右键快速跳转"
        aria-label="切换行情模块"
        :aria-expanded="menuOpen"
        aria-haspopup="menu"
        @click.stop="handleTitleClick"
        @contextmenu.prevent.stop="openModuleMenu"
      >
        <span v-if="title.startsWith('A+')" class="brand-prefix">A<span class="brand-plus">+</span></span>{{ displayTitle }}
      </button>
    </div>

    <div
      v-if="menuOpen"
      ref="menuRef"
      class="cl-menu title-module-menu"
      role="menu"
      aria-label="切换行情模块"
      @mousedown.stop
      @click.stop
    >
      <button
        v-for="item in modules"
        :key="item.type"
        class="cl-menu__item title-module-item"
        :class="{ 'is-active': activeAssetType === item.type }"
        type="button"
        role="menuitemradio"
        :aria-checked="activeAssetType === item.type"
        @click="selectModule(item.type)"
      >
        <span>{{ item.label }}</span>
        <span v-if="activeAssetType === item.type" class="title-module-dot" aria-hidden="true"></span>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { AssetType } from '../api/stock'
import type { AssetModuleOption } from '../utils/assets'

const props = defineProps<{
  title: string
  modules: readonly AssetModuleOption[]
  activeAssetType?: AssetType
}>()

const emit = defineEmits<{
  close: []
  minimize: []
  settings: []
  toggleAssetType: []
  selectAssetType: [type: AssetType]
}>()

const menuOpen = ref(false)
const menuRef = ref<HTMLElement | null>(null)

// 恢复量化功能加入前的整段标题；单独包裹加号仅用于着色。
const displayTitle = computed(() => props.title.replace(/^A\+/, '').trim() || props.title)

function closeModuleMenu() {
  menuOpen.value = false
}

function openModuleMenu() {
  menuOpen.value = true
}

function handleTitleClick() {
  closeModuleMenu()
  emit('toggleAssetType')
}

function selectModule(type: AssetType) {
  closeModuleMenu()
  emit('selectAssetType', type)
}

function handleWindowPointerDown(event: MouseEvent) {
  if (!menuOpen.value) return
  if (menuRef.value && event.target instanceof Node && menuRef.value.contains(event.target)) {
    return
  }
  closeModuleMenu()
}

function handleWindowKeydown(event: KeyboardEvent) {
  if (menuOpen.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeModuleMenu()
  }
}

onMounted(() => {
  window.addEventListener('mousedown', handleWindowPointerDown)
  window.addEventListener('keydown', handleWindowKeydown, true)
})

onUnmounted(() => {
  window.removeEventListener('mousedown', handleWindowPointerDown)
  window.removeEventListener('keydown', handleWindowKeydown, true)
})
</script>

<style scoped>
.title-bar {
  position: relative;
}

/* A+ 与标题合为同一个模块切换入口，保持紧凑标题字号。 */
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
  margin-left: 8px;
  padding: 2px 4px;
  min-width: 0;
  font-size: var(--fs-md);
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title-module-menu {
  position: absolute;
  top: calc(100% - 2px);
  left: 72px;
  min-width: 124px;
  z-index: 40;
}

.title-module-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.title-module-item.is-active {
  color: var(--accent-text);
  font-weight: 600;
}

.title-module-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--accent);
  flex-shrink: 0;
}
</style>
