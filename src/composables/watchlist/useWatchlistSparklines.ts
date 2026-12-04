import { ref } from 'vue'
import { mapPool } from '../../utils/taskPool'
import { logError } from '../../utils/logger'

const CACHE_MS = 5 * 60_000

export function useWatchlistSparklines(loadPrices: (id: string) => Promise<number[]>) {
  const sparklines = ref(new Map<string, number[]>())
  const updatedAt = new Map<string, number>()
  const pending = new Map<string, symbol>()

  async function refresh(ids: string[], force = false) {
    const batch = Symbol()
    const now = Date.now()
    const targets = ids.filter((id) => {
      const last = updatedAt.get(id)
      if (pending.has(id) || (!force && last !== undefined && now - last < CACHE_MS)) return false
      pending.set(id, batch)
      return true
    })

    await mapPool(targets, 4, async (id) => {
      if (pending.get(id) !== batch) return
      try {
        const prices = await loadPrices(id)
        if (pending.get(id) === batch && prices.length >= 2) {
          sparklines.value.set(id, prices)
          updatedAt.set(id, Date.now())
        }
      } catch (error) {
        logError('刷新自选走势图失败', error)
      } finally {
        if (pending.get(id) === batch) pending.delete(id)
      }
    })
  }

  function remove(id: string) {
    pending.delete(id)
    updatedAt.delete(id)
    sparklines.value.delete(id)
  }

  return { sparklines, refresh, remove }
}
