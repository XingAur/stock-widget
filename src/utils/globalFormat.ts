export function formatCryptoPrice(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '--'
  const abs = Math.abs(value)
  if (abs === 0) return '0.00'
  if (abs >= 1000) return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (abs >= 1) return value.toFixed(4).replace(/(\.\d{2}\d*?)0+$/, '$1')
  if (abs >= 0.01) return value.toFixed(5).replace(/0+$/, '').replace(/\.$/, '')
  if (abs >= 0.0001) return value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')
  return value.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
}

export function formatCryptoCompactVolume(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value) || value <= 0) return '--'
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`
  return value.toFixed(2)
}

export function formatFundingRate(rate: number | undefined | null): string {
  if (rate === undefined || rate === null || !Number.isFinite(rate)) return '--'
  const pct = rate * 100
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(4)}%`
}

export function formatFundingCountdown(nextFundingTime: number | undefined | null, nowMs = Date.now()): string {
  if (!nextFundingTime || !Number.isFinite(nextFundingTime)) return '--:--:--'
  const diffSec = Math.max(0, Math.floor((nextFundingTime - nowMs) / 1000))
  const hours = Math.floor(diffSec / 3600)
  const minutes = Math.floor((diffSec % 3600) / 60)
  const seconds = diffSec % 60
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
}

export function formatUsdCompact(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value) || value <= 0) return '--'
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `$${(value / 1_000).toFixed(2)}K`
  return `$${value.toFixed(2)}`
}

export function formatUsdMarketCapYi(valueYi: number | undefined | null): string {
  if (valueYi === undefined || valueYi === null || !Number.isFinite(valueYi) || valueYi <= 0) return '--'
  if (valueYi >= 10_000) return `$${(valueYi / 10_000).toFixed(2)}万亿`
  return `$${valueYi.toFixed(2)}亿`
}

export function formatCryptoPairName(pair: { marketType: string; baseAsset: string; quoteAsset: string }) {
  const name = pair.baseAsset + '/' + pair.quoteAsset
  if (pair.marketType === 'spot') return name
  return (pair.quoteAsset === 'USDT' ? pair.baseAsset : name) + ' 永续'
}
