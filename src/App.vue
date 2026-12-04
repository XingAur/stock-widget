<template>
  <div class="app-shell" @mousedown="handleShellMouseDown">
    <TitleBar
      :title="assetTitle"
      :modules="settingsStore.enabledModules"
      :active-asset-type="stockStore.activeAssetType"
      @close="handleClose"
      @minimize="handleMinimize"
      @settings="openSettings"
      @toggle-asset-type="toggleAssetType"
      @select-asset-type="selectAssetType"
    />

    <main class="workspace" :class="{ 'detail-left': hasDetail && detailPosition === 'left', 'detail-right': hasDetail && detailPosition === 'right' }" :style="{ '--compact-width': `${compactWindowWidth}px` }">
      <aside class="sidebar">
        <HomeView
          v-if="stockStore.activeAssetType === 'stock' || stockStore.activeAssetType === 'fund'"
          :selected-code="selectedCode"
          @select-detail="showDetail"
        />
        <UsHomeView
          v-else-if="stockStore.activeAssetType === 'us'"
          :selected-code="selectedCode"
          @select-detail="showDetail"
        />
        <CryptoHomeView
          v-else-if="stockStore.activeAssetType === 'crypto'"
          :key="settingsStore.cryptoMarkets.join()"
          :selected-code="selectedCode"
          @select-detail="showDetail"
        />
        <MarketView v-else />
      </aside>

      <section v-if="hasDetail" class="detail-panel" :class="{ 'panel-left': detailPosition === 'left', 'panel-right': detailPosition === 'right' }">
        <DetailView
          v-if="selectedDetail?.assetType === 'stock'"
          :code="selectedCode"
          @close="closeDetail"
        />
        <FundDetailView
          v-else-if="selectedDetail?.assetType === 'fund'"
          :code="selectedCode"
          @close="closeDetail"
        />
        <UsDetailView
          v-else-if="selectedDetail?.assetType === 'us'"
          :code="selectedCode"
          @close="closeDetail"
        />
        <CryptoDetailView
          v-else-if="selectedDetail?.assetType === 'crypto'"
          :code="selectedCode"
          @close="closeDetail"
        />
      </section>
    </main>

    <BaseModal
      :visible="showSettings"
      label="应用设置"
      size="tall"
      overlay-class="settings-overlay"
      dialog-class="settings-dialog"
      @close="closeSettings"
    >
      <SettingsView @close="closeSettings" />
    </BaseModal>

    <UpdateDialog
      :info="updateInfo"
      :state="updateState"
      @close="closeUpdateDialog"
      @start-update="startUpdate"
      @open-release="openReleasePage"
    />
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent, computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { LogicalSize, PhysicalPosition } from '@tauri-apps/api/dpi'
import { currentMonitor, getCurrentWindow } from '@tauri-apps/api/window'
import { anchoredWindowX } from './utils/windowGeometry'
import BaseModal from './components/common/BaseModal.vue'
import TitleBar from './components/TitleBar.vue'
import UpdateDialog, { type UpdateCheckInfo, type UpdateDialogState } from './components/UpdateDialog.vue'
import HomeView from './views/Home.vue'
import UsHomeView from './views/UsHome.vue'
import CryptoHomeView from './views/CryptoHome.vue'
import MarketView from './views/MarketView.vue'
import { useCryptoStore } from './stores/crypto'
import { useSettingsStore } from './stores/settings'
import { useStockStore } from './stores/stock'
import { useUsStockStore } from './stores/usStock'
import type { AssetType } from './api/stock'
import { getAssetTitle, getNextAssetType } from './utils/assets'
import { flushPersistedState, isTauriRuntime } from './utils/persistence'
import { rememberWatchlistView } from './utils/market'
import { logError, logInfo } from './utils/logger'
import { startWindowDrag } from './utils/windowDrag'
import { kickWebViewPaint, onPageVisibilityChange, reloadIfAppShellMissing } from './utils/windowLifecycle'

const DetailView = defineAsyncComponent(() => import('./views/Detail.vue'))
const FundDetailView = defineAsyncComponent(() => import('./views/FundDetail.vue'))
const UsDetailView = defineAsyncComponent(() => import('./views/UsDetail.vue'))
const CryptoDetailView = defineAsyncComponent(() => import('./views/CryptoDetail.vue'))
const SettingsView = defineAsyncComponent(() => import('./views/Settings.vue'))

const stockStore = useStockStore()
const usStore = useUsStockStore()
const cryptoStore = useCryptoStore()
const settingsStore = useSettingsStore()

const COMPACT_SIZE = { width: 250, height: 480 }
const minimumWindowWidth = computed(() => settingsStore.settings.showSparklines ? COMPACT_SIZE.width : 200)
const DETAIL_WIDTH = 620
const compactWindowWidth = ref(COMPACT_SIZE.width)

interface DetailSelection {
  assetType: AssetType
  code: string
}

const selectedDetail = ref<DetailSelection | null>(null)
const selectedCode = computed(() => selectedDetail.value?.code ?? '')
const detailPosition = ref<'left' | 'right'>('right')
let activeExpansionDirection: 'left' | 'right' | null = null
let windowResizeQueue: Promise<void> = Promise.resolve()
let detailSelectionSeq = 0
const showSettings = ref(false)
const hasDetail = computed(() => Boolean(selectedDetail.value))
const assetTitle = computed(() => getAssetTitle(stockStore.activeAssetType))
let stopVisibility: (() => void) | null = null
let unlistenWindowRestored: (() => void) | null = null
let unlistenCheckUpdate: (() => void) | null = null

const updateInfo = ref<UpdateCheckInfo | null>(null)
const updateState = ref<UpdateDialogState>({
  visible: false,
  checking: false,
  downloading: false,
  error: ''
})

// 全局快捷键在 Rust 侧注册：窗口隐藏时也能响应，不依赖 WebView 事件循环
async function applyGlobalShortcuts(): Promise<void> {
  if (!isTauriRuntime()) return
  try {
    await invoke('set_global_shortcuts', {
      show: settingsStore.settings.showShortcut,
      hide: settingsStore.settings.hideShortcut
    })
  } catch (error) {
    logError('注册全局快捷键失败', error)
  }
}

async function openUpdateDialog(): Promise<void> {
  updateState.value = { visible: true, checking: true, downloading: false, error: '' }
  logInfo('开始检查更新')
  try {
    updateInfo.value = await invoke<UpdateCheckInfo>('check_update')
    logInfo(`检查更新完成：最新 v${updateInfo.value.latestVersion}`)
  } catch (error) {
    updateState.value = { visible: true, checking: false, downloading: false, error: error instanceof Error ? error.message : String(error) }
    logError('检查更新失败', error)
    return
  }
  updateState.value = { visible: true, checking: false, downloading: false, error: '' }
}

function closeUpdateDialog(): void {
  if (!updateState.value.downloading) {
    updateState.value = { ...updateState.value, visible: false }
  }
}

async function startUpdate(): Promise<void> {
  const url = updateInfo.value?.downloadUrl
  if (!url || updateState.value.downloading) {
    return
  }

  updateState.value = { ...updateState.value, downloading: true }
  try {
    const installerPath = await invoke<string>('download_update', { url })
    await invoke('run_installer', { path: installerPath })
  } catch (error) {
    updateState.value = { ...updateState.value, downloading: false, error: error instanceof Error ? error.message : String(error) }
    logError('下载/启动更新失败', error)
  }
}

async function openReleasePage(): Promise<void> {
  const url = updateInfo.value?.releaseUrl || 'https://github.com/XingAur/stock-widget/releases/latest'
  try {
    await invoke('open_release_page', { url })
    closeUpdateDialog()
  } catch (error) {
    logError('打开下载页失败', error)
  }
}
let resumeTimer: ReturnType<typeof setTimeout> | null = null

function clearResumeTimer() {
  if (resumeTimer !== null) {
    clearTimeout(resumeTimer)
    resumeTimer = null
  }
}

async function applyOverseasProxy(): Promise<void> {
  if (!isTauriRuntime()) return
  try {
    await invoke('set_overseas_proxy', {
      mode: settingsStore.settings.overseasProxyMode,
      url: settingsStore.settings.overseasProxyUrl
    })
  } catch (error) {
    logError('同步海外行情代理设置失败', error)
  }
}

function syncActiveModulePolling(assetType: AssetType): void {
  if (assetType === 'us') {
    usStore.startAutoRefresh()
    cryptoStore.stopAutoRefresh()
    return
  }
  if (assetType === 'crypto') {
    cryptoStore.startAutoRefresh()
    usStore.stopAutoRefresh()
    return
  }
  usStore.stopAutoRefresh()
  cryptoStore.stopAutoRefresh()
}

function syncResolvedTrend(assetType: AssetType): void {
  settingsStore.setResolvedTrend(assetType === 'us' || assetType === 'crypto' ? 'intl' : 'cn')
}

async function resumeAfterHidden() {
  kickWebViewPaint()
  if (reloadIfAppShellMissing()) {
    return
  }

  stockStore.startAutoRefresh()
  syncActiveModulePolling(stockStore.activeAssetType)
  if (stockStore.activeAssetType === 'us') {
    await usStore.refreshAll()
  } else if (stockStore.activeAssetType === 'crypto') {
    await cryptoStore.refreshAll()
  } else {
    await stockStore.refreshAll()
  }
}

function scheduleResume() {
  clearResumeTimer()
  resumeTimer = setTimeout(() => {
    resumeTimer = null
    void resumeAfterHidden()
  }, 80)
}

function openSettings() {
  showSettings.value = true
}

function closeSettings() {
  showSettings.value = false
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (showSettings.value || updateState.value.visible) return
  if (hasDetail.value && !document.querySelector('[role="dialog"]')) {
    event.preventDefault()
    void closeDetail()
  }
}

function handleShellMouseDown(event: MouseEvent) {
  if (showSettings.value || updateState.value.visible) {
    return
  }
  void startWindowDrag(event)
}

function showDetail(selection: DetailSelection) {
  void openDetail(selection)
}

function handleAssetTypeChange(assetType: AssetType) {
  if (selectedDetail.value && selectedDetail.value.assetType !== assetType) {
    void closeDetail()
  }
}

function toggleAssetType() {
  const nextAssetType = getNextAssetType(stockStore.activeAssetType, settingsStore.enabledModules)
  stockStore.setActiveAssetType(nextAssetType)
}

function selectAssetType(nextAssetType: AssetType) {
  stockStore.setActiveAssetType(nextAssetType)
}

async function determineDetailPosition(requiredLogicalWidth = DETAIL_WIDTH): Promise<'left' | 'right'> {
  try {
    const appWindow = getCurrentWindow()
    const scaleFactor = await appWindow.scaleFactor()
    const position = await appWindow.outerPosition()
    const size = await appWindow.outerSize()
    const windowLeftEdge = position.x
    const windowRightEdge = position.x + size.width
    const monitor = await currentMonitor()
    const monitorLeft = monitor?.workArea.position.x ?? 0
    const monitorRight = monitor ? monitor.workArea.position.x + monitor.workArea.size.width : Number.POSITIVE_INFINITY
    const requiredWidth = new LogicalSize(requiredLogicalWidth, 0).toPhysical(scaleFactor).width

    const rightAvailable = monitorRight - windowRightEdge
    const leftAvailable = windowLeftEdge - monitorLeft

    if (rightAvailable >= requiredWidth) {
      return 'right'
    }

    if (leftAvailable >= requiredWidth) {
      return 'left'
    }

    return rightAvailable >= leftAvailable ? 'right' : 'left'
  } catch {
    return 'right'
  }
}

async function openDetail(selection: DetailSelection) {
  if (!selection.code) {
    return
  }
  const seq = ++detailSelectionSeq

  if (
    selectedDetail.value?.assetType === selection.assetType
    && selectedDetail.value.code === selection.code
  ) {
    await closeDetail()
    return
  }

  if (hasDetail.value) {
    selectedDetail.value = selection
    return
  }

  const nextDetailPosition = await determineDetailPosition()
  if (seq !== detailSelectionSeq || stockStore.activeAssetType !== selection.assetType) return
  detailPosition.value = nextDetailPosition
  selectedDetail.value = selection
  await syncWindowSize(true, nextDetailPosition)
}

async function closeDetail() {
  detailSelectionSeq += 1
  if (!selectedDetail.value) return
  const closingPosition = detailPosition.value
  selectedDetail.value = null
  await syncWindowSize(false, closingPosition)
}

async function syncWindowSize(
  nextHasDetail = hasDetail.value,
  targetDetailPosition = detailPosition.value
) {
  windowResizeQueue = windowResizeQueue.then(async () => {
    try {
      // 普通页面切换不改尺寸；只有真正展开/收起详情才操作窗口。
      if (nextHasDetail ? activeExpansionDirection !== null || !hasDetail.value : activeExpansionDirection === null) return
      const appWindow = getCurrentWindow()
      await appWindow.setMinSize(new LogicalSize(minimumWindowWidth.value, COMPACT_SIZE.height))
      const scaleFactor = await appWindow.scaleFactor()
      const currentSize = await appWindow.innerSize()
      const currentLogicalSize = currentSize.toLogical(scaleFactor)
      if (nextHasDetail) compactWindowWidth.value = currentLogicalSize.width
      const targetWidth = compactWindowWidth.value + (nextHasDetail ? DETAIL_WIDTH : 0)
      const currentPosition = await appWindow.outerPosition()
      const targetPhysicalWidth = new LogicalSize(targetWidth, currentLogicalSize.height).toPhysical(scaleFactor).width
      const widthDelta = targetPhysicalWidth - currentSize.width
      const direction = !nextHasDetail
        ? activeExpansionDirection ?? targetDetailPosition
        : targetDetailPosition
      const targetX = anchoredWindowX(currentPosition.x, currentSize.width, targetPhysicalWidth, direction)
      // 收起时先缩小，避免把尚未收起的大窗暂时移出屏幕。
      if (widthDelta < 0) {
        await appWindow.setSize(new LogicalSize(targetWidth, currentLogicalSize.height))
      }
      if (targetX !== currentPosition.x) {
        await appWindow.setPosition(new PhysicalPosition(targetX, currentPosition.y))
      }
      if (widthDelta >= 0) {
        await appWindow.setSize(new LogicalSize(targetWidth, currentLogicalSize.height))
      }
      activeExpansionDirection = nextHasDetail ? direction : null
    } catch (error) {
      console.error('Sync window size error:', error)
    }
  })
  await windowResizeQueue
}

function syncMinimumWindowSize(): Promise<void> {
  windowResizeQueue = windowResizeQueue.then(async () => {
    try {
      const appWindow = getCurrentWindow()
      const scale = await appWindow.scaleFactor()
      const size = await appWindow.innerSize()
      const logicalSize = size.toLogical(scale)
      const minWidth = minimumWindowWidth.value
      const expanded = activeExpansionDirection !== null
      const requiredWidth = minWidth + (expanded ? DETAIL_WIDTH : 0)
      if (expanded) compactWindowWidth.value = Math.max(compactWindowWidth.value, minWidth)
      await appWindow.setMinSize(new LogicalSize(minWidth, COMPACT_SIZE.height))
      // 开启折线时只放大不足的宽度；关闭折线仅解除限制，由用户决定缩到多窄。
      if (logicalSize.width < requiredWidth) {
        const position = await appWindow.outerPosition()
        const targetPhysicalWidth = new LogicalSize(requiredWidth, logicalSize.height).toPhysical(scale).width
        const targetX = anchoredWindowX(position.x, size.width, targetPhysicalWidth, activeExpansionDirection ?? 'right')
        if (targetX !== position.x) await appWindow.setPosition(new PhysicalPosition(targetX, position.y))
        await appWindow.setSize(new LogicalSize(requiredWidth, logicalSize.height))
      }
    } catch (error) {
      console.error('Sync minimum window size error:', error)
    }
  })
  return windowResizeQueue
}

async function handleClose() {
  void flushPersistedState()
  try {
    await invoke('close_window')
  } catch (error) {
    console.error('Close window error:', error)
  }
}

async function handleMinimize() {
  void flushPersistedState()
  const command = settingsStore.settings.minimizeToTray ? 'minimize_to_tray' : 'minimize_window'

  try {
    await invoke(command)
  } catch (error) {
    console.error('Minimize window error:', error)
  }
}

watch(() => stockStore.activeAssetType, (nextAssetType) => {
  detailSelectionSeq += 1
  rememberWatchlistView(nextAssetType)
  syncResolvedTrend(nextAssetType)
  syncActiveModulePolling(nextAssetType)
  handleAssetTypeChange(nextAssetType)
})

watch(
  () => [settingsStore.settings.overseasProxyMode, settingsStore.settings.overseasProxyUrl],
  () => {
    void applyOverseasProxy()
  }
)

watch(() => settingsStore.settings.showSparklines, () => {
  void syncMinimumWindowSize()
})

watch(
  () => [settingsStore.settings.showShortcut, settingsStore.settings.hideShortcut],
  () => {
    void applyGlobalShortcuts()
  }
)

watch(() => [...stockStore.watchList], (watchList) => {
  if (selectedDetail.value?.assetType !== 'stock') {
    return
  }

  if (!watchList.includes(selectedCode.value)) {
    void closeDetail()
  }
})

watch(() => [...stockStore.fundWatchList], (fundWatchList) => {
  if (selectedDetail.value?.assetType !== 'fund') {
    return
  }

  if (!fundWatchList.includes(selectedCode.value)) {
    void closeDetail()
  }
})

watch(() => [...usStore.watchList], (usWatchList) => {
  if (selectedDetail.value?.assetType !== 'us') {
    return
  }

  if (!usWatchList.includes(selectedCode.value)) {
    void closeDetail()
  }
})

watch(() => [...cryptoStore.watchList], (cryptoWatchList) => {
  if (selectedDetail.value?.assetType !== 'crypto') {
    return
  }

  if (!cryptoWatchList.includes(selectedCode.value)) {
    void closeDetail()
  }
})

onMounted(async () => {
  window.addEventListener('keydown', handleGlobalKeydown)
  await settingsStore.load()
  await applyGlobalShortcuts()
  await applyOverseasProxy()
  await syncMinimumWindowSize()
  try {
    await invoke('set_always_on_top', { enabled: settingsStore.settings.alwaysOnTop })
  } catch (error) {
    console.error('Apply always on top setting error:', error)
  }
  await stockStore.init()
  syncResolvedTrend(stockStore.activeAssetType)
  syncActiveModulePolling(stockStore.activeAssetType)

  stopVisibility = onPageVisibilityChange((visible) => {
    if (!visible) {
      clearResumeTimer()
      stockStore.stopAutoRefresh()
      usStore.stopAutoRefresh()
      cryptoStore.stopAutoRefresh()
      return
    }

    scheduleResume()
  })

  if (isTauriRuntime()) {
    try {
      unlistenWindowRestored = await getCurrentWindow().listen('window-restored', () => {
        scheduleResume()
      })
    } catch (error) {
      console.error('Listen window-restored error:', error)
    }
    try {
      unlistenCheckUpdate = await getCurrentWindow().listen('tray-check-update', () => {
        void openUpdateDialog()
      })
    } catch (error) {
      logError('注册检查更新监听失败', error)
    }
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
  stopVisibility?.()
  unlistenWindowRestored?.()
  unlistenCheckUpdate?.()
  clearResumeTimer()
  stockStore.stopAutoRefresh()
  usStore.stopAutoRefresh()
  cryptoStore.stopAutoRefresh()
})
</script>

<style scoped>
.app-shell {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* 整个窗口只有 #app 一层玻璃（.cl-window），内部区域不再叠加底色 */
.workspace {
  flex: 1;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: row;
  overflow: hidden;
}

.workspace.detail-left {
  flex-direction: row-reverse;
}

.sidebar {
  height: 100%;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.workspace.detail-left .sidebar,
.workspace.detail-right .sidebar {
  flex: 0 0 var(--compact-width);
}

.workspace.detail-right .sidebar {
  border-right: 1px solid var(--divider-color);
}

.workspace.detail-left .sidebar {
  border-left: 1px solid var(--divider-color);
}

.detail-panel {
  height: 100%;
  flex: 1 1 auto;
  min-width: 620px;
}

@media (max-width: 860px) {
  .workspace {
    position: relative;
    display: block;
  }

  .sidebar {
    width: 100%;
    min-width: 0;
    flex: none;
  }

  .workspace.detail-left .sidebar,
  .workspace.detail-right .sidebar {
    border: none;
    flex: none;
  }

  /* 窄窗口里详情盖在列表上，需要一层底色遮住下面的卡片 */
  .detail-panel {
    position: absolute;
    inset: 0;
    min-width: 0;
    background: var(--solid-bg);
  }
}
</style>
