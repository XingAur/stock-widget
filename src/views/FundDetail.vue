<template>
  <div class="fund-detail-view" @click="closeMoreMenu">
    <div v-if="loading && !quote && history.length === 0" class="cl-empty fund-detail-loading">
      <span class="cl-spinner" />
      <span>基金详情加载中 · {{ code }}</span>
      <button class="cl-close" type="button" aria-label="关闭基金详情" title="关闭" @click="emit('close')"><X aria-hidden="true" /></button>
    </div>

    <template v-else>
      <FundQuoteHeader
        :code="code"
        :fund-name="fundName"
        :fund-type="profile?.fundType"
        :risk-level="profile?.riskLevel"
        :updated-at="updatedAt"
        :is-estimate="isEstimate"
        :display-nav="displayNav"
        :day-change="dayChange"
        :display-date="displayDate"
        :one-year-return="oneYearReturn"
        :rank-text="rankText"
        :position-percent="position?.positionPercent"
        @close="emit('close')"
      />

      <div v-if="pageError" class="cl-alert cl-alert--warning cl-alert--banner page-notice" role="status">{{ pageError }}</div>

      <main class="fund-main">
        <section class="visual-panel">
          <nav ref="tablistRef" class="cl-tabs fund-tabs" role="tablist" aria-label="基金详情页签" @keydown="handleTabsKeydown">
            <button
              v-for="tab in tabs"
              :key="tab.value"
              class="cl-tabs__item"
              role="tab"
              type="button"
              :tabindex="activeTab === tab.value ? 0 : -1"
              :class="{ active: activeTab === tab.value }"
              :aria-selected="activeTab === tab.value"
              @click="activeTab = tab.value"
            >{{ tab.label }}</button>
          </nav>

          <div class="tab-content cl-scroll">
            <FundRelatedHoldings
              v-if="activeTab === 'related'"
              :allocation="allocation"
              :loading="loading"
              :error="sectionErrors.allocation"
            />
            <FundPerformanceChart
              v-else-if="activeTab === 'performance'"
              :model="performanceModel"
              :history="history"
              :range="performanceRange"
              :loading="loading && history.length === 0"
              :error="sectionErrors.performance"
              :cost-return="costReturn"
              @update:range="performanceRange = $event"
            />
            <FundIncomeChart
              v-else
              :snapshots="ledger?.snapshots || []"
              :range="incomeRange"
              :current-total-profit="position?.totalProfit || 0"
              :loading="loading && !ledger"
              :error="incomeSectionError"
              @update:range="incomeRange = $event"
            />
          </div>
        </section>

        <FundPositionSummary
          :position="position"
          :yesterday-profit="yesterdayProfit"
          :is-estimate="isEstimate"
          @open-records="handleAction('records', $event)"
        />
      </main>

      <FundActionBar
        :show-more="showMore"
        @action="handleAction"
        @refresh="void loadFundDetail(true)"
        @clear-position="requestClearPosition"
      />

      <FundTransactionList
        :visible="activeAction === 'records'"
        :ledger="ledger"
        :fund-name="fundName"
        :code="code"
        :return-focus-to="actionTrigger"
        @close="closeAction"
        @edit="editTransaction"
        @delete="requestDeleteTransaction"
      />

      <FundPositionDialog
        :visible="Boolean(activeAction && activeAction !== 'records')"
        :mode="dialogMode"
        :code="code"
        :fund-name="fundName"
        :history="transactionHistory"
        :current-nav="officialNav"
        :available-shares="dialogAvailableShares"
        :average-cost-nav="position?.costNav || null"
        :current-holding-amount="position?.currentValue || 0"
        :current-holding-profit="position?.holdingProfit || 0"
        :initial-transaction="editingTransaction"
        :minimum-trade-date="ledger?.baseline.date || ''"
        :submit-error="dialogSubmitError"
        :return-focus-to="actionTrigger"
        @close="closeAction"
        @submit="saveTransaction"
      />

      <ConfirmDialog
        :visible="confirmDialog.visible"
        :title="confirmDialog.title"
        :message="confirmDialog.message"
        :return-focus-to="confirmDialog.returnFocusTo"
        confirm-text="确认删除"
        danger
        @confirm="runConfirmAction"
        @cancel="closeConfirmDialog"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import {
  fetchFundAllocation,
  fetchFundHistory,
  fetchFundProfile,
  fetchFunds,
  fetchIndexHistory,
  type FundAllocation,
  type FundNavPoint,
  type FundProfile,
  type FundQuote,
  type KlinePoint
} from '../api/stock'
import { useStockStore } from '../stores/stock'
import { calculateFundRangeReturn, createPerformanceSeries, type FundChartRange } from '../utils/fundChart'
import { readFundDetailCache, shouldRefreshFundHistory, writeFundDetailCache } from '../utils/fundCache'
import { localDateKey, resolveFundDisplayQuote } from '../utils/fundQuote'
import { deriveFundPosition, type FundPositionView, type FundTransaction, type FundTransactionInput } from '../utils/fundLedger'
import ConfirmDialog from '../components/common/ConfirmDialog.vue'
import FundActionBar, { type FundActionKey } from '../components/fund/FundActionBar.vue'
import FundIncomeChart from '../components/fund/FundIncomeChart.vue'
import FundPerformanceChart from '../components/fund/FundPerformanceChart.vue'
import FundPositionDialog from '../components/fund/FundPositionDialog.vue'
import FundPositionSummary from '../components/fund/FundPositionSummary.vue'
import FundQuoteHeader from '../components/fund/FundQuoteHeader.vue'
import FundRelatedHoldings from '../components/fund/FundRelatedHoldings.vue'
import FundTransactionList from '../components/fund/FundTransactionList.vue'

const props = defineProps<{ code: string }>()
const emit = defineEmits<{ close: [] }>()
const stockStore = useStockStore()

type FundTab = 'related' | 'performance' | 'income'

const HISTORY_CACHE_TTL = 6 * 60 * 60 * 1000
const HISTORY_CACHE_SCOPE = 'history-v2'
const PROFILE_CACHE_TTL = 6 * 60 * 60 * 1000
const PROFILE_CACHE_SCOPE = 'profile-v2'
const ALLOCATION_CACHE_TTL = 24 * 60 * 60 * 1000
const ALLOCATION_CACHE_SCOPE = 'allocation-v2'
const BENCHMARK_CACHE_TTL = 6 * 60 * 60 * 1000

const tabs: Array<{ value: FundTab; label: string }> = [
  { value: 'related', label: '关联板块' },
  { value: 'performance', label: '业绩走势' },
  { value: 'income', label: '我的收益' }
]

const quote = ref<FundQuote | null>(null)
const history = ref<FundNavPoint[]>([])
const profile = ref<FundProfile | null>(null)
const allocation = ref<FundAllocation | null>(null)
const benchmark = ref<KlinePoint[]>([])
const loading = ref(false)
const pageError = ref('')
const dialogSubmitError = ref('')
const sectionErrors = ref({ allocation: '', performance: '', income: '' })
const updatedAt = ref('')
const activeTab = ref<FundTab>('performance')
const performanceRange = ref<FundChartRange>('3m')
const incomeRange = ref<FundChartRange>('3m')
const activeAction = ref<Exclude<FundActionKey, 'more'> | null>(null)
const editingTransaction = ref<FundTransaction | null>(null)
const showMore = ref(false)
const tablistRef = ref<HTMLElement | null>(null)
const actionTrigger = ref<HTMLElement | null>(null)

const confirmDialog = ref<{
  visible: boolean
  title: string
  message: string
  onConfirm: (() => void) | null
  returnFocusTo?: HTMLElement | null
}>({
  visible: false,
  title: '',
  message: '',
  onConfirm: null
})

let requestVersion = 0

const ledger = computed(() => stockStore.fundLedgers[props.code] ?? null)
const latestHistory = computed(() => history.value[history.value.length - 1] ?? null)
const officialNavDate = computed(() => {
  const historyDate = latestHistory.value?.date ?? ''
  if (quote.value?.nav && quote.value.navDate >= historyDate) return quote.value.navDate
  return historyDate || quote.value?.navDate || ''
})
const officialNav = computed(() => quote.value?.nav && quote.value.navDate === officialNavDate.value
  ? quote.value.nav
  : latestHistory.value?.nav ?? quote.value?.nav ?? null)
const transactionHistory = computed(() => {
  const points = history.value.map((point) => ({ ...point }))
  if (quote.value?.nav && quote.value.navDate && !points.some((point) => point.date === quote.value?.navDate)) {
    points.push({
      date: quote.value.navDate,
      nav: quote.value.nav,
      accumulatedNav: quote.value.nav,
      changePercent: null
    })
  }
  return points.sort((left, right) => left.date.localeCompare(right.date))
})
const displayQuote = computed(() => quote.value ? resolveFundDisplayQuote(quote.value) : null)
const isEstimate = computed(() => displayQuote.value?.source === 'estimate')
const displayNav = computed(() => isEstimate.value ? displayQuote.value?.nav ?? null : officialNav.value)
const displayDate = computed(() => isEstimate.value
  ? displayQuote.value?.time || ''
  : officialNavDate.value)
const dayChange = computed(() => isEstimate.value
  ? displayQuote.value?.changePercent ?? null
  : quote.value?.navDate === officialNavDate.value
    ? quote.value?.changePercent ?? latestHistory.value?.changePercent ?? null
    : latestHistory.value?.changePercent ?? quote.value?.changePercent ?? null)
const fundName = computed(() => quote.value?.name || stockStore.fundNames[props.code] || `基金 ${props.code}`)
const rankText = computed(() => profile.value?.rank
  ? `${profile.value.rank.current}/${profile.value.rank.total}`
  : '--')
const oneYearReturn = computed(() => profile.value?.oneYearReturn
  ?? calculateFundRangeReturn(history.value, '1y'))

const accountMarketValue = computed(() => Object.entries(stockStore.fundLedgers).reduce((total, [code, item]) => {
  const fundQuote = stockStore.getFund(code)
  const resolvedFundQuote = fundQuote ? resolveFundDisplayQuote(fundQuote) : null
  const lastSnapshot = item.snapshots[item.snapshots.length - 1]
  const nav = code === props.code
    ? displayNav.value
    : resolvedFundQuote?.nav
      || lastSnapshot?.officialNav
      || item.baseline.nav
  if (!nav || !Number.isFinite(nav) || nav <= 0) return total
  try {
    return total + deriveFundPosition(item, nav).currentValue
  } catch {
    return total
  }
}, 0))

const positionResult = computed<{ view: FundPositionView | null; error: string }>(() => {
  if (!ledger.value || !displayNav.value || displayNav.value <= 0) {
    return { view: null, error: '' }
  }
  try {
    return {
      view: deriveFundPosition(ledger.value, displayNav.value, accountMarketValue.value, today()),
      error: ''
    }
  } catch (error) {
    return { view: null, error: errorMessage(error) }
  }
})

const position = computed(() => positionResult.value.view)
const incomeSectionError = computed(() => sectionErrors.value.income || positionResult.value.error)

const performanceModel = computed(() => createPerformanceSeries(
  history.value,
  benchmark.value.map((point) => ({ date: point.time.slice(0, 10), value: point.close })),
  performanceRange.value
))
const costReturn = computed(() => {
  const costNav = position.value?.costNav
  if (!costNav || !displayNav.value) return null
  return Number(((displayNav.value / costNav - 1) * 100).toFixed(2))
})
const yesterdayProfit = computed(() => {
  const snapshots = ledger.value?.snapshots ?? []
  return snapshots[snapshots.length - 1]?.dailyProfit ?? null
})
const dialogMode = computed<'buy' | 'sell' | 'adjust'>(() => {
  if (editingTransaction.value?.type === 'buy') return 'buy'
  if (editingTransaction.value?.type === 'sell') return 'sell'
  return activeAction.value === 'sell' ? 'sell' : activeAction.value === 'adjust' ? 'adjust' : 'buy'
})
const dialogAvailableShares = computed(() => (position.value?.shares ?? 0)
  + (editingTransaction.value?.type === 'sell' ? editingTransaction.value.shares : 0))

function today(): string {
  return localDateKey(new Date())
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || '数据加载失败')
}

function closeMoreMenu() {
  showMore.value = false
}

function handleTabsKeydown(event: KeyboardEvent) {
  const currentIndex = tabs.findIndex((tab) => tab.value === activeTab.value)
  if (currentIndex < 0) return

  let nextIndex = -1
  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length
  else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = tabs.length - 1

  if (nextIndex < 0) return
  event.preventDefault()
  activeTab.value = tabs[nextIndex].value
  void nextTick(() => {
    const buttons = tablistRef.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    buttons?.[nextIndex]?.focus()
  })
}

async function loadFundDetail(force = false): Promise<void> {
  const version = ++requestVersion
  const now = Date.now()
  loading.value = true
  pageError.value = ''
  sectionErrors.value = { allocation: '', performance: '', income: '' }
  showMore.value = false
  quote.value = stockStore.getFund(props.code) ?? null

  const historyCache = readFundDetailCache<FundNavPoint[]>(HISTORY_CACHE_SCOPE, props.code, HISTORY_CACHE_TTL, now)
  const profileCache = readFundDetailCache<FundProfile>(PROFILE_CACHE_SCOPE, props.code, PROFILE_CACHE_TTL, now)
  const allocationCache = readFundDetailCache<FundAllocation>(ALLOCATION_CACHE_SCOPE, props.code, ALLOCATION_CACHE_TTL, now)
  const benchmarkCache = readFundDetailCache<KlinePoint[]>('benchmark', 'sh000300', BENCHMARK_CACHE_TTL, now)
  if (historyCache) history.value = historyCache.value
  if (profileCache) profile.value = profileCache.value
  if (allocationCache) allocation.value = allocationCache.value
  if (benchmarkCache) benchmark.value = benchmarkCache.value

  const fetchHistoryRemotely = shouldRefreshFundHistory(historyCache, quote.value?.navDate ?? '', force)
  const fetchProfileRemotely = force || !profileCache?.isFresh
  const fetchAllocationRemotely = force || !allocationCache?.isFresh
  const fetchBenchmarkRemotely = force || !benchmarkCache?.isFresh

  const results = await Promise.allSettled([
    fetchFunds([props.code]),
    fetchHistoryRemotely ? fetchFundHistory(props.code) : Promise.resolve(historyCache?.value ?? []),
    fetchProfileRemotely ? fetchFundProfile(props.code) : Promise.resolve(profileCache?.value as FundProfile),
    fetchAllocationRemotely ? fetchFundAllocation(props.code) : Promise.resolve(allocationCache?.value as FundAllocation),
    fetchBenchmarkRemotely ? fetchIndexHistory('sh000300') : Promise.resolve(benchmarkCache?.value ?? [])
  ])
  if (version !== requestVersion) return

  const [quoteResult, historyResult, profileResult, allocationResult, benchmarkResult] = results
  if (quoteResult.status === 'fulfilled' && quoteResult.value[0]) quote.value = quoteResult.value[0]
  if (historyResult.status === 'fulfilled') {
    history.value = historyResult.value
    if (fetchHistoryRemotely) writeFundDetailCache(HISTORY_CACHE_SCOPE, props.code, historyResult.value, now)
  } else {
    sectionErrors.value.performance = historyCache
      ? '历史净值刷新失败，正在展示最近缓存'
      : `业绩数据暂不可用：${errorMessage(historyResult.reason)}`
  }
  if (profileResult.status === 'fulfilled') {
    profile.value = profileResult.value
    if (fetchProfileRemotely) writeFundDetailCache(PROFILE_CACHE_SCOPE, props.code, profileResult.value, now)
  }
  if (allocationResult.status === 'fulfilled') {
    allocation.value = allocationResult.value
    if (fetchAllocationRemotely) writeFundDetailCache(ALLOCATION_CACHE_SCOPE, props.code, allocationResult.value, now)
  } else {
    sectionErrors.value.allocation = allocationCache
      ? '披露数据刷新失败，正在展示最近缓存'
      : `披露数据暂不可用：${errorMessage(allocationResult.reason)}`
  }
  if (benchmarkResult.status === 'fulfilled') {
    benchmark.value = benchmarkResult.value
    if (fetchBenchmarkRemotely) writeFundDetailCache('benchmark', 'sh000300', benchmarkResult.value, now)
  } else {
    sectionErrors.value.performance ||= benchmarkCache
      ? '沪深300刷新失败，正在展示最近缓存'
      : `基准数据暂不可用：${errorMessage(benchmarkResult.reason)}`
  }

  const migrationNav = officialNav.value
  const migrationDate = officialNavDate.value || today()
  if (migrationNav && migrationNav > 0) {
    try {
      stockStore.ensureFundLedger(props.code, migrationDate, migrationNav)
      stockStore.rebuildFundLedgerSnapshots(props.code, history.value)
    } catch (error) {
      sectionErrors.value.income = `持仓账本暂不可用：${errorMessage(error)}`
    }
  }

  const successfulSections = results.filter((result) => result.status === 'fulfilled').length
  if (successfulSections === 0) pageError.value = '远端数据暂不可用，本地持仓仍可查看'
  const cachedTimes = [historyCache, profileCache, allocationCache, benchmarkCache]
    .map((entry) => entry?.savedAt ?? 0)
  const displayUpdateTime = results.some((result) => result.status === 'fulfilled')
    ? now
    : Math.max(...cachedTimes)
  updatedAt.value = displayUpdateTime > 0
    ? new Date(displayUpdateTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : ''
  loading.value = false
}

function handleAction(action: FundActionKey, event?: MouseEvent): void {
  if (!activeAction.value && event?.currentTarget instanceof HTMLElement) {
    actionTrigger.value = event.currentTarget
  }
  if (action === 'more') {
    showMore.value = !showMore.value
    return
  }
  showMore.value = false
  dialogSubmitError.value = ''
  editingTransaction.value = null
  activeAction.value = action
}

function closeAction(): void {
  activeAction.value = null
  editingTransaction.value = null
  dialogSubmitError.value = ''
  actionTrigger.value = null
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && showMore.value && !activeAction.value && !confirmDialog.value.visible) {
    event.preventDefault()
    showMore.value = false
  }
}

function editTransaction(transaction: FundTransaction): void {
  if (transaction.type === 'adjustment') return
  dialogSubmitError.value = ''
  editingTransaction.value = transaction
  activeAction.value = transaction.type
}

function saveTransaction(input: FundTransactionInput): void {
  dialogSubmitError.value = ''
  try {
    if (editingTransaction.value) {
      stockStore.editFundTransaction(props.code, editingTransaction.value.id, input)
    } else {
      stockStore.ensureFundLedger(props.code, input.tradeDate, input.nav, true)
      stockStore.applyFundTransaction(props.code, input)
    }
    stockStore.rebuildFundLedgerSnapshots(props.code, history.value)
    activeTab.value = 'income'
    closeAction()
  } catch (error) {
    dialogSubmitError.value = `保存失败：${errorMessage(error)}`
  }
}

function openConfirmDialog(title: string, message: string, onConfirm: () => void, returnFocusTo?: HTMLElement | null) {
  confirmDialog.value = { visible: true, title, message, onConfirm, returnFocusTo }
}

function closeConfirmDialog() {
  confirmDialog.value.visible = false
  confirmDialog.value.onConfirm = null
}

function runConfirmAction() {
  const action = confirmDialog.value.onConfirm
  closeConfirmDialog()
  action?.()
}

function requestDeleteTransaction(id: string): void {
  openConfirmDialog(
    '确认删除交易记录',
    '删除这条交易记录后将重算后续持仓与收益，确认继续吗？',
    () => {
      try {
        stockStore.deleteFundTransaction(props.code, id)
        stockStore.rebuildFundLedgerSnapshots(props.code, history.value)
      } catch (error) {
        pageError.value = `删除失败：${errorMessage(error)}`
      }
    }
  )
}

function requestClearPosition(): void {
  showMore.value = false
  openConfirmDialog(
    '确认删除本地持仓',
    '将删除该基金的本地持仓与交易账本，基金本身仍会保留在自选列表中。',
    () => {
      stockStore.clearFundLedger(props.code)
      stockStore.clearFundPosition(props.code)
    },
    actionTrigger.value
  )
}

watch(() => props.code, () => {
  activeTab.value = 'performance'
  closeAction()
  closeConfirmDialog()
  quote.value = null
  history.value = []
  profile.value = null
  allocation.value = null
  benchmark.value = []
  void loadFundDetail()
}, { immediate: true })

watch(() => stockStore.getFund(props.code), (nextQuote) => {
  if (nextQuote) quote.value = nextQuote
})

onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleWindowKeydown)
})
</script>

<style scoped>
/* 外观来自 coolove-ui；这里只排布详情页的三段结构（头部 / 图表+持仓 / 操作栏） */
.fund-detail-view {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
}

.fund-detail-loading {
  position: relative;
  height: 100%;
  flex-direction: row;
  gap: 10px;
}

.fund-detail-loading .cl-close {
  position: absolute;
  top: 12px;
  right: 16px;
}

.page-notice {
  flex: 0 0 auto;
  padding-inline: 18px;
}

.fund-main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 184px;
}

.visual-panel {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 0 16px 5px 18px;
}

.fund-tabs {
  flex: 0 0 auto;
}

.fund-tabs .cl-tabs__item {
  flex: 1;
  height: 38px;
  font-size: var(--fs-xs);
  font-weight: 500;
}

.fund-tabs .cl-tabs__item[aria-selected="true"] {
  font-weight: 650;
}

.fund-tabs .cl-tabs__item[aria-selected="true"]::after {
  left: 35%;
  right: 35%;
}

.tab-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-top: 10px;
}

@media (max-width: 600px) {
  .fund-main {
    grid-template-columns: minmax(0, 1fr);
    overflow-y: auto;
  }

  .visual-panel {
    padding: 0 12px 8px;
  }
}
</style>
