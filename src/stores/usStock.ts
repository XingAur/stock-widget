import { useSettingsStore } from './settings'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { fetchUsMinute, fetchUsStocks, type UsStockQuote } from '../api/globalAssets'
import { readPersistedState, updatePersistedSlice } from '../utils/persistence'
import { moveItem } from '../utils/list'
import { useWatchlistSparklines } from '../composables/watchlist/useWatchlistSparklines'
import { logError } from '../utils/logger'

const DEFAULT_US_WATCHLIST = ['NVDA', 'AAPL', 'QQQ']
const US_REFRESH_MS = 20_000

export const useUsStockStore = defineStore('usStock', () => {
  const settings = useSettingsStore()
  const watchList = ref<string[]>([])
  const quotes = ref<Map<string, UsStockQuote>>(new Map())
  const { sparklines, refresh: refreshSparklines, remove: removeSparkline } = useWatchlistSparklines(
    async (code) => settings.settings.enableUsStocks ? (await fetchUsMinute(code)).map((point) => point.price) : []
  )
  const loading = ref(false)
  const refreshError = ref('')
  const lastUpdate = ref<Date | null>(null)
  const initialized = ref(false)

  let refreshTimer: number | null = null

  const quoteList = computed(() => (
    watchList.value
      .map((code) => quotes.value.get(code))
      .filter((item): item is UsStockQuote => Boolean(item))
  ))

  function persistWatchList() {
    updatePersistedSlice('usWatchList', [...watchList.value])
  }

  function getQuote(code: string): UsStockQuote | undefined {
    return quotes.value.get(code)
  }

  function getSparkline(code: string): number[] | undefined {
    return sparklines.value.get(code)
  }

  async function init() {
    if (initialized.value) return
    initialized.value = true
    const persisted = await readPersistedState()
    if (Array.isArray(persisted?.usWatchList)) {
      watchList.value = persisted.usWatchList.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    } else {
      watchList.value = [...DEFAULT_US_WATCHLIST]
      persistWatchList()
    }
    await refreshAll(true)
  }

  async function refreshQuotes() {
    if (!settings.settings.enableUsStocks) return
    if (watchList.value.length === 0) {
      quotes.value = new Map()
      refreshError.value = ''
      return
    }
    loading.value = true
    try {
      const list = await fetchUsStocks(watchList.value)
      if (list.length > 0) {
        const next = new Map(quotes.value)
        for (const item of list) {
          next.set(item.code, item)
        }
        quotes.value = next
        refreshError.value = ''
        lastUpdate.value = new Date()
      } else {
        refreshError.value = '美股行情未返回数据，请稍后重试'
      }
    } catch (error) {
      refreshError.value = error instanceof Error ? error.message : String(error)
      logError('刷新美股行情失败', error)
    } finally {
      loading.value = false
    }
  }

  async function refreshAll(forceSparklines = false) {
    void refreshSparklines(watchList.value, forceSparklines)
    await refreshQuotes()
  }

  function startAutoRefresh() {
    if (refreshTimer !== null) return
    refreshTimer = window.setInterval(() => {
      void refreshAll(false)
    }, US_REFRESH_MS)
  }

  function stopAutoRefresh() {
    if (refreshTimer !== null) {
      window.clearInterval(refreshTimer)
      refreshTimer = null
    }
  }

  async function addUsStock(rawCode: string): Promise<boolean> {
    const code = rawCode.trim().toUpperCase().replace(/\.(OQ|N|AM)$/, '')
    if (!code || !settings.settings.enableUsStocks) return false
    if (watchList.value.includes(code)) return true

    try {
      const fetched = await fetchUsStocks([code])
      if (fetched.length === 0 || !settings.settings.enableUsStocks) return false
      const item = fetched[0]
      watchList.value = [item.code, ...watchList.value.filter((existing) => existing !== item.code)]
      const next = new Map(quotes.value)
      next.set(item.code, item)
      quotes.value = next
      persistWatchList()
      void refreshSparklines([item.code])
      return true
    } catch (error) {
      logError(`添加美股失败 (${code})`, error)
      return false
    }
  }

  function removeUsStock(code: string) {
    watchList.value = watchList.value.filter((item) => item !== code)
    const next = new Map(quotes.value)
    next.delete(code)
    quotes.value = next
    removeSparkline(code)
    persistWatchList()
  }

  function moveUsStock(fromIndex: number, toIndex: number) {
    const next = moveItem(watchList.value, fromIndex, toIndex)
    if (!next) return
    watchList.value = next
    persistWatchList()
  }

  function moveUsStockToTop(code: string) {
    const index = watchList.value.indexOf(code)
    if (index > 0) moveUsStock(index, 0)
  }

  function moveUsStockToBottom(code: string) {
    const index = watchList.value.indexOf(code)
    if (index >= 0 && index < watchList.value.length - 1) {
      moveUsStock(index, watchList.value.length - 1)
    }
  }

  return {
    watchList,
    quotes,
    quoteList,
    sparklines,
    loading,
    refreshError,
    lastUpdate,
    init,
    getQuote,
    getSparkline,
    refreshQuotes,
    refreshAll,
    startAutoRefresh,
    stopAutoRefresh,
    addUsStock,
    removeUsStock,
    moveUsStock,
    moveUsStockToTop,
    moveUsStockToBottom
  }
})
