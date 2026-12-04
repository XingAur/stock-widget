import type { Page } from '@playwright/test'

/**
 * 在浏览器里模拟 Tauri 运行时：提供 __TAURI_INTERNALS__.invoke。
 * persist_app_state 的内容写入真实 localStorage（key 隔离），
 * reload 后依然存在，从而可以模拟"退出程序再打开"。
 */
export const MOCK_PERSIST_KEY = '__e2e_persisted_state__'

export function tauriStock(code: string, name: string, price = 10.12) {
  return {
    code,
    name,
    price,
    change: 0.22,
    changePercent: 2.22,
    high: price * 1.02,
    low: price * 0.98,
    open: price,
    prevClose: price - 0.2,
    volume: 123456,
    amount: 7890.5,
    time: '2026-09-16 15:00:00',
    totalMarketCap: 3200,
    circulationMarketCap: 6500,
    turnoverRate: 1.23,
    volumeRatio: 0.88,
    orderBook: {
      bids: [{ price: price - 0.02, volume: 100 }],
      asks: [{ price: price + 0.02, volume: 200 }]
    }
  }
}

export const initScript = `
  const PERSIST_KEY = ${JSON.stringify(MOCK_PERSIST_KEY)};
  const state = {
    calls: [],
    cryptoRequests: [],
    commandDelays: {},
    missingCryptoIds: [],
    dragCount: 0,
    stocks: [],
    windowBounds: { x: 1560, y: 128, width: 350, height: 600, scale: 1.25 }
  };
  state.stocks = ${JSON.stringify([tauriStock('600000', '浦发银行'), tauriStock('000001', '平安银行', 12), tauriStock('600030', '中信证券', 22.69)])};
  const customStocks = window.localStorage.getItem('__e2e_stock_quotes__');
  if (customStocks) state.stocks = JSON.parse(customStocks);

  function stockByCode(code) {
    return state.stocks.filter(function (stock) { return stock.code === code; });
  }

  function lastPersisted() {
    try {
      return window.localStorage.getItem(PERSIST_KEY);
    } catch (error) {
      return null;
    }
  }

  window.__e2eState = state;

  window.__TAURI_INTERNALS__ = {
    metadata: {
      currentWindow: { label: 'main' },
      currentWebview: { windowLabel: 'main', label: 'main' },
      windows: [{ label: 'main' }],
      webviews: [{ windowLabel: 'main', label: 'main' }]
    },
    invoke: async function (cmd, args) {
      state.calls.push(cmd);
      if (cmd.includes('crypto')) state.cryptoRequests.push({ cmd, ...args });
      const delay = state.commandDelays[cmd];
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      switch (cmd) {
        case 'plugin:window|scale_factor':
          return state.windowBounds.scale;
        case 'plugin:window|outer_position':
          return { x: state.windowBounds.x, y: state.windowBounds.y };
        case 'plugin:window|inner_size':
        case 'plugin:window|outer_size':
          return { width: state.windowBounds.width, height: state.windowBounds.height };
        case 'plugin:window|current_monitor':
          return { name: 'test monitor', scaleFactor: state.windowBounds.scale, position: {x: 0, y: 0}, size: {width: 1920, height: 1080}, workArea: {position: {x: 0, y: 0}, size: {width: 1920, height: 1040}} };
        case 'plugin:window|set_min_size': {
          const value = JSON.parse(JSON.stringify(args.value));
          state.windowMinimum = value.Logical || value.Physical;
          return null;
        }
        case 'plugin:window|set_size': {
          const value = JSON.parse(JSON.stringify(args.value));
          const size = value.Logical || value.Physical;
          const scale = value.Logical ? state.windowBounds.scale : 1;
          state.windowBounds.width = Math.round(size.width * scale);
          state.windowBounds.height = Math.round(size.height * scale);
          return null;
        }
        case 'plugin:window|set_position': {
          const value = JSON.parse(JSON.stringify(args.value));
          const position = value.Physical || value.Logical;
          const scale = value.Logical ? state.windowBounds.scale : 1;
          state.windowBounds.x = Math.round(position.x * scale);
          state.windowBounds.y = Math.round(position.y * scale);
          return null;
        }
        case 'load_app_state':
          return lastPersisted();
        case 'persist_app_state':
          try {
            window.localStorage.setItem(PERSIST_KEY, args.state);
          } catch (error) {}
          return null;
        case 'start_drag':
          state.dragCount += 1;
          return null;
        case 'set_always_on_top':
        case 'close_window':
        case 'minimize_window':
        case 'minimize_to_tray':
          return null;
        case 'fetch_stocks':
          return (args.codes || []).flatMap(function (code) { return stockByCode(code); });
        case 'search_stock': {
          const keyword = String(args.keyword).trim();
          return state.stocks.filter(stock => stock.code.includes(keyword) || stock.name.includes(keyword))
            .map(stock => ({ code: stock.code, name: stock.name, market: stock.code.startsWith('6') ? '上海' : '深圳' }));
        }
        case 'search_funds': {
          const keyword = String(args.keyword || '');
          if (keyword.includes('白酒') || keyword === '161725') {
            return [{ code: '161725', name: '招商中证白酒指数(LOF)A', type: '指数型' }];
          }
          return [];
        }
        case 'fetch_funds': {
          const fundDb = JSON.parse(window.localStorage.getItem('__e2e_fund_quotes__') || 'null') || [
            { code: '161725', name: '招商中证白酒指数(LOF)A', nav: 0.85, navDate: '2026-09-22', changePercent: 1.2, estimateNav: null, estimateChangePercent: null, estimateTime: '', sector: '白酒' }
          ];
          const wanted = (args.codes || []).map(String);
          return fundDb.filter((fund) => wanted.includes(fund.code));
        }
        case 'fetch_fund_history': {
          const customFunds = JSON.parse(window.localStorage.getItem('__e2e_fund_quotes__') || 'null');
          const fund = customFunds && customFunds.find(function (item) { return item.code === args.code; });
          if (fund) return Array.from({length: 21}, function (_, index) {
            const nav = fund.nav * (1.02 - index * 0.001 + Math.sin(index * 0.65) * 0.004 * (1 - index / 20));
            return {date: '2026-09-' + String(index + 2).padStart(2, '0'), nav: nav, accumulatedNav: nav, changePercent: 0};
          });
          return [{date: '2026-09-20', nav: 0.8, accumulatedNav: 0.8, changePercent: 0}, {date: '2026-09-21', nav: 0.82, accumulatedNav: 0.82, changePercent: 2.5}, {date: '2026-09-22', nav: 0.85, accumulatedNav: 0.85, changePercent: 3.66}];
        }
        case 'fetch_index_history':
          return ['2026-09-20', '2026-09-21', '2026-09-22'].map(function (time, index) { return {time: time, open: 100 + index, close: 100 + index, high: 102 + index, low: 98 + index, volume: 1000}; });
        case 'open_release_page':
          return null;
        case 'append_log':
          return null;
        case 'check_update':
          return {
            currentVersion: '9.9.9',
            latestVersion: '9.9.9',
            hasUpdate: false,
            releaseUrl: '',
            downloadUrl: null,
            notes: ''
          };
        case 'ocr_image':
          state.ocrCalls = (state.ocrCalls || 0) + 1;
          return [
            '中 600030 12,254.00 +6,553.80 +54.96% 22.69 540股',
            '浦发银行 600000 8,800.00 +120.00',
            '招商中证白酒指数(LOF)A 2,254.00 25.92% 11.08%'
          ];
        case 'fetch_minute_data': {
          const quote = customStocks && state.stocks.find(function (stock) { return stock.code === args.code; });
          if (quote) return Array.from({length: 60}, function (_, index) {
            const progress = index / 59;
            const price = quote.prevClose + (quote.price - quote.prevClose) * progress + Math.sin(index * 1.3) * quote.prevClose * 0.0015 * (1 - progress);
            const minute = 570 + index;
            return {time: String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0'), price: price, volume: 100, averagePrice: quote.prevClose + (quote.price - quote.prevClose) * progress / 2};
          });
          return [
            { time: '09:30', price: 10, volume: 100, averagePrice: 10 },
            { time: '09:31', price: 10.1, volume: 30, averagePrice: 10.05 }
          ];
        }
        case 'fetch_move_kline':
        case 'fetch_kline_data': {
          var klineCode = String(args && args.code ? args.code : '');
          var isIndex = /^(sh|sz|bj)(000|399|899)/.test(klineCode);
          var tradingDates = [];
          var klineCursor = new Date(2026, 10, 16);
          if (cmd === 'fetch_move_kline') klineCursor = new Date(2026, 8, 16);
          while (tradingDates.length < 80) {
            if (klineCursor.getDay() !== 0 && klineCursor.getDay() !== 6) {
              tradingDates.unshift(
                klineCursor.getFullYear() + '-' + String(klineCursor.getMonth() + 1).padStart(2, '0') + '-' + String(klineCursor.getDate()).padStart(2, '0')
              );
            }
            klineCursor.setDate(klineCursor.getDate() - 1);
          }
          return tradingDates.map(function (date, index) {
            var close = Number((isIndex ? 3400 + index * 2 : 8 + index * 0.03).toFixed(2));
            return { time: date, open: close, close: close, high: close, low: close, volume: 1000, turnoverRate: 0.6 };
          });
        }
        case 'fetch_indices':
          return [];
        case 'fetch_global_indices': {
          const nowText = new Date(Date.now() + 8 * 3600 * 1000)
            .toISOString()
            .slice(0, 19)
            .replace('T', ' ');
          const marketIndices = {
            cn: [
              { code: 'sh000001', name: '上证指数', price: 3342.66, change: 40.12, changePercent: 1.21, time: nowText },
              { code: 'sz399001', name: '深证成指', price: 10560.44, change: -80.1, changePercent: -0.75, time: nowText }
            ],
            hk: [
              { code: 'hkHSI', name: '恒生指数', price: 24890.3, change: 120.5, changePercent: 0.49, time: nowText }
            ],
            us: [
              { code: 'usDJI', name: '道琼斯', price: 51936.76, change: 368.2, changePercent: 0.71, time: nowText }
            ],
            world: [
              { code: 'N225', name: '日经225', price: 65018.95, change: 884.11, changePercent: 1.38, time: nowText },
              { code: 'KS11', name: '韩国KOSPI', price: 7117.18, change: 109.4, changePercent: 1.56, time: nowText }
            ],
            sectors: [
              { code: 'BK1127', name: 'AI芯片', price: 1944.81, change: 58.5, changePercent: 3.1, time: nowText, gainCount: 86, loseCount: 4 },
              { code: 'BK0476', name: '算力', price: 2210.5, change: 45.2, changePercent: 2.61, time: nowText, gainCount: 60, loseCount: 10 }
            ],
            'industry-sectors': [
              { code: 'BK0475', name: '银行', price: 2210.5, change: 22.1, changePercent: 1.01, time: nowText, gainCount: 38, loseCount: 4 },
              { code: 'BK1036', name: '半导体', price: 5310.2, change: 159.3, changePercent: 3.1, time: nowText, gainCount: 180, loseCount: 20 }
            ],
            'us-sectors': [
              { code: 'XLK', name: '科技', price: 194.85, change: 5.47, changePercent: 2.89, time: nowText },
              { code: 'XLE', name: '能源', price: 62.46, change: -1.47, changePercent: -2.3, time: nowText }
            ]
          };
          state.marketCalls = state.marketCalls || [];
          state.marketCalls.push(args.market);
          return marketIndices[args.market] || [];
        }
        case 'set_global_shortcuts':
          state.shortcutCalls = state.shortcutCalls || [];
          state.shortcutCalls.push(args);
          return null;
        case 'set_overseas_proxy':
          state.proxyCalls = state.proxyCalls || [];
          state.proxyCalls.push(args);
          return null;
        case 'search_crypto': {
          const kw = String(args.keyword || '').trim().toUpperCase();
          const base = kw.replace(/USDT$/, '') || 'BTC';
          const catalog = [
            { id: 'bn-spot:BTCUSDT', symbol: 'BTCUSDT', name: 'BTC/USDT 现货', marketType: 'spot', baseAsset: 'BTC', quoteAsset: 'USDT' },
            { id: 'bn-um:BTCUSDT', symbol: 'BTCUSDT', name: 'BTCUSDT 永续', marketType: 'um', baseAsset: 'BTC', quoteAsset: 'USDT' },
            { id: 'bn-spot:ETHUSDT', symbol: 'ETHUSDT', name: 'ETH/USDT 现货', marketType: 'spot', baseAsset: 'ETH', quoteAsset: 'USDT' },
            { id: 'bn-um:ETHUSDT', symbol: 'ETHUSDT', name: 'ETHUSDT 永续', marketType: 'um', baseAsset: 'ETH', quoteAsset: 'USDT' },
            { id: 'bn-spot:SOLUSDT', symbol: 'SOLUSDT', name: 'SOL/USDT 现货', marketType: 'spot', baseAsset: 'SOL', quoteAsset: 'USDT' },
            { id: 'bn-um:SOLUSDT', symbol: 'SOLUSDT', name: 'SOLUSDT 永续', marketType: 'um', baseAsset: 'SOL', quoteAsset: 'USDT' }
          ];
          return catalog.filter(item => (args.markets || []).includes(item.marketType) && (item.symbol.includes(base) || item.baseAsset.includes(base)));
        }
        case 'fetch_crypto_quotes': {
          const db = {
            'bn-spot:BTCUSDT': { id: 'bn-spot:BTCUSDT', symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT', marketType: 'spot', price: 68450.5, change: 1450.5, changePercent: 2.16, high24h: 69100, low24h: 66800, volume24h: 28500, quoteVolume24h: 1950000000, time: '14:30:00' },
            'bn-um:BTCUSDT': { id: 'bn-um:BTCUSDT', symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT', marketType: 'um', price: 68468.2, change: 1468.2, changePercent: 2.19, high24h: 69120, low24h: 66790, volume24h: 142000, quoteVolume24h: 9720000000, markPrice: 68465.1, indexPrice: 68452.0, fundingRate: 0.0001, nextFundingTime: Date.now() + 3665000, time: '14:30:00' },
            'bn-spot:ETHUSDT': { id: 'bn-spot:ETHUSDT', symbol: 'ETHUSDT', baseAsset: 'ETH', quoteAsset: 'USDT', marketType: 'spot', price: 2450.2, change: -35.8, changePercent: -1.44, high24h: 2510, low24h: 2410, volume24h: 182000, quoteVolume24h: 446000000, time: '14:30:00' },
            'bn-um:ETHUSDT': { id: 'bn-um:ETHUSDT', symbol: 'ETHUSDT', baseAsset: 'ETH', quoteAsset: 'USDT', marketType: 'um', price: 2451.0, change: -35.0, changePercent: -1.41, high24h: 2512, low24h: 2408, volume24h: 620000, quoteVolume24h: 1519000000, markPrice: 2450.8, indexPrice: 2450.1, fundingRate: 0.00008, nextFundingTime: Date.now() + 3665000, time: '14:30:00' },
            'bn-spot:SOLUSDT': { id: 'bn-spot:SOLUSDT', symbol: 'SOLUSDT', baseAsset: 'SOL', quoteAsset: 'USDT', marketType: 'spot', price: 158.4, change: 6.2, changePercent: 4.07, high24h: 160.1, low24h: 150.5, volume24h: 3200000, quoteVolume24h: 506000000, time: '14:30:00' },
            'bn-um:SOLUSDT': { id: 'bn-um:SOLUSDT', symbol: 'SOLUSDT', baseAsset: 'SOL', quoteAsset: 'USDT', marketType: 'um', price: 158.55, change: 6.35, changePercent: 4.17, high24h: 160.3, low24h: 150.4, volume24h: 9800000, quoteVolume24h: 1553000000, markPrice: 158.5, indexPrice: 158.42, fundingRate: 0.00012, nextFundingTime: Date.now() + 3665000, time: '14:30:00' }
          };
          return (args.ids || []).filter(id => !state.missingCryptoIds.includes(id)).map(id => db[id]).filter(Boolean);
        }
        case 'fetch_crypto_klines': {
          const basePrice = String(args.id || '').includes('BTC') ? 68000 : String(args.id || '').includes('SOL') ? 155 : 2450;
          return Array.from({ length: 30 }, (_, i) => {
            const p = Number((basePrice * (0.99 + i * 0.0008)).toFixed(2));
            return { time: '09-' + String(i + 1).padStart(2, '0') + ' 12:00', open: p * 0.999, close: p, high: p * 1.003, low: p * 0.997, volume: 120 + i * 5 };
          });
        }
        case 'fetch_crypto_depth': {
          const basePrice = String(args.id || '').includes('BTC') ? 68468 : 2450;
          return {
            bids: [0, 1, 2, 3, 4].map(i => ({ price: basePrice - (i + 1) * 0.5, quantity: 1.2 + i * 0.4 })),
            asks: [0, 1, 2, 3, 4].map(i => ({ price: basePrice + (i + 1) * 0.5, quantity: 0.9 + i * 0.35 }))
          };
        }
        case 'search_us_stocks': {
          const kw = String(args.keyword || '').trim().toUpperCase();
          const catalog = [
            { code: 'NVDA', fullCode: 'NVDA.OQ', name: '英伟达', market: 'NASDAQ' },
            { code: 'AAPL', fullCode: 'AAPL.OQ', name: '苹果', market: 'NASDAQ' },
            { code: 'QQQ', fullCode: 'QQQ.OQ', name: '纳指100ETF', market: 'ETF' },
            { code: 'TSLA', fullCode: 'TSLA.OQ', name: '特斯拉', market: 'NASDAQ' }
          ];
          return catalog.filter(item => item.code.includes(kw) || item.name.includes(args.keyword || ''));
        }
        case 'fetch_us_stocks': {
          const db = {
            NVDA: { code: 'NVDA', fullCode: 'NVDA.OQ', name: '英伟达', englishName: 'NVIDIA Corp', exchange: 'NASDAQ', assetClass: 'GP', price: 138.6, change: 3.45, changePercent: 2.55, high: 139.8, low: 135.1, open: 136.0, prevClose: 135.15, volume: 48200000, amount: 6680000000, turnoverRate: 1.95, totalMarketCap: 33900, time: '2026-09-16 16:00:00' },
            AAPL: { code: 'AAPL', fullCode: 'AAPL.OQ', name: '苹果', englishName: 'Apple Inc', exchange: 'NASDAQ', assetClass: 'GP', price: 228.4, change: -1.1, changePercent: -0.48, high: 230.0, low: 227.5, open: 229.2, prevClose: 229.5, volume: 32100000, amount: 7330000000, turnoverRate: 0.21, totalMarketCap: 34800, time: '2026-09-16 16:00:00' },
            QQQ: { code: 'QQQ', fullCode: 'QQQ.OQ', name: '纳指100ETF', englishName: 'Invesco QQQ Trust', exchange: 'NASDAQ', assetClass: 'GP-ETF', price: 486.2, change: 4.1, changePercent: 0.85, high: 487.5, low: 482.3, open: 483.0, prevClose: 482.1, volume: 21000000, amount: 10210000000, turnoverRate: 0.55, totalMarketCap: 2900, time: '2026-09-16 16:00:00' },
            TSLA: { code: 'TSLA', fullCode: 'TSLA.OQ', name: '特斯拉', englishName: 'Tesla Inc', exchange: 'NASDAQ', assetClass: 'GP', price: 254.3, change: 8.9, changePercent: 3.63, high: 256.0, low: 245.5, open: 247.0, prevClose: 245.4, volume: 65000000, amount: 16500000000, turnoverRate: 2.04, totalMarketCap: 8100, time: '2026-09-16 16:00:00' }
          };
          return (args.codes || []).map(c => db[String(c).toUpperCase()]).filter(Boolean);
        }
        case 'fetch_us_minute':
          return [
            { time: '09:30', price: 136.0, volume: 1000, averagePrice: 136.0 },
            { time: '10:00', price: 137.4, volume: 1500, averagePrice: 136.8 },
            { time: '10:30', price: 138.6, volume: 1800, averagePrice: 137.5 }
          ];
        case 'fetch_us_kline':
          return {
            points: Array.from({ length: 30 }, (_, i) => {
              const p = Number((125 + i * 0.45).toFixed(2));
              return { time: '2026-08-' + String(i + 1).padStart(2, '0'), open: p - 0.5, close: p, high: p + 0.8, low: p - 0.9, volume: 40000000 };
            }),
            extended: { price: 139.25, change: 0.65, changePercent: 0.47, tag: 'after', time: '2026-09-16 18:15:00' }
          };
        case 'plugin:window|scale_factor':
          return 1;
        case 'plugin:window|outer_position':
          return { x: 100, y: 100 };
        case 'plugin:window|outer_size':
        case 'plugin:window|inner_size':
          return { width: 280, height: 480 };
        case 'plugin:window|current_monitor':
          return {
            position: { x: 0, y: 0 },
            size: { width: 1920, height: 1080 },
            workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
            scaleFactor: 1,
            name: 'e2e'
          };
        default:
          if (cmd.indexOf('plugin:window|') === 0 || cmd.indexOf('plugin:monitor|') === 0) {
            return null;
          }
          throw new Error('unmocked command: ' + cmd);
      }
    }
  };
`

export async function installTauriMock(page: Page): Promise<void> {
  await page.addInitScript(initScript)
}

/** 等待 debounce(300ms) 后的持久化落盘，并返回解析后的应用状态。 */
export async function readPersistedAppState(page: Page): Promise<Record<string, unknown>> {
  await page.waitForFunction(
    (key) => Boolean(window.localStorage.getItem(key)),
    MOCK_PERSIST_KEY,
    { timeout: 5000 }
  )
  const raw = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    MOCK_PERSIST_KEY
  )
  return JSON.parse(raw as string)
}

/**
 * 等到持久化内容满足条件（谓词在浏览器里执行，避免与 300ms 写盘 debounce 竞态）。
 */
export async function waitForPersistedState(
  page: Page,
  predicate: (state: Record<string, unknown>) => boolean
): Promise<Record<string, unknown>> {
  await page.waitForFunction(
    ({ key, predicateSource }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) {
        return false
      }
      try {
        const state = JSON.parse(raw) as Record<string, unknown>
        // eslint-disable-next-line no-new-func
        return Function('state', `return (${predicateSource})(state)`)(state)
      } catch {
        return false
      }
    },
    { key: MOCK_PERSIST_KEY, predicateSource: predicate.toString() },
    { timeout: 5000 }
  )
  return readPersistedAppState(page)
}

/** 模拟"退出程序再打开"：刷新页面，持久化文件（localStorage 里的模拟盘）保持不变。 */
export async function simulateAppRestart(page: Page): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.app-shell')
}

export async function enableOverseasMarkets(page: Page, ...labels: string[]): Promise<void> {
  await page.getByRole('button', { name: '打开设置' }).click()
  const dialog = page.getByRole('dialog', { name: '应用设置' })
  for (const label of labels) await dialog.getByRole('checkbox', { name: label, exact: true }).check()
  await dialog.getByRole('button', { name: '关闭设置' }).click()
}
