import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const settings = readFileSync(new URL('./Settings.vue', import.meta.url), 'utf8')
const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
const baseModal = readFileSync(new URL('../components/common/BaseModal.vue', import.meta.url), 'utf8')
const importDialog = readFileSync(new URL('../components/ImportDialog.vue', import.meta.url), 'utf8')
const updateDialog = readFileSync(new URL('../components/UpdateDialog.vue', import.meta.url), 'utf8')
const watchlistPositionDialog = readFileSync(new URL('../components/watchlist/WatchlistPositionDialog.vue', import.meta.url), 'utf8')
const fundActionBar = readFileSync(new URL('../components/fund/FundActionBar.vue', import.meta.url), 'utf8')
const fundPositionDialog = readFileSync(new URL('../components/fund/FundPositionDialog.vue', import.meta.url), 'utf8')
const fundTransactionList = readFileSync(new URL('../components/fund/FundTransactionList.vue', import.meta.url), 'utf8')

describe('settings accessibility source', () => {
  it('names icon and form controls and exposes selected theme state', () => {
    expect(settings).toContain('aria-label="关闭设置"')
    expect(settings).toContain('aria-label="窗口置顶"')
    expect(settings).toContain('aria-label="开机自启"')
    expect(settings).toContain('aria-label="最小化到托盘"')
    expect(settings).toContain(':aria-pressed="settings.settings.theme === \'light\'"')
    expect(settings).toContain('aria-label="字体样式"')
    expect(settings).toContain('aria-label="背景透明度"')
  })
})

describe('position dialog accessibility source', () => {
  it('marks all overlays as modal dialogs via BaseModal', () => {
    expect(baseModal).toContain('role="dialog"')
    expect(baseModal).toContain('aria-modal="true"')
    expect(app).toContain('<BaseModal')
    expect(app).toContain('label="应用设置"')
    expect(updateDialog).toContain('<BaseModal')
    expect(importDialog).toContain('<BaseModal')
    expect(watchlistPositionDialog).toContain('<BaseModal')
    expect(fundPositionDialog).toContain('<BaseModal')
    expect(fundTransactionList).toContain('<BaseModal')
  })

  it('supports Escape and keyboard focus containment centrally in BaseModal', () => {
    expect(baseModal).toContain('focusFirstModalControl')
    expect(baseModal).toContain('trapModalFocus')
    expect(baseModal).toContain("event.key === 'Escape'")
  })
})

describe('fund detail action source', () => {
  it('uses icon components instead of text-symbol icons', () => {
    expect(fundActionBar).toContain("from 'lucide-vue-next'")
    expect(fundActionBar).not.toContain("icon: '＋'")
    expect(fundActionBar).not.toContain("icon: '•••'")
  })
})
