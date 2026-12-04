import { describe, expect, it } from 'vitest'
import { ASSET_MODULE_OPTIONS, getAssetTitle, getNextAssetType, isWatchlistAssetType } from './assets'

describe('asset title helpers', () => {
  it('maps active asset type to title text', () => {
    expect(getAssetTitle('stock')).toBe('A+Stock Assistant')
    expect(getAssetTitle('fund')).toBe('A+Fund Assistant')
    expect(getAssetTitle('us')).toBe('A+US Stock')
    expect(getAssetTitle('crypto')).toBe('A+Binance')
    expect(getAssetTitle('market')).toBe('A+Market')
  })

  it('cycles across stock, fund, us, and crypto modules', () => {
    expect(getNextAssetType('stock', ASSET_MODULE_OPTIONS)).toBe('fund')
    expect(getNextAssetType('fund', ASSET_MODULE_OPTIONS)).toBe('us')
    expect(getNextAssetType('us', ASSET_MODULE_OPTIONS)).toBe('crypto')
    expect(getNextAssetType('crypto', ASSET_MODULE_OPTIONS)).toBe('stock')
    expect(getNextAssetType('market', ASSET_MODULE_OPTIONS)).toBe('stock')
  })

  it('identifies watchlist asset types', () => {
    expect(isWatchlistAssetType('stock')).toBe(true)
    expect(isWatchlistAssetType('fund')).toBe(true)
    expect(isWatchlistAssetType('us')).toBe(true)
    expect(isWatchlistAssetType('crypto')).toBe(true)
    expect(isWatchlistAssetType('market')).toBe(false)
  })
})
