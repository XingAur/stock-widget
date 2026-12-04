import { invoke } from '@tauri-apps/api/core'
import { invokeSafe, type KlinePoint, type MinutePoint } from './stock'

export type CryptoMarketType = 'spot' | 'um'
export type CryptoKlineInterval = '1m' | '5m' | '15m' | '1h' | '4h' | '1d'

export interface CryptoQuote {
  id: string
  symbol: string
  baseAsset: string
  quoteAsset: string
  marketType: CryptoMarketType
  price: number
  change: number
  changePercent: number
  high24h: number
  low24h: number
  volume24h: number
  quoteVolume24h: number
  markPrice?: number | null
  indexPrice?: number | null
  fundingRate?: number | null
  nextFundingTime?: number | null
  time: string
}

export interface CryptoSearchResult {
  id: string
  symbol: string
  name: string
  marketType: CryptoMarketType
  baseAsset: string
  quoteAsset: string
}

export interface CryptoKlinePoint {
  time: string
  open: number
  close: number
  high: number
  low: number
  volume: number
}

export interface CryptoOrderLevel {
  price: number
  quantity: number
}

export interface CryptoOrderBook {
  bids: CryptoOrderLevel[]
  asks: CryptoOrderLevel[]
}

export interface UsExtendedQuote {
  price: number
  change: number
  changePercent: number
  tag: 'pre' | 'after' | string
  time: string
}

export interface UsStockQuote {
  code: string
  fullCode: string
  name: string
  englishName: string
  exchange: string
  assetClass: string
  price: number
  change: number
  changePercent: number
  high: number
  low: number
  open: number
  prevClose: number
  volume: number
  amount: number
  turnoverRate: number
  totalMarketCap: number
  time: string
  extendedPrice?: number | null
  extended?: UsExtendedQuote | null
}

export interface UsStockSearchResult {
  code: string
  fullCode: string
  name: string
  market: string
}

export interface UsKlinePayload {
  points: KlinePoint[]
  extended?: UsExtendedQuote | null
}

export async function searchCrypto(keyword: string, markets: CryptoMarketType[]): Promise<CryptoSearchResult[]> {
  if (!keyword.trim() || !markets.length) return []
  return invokeSafe('search_crypto', { keyword, markets }, [])
}

export async function fetchCryptoQuotes(ids: string[]): Promise<CryptoQuote[]> {
  if (ids.length === 0) return []
  return invoke<CryptoQuote[]>('fetch_crypto_quotes', { ids })
}

export async function fetchCryptoKlines(
  id: string,
  interval: CryptoKlineInterval = '15m',
  limit = 100
): Promise<CryptoKlinePoint[]> {
  return invokeSafe('fetch_crypto_klines', { id, interval, limit }, [])
}

export async function fetchCryptoDepth(id: string): Promise<CryptoOrderBook> {
  return invokeSafe('fetch_crypto_depth', { id }, { bids: [], asks: [] })
}

export async function searchUsStocks(keyword: string): Promise<UsStockSearchResult[]> {
  if (!keyword.trim()) return []
  return invokeSafe('search_us_stocks', { keyword }, [])
}

export async function fetchUsStocks(codes: string[]): Promise<UsStockQuote[]> {
  if (codes.length === 0) return []
  return invoke<UsStockQuote[]>('fetch_us_stocks', { codes })
}

export async function fetchUsMinute(code: string): Promise<MinutePoint[]> {
  return invokeSafe('fetch_us_minute', { code }, [])
}

export async function fetchUsKline(code: string, ktype: 'day' | 'week' | 'month' = 'day'): Promise<UsKlinePayload> {
  return invokeSafe('fetch_us_kline', { code, ktype }, { points: [] })
}
