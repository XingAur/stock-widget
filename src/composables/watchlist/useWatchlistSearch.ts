import { onUnmounted, ref, watch, type Ref } from 'vue'
import { searchFunds, searchStock, type AssetType } from '../../api/stock'
import type { SearchNotice } from '../../components/watchlist/WatchlistSearchBar.vue'
import { logError } from '../../utils/logger'

type SearchItem = { code: string; name: string; tag?: string; sub?: string }

export function useWatchlistSearch(options: {
  getAssetType: () => AssetType
  addAsset: (assetType: AssetType, code: string) => Promise<boolean>
  hasAsset: (assetType: AssetType, code: string) => boolean
  lookup?: (query: string) => Promise<SearchItem[]>
  listRef: Ref<HTMLElement | null>
}) {
  const query = ref('')
  const results = ref<SearchItem[]>([])
  const resultsQuery = ref('')
  const showResults = ref(false)
  const searching = ref(false)
  const searchedOnce = ref(false)
  const notice = ref<SearchNotice | null>(null)

  let searchTimer: ReturnType<typeof setTimeout> | null = null
  let blurTimer: ReturnType<typeof setTimeout> | null = null
  let noticeTimer: ReturnType<typeof setTimeout> | null = null
  let activeSearchRequest = 0
  let submitAfterSearch = false

  function clearNotice() {
    notice.value = null
    if (noticeTimer) {
      clearTimeout(noticeTimer)
      noticeTimer = null
    }
  }

  function showNotice(type: SearchNotice['type'], text: string, durationMs = 3000) {
    if (noticeTimer) {
      clearTimeout(noticeTimer)
      noticeTimer = null
    }
    notice.value = { type, text }
    if (durationMs > 0) {
      noticeTimer = setTimeout(() => {
        notice.value = null
        noticeTimer = null
      }, durationMs)
    }
  }

  function resetResults() {
    results.value = []
    resultsQuery.value = ''
    showResults.value = false
    searching.value = false
    searchedOnce.value = false
  }

  function handleFocus() {
    if (blurTimer) {
      clearTimeout(blurTimer)
      blurTimer = null
    }
    showResults.value = true
  }

  function handleBlur() {
    if (blurTimer) clearTimeout(blurTimer)
    blurTimer = setTimeout(() => {
      showResults.value = false
      blurTimer = null
    }, 180)
  }

  function handleClear() {
    query.value = ''
    submitAfterSearch = false
    activeSearchRequest += 1
    if (searchTimer) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    resetResults()
  }

  function handleSearch() {
    const requestId = ++activeSearchRequest
    submitAfterSearch = false
    if (searchTimer) clearTimeout(searchTimer)
    if (notice.value) {
      clearNotice()
    }
    const keyword = query.value.trim()
    if (!keyword) {
      resetResults()
      return
    }

    results.value = []
    resultsQuery.value = ''
    showResults.value = true
    searching.value = true
    searchedOnce.value = false

    searchTimer = setTimeout(() => { void runSearch(keyword, requestId) }, 220)
  }

  async function runSearch(keyword: string, requestId: number) {
    searchTimer = null
    try {
      const lookup = options.lookup ?? (options.getAssetType() === 'stock' ? searchStock : searchFunds)
      const nextResults = await lookup(keyword)
      if (requestId !== activeSearchRequest || keyword !== query.value.trim()) return
      results.value = nextResults
      resultsQuery.value = keyword
      searchedOnce.value = true
      if (submitAfterSearch) {
        await addSelection(nextResults[0]?.code ?? keyword)
      }
    } catch (error) {
      if (requestId !== activeSearchRequest) return
      logError('搜索标的失败', error)
      searchedOnce.value = true
      showNotice('danger', '搜索失败，请稍后重试')
    } finally {
      if (requestId === activeSearchRequest) {
        searching.value = false
        submitAfterSearch = false
      }
    }
  }

  function handleSelect(code: string) {
    if (resultsQuery.value === query.value.trim() && results.value.some((item) => item.code === code)) {
      void addSelection(code)
    }
  }

  async function addSelection(code: string) {
    if (searchTimer) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    const requestId = ++activeSearchRequest
    const assetType = options.getAssetType()
    resetResults()
    const alreadyExists = options.hasAsset(assetType, code)
    const succeeded = await options.addAsset(assetType, code)
    if (requestId !== activeSearchRequest) return

    query.value = ''
    resetResults()

    if (!succeeded) {
      showNotice('danger', assetType === 'crypto' ? '添加失败，请检查交易对或网络' :
        assetType === 'us' ? '未找到该美股，添加失败' :
        assetType === 'stock' ? '未找到该股票，添加失败' : '未找到该场外基金，添加失败')
      return
    }

    if (alreadyExists) {
      showNotice('info', '该标的已在自选列表中', 2200)
      return
    }

    if (assetType === 'crypto' || assetType === 'us') {
      showNotice('success', assetType === 'crypto' ? '已加入币安自选' : '已加入美股自选')
    } else {
      clearNotice()
    }
    options.listRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleEnter(pickedCode?: string) {
    const directCode = query.value.trim()
    if (!directCode) return

    const hasFreshResults = !searching.value && resultsQuery.value === directCode && results.value.length > 0
    if (hasFreshResults) {
      const matched = pickedCode && results.value.some((item) => item.code === pickedCode)
        ? pickedCode
        : results.value[0].code
      handleSelect(matched)
      return
    }

    if (options.lookup) {
      if (!searching.value && resultsQuery.value === directCode) {
        void addSelection(directCode)
      } else if (searching.value) {
        submitAfterSearch = true
        if (searchTimer) {
          clearTimeout(searchTimer)
          void runSearch(directCode, activeSearchRequest)
        }
      }
      return
    }
    void addSelection(directCode)
  }

  watch(options.getAssetType, handleSearch, { flush: 'sync' })

  onUnmounted(() => {
    activeSearchRequest += 1
    if (searchTimer) clearTimeout(searchTimer)
    if (blurTimer) clearTimeout(blurTimer)
    if (noticeTimer) clearTimeout(noticeTimer)
  })

  return {
    query,
    results,
    showResults,
    searching,
    searchedOnce,
    notice,
    showNotice,
    clearNotice,
    handleFocus,
    handleBlur,
    handleClear,
    handleSearch,
    handleSelect,
    handleEnter,
    dismissResults: () => { showResults.value = false }
  }
}
