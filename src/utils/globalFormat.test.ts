import { describe, expect, it } from 'vitest'
import {
  formatCryptoCompactVolume,
  formatCryptoPairName,
  formatCryptoPrice,
  formatFundingCountdown,
  formatFundingRate,
  formatUsdCompact,
  formatUsdMarketCapYi
} from './globalFormat'

describe('globalFormat helpers', () => {
  it('区分欧元现货与不同计价币的永续合约', () => {
    expect(formatCryptoPairName({ marketType: 'spot', baseAsset: 'BTC', quoteAsset: 'EUR' })).toBe('BTC/EUR')
    expect(formatCryptoPairName({ marketType: 'um', baseAsset: 'ETH', quoteAsset: 'USDC' })).toBe('ETH/USDC 永续')
    expect(formatCryptoPairName({ marketType: 'um', baseAsset: 'ETH', quoteAsset: 'USDT' })).toBe('ETH 永续')
  })

  it('formats crypto prices with adaptive precision', () => {
    expect(formatCryptoPrice(68450.5)).toBe('68,450.50')
    expect(formatCryptoPrice(142.35)).toBe('142.35')
    expect(formatCryptoPrice(1.2345)).toBe('1.2345')
    expect(formatCryptoPrice(0.12345)).toBe('0.12345')
    expect(formatCryptoPrice(0.00001234)).toBe('0.00001234')
    expect(formatCryptoPrice(0)).toBe('0.00')
    expect(formatCryptoPrice(null)).toBe('--')
  })

  it('formats compact crypto and USD volumes', () => {
    expect(formatCryptoCompactVolume(1_500_000_000)).toBe('1.50B')
    expect(formatCryptoCompactVolume(2_340_000)).toBe('2.34M')
    expect(formatCryptoCompactVolume(4_560)).toBe('4.56K')
    expect(formatUsdCompact(1_250_000_000)).toBe('$1.25B')
    expect(formatUsdMarketCapYi(31_500)).toBe('$3.15万亿')
    expect(formatUsdMarketCapYi(420.5)).toBe('$420.50亿')
  })

  it('formats funding rate and countdown', () => {
    expect(formatFundingRate(0.0001)).toBe('+0.0100%')
    expect(formatFundingRate(-0.00025)).toBe('-0.0250%')
    expect(formatFundingRate(null)).toBe('--')

    const now = 1_700_000_000_000
    expect(formatFundingCountdown(now + 3_725_000, now)).toBe('01:02:05')
    expect(formatFundingCountdown(now - 5_000, now)).toBe('00:00:00')
    expect(formatFundingCountdown(null, now)).toBe('--:--:--')
  })
})
