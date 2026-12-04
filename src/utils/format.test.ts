import { describe, expect, it } from 'vitest'
import {
  formatAmount,
  formatCompactMoney,
  formatLocalDate,
  formatMA,
  formatMarketCap,
  formatMoney,
  formatOrderBookVolume,
  formatPrice,
  formatShares,
  formatOptionalDate,
  formatOptionalNumber,
  formatSigned,
  getSignedChangeTone,
  formatSignedPercent,
  formatSignedOptionalPercent,
  formatVolume
} from './format'

describe('format helpers', () => {
  it('formats signed values and percentages', () => {
    expect(formatSigned(1.23)).toBe('+1.23')
    expect(formatSigned(-1.23)).toBe('-1.23')
    expect(formatSignedPercent(2.5)).toBe('+2.50%')
  })

  it('formats price and missing moving averages', () => {
    expect(formatPrice(12.345)).toBe('12.35')
    expect(formatPrice(Number.NaN)).toBe('--')
    expect(formatMA(Number.NaN)).toBe('--')
  })

  it('formats volume and amount units', () => {
    expect(formatVolume(120_000_000)).toBe('1.20<span class="stat-unit">亿手</span>')
    expect(formatVolume(12_000)).toBe('1.20<span class="stat-unit">万手</span>')
    expect(formatAmount(120_000_000)).toBe('1.20<span class="stat-unit">亿</span>')
    expect(formatMarketCap(6_500)).toBe('6500.00<span class="stat-unit">亿</span>')
  })

  it('formats order book volume in lots', () => {
    expect(formatOrderBookVolume(2300)).toBe('2300')
  })

  it('formats optional fund values safely', () => {
    expect(formatOptionalNumber(1.23456, 4)).toBe('1.2346')
    expect(formatOptionalNumber(undefined, 4)).toBe('--')
    expect(formatOptionalNumber(Number.NaN, 4)).toBe('--')
    expect(formatSignedOptionalPercent(2.345)).toBe('+2.35%')
    expect(formatSignedOptionalPercent(undefined)).toBe('--')
    expect(formatOptionalDate('2026-07-07')).toBe('2026-07-07')
    expect(formatOptionalDate('')).toBe('--')
  })

  it('keeps missing change values visually neutral', () => {
    expect(getSignedChangeTone(1.2)).toBe('up')
    expect(getSignedChangeTone(-1.2)).toBe('down')
    expect(getSignedChangeTone(0)).toBe('')
    expect(getSignedChangeTone(undefined)).toBe('')
    expect(getSignedChangeTone(null)).toBe('')
    expect(getSignedChangeTone(Number.NaN)).toBe('')
  })

  it('formats values that round to zero without a sign and with neutral color', () => {
    for (const value of [0, -0, 0.004, -0.004]) {
      expect(formatSignedPercent(value)).toBe('0.00%')
      expect(getSignedChangeTone(value)).toBe('')
    }
    expect(formatSignedPercent(-0.01)).toBe('-0.01%')
    expect(getSignedChangeTone(-0.01)).toBe('down')
  })

  it('compacts account money without losing its sign', () => {
    expect(formatCompactMoney(4542)).toBe('¥4,542.00')
    expect(formatCompactMoney(37002)).toBe('¥3.70万')
    expect(formatCompactMoney(182930, true)).toBe('+¥18.29万')
    expect(formatCompactMoney(-182930, true)).toBe('-¥18.29万')
  })

  it('formats signed money with minus before currency symbol and formats local dates', () => {
    expect(formatMoney(-123.45, true)).toBe('-¥123.45')
    expect(formatMoney(123.45, true)).toBe('+¥123.45')
    expect(formatMoney(-123.45, false)).toBe('-¥123.45')
    expect(formatMoney(0, true)).toBe('¥0.00')
    expect(formatShares(12.3400)).toBe('12.34')
    expect(formatLocalDate(new Date(2026, 6, 7, 1, 30, 0))).toBe('2026-07-07')
  })
})
