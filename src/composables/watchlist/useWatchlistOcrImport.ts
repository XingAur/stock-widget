import { ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { logError } from '../../utils/logger'
import type { SearchNotice } from '../../components/watchlist/WatchlistSearchBar.vue'

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

export function useWatchlistOcrImport(options: {
  showNotice: (type: SearchNotice['type'], text: string, durationMs?: number) => void
  clearNotice: () => void
}) {
  const importDialog = ref<{ visible: boolean; lines: string[] }>({ visible: false, lines: [] })
  let busy = false

  async function handleImportFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file || busy) return

    busy = true
    options.showNotice('info', '正在识别图片…', 0)
    try {
      const dataUrl = await readFileAsDataUrl(file)
      const lines = await Promise.race([
        invoke<string[]>('ocr_image', { imageBase64: dataUrl }),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('图片识别超时，请换小一点的截图')), 90_000)
        })
      ]) as string[]
      options.clearNotice()
      importDialog.value = { visible: true, lines }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      options.showNotice('danger', message, 4000)
      logError('图片识别失败', error)
    } finally {
      busy = false
    }
  }

  function closeImportDialog() {
    importDialog.value = { ...importDialog.value, visible: false }
  }

  function handleImported(summary: string) {
    options.showNotice('success', summary, 3000)
  }

  return {
    importDialog,
    handleImportFile,
    closeImportDialog,
    handleImported
  }
}
