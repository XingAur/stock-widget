import { expect, test, type Page } from '@playwright/test'
import { enableOverseasMarkets, installTauriMock } from './tauri-mock'

type MockWindow = typeof window & {
  __e2eState: { calls: string[]; commandDelays: Record<string, number>; missingCryptoIds: string[] }
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T02:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-01T02:00:01Z'))
  await installTauriMock(page)
  await page.goto('/')
  await expect(page.getByRole('combobox')).toBeVisible()
})

async function delayResponse(page: Page, command: string) {
  await page.evaluate(cmd => {
    (window as MockWindow).__e2eState.commandDelays[cmd] = 150
  }, command)
}

async function countCalls(page: Page, command: string) {
  return page.evaluate(cmd => (window as MockWindow).__e2eState.calls.filter(call => call === cmd).length, command)
}

test('旧搜索在新词防抖期间返回时，仅新词的候选可以点击', async ({ page }) => {
  await delayResponse(page, 'search_stock')
  const input = page.getByRole('combobox')
  await input.fill('600000')
  await page.clock.runFor(220)
  expect(await countCalls(page, 'search_stock')).toBe(1)

  await input.fill('000001')
  await page.clock.runFor(150)
  expect(await countCalls(page, 'search_stock')).toBe(1)
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(page.getByRole('listbox')).toContainText('正在搜索')

  await page.clock.runFor(220)
  await page.getByRole('option', { name: /平安银行/ }).click()
  await expect(page.locator('.stock-card')).toHaveCount(1)
  await expect(page.locator('.stock-card')).toContainText('000001')
})

test('首轮行情未返回时关闭股票详情，定时和可见性刷新随之停止', async ({ page }) => {
  const input = page.getByRole('combobox')
  await input.fill('600000')
  await input.press('Enter')
  const card = page.locator('.stock-card', { hasText: '浦发银行' })
  await expect(card).toBeVisible()
  await delayResponse(page, 'fetch_stocks')
  await card.click()
  await expect(page.locator('.detail-empty')).toContainText('加载中')
  const initialCalls = await countCalls(page, 'fetch_indices')
  expect(initialCalls).toBeGreaterThan(0)

  await page.getByRole('button', { name: '关闭股票详情' }).click()
  await expect(page.locator('.detail-panel')).toHaveCount(0)
  await page.clock.runFor(150)
  await page.clock.fastForward(30_000)
  expect(await countCalls(page, 'fetch_indices')).toBe(initialCalls)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(await countCalls(page, 'fetch_indices')).toBe(initialCalls)

  await card.click()
  await page.clock.runFor(150)
  await expect(page.locator('.stock-header')).toBeVisible()
  const reopenedCalls = await countCalls(page, 'fetch_indices')
  await page.clock.fastForward(30_000)
  expect(await countCalls(page, 'fetch_indices')).toBe(reopenedCalls + 1)
})

test('基金删除持仓确认框关闭后将焦点还给更多按钮', async ({ page }) => {
  await page.locator('.app-title').click()
  const input = page.getByRole('combobox')
  await input.fill('161725')
  await input.press('Enter')
  await page.locator('.stock-card').first().click()
  const more = page.getByRole('button', { name: '更多', exact: true })
  const dialog = page.getByRole('dialog', { name: '确认删除本地持仓' })

  await more.click()
  await page.getByRole('menuitem', { name: '删除持仓' }).click()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(more).toBeFocused()

  await more.press('Enter')
  await page.getByRole('menuitem', { name: '删除持仓' }).click()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
})

async function openMarket(page: Page, label: string) {
  await enableOverseasMarkets(page, ...(label === '美股自选' ? ['美股自选'] : ['币安现货', '币安永续合约']))
  await page.setViewportSize({ width: 920, height: 640 })
  await page.locator('.app-title').click({ button: 'right' })
  await page.locator('.title-module-item', { hasText: label }).click()
}

for (const [market, command, oldTerm, newTerm, name] of [
  ['币安行情', 'search_crypto', 'BTC', 'SOL', 'SOL/USDT'],
  ['美股自选', 'search_us_stocks', '苹果', '特斯拉', '特斯拉']
]) {
  test(market + '改词后屏蔽旧候选，连续回车复用当前搜索', async ({ page }) => {
    await openMarket(page, market)
    await delayResponse(page, command)
    const input = page.getByRole('combobox')
    await input.fill(oldTerm)
    await page.clock.runFor(220)
    expect(await countCalls(page, command)).toBe(1)
    await input.fill(newTerm)
    await page.clock.runFor(150)
    await expect(page.getByRole('option')).toHaveCount(0)
    await input.press('Enter')
    await input.press('Enter')
    await page.clock.runFor(300)
    expect(await countCalls(page, command)).toBe(2)
    await expect(page.locator('.stock-card', { hasText: name })).toHaveCount(1)
    await expect(input).toHaveValue('')
  })
}

test('币安只标记缺失报价并保留上次价格，恢复后清除延迟', async ({ page }) => {
  await openMarket(page, '币安行情')
  const spot = page.locator('.stock-card', { hasText: 'BTC/USDT' })
  const futures = page.locator('.stock-card', { hasText: 'BTC 永续' })
  await expect(futures).toBeVisible()
  const lastPrice = await futures.locator('.crypto-price').innerText()
  await page.evaluate(() => { (window as MockWindow).__e2eState.missingCryptoIds = ['bn-um:BTCUSDT'] })
  await page.getByRole('button', { name: '刷新行情' }).click()
  await expect(futures.locator('.crypto-stale')).toHaveAttribute('title', /上次更新/)
  await expect(futures.locator('.crypto-price')).toHaveText(lastPrice)
  await expect(spot.locator('.crypto-stale')).toHaveCount(0)
  await expect(page.locator('.refresh-status')).toHaveAttribute('title', /部分.*BTCUSDT/)
  await page.evaluate(() => { (window as MockWindow).__e2eState.missingCryptoIds = [] })
  await page.getByRole('button', { name: '刷新行情' }).click()
  await expect(futures.locator('.crypto-stale')).toHaveCount(0)
  await expect(page.locator('.refresh-status')).toHaveCount(0)
})

test('盘口超过轮询间隔时 K 线先显示，迟到的盘口仍能更新', async ({ page }) => {
  await openMarket(page, '币安行情')
  await page.evaluate(() => { (window as MockWindow).__e2eState.commandDelays.fetch_crypto_depth = 12_000 })
  await page.locator('.stock-card', { hasText: 'BTC 永续' }).click()
  const panel = page.locator('.detail-panel')
  await expect(panel.locator('.k-candle-body')).toHaveCount(30)
  const price = panel.locator('.orderbook-price').first()
  await expect(price).toHaveText('--')
  await page.clock.fastForward(10_000)
  expect(await countCalls(page, 'fetch_crypto_depth')).toBe(1)
  await page.clock.fastForward(2_100)
  await expect(price).not.toHaveText('--')
})
