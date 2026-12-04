import type { AssetType } from '../api/stock'

export type WatchlistAssetType = Exclude<AssetType, 'market'>

export interface AssetModuleOption {
  type: WatchlistAssetType
  label: string
  title: string
}

export const ASSET_MODULE_OPTIONS: readonly AssetModuleOption[] = [
  { type: 'stock', label: 'A股自选', title: 'A+Stock Assistant' },
  { type: 'fund', label: '基金自选', title: 'A+Fund Assistant' },
  { type: 'us', label: '美股自选', title: 'A+US Stock' },
  { type: 'crypto', label: '币安行情', title: 'A+Binance' }
]

export function isWatchlistAssetType(value: string): value is WatchlistAssetType {
  return value === 'stock' || value === 'fund' || value === 'us' || value === 'crypto'
}

export function getAssetTitle(assetType: AssetType): string {
  if (assetType === 'market') return 'A+Market'
  return ASSET_MODULE_OPTIONS.find((item) => item.type === assetType)?.title ?? 'A+Stock Assistant'
}

export function getNextAssetType(assetType: AssetType, modules: readonly AssetModuleOption[]): AssetType {
  const index = modules.findIndex((item) => item.type === assetType)
  return modules[(index + 1) % modules.length]?.type ?? 'stock'
}
