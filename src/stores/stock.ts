import { useSettingsStore } from './settings'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import {
  fetchFunds,
  fetchMinuteData,
  fetchStocks,
  searchFunds,
  type AssetType,
  type FundQuote,
  type Stock
} from '../api/stock'
import { applyFundDisplayName, findExactFundSearchResult } from '../utils/funds'
import {
  addFundTransaction,
  createEmptyFundLedger,
  createLedgerFromLegacyPosition,
  rebuildFundSnapshots,
  removeFundTransaction,
  replaceFundTransaction,
  type FundLedger,
  type FundNavPointLike,
  type FundTransactionInput
} from '../utils/fundLedger'
import { logError } from '../utils/logger'
import { quoteIntervalMs, shouldRefreshSparkline, sparklineIntervalMs } from '../utils/tradingSession'
import { mapPool } from '../utils/taskPool'
import { quoteFreshness as computeQuoteFreshness, worstQuoteFreshness, type QuoteFreshness } from '../utils/quoteFreshness'
import { moveItem } from '../utils/list'
import {
  PERSIST_SHADOW_KEY,
  adoptPersistedSlices,
  parsePersistedState,
  readPersistedState,
  updatePersistedSlice
} from '../utils/persistence'
import type { FundPosition, StockPosition } from '../utils/positions'
import { isPageVisible } from '../utils/windowLifecycle'

const WATCHLIST_STORAGE_KEY = 'watchList'
const FUND_WATCHLIST_STORAGE_KEY = 'fundWatchList'
const FUND_NAMES_STORAGE_KEY = 'fundNames'
const STOCK_POSITIONS_STORAGE_KEY = 'stockPositions'
const FUND_POSITIONS_STORAGE_KEY = 'fundPositions'
const FUND_LEDGERS_STORAGE_KEY = 'fundLedgers'
const ACTIVE_ASSET_TYPE_STORAGE_KEY = 'activeAssetType'

export interface SparklineData {
  code: string
  prices: number[]
}

function readStoredList(key: string): string[] {
  const saved = localStorage.getItem(key)
  if (!saved) {
    return []
  }

  try {
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []
  } catch (error) {
    console.error(`Load ${key} error:`, error)
    return []
  }
}

const VALID_ASSET_TYPES: readonly AssetType[] = ['stock', 'fund', 'us', 'crypto', 'market']

function isValidAssetType(value: unknown): value is AssetType {
  return typeof value === 'string' && VALID_ASSET_TYPES.includes(value as AssetType)
}

function readStoredAssetType(): AssetType {
  const saved = localStorage.getItem(ACTIVE_ASSET_TYPE_STORAGE_KEY)
  return isValidAssetType(saved) ? saved : 'stock'
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
}

function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter((entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string')
  )
}

function pickValidRecordEntries<T>(value: unknown, isValid: (entry: unknown) => entry is T): Record<string, T> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter((entry): entry is [string, T] => typeof entry[0] === 'string' && isValid(entry[1]))
  )
}

function readStoredRecord(key: string): Record<string, string> {
  const saved = localStorage.getItem(key)
  if (!saved) {
    return {}
  }

  try {
    const parsed = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }

    return Object.fromEntries(
      Object.entries(parsed)
        .filter((entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string')
    )
  } catch (error) {
    console.error(`Load ${key} error:`, error)
    return {}
  }
}

function readStoredNumberRecord<T>(key: string, isValid: (value: unknown) => value is T): Record<string, T> {
  const saved = localStorage.getItem(key)
  if (!saved) {
    return {}
  }

  try {
    const parsed = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }

    return Object.fromEntries(
      Object.entries(parsed)
        .filter((entry): entry is [string, T] => typeof entry[0] === 'string' && isValid(entry[1]))
    )
  } catch (error) {
    console.error(`Load ${key} error:`, error)
    return {}
  }
}

function isStockPosition(value: unknown): value is StockPosition {
  return Boolean(
    value
    && typeof value === 'object'
    && !Array.isArray(value)
    && Number.isFinite((value as StockPosition).costPrice)
    && Number.isFinite((value as StockPosition).shares)
  )
}

function isFundPosition(value: unknown): value is FundPosition {
  return Boolean(
    value
    && typeof value === 'object'
    && !Array.isArray(value)
    && Number.isFinite((value as FundPosition).holdingAmount)
    && Number.isFinite((value as FundPosition).profit)
  )
}

function isFundLedger(value: unknown): value is FundLedger {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const ledger = value as FundLedger
  const baseline = ledger.baseline
  return ledger.schemaVersion === 1
    && typeof ledger.code === 'string'
    && Boolean(baseline && typeof baseline === 'object')
    && typeof baseline.date === 'string'
    && Number.isFinite(baseline.nav)
    && Number.isFinite(baseline.holdingAmount)
    && Number.isFinite(baseline.holdingProfit)
    && Number.isFinite(baseline.shares)
    && Number.isFinite(baseline.costAmount)
    && Array.isArray(ledger.transactions)
    && Array.isArray(ledger.snapshots)
}

function getRefreshErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return `${fallback}：${error.message}`
  }

  if (typeof error === 'string' && error.trim()) {
    return `${fallback}：${error}`
  }

  return fallback
}

export const useStockStore = defineStore('stock', () => {
  const settingsStore = useSettingsStore()
  const activeAssetType = ref<AssetType>('stock')
  const watchList = ref<string[]>([])
  const fundWatchList = ref<string[]>([])
  const fundNames = ref<Record<string, string>>({})
  const stockPositions = ref<Record<string, StockPosition>>({})
  const fundPositions = ref<Record<string, FundPosition>>({})
  const fundLedgers = ref<Record<string, FundLedger>>({})
  const stocks = ref<Map<string, Stock>>(new Map())
  const funds = ref<Map<string, FundQuote>>(new Map())
  const sparklines = ref<Map<string, number[]>>(new Map())
  const stockLoading = ref(false)
  const fundLoading = ref(false)
  const stockLastUpdate = ref<Date | null>(null)
  const fundLastUpdate = ref<Date | null>(null)
  const stockRefreshError = ref('')
  const fundRefreshError = ref('')

  let refreshTimer: number | null = null
  let sparklineTimer: number | null = null
  let quoteRefreshInFlight = false
  let sparklineRefreshInFlight = false
  // 休市时 sparkline 不刷新，但仍需要一个低频探针在开盘后自动恢复。
  const SESSION_PROBE_MS = 60_000
  const sparklineFetchedAt = new Map<string, number>()

  const loading = computed(() => stockLoading.value || fundLoading.value)
  const lastUpdate = computed(() => (
    activeAssetType.value === 'stock' ? stockLastUpdate.value : fundLastUpdate.value
  ))
  const activeRefreshError = computed(() => (
    activeAssetType.value === 'stock' ? stockRefreshError.value : fundRefreshError.value
  ))
  const activeDataStale = computed(() => Boolean(
    activeRefreshError.value
    && (activeAssetType.value === 'stock' ? stocks.value.size : funds.value.size)
  ))
  const quoteFreshness = computed(() => worstQuoteFreshness(
    [...stocks.value.values()].map((stock) => stock.time)
  ))

  // 每只股票按行情源时间计算新鲜度；报价刷新（stocks 变化）时会自动重算。
  const stockFreshness = computed(() => {
    const entries = new Map<string, QuoteFreshness>()
    for (const [code, stock] of stocks.value) {
      entries.set(code, computeQuoteFreshness(stock.time))
    }
    return entries
  })
  const getStockFreshness = computed(() => (code: string) => stockFreshness.value.get(code) ?? null)

  watch(watchList, (nextWatchList) => {
    updatePersistedSlice('watchList', nextWatchList)
  }, { deep: true })

  watch(fundWatchList, (nextWatchList) => {
    updatePersistedSlice('fundWatchList', nextWatchList)
  }, { deep: true })

  watch(fundNames, (nextNames) => {
    updatePersistedSlice('fundNames', nextNames)
  }, { deep: true })

  watch(stockPositions, (nextPositions) => {
    updatePersistedSlice('stockPositions', nextPositions)
  }, { deep: true })

  watch(fundPositions, (nextPositions) => {
    updatePersistedSlice('fundPositions', nextPositions)
  }, { deep: true })

  watch(fundLedgers, (nextLedgers) => {
    updatePersistedSlice('fundLedgers', nextLedgers)
  }, { deep: true })

  watch(() => settingsStore.enabledModules, () => setActiveAssetType(activeAssetType.value), { flush: 'sync' })

  watch(activeAssetType, (nextAssetType) => {
    updatePersistedSlice('activeAssetType', nextAssetType)
  })

  function loadStoredState() {
    const legacy = {
      watchList: readStoredList(WATCHLIST_STORAGE_KEY),
      fundWatchList: readStoredList(FUND_WATCHLIST_STORAGE_KEY),
      fundNames: readStoredRecord(FUND_NAMES_STORAGE_KEY),
      stockPositions: readStoredNumberRecord(STOCK_POSITIONS_STORAGE_KEY, isStockPosition),
      fundPositions: readStoredNumberRecord(FUND_POSITIONS_STORAGE_KEY, isFundPosition),
      fundLedgers: readStoredNumberRecord(FUND_LEDGERS_STORAGE_KEY, isFundLedger),
      activeAssetType: readStoredAssetType()
    }

    watchList.value = legacy.watchList
    fundWatchList.value = legacy.fundWatchList
    fundNames.value = legacy.fundNames
    stockPositions.value = legacy.stockPositions
    fundPositions.value = legacy.fundPositions
    fundLedgers.value = legacy.fundLedgers
    setActiveAssetType(legacy.activeAssetType)

    // 旧版本只写 localStorage；确认没有文件状态时把旧数据迁移进文件。
    const shadow = parsePersistedState(localStorage.getItem(PERSIST_SHADOW_KEY))
    if (!shadow) {
      updatePersistedSlice('watchList', legacy.watchList)
      updatePersistedSlice('fundWatchList', legacy.fundWatchList)
      updatePersistedSlice('fundNames', legacy.fundNames)
      updatePersistedSlice('stockPositions', legacy.stockPositions)
      updatePersistedSlice('fundPositions', legacy.fundPositions)
      updatePersistedSlice('fundLedgers', legacy.fundLedgers)
      updatePersistedSlice('activeAssetType', activeAssetType.value)
    }
  }

  async function restorePersistedState() {
    const persisted = await readPersistedState()
    if (!persisted) {
      loadStoredState()
      return
    }

    adoptPersistedSlices(persisted)
    watchList.value = toStringArray(persisted.watchList)
    fundWatchList.value = toStringArray(persisted.fundWatchList)
    fundNames.value = toStringRecord(persisted.fundNames)
    stockPositions.value = pickValidRecordEntries(persisted.stockPositions, isStockPosition)
    fundPositions.value = pickValidRecordEntries(persisted.fundPositions, isFundPosition)
    fundLedgers.value = pickValidRecordEntries(persisted.fundLedgers, isFundLedger)
    setActiveAssetType(isValidAssetType(persisted.activeAssetType) ? persisted.activeAssetType : 'stock')
    if (persisted.activeAssetType && persisted.activeAssetType !== activeAssetType.value) {
      updatePersistedSlice('activeAssetType', activeAssetType.value)
    }
  }

  async function init() {
    await restorePersistedState()

    await refreshAll()
    startAutoRefresh()
  }

  async function refreshStocks() {
    if (watchList.value.length === 0) {
      stocks.value = new Map()
      sparklines.value = new Map()
      stockRefreshError.value = ''
      stockLastUpdate.value = null
      return
    }

    if (stockLoading.value) {
      return
    }

    stockLoading.value = true
    try {
      const data = await fetchStocks(watchList.value)
      const currentCodes = new Set(watchList.value)
      const nextStocks = new Map(
        [...stocks.value.entries()].filter(([code]) => currentCodes.has(code))
      )
      data.forEach((stock) => {
        nextStocks.set(stock.code, stock)
      })
      stocks.value = nextStocks
      if (data.length > 0) {
        stockLastUpdate.value = new Date()
        stockRefreshError.value = ''
      } else {
        stockRefreshError.value = '行情服务暂未返回股票数据，已保留上次结果'
      }
    } catch (error) {
      stockRefreshError.value = getRefreshErrorMessage(error, '股票行情刷新失败')
      console.error('Refresh stocks error:', error)
      logError('股票行情刷新失败', error)
    } finally {
      stockLoading.value = false
    }
  }

  async function refreshFunds() {
    if (fundWatchList.value.length === 0) {
      funds.value = new Map()
      fundRefreshError.value = ''
      fundLastUpdate.value = null
      return
    }

    if (fundLoading.value) {
      return
    }

    fundLoading.value = true
    try {
      const data = await fetchFunds(fundWatchList.value)
      const currentCodes = new Set(fundWatchList.value)
      const nextFunds = new Map(
        [...funds.value.entries()].filter(([code]) => currentCodes.has(code))
      )

      data.forEach((fund) => {
        const cachedName = fundNames.value[fund.code]
        const cachedFund = cachedName ? { ...fund, name: cachedName } : undefined
        const resolvedFund = applyFundDisplayName(fund, undefined, nextFunds.get(fund.code) ?? cachedFund)
        nextFunds.set(fund.code, resolvedFund)

        const nav = typeof resolvedFund.nav === 'number' && resolvedFund.nav > 0
          ? resolvedFund.nav
          : resolvedFund.estimateNav
        if (fundPositions.value[fund.code] && typeof nav === 'number' && Number.isFinite(nav) && nav > 0) {
          ensureFundLedger(fund.code, resolvedFund.navDate || resolvedFund.estimateTime.slice(0, 10), nav)
        }
      })

      funds.value = nextFunds
      if (data.length > 0) {
        fundLastUpdate.value = new Date()
        fundRefreshError.value = ''
      } else {
        fundRefreshError.value = '行情服务暂未返回基金数据，已保留上次结果'
      }
    } catch (error) {
      fundRefreshError.value = getRefreshErrorMessage(error, '基金行情刷新失败')
      console.error('Refresh funds error:', error)
      logError('基金行情刷新失败', error)
    } finally {
      fundLoading.value = false
    }
  }

  async function refreshAll(options: { sparklines?: boolean } = {}) {
    const tasks: Promise<void>[] = []
    const loadSparklines = options.sparklines ?? true

    if (watchList.value.length > 0) {
      tasks.push(refreshStocks())
      if (loadSparklines) {
        tasks.push(fetchAllSparklines(true))
      }
    } else {
      stocks.value = new Map()
      sparklines.value = new Map()
    }

    if (fundWatchList.value.length > 0) {
      tasks.push(refreshFunds())
    } else {
      funds.value = new Map()
    }

    if (tasks.length === 0) {
      return
    }

    await Promise.all(tasks)
  }

  /**
   * 报价刷新按交易时段自适应（集合竞价/开盘 30s、午休 120s、休市 600s），
   * 每轮结束后重新计算下一次间隔，跨越开盘/收盘时不需要重启调度。
   */
  function scheduleQuoteRefresh(delayMs = quoteIntervalMs()) {
    if (refreshTimer !== null) {
      clearTimeout(refreshTimer)
    }
    refreshTimer = window.setTimeout(() => {
      refreshTimer = null
      if (!isPageVisible()) {
        scheduleQuoteRefresh()
        return
      }
      void runScheduledQuoteRefresh()
    }, delayMs)
  }

  async function runScheduledQuoteRefresh() {
    if (quoteRefreshInFlight) {
      scheduleQuoteRefresh()
      return
    }
    quoteRefreshInFlight = true
    try {
      await refreshAll({ sparklines: false })
    } finally {
      quoteRefreshInFlight = false
      scheduleQuoteRefresh()
    }
  }

  function scheduleSparklineRefresh(delayMs = sparklineIntervalMs()) {
    if (sparklineTimer !== null) {
      clearTimeout(sparklineTimer)
    }
    sparklineTimer = window.setTimeout(() => {
      sparklineTimer = null
      if (!isPageVisible() || !shouldRefreshSparkline()) {
        scheduleSparklineRefresh()
        return
      }
      void runScheduledSparklineRefresh()
    }, delayMs > 0 ? delayMs : SESSION_PROBE_MS)
  }

  async function runScheduledSparklineRefresh() {
    if (sparklineRefreshInFlight) {
      scheduleSparklineRefresh()
      return
    }
    sparklineRefreshInFlight = true
    try {
      await fetchAllSparklines()
    } finally {
      sparklineRefreshInFlight = false
      scheduleSparklineRefresh()
    }
  }

  function startAutoRefresh() {
    stopAutoRefresh()
    scheduleQuoteRefresh()
    scheduleSparklineRefresh()
  }

  function stopAutoRefresh() {
    if (refreshTimer !== null) {
      clearTimeout(refreshTimer)
      refreshTimer = null
    }
    if (sparklineTimer !== null) {
      clearTimeout(sparklineTimer)
      sparklineTimer = null
    }
    quoteRefreshInFlight = false
    sparklineRefreshInFlight = false
  }

  function setActiveAssetType(assetType: AssetType) {
    activeAssetType.value = assetType === 'market' || settingsStore.enabledModules.some((item) => item.type === assetType)
      ? assetType : 'stock'
  }

  async function addStock(code: string): Promise<boolean> {
    if (watchList.value.includes(code)) {
      return true
    }

    let data: Awaited<ReturnType<typeof fetchStocks>>
    try {
      data = await fetchStocks([code])
    } catch (error) {
      console.error('Add stock error:', error)
      return false
    }
    if (data.length === 0) {
      console.warn('fetchStocks returned empty for', code)
      return false
    }

    // 新添加的股票置顶，方便立即看到
    watchList.value = [code, ...watchList.value]
    const nextMap = new Map(stocks.value)
    nextMap.set(data[0].code, data[0])
    stocks.value = nextMap

    void fetchSparkline(code)
    return true
  }

  async function addFund(code: string): Promise<boolean> {
    const normalizedCode = code.trim()
    if (fundWatchList.value.includes(normalizedCode)) {
      return true
    }

    try {
      const matchedFund = findExactFundSearchResult(await searchFunds(normalizedCode), normalizedCode)
      if (!matchedFund) {
        console.warn('searchFunds did not return a supported OTC fund for', normalizedCode)
        return false
      }

      const data = await fetchFunds([matchedFund.code])
      if (data.length === 0) {
        console.warn('fetchFunds returned empty for', matchedFund.code)
        return false
      }

      const fund = applyFundDisplayName(data[0], matchedFund)
      fundNames.value = {
        ...fundNames.value,
        [fund.code]: fund.name
      }
      // 新添加的基金置顶，方便立即看到
      fundWatchList.value = [fund.code, ...fundWatchList.value]
      const nextMap = new Map(funds.value)
      nextMap.set(fund.code, fund)
      funds.value = nextMap
      return true
    } catch (error) {
      console.error('Add fund error:', error)
      return false
    }
  }

  async function removeStock(code: string) {
    const index = watchList.value.indexOf(code)
    if (index === -1) {
      return
    }

    watchList.value.splice(index, 1)
    const nextStockPositions = { ...stockPositions.value }
    delete nextStockPositions[code]
    stockPositions.value = nextStockPositions
    const nextStocks = new Map(stocks.value)
    nextStocks.delete(code)
    stocks.value = nextStocks

    const nextSparklines = new Map(sparklines.value)
    nextSparklines.delete(code)
    sparklines.value = nextSparklines
  }

  async function removeFund(code: string) {
    const index = fundWatchList.value.indexOf(code)
    if (index === -1) {
      return
    }

    fundWatchList.value.splice(index, 1)
    const nextFundNames = { ...fundNames.value }
    delete nextFundNames[code]
    fundNames.value = nextFundNames
    const nextFundPositions = { ...fundPositions.value }
    delete nextFundPositions[code]
    fundPositions.value = nextFundPositions
    clearFundLedger(code)
    const nextFunds = new Map(funds.value)
    nextFunds.delete(code)
    funds.value = nextFunds
  }

  function normalizeTargetIndex(targetIndex: number, listLength: number) {
    return Math.max(0, Math.min(targetIndex, Math.max(listLength - 1, 0)))
  }

  function moveStock(fromIndex: number, toIndex: number) {
    watchList.value = moveItem(watchList.value, fromIndex, toIndex)
  }

  function moveFund(fromIndex: number, toIndex: number) {
    fundWatchList.value = moveItem(fundWatchList.value, fromIndex, toIndex)
  }

  function moveStockByCode(code: string, targetIndex: number) {
    const fromIndex = watchList.value.indexOf(code)
    if (fromIndex === -1) {
      return
    }

    moveStock(fromIndex, normalizeTargetIndex(targetIndex, watchList.value.length))
  }

  function moveFundByCode(code: string, targetIndex: number) {
    const fromIndex = fundWatchList.value.indexOf(code)
    if (fromIndex === -1) {
      return
    }

    moveFund(fromIndex, normalizeTargetIndex(targetIndex, fundWatchList.value.length))
  }

  function moveStockToTop(code: string) {
    moveStockByCode(code, 0)
  }

  function moveStockToBottom(code: string) {
    moveStockByCode(code, watchList.value.length - 1)
  }

  function moveFundToTop(code: string) {
    moveFundByCode(code, 0)
  }

  function moveFundToBottom(code: string) {
    moveFundByCode(code, fundWatchList.value.length - 1)
  }

  function setStockPosition(code: string, position: StockPosition) {
    stockPositions.value = {
      ...stockPositions.value,
      [code]: position
    }
  }

  function clearStockPosition(code: string) {
    const nextPositions = { ...stockPositions.value }
    delete nextPositions[code]
    stockPositions.value = nextPositions
  }

  function setFundPosition(code: string, position: FundPosition) {
    const quote = funds.value.get(code)
    const nav = quote && typeof quote.nav === 'number' && quote.nav > 0
      ? quote.nav
      : quote?.estimateNav

    if (quote && nav && Number.isFinite(nav) && nav > 0) {
      fundLedgers.value = {
        ...fundLedgers.value,
        [code]: createLedgerFromLegacyPosition(
          code,
          position,
          quote.navDate || quote.estimateTime.slice(0, 10),
          nav
        )
      }
      removeLegacyFundPosition(code)
      return
    }

    fundPositions.value = { ...fundPositions.value, [code]: position }
  }

  function clearFundPosition(code: string) {
    removeLegacyFundPosition(code)
    clearFundLedger(code)
  }

  function ensureFundLedger(code: string, date: string, nav: number, allowEmpty = false): FundLedger | null {
    const existing = fundLedgers.value[code]
    if (existing) {
      return existing
    }

    const legacyPosition = fundPositions.value[code]
    if (!legacyPosition && !allowEmpty) return null

    const ledger = legacyPosition
      ? createLedgerFromLegacyPosition(code, legacyPosition, date, nav)
      : createEmptyFundLedger(code, date, nav)
    fundLedgers.value = {
      ...fundLedgers.value,
      [code]: ledger
    }
    if (legacyPosition) {
      removeLegacyFundPosition(code)
    }
    return ledger
  }

  function removeLegacyFundPosition(code: string) {
    if (!fundPositions.value[code]) return

    const nextPositions = { ...fundPositions.value }
    delete nextPositions[code]
    fundPositions.value = nextPositions
  }

  function applyFundTransaction(code: string, input: FundTransactionInput) {
    const ledger = fundLedgers.value[code]
    if (!ledger) {
      throw new Error('请先建立基金持仓账本')
    }

    const nextLedger = addFundTransaction(ledger, input)
    fundLedgers.value = {
      ...fundLedgers.value,
      [code]: rebuildFundSnapshots(
        nextLedger,
        ledger.snapshots.map((snapshot) => ({ date: snapshot.date, nav: snapshot.officialNav }))
      )
    }
  }

  function editFundTransaction(code: string, id: string, input: FundTransactionInput) {
    const ledger = fundLedgers.value[code]
    if (!ledger) {
      throw new Error('请先建立基金持仓账本')
    }

    const nextLedger = replaceFundTransaction(ledger, id, input)
    fundLedgers.value = {
      ...fundLedgers.value,
      [code]: rebuildFundSnapshots(
        nextLedger,
        ledger.snapshots.map((snapshot) => ({ date: snapshot.date, nav: snapshot.officialNav }))
      )
    }
  }

  function deleteFundTransaction(code: string, id: string) {
    const ledger = fundLedgers.value[code]
    if (!ledger) {
      throw new Error('请先建立基金持仓账本')
    }

    const nextLedger = removeFundTransaction(ledger, id)
    fundLedgers.value = {
      ...fundLedgers.value,
      [code]: rebuildFundSnapshots(
        nextLedger,
        ledger.snapshots.map((snapshot) => ({ date: snapshot.date, nav: snapshot.officialNav }))
      )
    }
  }

  function rebuildFundLedgerSnapshots(code: string, history: readonly FundNavPointLike[]) {
    const ledger = fundLedgers.value[code]
    if (!ledger) {
      return
    }

    fundLedgers.value = {
      ...fundLedgers.value,
      [code]: rebuildFundSnapshots(ledger, history)
    }
  }

  function clearFundLedger(code: string) {
    const nextLedgers = { ...fundLedgers.value }
    delete nextLedgers[code]
    fundLedgers.value = nextLedgers
  }

  async function fetchSparkline(code: string) {
    const minuteData = await fetchMinuteData(code)
    if (minuteData.length === 0) {
      return
    }
    sparklineFetchedAt.set(code, Date.now())
    const prices = minuteData.map((item) => item.price)
    const nextSparklines = new Map(sparklines.value)
    nextSparklines.set(code, prices)
    sparklines.value = nextSparklines
  }

  async function fetchAllSparklines(force = false) {
    const codes = watchList.value
    if (codes.length === 0) {
      return
    }
    const now = Date.now()
    const due = force
      ? codes
      : codes.filter((code) => now - (sparklineFetchedAt.get(code) ?? 0) >= 60_000)
    if (due.length === 0) {
      return
    }
    const snapshots = await mapPool(due, 4, async (code) => {
      const minuteData = await fetchMinuteData(code)
      return { code, prices: minuteData.map((item) => item.price) }
    })
    const nextSparklines = new Map(sparklines.value)
    for (const snapshot of snapshots) {
      if (!snapshot.prices.length) {
        continue
      }
      sparklineFetchedAt.set(snapshot.code, Date.now())
      nextSparklines.set(snapshot.code, snapshot.prices)
    }
    sparklines.value = nextSparklines
  }

  const getSparkline = computed(() => (code: string) => sparklines.value.get(code))
  const getStock = computed(() => (code: string) => stocks.value.get(code))
  const getFund = computed(() => (code: string) => funds.value.get(code))
  const stockList = computed(() =>
    watchList.value
      .map((code) => stocks.value.get(code))
      .filter((stock): stock is Stock => Boolean(stock))
  )
  const fundList = computed(() =>
    fundWatchList.value
      .map((code) => funds.value.get(code))
      .filter((fund): fund is FundQuote => Boolean(fund))
  )

  return {
    activeAssetType,
    watchList,
    fundWatchList,
    fundNames,
    stockPositions,
    fundPositions,
    fundLedgers,
    stocks,
    funds,
    sparklines,
    loading,
    stockLoading,
    fundLoading,
    lastUpdate,
    stockLastUpdate,
    fundLastUpdate,
    stockRefreshError,
    fundRefreshError,
    activeRefreshError,
    activeDataStale,
    quoteFreshness,
    getStockFreshness,
    stockList,
    fundList,
    init,
    loadStoredState,
    restorePersistedState,
    refreshStocks,
    refreshFunds,
    refreshAll,
    setActiveAssetType,
    addStock,
    addFund,
    removeStock,
    removeFund,
    setStockPosition,
    clearStockPosition,
    setFundPosition,
    clearFundPosition,
    ensureFundLedger,
    applyFundTransaction,
    editFundTransaction,
    deleteFundTransaction,
    rebuildFundLedgerSnapshots,
    clearFundLedger,
    getStock,
    getFund,
    getSparkline,
    moveStock,
    moveFund,
    moveStockByCode,
    moveFundByCode,
    moveStockToTop,
    moveStockToBottom,
    moveFundToTop,
    moveFundToBottom,
    fetchSparkline,
    fetchAllSparklines,
    startAutoRefresh,
    stopAutoRefresh
  }
})
