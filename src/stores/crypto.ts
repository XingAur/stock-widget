import { useSettingsStore } from './settings'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  fetchCryptoKlines,
  fetchCryptoQuotes,
  type CryptoQuote
} from '../api/globalAssets'
import { readPersistedState, updatePersistedSlice } from '../utils/persistence'
import { moveItem } from '../utils/list'
import { useWatchlistSparklines } from '../composables/watchlist/useWatchlistSparklines'
import { logError } from '../utils/logger'

const DEFAULT_CRYPTO_WATCHLIST = ['bn-spot:BTCUSDT', 'bn-um:BTCUSDT', 'bn-spot:ETHUSDT', 'bn-um:ETHUSDT']
const CRYPTO_REFRESH_MS = 10_000

export const useCryptoStore = defineStore('crypto', () => {
  const settings = useSettingsStore()
  const savedWatchList = ref<string[]>([])
  function marketEnabled(id: string) {
    return id.startsWith('bn-um:') ? settings.settings.enableBinanceFutures : settings.settings.enableBinanceSpot
  }
  const watchList = computed(() => savedWatchList.value.filter(marketEnabled))
  const quotes = ref<Map<string, CryptoQuote>>(new Map())
  const { sparklines, refresh: refreshSparklines, remove: removeSparkline } = useWatchlistSparklines(
    async (id) => marketEnabled(id) ? (await fetchCryptoKlines(id, '1h', 24)).map((point) => point.close) : []
  )
  const pendingQuotes = ref(new Map<string, symbol>())
  const loading = computed(() => pendingQuotes.value.size > 0)
  const quoteErrors = ref(new Map<string, string>())
  const quoteUpdatedAt = ref(new Map<string, Date>())
  const refreshError = computed(() => {
    const failures = [...quoteErrors.value.entries()].filter(([id]) => marketEnabled(id))
    if (!failures.length) return ''
    const scope = failures.length === watchList.value.length ? '全部' : '部分'
    return scope + '币安行情更新失败：' + failures.map(([id, reason]) => id + '（' + reason + '）').join('、')
  })
  const lastUpdate = ref<Date | null>(null)
  const initialized = ref(false)

  let refreshTimer: number | null = null

  const quoteList = computed(() => (
    watchList.value
      .map((id) => quotes.value.get(id))
      .filter((item): item is CryptoQuote => Boolean(item))
  ))

  function persistWatchList() {
    updatePersistedSlice('cryptoWatchList', [...savedWatchList.value])
  }

  function getQuote(id: string): CryptoQuote | undefined {
    return quotes.value.get(id)
  }

  function getSparkline(id: string): number[] | undefined {
    return sparklines.value.get(id)
  }

  async function init() {
    if (initialized.value) return refreshAll()
    initialized.value = true
    const persisted = await readPersistedState()
    if (Array.isArray(persisted?.cryptoWatchList)) {
      savedWatchList.value = persisted.cryptoWatchList.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    } else {
      savedWatchList.value = [...DEFAULT_CRYPTO_WATCHLIST]
      persistWatchList()
    }
    await refreshAll(true)
  }

  async function refreshQuotes() {
    const targets = watchList.value.filter((id) => !pendingQuotes.value.has(id))
    await Promise.all([
      refreshMarket(targets.filter((id) => id.startsWith('bn-um:'))),
      refreshMarket(targets.filter((id) => !id.startsWith('bn-um:')))
    ])
  }

  async function refreshMarket(ids: string[]) {
    if (!ids.length) return
    const batch = Symbol()
    for (const id of ids) pendingQuotes.value.set(id, batch)
    let received: CryptoQuote[] = []
    let reason = '未返回报价'
    try {
      received = await fetchCryptoQuotes(ids)
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error)
      logError('刷新币安行情失败', error)
    }
    const byId = new Map(received.map((item) => [item.id, item]))
    const now = new Date()
    for (const id of ids) {
      if (pendingQuotes.value.get(id) !== batch) continue
      pendingQuotes.value.delete(id)
      if (!marketEnabled(id)) continue
      const item = byId.get(id)
      if (item) {
        quotes.value.set(id, item)
        quoteErrors.value.delete(id)
        quoteUpdatedAt.value.set(id, now)
        lastUpdate.value = now
      } else {
        quoteErrors.value.set(id, reason)
      }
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
    }, CRYPTO_REFRESH_MS)
  }

  function stopAutoRefresh() {
    if (refreshTimer !== null) {
      window.clearInterval(refreshTimer)
      refreshTimer = null
    }
  }

  async function addCrypto(rawId: string): Promise<boolean> {
    const trimmed = rawId.trim()
    if (!trimmed) return false
    const match = /^(?:(bn-spot|bn-um):)?([\p{L}\p{N}]+)$/iu.exec(trimmed)
    if (!match) return false
    const symbol = match[2].toUpperCase()
    const id = match[1] ? match[1].toLowerCase() + ':' + symbol : symbol
    if (!marketEnabled(id)) return false
    if (watchList.value.includes(id)) return true

    try {
      const [item] = await fetchCryptoQuotes([id])
      if (!item || !marketEnabled(item.id)) return false
      quoteUpdatedAt.value.set(item.id, new Date())
      quoteErrors.value.delete(item.id)
      savedWatchList.value = [item.id, ...savedWatchList.value.filter((existing) => existing !== item.id)]
      const next = new Map(quotes.value)
      next.set(item.id, item)
      quotes.value = next
      persistWatchList()
      void refreshSparklines([item.id])
      return true
    } catch (error) {
      logError(`添加币安标的失败 (${trimmed})`, error)
      return false
    }
  }

  function removeCrypto(id: string) {
    savedWatchList.value = savedWatchList.value.filter((item) => item !== id)
    const next = new Map(quotes.value)
    next.delete(id)
    quotes.value = next
    pendingQuotes.value.delete(id)
    quoteErrors.value.delete(id)
    quoteUpdatedAt.value.delete(id)
    removeSparkline(id)
    persistWatchList()
  }

  function moveCrypto(fromIndex: number, toIndex: number) {
    const next = moveItem(watchList.value, fromIndex, toIndex)
    if (!next) return
    // 只重排当前可见的槽位，另一市场的自选顺序继续保留。
    let visibleIndex = 0
    savedWatchList.value = savedWatchList.value.map((id) => marketEnabled(id) ? next[visibleIndex++] : id)
    persistWatchList()
  }

  function moveCryptoToTop(id: string) {
    const index = watchList.value.indexOf(id)
    if (index > 0) moveCrypto(index, 0)
  }

  function moveCryptoToBottom(id: string) {
    const index = watchList.value.indexOf(id)
    if (index >= 0 && index < watchList.value.length - 1) {
      moveCrypto(index, watchList.value.length - 1)
    }
  }

  return {
    watchList,
    quotes,
    quoteList,
    sparklines,
    loading,
    refreshError,
    quoteErrors,
    quoteUpdatedAt,
    lastUpdate,
    init,
    getQuote,
    getSparkline,
    refreshQuotes,
    refreshAll,
    startAutoRefresh,
    stopAutoRefresh,
    addCrypto,
    removeCrypto,
    moveCrypto,
    moveCryptoToTop,
    moveCryptoToBottom
  }
})
