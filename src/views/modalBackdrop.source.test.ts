import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
}

function cssRule(source: string, selector: string): string {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = source.match(new RegExp(`(?:^|\\n)${escapedSelector}\\s*\\{([^}]*)\\}`))
  expect(match, `missing CSS rule ${selector}`).not.toBeNull()
  return match?.[1] ?? ''
}

const cooloveCss = read('../coolove-ui/coolove-ui.css')
const baseModal = read('../components/common/BaseModal.vue')

describe('modal backdrops', () => {
  it('coolove-ui backdrop dims the window without blurring it', () => {
    const rule = cssRule(cooloveCss, '.cl-backdrop')

    expect(rule).not.toContain('backdrop-filter')
    expect(rule).toContain('background:')
  })

  it('BaseModal uses the shared contained backdrop and blocks window dragging', () => {
    expect(baseModal).toContain('class="cl-backdrop cl-backdrop--contained"')
    expect(baseModal).toContain('data-no-window-drag')
  })

  it.each([
    ['../App.vue', 'settings-overlay'],
    ['../components/UpdateDialog.vue', 'update-overlay'],
    ['../components/ImportDialog.vue', 'import-overlay'],
    ['../components/watchlist/WatchlistPositionDialog.vue', 'position-overlay'],
    ['../components/fund/FundPositionDialog.vue', 'action-overlay'],
    ['../components/fund/FundTransactionList.vue', 'action-overlay']
  ])('%s %s renders through BaseModal', (path, overlayClass) => {
    const source = read(path)
    expect(source).toContain('<BaseModal')
    expect(source).toContain(`overlay-class="${overlayClass}"`)
  })
})
