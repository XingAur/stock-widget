export interface FormattedValueParts {
  value: string
  unit: string
}

export function formatSigned(value: number): string {
  if (!Number.isFinite(value)) return '--'
  const rounded = Number(value.toFixed(2))
  if (rounded === 0) return '0.00'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}`
}

export function formatLocalDate(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

export function shortDate(date: string | undefined | null): string {
  if (!date) return '--'
  return date.length >= 10 ? date.slice(5, 10) : date
}

export function formatMoney(value: number | undefined | null, signed = false): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '--'
  const rounded = Number(value.toFixed(2))
  if (rounded === 0) return '¥0.00'
  const sign = rounded < 0 ? '-' : signed ? '+' : ''
  return `${sign}¥${Math.abs(rounded).toFixed(2)}`
}

export function formatShares(value: number | undefined | null, maxDigits = 4): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '--'
  return value.toFixed(maxDigits).replace(/\.?0+$/, '')
}

export function formatOptionalNumber(value: number | undefined | null, fractionDigits = 2): string {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return '--'
  }

  return value.toFixed(fractionDigits)
}

export function formatSignedOptionalPercent(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return '--'
  }

  return formatSignedPercent(value)
}

export function getSignedChangeTone(value: number | undefined | null): '' | 'up' | 'down' {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return ''
  }

  const rounded = Number(value.toFixed(2))
  return rounded === 0 ? '' : rounded > 0 ? 'up' : 'down'
}

export function formatOptionalDate(value: string | undefined | null): string {
  return value?.trim() || '--'
}

export function formatSignedPercent(value: number): string {
  if (!Number.isFinite(value)) return '--'
  const rounded = Number(value.toFixed(2))
  if (rounded === 0) return '0.00%'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}%`
}

export function formatCompactMoney(value: number, signed = false): string {
  if (!Number.isFinite(value)) return '--'

  const absoluteValue = Math.abs(value)
  const sign = value < 0 ? '-' : signed && value > 0 ? '+' : ''
  if (absoluteValue >= 100_000_000) {
    return `${sign}¥${(absoluteValue / 100_000_000).toFixed(2)}亿`
  }
  if (absoluteValue >= 10_000) {
    return `${sign}¥${(absoluteValue / 10_000).toFixed(2)}万`
  }

  return `${sign}¥${absoluteValue.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}

export function formatVolumeParts(value: number | undefined): FormattedValueParts {
  if (!value) return { value: '--', unit: '' }
  if (value >= 100000000) return { value: (value / 100000000).toFixed(2), unit: '亿手' }
  if (value >= 10000) return { value: (value / 10000).toFixed(2), unit: '万手' }
  return { value: value.toFixed(0), unit: '手' }
}

export function formatAmountParts(value: number | undefined): FormattedValueParts {
  if (!value) return { value: '--', unit: '' }
  if (value >= 100000000) return { value: (value / 100000000).toFixed(2), unit: '亿' }
  if (value >= 10000) return { value: (value / 10000).toFixed(2), unit: '万' }
  return { value: value.toFixed(0), unit: '' }
}

export function formatMarketCapParts(value: number | undefined): FormattedValueParts {
  if (!value) return { value: '--', unit: '' }
  if (value >= 1) return { value: value.toFixed(2), unit: '亿' }
  if (value >= 0.01) return { value: (value * 10000).toFixed(2), unit: '万' }
  return { value: value.toFixed(2), unit: '' }
}

export function formatVolume(value: number | undefined): string {
  const parts = formatVolumeParts(value)
  return parts.unit ? `${parts.value}<span class="stat-unit">${parts.unit}</span>` : parts.value
}

export function formatAmount(value: number | undefined): string {
  const parts = formatAmountParts(value)
  return parts.unit ? `${parts.value}<span class="stat-unit">${parts.unit}</span>` : parts.value
}

export function formatMarketCap(value: number | undefined): string {
  const parts = formatMarketCapParts(value)
  return parts.unit ? `${parts.value}<span class="stat-unit">${parts.unit}</span>` : parts.value
}

export function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return '--'
  return value.toFixed(2)
}

export function formatMA(value: number | undefined): string {
  if (value === undefined || Number.isNaN(value) || !Number.isFinite(value)) return '--'
  return value.toFixed(2)
}

export function formatOrderBookVolume(value: number | undefined): string {
  if (!value) return '--'
  if (value >= 10000) return `${(value / 10000).toFixed(2)}万`
  return value.toFixed(0)
}
