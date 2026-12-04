<template>
  <div class="home-view" @click="closeContextMenu">
    <div ref="listRef" class="cl-list cl-list--dense cl-scroll stock-list" role="list" @scroll="closeContextMenu">
      <div v-if="isInitialLoading" class="cl-empty empty-state">
        <span class="cl-spinner"></span>
        <p class="cl-empty__title">正在加载行情…</p>
      </div>

      <div v-else-if="activeListLength === 0" class="cl-empty empty-state">
        <div class="cl-empty__icon"><Star aria-hidden="true" /></div>
        <p class="cl-empty__title">{{ emptyTitle }}</p>
        <span class="cl-empty__desc">{{ emptyHint }}</span>
      </div>

      <WatchlistAccountSummary v-if="showAccountSummary" :cards="accountSummaryCards" />

      <template v-if="stockStore.activeAssetType === 'stock'">
        <WatchlistStockCard
          v-for="(stock, index) in stockStore.stockList"
          :key="stock.code"
          :stock="stock"
          :index="index"
          :selected="isStockCardSelected(stock.code)"
          :dragging="isDragging('stock', stock.code)"
          :drag-over="isDragOver('stock', index)"
          :show-sparkline="settingsStore.settings.showSparklines"
          :prices="stockStore.getSparkline(stock.code) ?? EMPTY_PRICES"
          :metrics="stockMetricsMap.get(stock.code) ?? null"
          :freshness="stockStore.getStockFreshness(stock.code)"
          @open="handleOpenDetail(stock.code)"
          @drag-enter="handleDragEnter('stock', index)"
          @contextmenu="openContextMenu($event, 'stock', stock.code, index)"
          @start-drag="startDrag($event, 'stock', stock.code, index)"
          @remove="requestRemoveAsset('stock', stock.code, stock.name)"
        />
      </template>

      <template v-if="stockStore.activeAssetType === 'fund'">
        <WatchlistFundCard
          v-for="(fund, index) in stockStore.fundList"
          :key="fund.code"
          :fund="fund"
          :index="index"
          :selected="isFundCardSelected(fund.code)"
          :dragging="isDragging('fund', fund.code)"
          :drag-over="isDragOver('fund', index)"
          :has-position="Boolean(fundViewModels.get(fund.code)?.metrics)"
          :show-sparkline="settingsStore.settings.showSparklines"
          :quote="fundViewModels.get(fund.code)!.quote"
          :meta="fundViewModels.get(fund.code)!.meta"
          :metrics="fundViewModels.get(fund.code)!.metrics"
          @open="handleSelectFund(fund.code)"
          @drag-enter="handleDragEnter('fund', index)"
          @contextmenu="openContextMenu($event, 'fund', fund.code, index)"
          @start-drag="startDrag($event, 'fund', fund.code, index)"
          @remove="requestRemoveAsset('fund', fund.code, fund.name)"
        />
      </template>
    </div>

    <div class="cl-statusbar bottom-bar">
      <WatchlistSearchBar
        :query="search.query.value"
        :placeholder="searchPlaceholder"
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
        :refresh-error="stockStore.activeRefreshError"
        :stale="stockStore.activeDataStale"
        :loading="stockStore.loading"
        :freshness-level="activeFreshnessLevel"
        :freshness-title="activeFreshnessTitle"
        :freshness-text="freshnessText"
        @import="closeContextMenu"
        @file="ocrImport.handleImportFile"
        @market="openMarketView"
        @refresh="handleRefresh"
      />
    </div>

    <WatchlistPositionDialog
      :visible="positionDialog.visible"
      :dialog="positionDialog"
      :return-focus-to="positionDialogTrigger"
      @close="closePositionDialog"
      @save="savePositionDialog"
      @clear="clearPositionDialog"
    />

    <ImportDialog
      :visible="ocrImport.importDialog.value.visible"
      :lines="ocrImport.importDialog.value.lines"
      @close="ocrImport.closeImportDialog"
      @imported="ocrImport.handleImported"
    />

    <ConfirmDialog
      :visible="removeConfirm.visible"
      title="确认删除标的"
      :message="removeConfirm.message"
      confirm-text="确认删除"
      danger
      @confirm="confirmRemoveAsset"
      @cancel="cancelRemoveAsset"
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
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Star } from 'lucide-vue-next'
import ConfirmDialog from '../components/common/ConfirmDialog.vue'
import ImportDialog from '../components/ImportDialog.vue'
import WatchlistStockCard from '../components/watchlist/WatchlistStockCard.vue'
import WatchlistFundCard from '../components/watchlist/WatchlistFundCard.vue'
import WatchlistSearchBar from '../components/watchlist/WatchlistSearchBar.vue'
import WatchlistContextMenu from '../components/watchlist/WatchlistContextMenu.vue'
import WatchlistAccountSummary from '../components/watchlist/WatchlistAccountSummary.vue'
import WatchlistPositionDialog, {
  type WatchlistPositionDialogModel,
  type WatchlistPositionDraft
} from '../components/watchlist/WatchlistPositionDialog.vue'
import WatchlistStatusBar from '../components/watchlist/WatchlistStatusBar.vue'
import { useWatchlistDrag } from '../composables/watchlist/useWatchlistDrag'
import { useWatchlistSearch } from '../composables/watchlist/useWatchlistSearch'
import { useWatchlistOcrImport } from '../composables/watchlist/useWatchlistOcrImport'
import type { AssetType, FundQuote } from '../api/stock'
import { useSettingsStore } from '../stores/settings'
import { useStockStore } from '../stores/stock'
import { resolveFundDisplayQuote, localDateKey, type FundDisplayQuote } from '../utils/fundQuote'
import { deriveFundPosition } from '../utils/fundLedger'
import { formatCompactMoney, formatTime } from '../utils/format'
import {
  calculateFundAccountSummary,
  calculateFundPositionMetrics,
  calculateStockAccountSummary,
  calculateStockPositionMetrics,
  getProfitTone,
  type FundAccountSummary,
  type FundPositionForSummary,
  type PositionMetrics,
  type StockAccountSummary
} from '../utils/positions'
import { profitToneToTrend } from '../utils/tone'

type ContextActionKey = 'edit-position' | 'move-up' | 'move-down' | 'move-top' | 'move-bottom'

interface ContextMenuState {
  visible: boolean
  x: number
  y: number
  code: string
  index: number
  assetType: AssetType
}

interface FundCardViewModel {
  quote: FundDisplayQuote
  meta: string
  metrics: PositionMetrics | null
  summaryPosition: FundPositionForSummary | null
}

const EMPTY_PRICES: readonly number[] = Object.freeze([])

const props = defineProps<{ selectedCode: string }>()
const emit = defineEmits<{
  selectDetail: [selection: { assetType: AssetType; code: string }]
}>()

const stockStore = useStockStore()
const settingsStore = useSettingsStore()

const listRef = ref<HTMLElement | null>(null)
const positionDialogTrigger = ref<HTMLElement | null>(null)
let contextMenuTrigger: HTMLElement | null = null

const contextMenu = ref<ContextMenuState>({
  visible: false,
  x: 0,
  y: 0,
  code: '',
  index: -1,
  assetType: 'stock'
})

const positionDialog = ref<WatchlistPositionDialogModel & { visible: boolean }>({
  visible: false,
  assetType: 'stock',
  code: '',
  assetName: '',
  hasExisting: false,
  stockCostPrice: '',
  stockShares: '',
  fundHoldingAmount: '',
  fundProfit: '',
  error: ''
})

const removeConfirm = ref<{
  visible: boolean
  assetType: AssetType
  code: string
  message: string
}>({
  visible: false,
  assetType: 'stock',
  code: '',
  message: ''
})

const {
  startDrag,
  handleDragEnter,
  cancelDrag,
  isDragging,
  isDragOver,
  isCardClickSuppressed
} = useWatchlistDrag({
  listRef,
  onStart: () => closeContextMenu(),
  onMove: (assetType, fromIndex, toIndex) => {
    if (assetType === 'stock') {
      stockStore.moveStock(fromIndex, toIndex)
    } else {
      stockStore.moveFund(fromIndex, toIndex)
    }
  }
})

const search = useWatchlistSearch({
  getAssetType: () => stockStore.activeAssetType,
  hasAsset: (assetType, code) => (
    assetType === 'stock' ? stockStore.watchList.includes(code) : stockStore.fundWatchList.includes(code)
  ),
  addAsset: (assetType, code) => (
    assetType === 'stock' ? stockStore.addStock(code) : stockStore.addFund(code)
  ),
  listRef
})

const ocrImport = useWatchlistOcrImport({
  showNotice: search.showNotice,
  clearNotice: search.clearNotice
})

const activeWatchListLength = computed(() => (
  stockStore.activeAssetType === 'stock'
    ? stockStore.watchList.length
    : stockStore.fundWatchList.length
))

const activeListLength = computed(() => (
  stockStore.activeAssetType === 'stock'
    ? stockStore.stockList.length
    : stockStore.fundList.length
))

const isInitialLoading = computed(() => (
  stockStore.loading && activeListLength.value === 0 && activeWatchListLength.value > 0
))

const emptyTitle = computed(() => stockStore.activeAssetType === 'stock' ? '暂无股票' : '暂无基金')
const emptyHint = computed(() => stockStore.activeAssetType === 'stock' ? '从下方搜索框添加股票' : '从下方搜索框添加基金')
const searchPlaceholder = computed(() => stockStore.activeAssetType === 'stock' ? '搜索股票名称或代码' : '搜索基金名称或代码')

// 预计算股票持仓指标 Map，避免每次重渲染在子组件里重复计算
const stockMetricsMap = computed(() => {
  const map = new Map<string, PositionMetrics | null>()
  for (const stock of stockStore.stockList) {
    map.set(stock.code, calculateStockPositionMetrics(stockStore.stockPositions[stock.code], stock.price))
  }
  return map
})

function getFundQuoteMeta(fund: FundQuote): string {
  return fund.sector || '板块待更新'
}

// 单次遍历统一计算每只基金的显示净值、持仓指标和汇总口径，避免每轮渲染 3× 重复计算
const fundViewModels = computed(() => {
  const map = new Map<string, FundCardViewModel>()
  const todayKey = localDateKey(new Date())

  for (const fund of stockStore.fundList) {
    const display = resolveFundDisplayQuote(fund)
    const ledger = stockStore.fundLedgers[fund.code]
    let metrics: PositionMetrics | null = null
    let summaryPosition: FundPositionForSummary | null = null

    if (ledger && typeof display.nav === 'number' && Number.isFinite(display.nav) && display.nav > 0) {
      try {
        const view = deriveFundPosition(ledger, display.nav)
        metrics = calculateFundPositionMetrics({
          holdingAmount: view.currentValue,
          profit: view.totalProfit
        })
        const sharesBoughtToday = ledger.transactions
          .filter((transaction) => transaction.type === 'buy' && transaction.tradeDate === todayKey)
          .reduce((total, transaction) => total + transaction.shares, 0)
        summaryPosition = {
          shares: view.shares - sharesBoughtToday,
          currentValue: view.currentValue,
          profit: view.totalProfit
        }
      } catch {
        // 账本派生失败时回退到旧版持仓口径
      }
    }

    if (!metrics) {
      const legacy = stockStore.fundPositions[fund.code]
      if (legacy) {
        metrics = calculateFundPositionMetrics(legacy)
        summaryPosition = {
          shares: null,
          currentValue: legacy.holdingAmount,
          profit: legacy.profit
        }
      }
    }

    map.set(fund.code, {
      quote: display,
      meta: getFundQuoteMeta(fund),
      metrics,
      summaryPosition
    })
  }

  return map
})

const stockAccountSummary = computed<StockAccountSummary | null>(() =>
  calculateStockAccountSummary(stockStore.stockPositions, stockStore.stockList)
)

const fundAccountSummary = computed<FundAccountSummary | null>(() => {
  const quotes = stockStore.fundList.map((fund) => {
    const display = fundViewModels.value.get(fund.code)!.quote
    return {
      code: fund.code,
      estimateNav: display.source === 'estimate' ? display.nav : null,
      officialNav: typeof fund.nav === 'number' && Number.isFinite(fund.nav) && fund.nav > 0 ? fund.nav : null
    }
  })
  const positions: Record<string, FundPositionForSummary> = {}
  for (const [code, model] of fundViewModels.value) {
    if (model.summaryPosition) {
      positions[code] = model.summaryPosition
    }
  }
  return calculateFundAccountSummary(positions, quotes)
})

const activeAccountSummary = computed<StockAccountSummary | FundAccountSummary | null>(() => (
  stockStore.activeAssetType === 'stock' ? stockAccountSummary.value : fundAccountSummary.value
))

const showAccountSummary = computed(() => Boolean(activeAccountSummary.value))

const accountSummaryCards = computed(() => {
  const summary = activeAccountSummary.value
  return [
    {
      label: '账户资金',
      value: formatCompactAccountMoney(summary?.accountAssets),
      title: formatAccountSummaryMoney(summary?.accountAssets),
      toneClass: ''
    },
    {
      label: '当日预计收益',
      value: formatCompactAccountMoney(summary?.estimatedDailyProfit, true),
      title: formatAccountSummaryMoney(summary?.estimatedDailyProfit, true),
      toneClass: profitToneToTrend(getProfitTone(summary?.estimatedDailyProfit ?? 0))
    },
    {
      label: '账户总收益',
      value: formatCompactAccountMoney(summary?.totalProfit, true),
      title: formatAccountSummaryMoney(summary?.totalProfit, true),
      toneClass: profitToneToTrend(getProfitTone(summary?.totalProfit ?? 0))
    }
  ]
})

const activeFreshnessLevel = computed(() => (
  stockStore.activeAssetType === 'stock' ? stockStore.quoteFreshness.level : 'live'
))

const activeFreshnessTitle = computed(() => (
  stockStore.activeAssetType === 'stock' ? (stockStore.quoteFreshness.label || undefined) : undefined
))

const freshnessText = computed(() => {
  if (stockStore.activeAssetType === 'stock' && stockStore.quoteFreshness.label) {
    return stockStore.quoteFreshness.label
  }
  return stockStore.lastUpdate ? formatTime(stockStore.lastUpdate) : '--:--:--'
})

const contextListLength = computed(() => (
  contextMenu.value.assetType === 'stock'
    ? stockStore.stockList.length
    : stockStore.fundList.length
))

const contextActions = computed(() => [
  {
    key: 'edit-position' as const,
    label: contextMenu.value.assetType === 'stock' ? '录入持仓' : '录入持有',
    disabled: contextMenu.value.index === -1
  },
  { key: 'move-up' as const, label: '上移', disabled: contextMenu.value.index <= 0 },
  { key: 'move-down' as const, label: '下移', disabled: contextMenu.value.index === -1 || contextMenu.value.index >= contextListLength.value - 1 },
  { key: 'move-top' as const, label: '置顶', disabled: contextMenu.value.index <= 0 },
  { key: 'move-bottom' as const, label: '置底', disabled: contextMenu.value.index === -1 || contextMenu.value.index >= contextListLength.value - 1 }
])

function isStockCardSelected(code: string): boolean {
  return code === props.selectedCode
}

function isFundCardSelected(code: string): boolean {
  return code === props.selectedCode
}

function closeContextMenu() {
  contextMenu.value.visible = false
}

function handleOpenDetail(code: string) {
  if (isCardClickSuppressed()) return
  closeContextMenu()
  emit('selectDetail', { assetType: 'stock', code })
}

function handleSelectFund(code: string) {
  if (isCardClickSuppressed()) return
  closeContextMenu()
  emit('selectDetail', { assetType: 'fund', code })
}

function openContextMenu(event: MouseEvent, assetType: AssetType, code: string, index: number) {
  contextMenuTrigger = (event.currentTarget instanceof HTMLElement ? event.currentTarget : null)
    ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    code,
    index,
    assetType
  }
}

function onContextMenuAction(key: string) {
  handleContextAction(key as ContextActionKey)
}

function handleContextAction(action: ContextActionKey) {
  const { assetType, code, index } = contextMenu.value
  if (!code || index < 0) return

  if (action === 'edit-position') {
    const trigger = contextMenuTrigger
    closeContextMenu()
    openPositionDialog(assetType, code, trigger)
    return
  }

  if (assetType === 'stock') {
    if (action === 'move-up') stockStore.moveStock(index, index - 1)
    else if (action === 'move-down') stockStore.moveStock(index, index + 1)
    else if (action === 'move-top') stockStore.moveStockToTop(code)
    else if (action === 'move-bottom') stockStore.moveStockToBottom(code)
  } else {
    if (action === 'move-up') stockStore.moveFund(index, index - 1)
    else if (action === 'move-down') stockStore.moveFund(index, index + 1)
    else if (action === 'move-top') stockStore.moveFundToTop(code)
    else if (action === 'move-bottom') stockStore.moveFundToBottom(code)
  }

  closeContextMenu()
}

function formatAccountSummaryMoney(value: number | null | undefined, signed = false): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '--'
  const amount = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  if (!signed) return `¥${amount}`
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}¥${amount}`
}

function formatCompactAccountMoney(value: number | null | undefined, signed = false): string {
  if (value === undefined || value === null) return '--'
  return formatCompactMoney(value, signed)
}

function parsePositionNumber(value: string): number | null {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function openPositionDialog(assetType: AssetType, code: string, trigger?: HTMLElement | null) {
  const stockPosition = stockStore.stockPositions[code]
  const stock = stockStore.getStock(code)
  const fund = stockStore.getFund(code)
  const fundModel = fundViewModels.value.get(code)
  const fundPosition = fundModel?.summaryPosition
    ? { holdingAmount: fundModel.summaryPosition.currentValue, profit: fundModel.summaryPosition.profit }
    : stockStore.fundPositions[code]

  positionDialog.value = {
    visible: true,
    assetType,
    code,
    assetName: assetType === 'stock' ? (stock?.name ?? '') : (fund?.name ?? ''),
    hasExisting: assetType === 'stock' ? Boolean(stockPosition) : Boolean(fundPosition || stockStore.fundLedgers[code]),
    stockCostPrice: stockPosition ? String(stockPosition.costPrice) : '',
    stockShares: stockPosition ? String(stockPosition.shares) : '',
    fundHoldingAmount: fundPosition ? String(fundPosition.holdingAmount) : '',
    fundProfit: fundPosition ? String(fundPosition.profit) : '',
    error: ''
  }
  positionDialogTrigger.value = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
}

function closePositionDialog() {
  positionDialog.value.visible = false
  positionDialogTrigger.value = null
}

function savePositionDialog(draft: WatchlistPositionDraft) {
  const dialog = positionDialog.value

  if (dialog.assetType === 'stock') {
    const costPrice = parsePositionNumber(draft.stockCostPrice)
    const shares = parsePositionNumber(draft.stockShares)
    if (!costPrice || !shares || costPrice <= 0 || shares <= 0) {
      positionDialog.value = { ...dialog, ...draft, error: '请输入有效的成本价和股数' }
      return
    }
    stockStore.setStockPosition(dialog.code, { costPrice, shares })
  } else {
    const holdingAmount = parsePositionNumber(draft.fundHoldingAmount)
    const profit = parsePositionNumber(draft.fundProfit)
    if (!holdingAmount || profit === null || holdingAmount <= 0 || holdingAmount - profit <= 0) {
      positionDialog.value = { ...dialog, ...draft, error: '请输入有效的持有金额和收益' }
      return
    }
    stockStore.setFundPosition(dialog.code, { holdingAmount, profit })
  }

  closePositionDialog()
}

function clearPositionDialog() {
  if (positionDialog.value.assetType === 'stock') {
    stockStore.clearStockPosition(positionDialog.value.code)
  } else {
    stockStore.clearFundPosition(positionDialog.value.code)
  }
  closePositionDialog()
}

function hasSavedPosition(assetType: AssetType, code: string): boolean {
  if (assetType === 'stock') return Boolean(stockStore.stockPositions[code])
  return Boolean(stockStore.fundPositions[code] || stockStore.fundLedgers[code])
}

function requestRemoveAsset(assetType: AssetType, code: string, name: string) {
  closeContextMenu()
  if (hasSavedPosition(assetType, code)) {
    removeConfirm.value = {
      visible: true,
      assetType,
      code,
      message: `删除「${name || code}」将同时清除已记录的持仓与交易记录，确认继续吗？`
    }
    return
  }
  void executeRemoveAsset(assetType, code)
}

async function confirmRemoveAsset() {
  const { assetType, code } = removeConfirm.value
  removeConfirm.value.visible = false
  await executeRemoveAsset(assetType, code)
}

function cancelRemoveAsset() {
  removeConfirm.value.visible = false
}

async function executeRemoveAsset(assetType: AssetType, code: string) {
  if (assetType === 'stock') {
    await stockStore.removeStock(code)
  } else {
    await stockStore.removeFund(code)
  }
}

async function handleRefresh() {
  closeContextMenu()
  await stockStore.refreshAll()
}

function openMarketView() {
  closeContextMenu()
  stockStore.setActiveAssetType('market')
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeContextMenu()
    cancelDrag()
  }
}

function handleWindowContextMenu() {
  closeContextMenu()
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown)
  window.addEventListener('resize', closeContextMenu)
  window.addEventListener('blur', closeContextMenu)
  window.addEventListener('click', closeContextMenu)
  window.addEventListener('contextmenu', handleWindowContextMenu)
})

onUnmounted(() => {
  cancelDrag()
  window.removeEventListener('keydown', handleGlobalKeydown)
  window.removeEventListener('resize', closeContextMenu)
  window.removeEventListener('blur', closeContextMenu)
  window.removeEventListener('click', closeContextMenu)
  window.removeEventListener('contextmenu', handleWindowContextMenu)
})
</script>

<style scoped>
/* 卡片、搜索、底栏、菜单、弹窗的外观都来自 coolove-ui，这里只保留列表区域的布局 */
.home-view {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 6px 0 0;
}

/* 小部件里的走势线比 coolove-ui 默认更细（1.2px → 1.1px） */
.stock-list {
  --spark-stroke: 1.1px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-top: 6px;
  padding-bottom: 2px;
}

.empty-state {
  flex: 1;
}

.stock-list :deep(.cl-card__info) {
  flex-shrink: 1;
}

@media (max-width: 230px) {
  .bottom-bar {
    flex-wrap: wrap;
    gap: 4px;
  }

  .bottom-bar :deep(.search-shell) {
    flex: 1 0 100%;
  }

  .bottom-bar :deep(.search-results) {
    min-width: 0;
    width: 100%;
  }

  .bottom-bar :deep(.bottom-actions) {
    width: 100%;
    gap: 6px;
  }

  .bottom-bar :deep(.update-time) {
    margin-left: auto;
  }
}
</style>
