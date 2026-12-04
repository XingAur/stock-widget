<template>
  <div class="home-view" @click="closeContextMenu">
    <div ref="listRef" class="cl-list cl-list--dense cl-scroll stock-list" role="list" @scroll="closeContextMenu">
      <div v-if="isInitialLoading" class="cl-empty empty-state">
        <span class="cl-spinner"></span>
        <p class="cl-empty__title">正在加载币安行情…</p>
      </div>

      <div v-else-if="cryptoStore.watchList.length === 0" class="cl-empty empty-state">
        <div class="cl-empty__icon"><Coins aria-hidden="true" /></div>
        <p class="cl-empty__title">还没有币安自选</p>
        <span class="cl-empty__desc">在下方搜索 BTC、ETH、SOL，可添加已启用市场的交易对</span>
      </div>

      <div v-else-if="cryptoStore.quoteList.length === 0 && cryptoStore.refreshError" class="cl-empty empty-state">
        <p class="cl-empty__title">币安行情连接失败</p>
        <span class="cl-empty__desc">{{ cryptoStore.refreshError }}</span>
        <span class="cl-empty__desc">可在左上角「设置 → 海外行情代理」配置代理后重试</span>
        <button class="cl-btn cl-btn--ghost cl-btn--sm retry-btn" type="button" @click="handleRefresh">重试连接</button>
      </div>

      <template v-else>
        <template v-for="({ id, quote, updatedAt }, index) in rows" :key="id">
          <WatchlistCryptoCard
            v-if="quote"
            :stale-text="cryptoStore.quoteErrors.has(id) && updatedAt ? '延迟 · 上次更新 ' + formatTime(updatedAt) : ''"
            :quote="quote"
            :index="index"
            :selected="selectedCode === quote.id"
            :dragging="isDragging('crypto', quote.id)"
            :drag-over="isDragOver('crypto', index)"
            :show-sparkline="settingsStore.settings.showSparklines"
            :prices="cryptoStore.getSparkline(quote.id) ?? EMPTY_PRICES"
            @open="handleOpenDetail(quote.id)"
            @drag-enter="handleDragEnter('crypto', index)"
            @contextmenu="openContextMenu($event, quote.id, index)"
            @start-drag="startDrag($event, 'crypto', quote.id, index)"
            @remove="requestRemove(quote)"
          />
          <div v-else class="cl-card unavailable-quote" role="listitem">
            <span>{{ id.split(':')[1] }} · {{ id.startsWith('bn-um:') ? '永续' : '现货' }}</span>
            <span :title="cryptoStore.quoteErrors.get(id)">{{ cryptoStore.quoteErrors.has(id) ? '暂无报价' : '加载中…' }}</span>
          </div>
        </template>
      </template>
    </div>

    <div class="cl-statusbar bottom-bar">
      <WatchlistSearchBar
        :query="search.query.value"
        placeholder="搜索币种 (如 BTC / ETH)"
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
        :refresh-error="cryptoStore.refreshError"
        :stale="Boolean(cryptoStore.refreshError && cryptoStore.quoteList.length > 0)"
        :loading="cryptoStore.loading"
        :freshness-level="cryptoStore.refreshError ? 'delayed' : 'live'"
        :freshness-title="cryptoStore.refreshError || '币安公共行情实时刷新'"
        :freshness-text="updateTimeText"
        @market="openMarketView"
        @refresh="handleRefresh"
      />
    </div>

    <ConfirmDialog
      :visible="removeConfirm.visible"
      title="确认删除币安标的"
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
import { Coins } from 'lucide-vue-next'
import ConfirmDialog from '../components/common/ConfirmDialog.vue'
import WatchlistCryptoCard from '../components/watchlist/WatchlistCryptoCard.vue'
import WatchlistSearchBar from '../components/watchlist/WatchlistSearchBar.vue'
import WatchlistContextMenu, { type ContextMenuAction } from '../components/watchlist/WatchlistContextMenu.vue'
import WatchlistStatusBar from '../components/watchlist/WatchlistStatusBar.vue'
import { useWatchlistSearch } from '../composables/watchlist/useWatchlistSearch'
import { useWatchlistDrag } from '../composables/watchlist/useWatchlistDrag'
import type { AssetType } from '../api/stock'
import { searchCrypto, type CryptoQuote } from '../api/globalAssets'
import { useCryptoStore } from '../stores/crypto'
import { useSettingsStore } from '../stores/settings'
import { useStockStore } from '../stores/stock'
import { formatCryptoPairName } from '../utils/globalFormat'
import { formatTime } from '../utils/format'

const EMPTY_PRICES: readonly number[] = Object.freeze([])

defineProps<{ selectedCode: string }>()
const emit = defineEmits<{
  selectDetail: [selection: { assetType: AssetType; code: string }]
}>()

const cryptoStore = useCryptoStore()
const settingsStore = useSettingsStore()
const stockStore = useStockStore()

const listRef = ref<HTMLElement | null>(null)
const search = useWatchlistSearch({
  listRef,
  getAssetType: () => 'crypto',
  hasAsset: (_, code) => cryptoStore.watchList.includes(code),
  addAsset: (_, code) => cryptoStore.addCrypto(code),
  lookup: async (query) => (await searchCrypto(query, settingsStore.cryptoMarkets)).map((item) => ({
    code: item.id,
    name: formatCryptoPairName(item),
    tag: item.marketType === 'um' ? '永续' : '现货',
    sub: item.symbol
  }))
})

const contextMenu = ref({
  visible: false,
  x: 0,
  y: 0,
  id: '',
  index: -1
})

const removeConfirm = ref({
  visible: false,
  id: '',
  message: ''
})

const rows = computed(() => cryptoStore.watchList.map((id) => ({
  id, quote: cryptoStore.getQuote(id), updatedAt: cryptoStore.quoteUpdatedAt.get(id)
})))

const isInitialLoading = computed(() => (
  cryptoStore.loading && cryptoStore.watchList.length > 0 && cryptoStore.quoteList.length === 0
))

const updateTimeText = computed(() => (
  cryptoStore.lastUpdate ? formatTime(cryptoStore.lastUpdate) : '--:--:--'
))

const {
  startDrag,
  handleDragEnter,
  isDragging,
  isDragOver,
  isCardClickSuppressed
} = useWatchlistDrag({
  listRef,
  onMove: (_assetType, fromIndex, toIndex) => cryptoStore.moveCrypto(fromIndex, toIndex),
  onStart: closeContextMenu
})

function handleOpenDetail(id: string) {
  if (isCardClickSuppressed()) return
  closeContextMenu()
  emit('selectDetail', { assetType: 'crypto', code: id })
}

function openContextMenu(event: MouseEvent, id: string, index: number) {
  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    id,
    index
  }
}

function closeContextMenu() {
  if (contextMenu.value.visible) {
    contextMenu.value.visible = false
  }
}

const contextActions = computed<ContextMenuAction[]>(() => {
  const total = cryptoStore.watchList.length
  const idx = contextMenu.value.index
  return [
    { key: 'move-up', label: '上移一位', disabled: idx <= 0 },
    { key: 'move-down', label: '下移一位', disabled: idx < 0 || idx >= total - 1 },
    { key: 'move-top', label: '置顶', disabled: idx <= 0 },
    { key: 'move-bottom', label: '置底', disabled: idx < 0 || idx >= total - 1 }
  ]
})

function onContextMenuAction(key: string) {
  const { id, index } = contextMenu.value
  closeContextMenu()
  if (index < 0) return
  if (key === 'move-up') cryptoStore.moveCrypto(index, index - 1)
  else if (key === 'move-down') cryptoStore.moveCrypto(index, index + 1)
  else if (key === 'move-top') cryptoStore.moveCryptoToTop(id)
  else if (key === 'move-bottom') cryptoStore.moveCryptoToBottom(id)
}

function requestRemove(quote: CryptoQuote) {
  closeContextMenu()
  const label = quote.marketType === 'um'
    ? `${quote.baseAsset} 永续 (${quote.symbol})`
    : `${quote.baseAsset}/${quote.quoteAsset} 现货`
  removeConfirm.value = {
    visible: true,
    id: quote.id,
    message: `确定从币安自选中移除「${label}」吗？`
  }
}

function confirmRemove() {
  if (removeConfirm.value.id) {
    cryptoStore.removeCrypto(removeConfirm.value.id)
  }
  removeConfirm.value.visible = false
}

function cancelRemove() {
  removeConfirm.value.visible = false
}

function handleRefresh() {
  void cryptoStore.refreshAll(true)
}

function openMarketView() {
  closeContextMenu()
  stockStore.setActiveAssetType('market')
}

onMounted(() => {
  void cryptoStore.init()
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

.unavailable-quote {
  display: flex;
  justify-content: space-between;
  padding: 8px;
  color: var(--text-muted);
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
