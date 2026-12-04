<template>
  <div class="home-view" @click="closeContextMenu">
    <div ref="listRef" class="cl-list cl-list--dense cl-scroll stock-list" role="list" @scroll="closeContextMenu">
      <div v-if="isInitialLoading" class="cl-empty empty-state">
        <span class="cl-spinner"></span>
        <p class="cl-empty__title">正在加载美股行情…</p>
      </div>

      <div v-else-if="usStore.watchList.length === 0" class="cl-empty empty-state">
        <div class="cl-empty__icon"><TrendingUp aria-hidden="true" /></div>
        <p class="cl-empty__title">还没有美股自选</p>
        <span class="cl-empty__desc">在下方搜索 NVDA、AAPL、QQQ 或中文名添加</span>
      </div>

      <div v-else-if="usStore.quoteList.length === 0 && usStore.refreshError" class="cl-empty empty-state">
        <p class="cl-empty__title">美股行情加载失败</p>
        <span class="cl-empty__desc">{{ usStore.refreshError }}</span>
        <button class="cl-btn cl-btn--ghost cl-btn--sm retry-btn" type="button" @click="handleRefresh">重新加载</button>
      </div>

      <template v-else>
        <WatchlistUsCard
          v-for="(quote, index) in usStore.quoteList"
          :key="quote.code"
          :quote="quote"
          :index="index"
          :selected="selectedCode === quote.code"
          :dragging="isDragging('us', quote.code)"
          :drag-over="isDragOver('us', index)"
          :show-sparkline="settingsStore.settings.showSparklines"
          :prices="usStore.getSparkline(quote.code) ?? EMPTY_PRICES"
          @open="handleOpenDetail(quote.code)"
          @drag-enter="handleDragEnter('us', index)"
          @contextmenu="openContextMenu($event, quote.code, index)"
          @start-drag="startDrag($event, 'us', quote.code, index)"
          @remove="requestRemove(quote)"
        />
      </template>
    </div>

    <div class="cl-statusbar bottom-bar">
      <WatchlistSearchBar
        :query="search.query.value"
        placeholder="搜索美股 (NVDA / 苹果 / QQQ)"
        :notice="search.notice.value"
        :show-results="search.showResults.value"
        :searching="search.searching.value"
        :searched-once="search.searchedOnce.value"
        :results="search.results.value"
        @update:query="search.query.value = $event"
        @input="search.handleSearch"
        @focus="search.handleFocus"
        @blur="search.handleBlur"
        @enter="search.handleEnter"
        @select="search.handleSelect"
        @clear="search.handleClear"
        @dismiss="search.dismissResults"
      />

      <WatchlistStatusBar
        :show-import="false"
        :refresh-error="usStore.refreshError"
        :stale="Boolean(usStore.refreshError && usStore.quoteList.length > 0)"
        :loading="usStore.loading"
        :freshness-level="usStore.refreshError ? 'delayed' : 'live'"
        :freshness-title="usStore.refreshError || '美股公开行情（腾讯源，含盘前/盘后参考）'"
        :freshness-text="updateTimeText"
        @market="openMarketView"
        @refresh="handleRefresh"
      />
    </div>

    <ConfirmDialog
      :visible="removeConfirm.visible"
      title="确认删除美股标的"
      :message="removeConfirm.message"
      confirm-text="确认删除"
      danger
      @confirm="confirmRemove"
      @cancel="cancelRemove"
    />

    <WatchlistContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :actions="contextActions"
      @action="onContextMenuAction"
      @close="closeContextMenu"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { TrendingUp } from 'lucide-vue-next'
import ConfirmDialog from '../components/common/ConfirmDialog.vue'
import WatchlistUsCard from '../components/watchlist/WatchlistUsCard.vue'
import WatchlistSearchBar from '../components/watchlist/WatchlistSearchBar.vue'
import WatchlistContextMenu, { type ContextMenuAction } from '../components/watchlist/WatchlistContextMenu.vue'
import WatchlistStatusBar from '../components/watchlist/WatchlistStatusBar.vue'
import { useWatchlistSearch } from '../composables/watchlist/useWatchlistSearch'
import { useWatchlistDrag } from '../composables/watchlist/useWatchlistDrag'
import type { AssetType } from '../api/stock'
import { searchUsStocks, type UsStockQuote } from '../api/globalAssets'
import { useSettingsStore } from '../stores/settings'
import { useStockStore } from '../stores/stock'
import { useUsStockStore } from '../stores/usStock'
import { formatTime } from '../utils/format'

const EMPTY_PRICES: readonly number[] = Object.freeze([])

defineProps<{ selectedCode: string }>()
const emit = defineEmits<{
  selectDetail: [selection: { assetType: AssetType; code: string }]
}>()

const usStore = useUsStockStore()
const settingsStore = useSettingsStore()
const stockStore = useStockStore()

const listRef = ref<HTMLElement | null>(null)
const search = useWatchlistSearch({
  listRef,
  getAssetType: () => 'us',
  hasAsset: (_, code) => usStore.watchList.includes(code),
  addAsset: (_, code) => usStore.addUsStock(code),
  lookup: async (query) => (await searchUsStocks(query)).map((item) => ({
    code: item.code,
    name: item.name,
    tag: item.market.includes('ETF') ? 'ETF' : (item.market || '美股'),
    sub: item.code
  }))
})

const contextMenu = ref({
  visible: false,
  x: 0,
  y: 0,
  code: '',
  index: -1
})

const removeConfirm = ref({
  visible: false,
  code: '',
  message: ''
})

const isInitialLoading = computed(() => (
  usStore.loading && usStore.watchList.length > 0 && usStore.quoteList.length === 0
))

const updateTimeText = computed(() => (
  usStore.lastUpdate ? formatTime(usStore.lastUpdate) : '--:--:--'
))

const {
  startDrag,
  handleDragEnter,
  isDragging,
  isDragOver,
  isCardClickSuppressed
} = useWatchlistDrag({
  listRef,
  onMove: (_assetType, fromIndex, toIndex) => usStore.moveUsStock(fromIndex, toIndex),
  onStart: closeContextMenu
})

function handleOpenDetail(code: string) {
  if (isCardClickSuppressed()) return
  closeContextMenu()
  emit('selectDetail', { assetType: 'us', code })
}

function openContextMenu(event: MouseEvent, code: string, index: number) {
  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    code,
    index
  }
}

function closeContextMenu() {
  if (contextMenu.value.visible) {
    contextMenu.value.visible = false
  }
}

const contextActions = computed<ContextMenuAction[]>(() => {
  const total = usStore.watchList.length
  const idx = contextMenu.value.index
  return [
    { key: 'move-up', label: '上移一位', disabled: idx <= 0 },
    { key: 'move-down', label: '下移一位', disabled: idx < 0 || idx >= total - 1 },
    { key: 'move-top', label: '置顶', disabled: idx <= 0 },
    { key: 'move-bottom', label: '置底', disabled: idx < 0 || idx >= total - 1 }
  ]
})

function onContextMenuAction(key: string) {
  const { code, index } = contextMenu.value
  closeContextMenu()
  if (index < 0) return
  if (key === 'move-up') usStore.moveUsStock(index, index - 1)
  else if (key === 'move-down') usStore.moveUsStock(index, index + 1)
  else if (key === 'move-top') usStore.moveUsStockToTop(code)
  else if (key === 'move-bottom') usStore.moveUsStockToBottom(code)
}

function requestRemove(quote: UsStockQuote) {
  closeContextMenu()
  removeConfirm.value = {
    visible: true,
    code: quote.code,
    message: `确定从美股自选中移除「${quote.name} (${quote.code})」吗？`
  }
}

function confirmRemove() {
  if (removeConfirm.value.code) {
    usStore.removeUsStock(removeConfirm.value.code)
  }
  removeConfirm.value.visible = false
}

function cancelRemove() {
  removeConfirm.value.visible = false
}

function handleRefresh() {
  void usStore.refreshAll(true)
}

function openMarketView() {
  closeContextMenu()
  stockStore.setActiveAssetType('market')
}

onMounted(() => {
  void usStore.init()
})

</script>

<style scoped>
.home-view {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  position: relative;
}

.stock-list {
  flex: 1;
  min-height: 0;
  padding: 2px 10px 6px;
}

.empty-state {
  min-height: 220px;
  gap: 6px;
  text-align: center;
}

.retry-btn {
  margin-top: 6px;
}

.bottom-bar {
  flex-shrink: 0;
}
</style>
