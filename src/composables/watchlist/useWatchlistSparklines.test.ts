import { afterEach, expect, it, vi } from 'vitest'
import { useWatchlistSparklines } from './useWatchlistSparklines'

afterEach(() => vi.useRealTimers())

it('按各标的成功时间刷新已有走势，空响应保留旧图且下轮可重试', async () => {
  vi.useFakeTimers()
  const start = new Date('2026-12-01T02:00:00Z').getTime()
  vi.setSystemTime(start)
  const load = vi.fn(async (_id: string) => [1, 2])
  const cache = useWatchlistSparklines(load)
  await cache.refresh(['BTC'])
  vi.setSystemTime(start + 60_000)
  await cache.refresh(['BTC', 'ETH'])
  vi.setSystemTime(start + 300_000)
  load.mockResolvedValueOnce([])
  await cache.refresh(['BTC', 'ETH'])
  expect(cache.sparklines.value.get('BTC')).toEqual([1, 2])
  load.mockResolvedValueOnce([4, 5])
  await cache.refresh(['BTC', 'ETH'])
  expect(load.mock.calls.flat()).toEqual(['BTC', 'ETH', 'BTC', 'BTC'])
  expect(cache.sparklines.value.get('BTC')).toEqual([4, 5])
})

it('去重并发刷新，移除再加入时丢弃旧请求', async () => {
  let finish!: (value: number[]) => void
  const load = vi.fn(async (_id: string) => [3, 4])
    .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
  const cache = useWatchlistSparklines(load)
  const initial = cache.refresh(['BRK.B'])
  await cache.refresh(['BRK.B'], true)
  expect(load).toHaveBeenCalledTimes(1)
  cache.remove('BRK.B')
  await cache.refresh(['BRK.B'])
  finish([1, 2])
  await initial
  expect(cache.sparklines.value.get('BRK.B')).toEqual([3, 4])
})
