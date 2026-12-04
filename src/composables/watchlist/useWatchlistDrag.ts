import { onUnmounted, ref, type Ref } from 'vue'
import type { AssetType } from '../../api/stock'

interface DragState {
  assetType: AssetType
  code: string
  fromIndex: number
  overIndex: number
  pointerId: number
  startX: number
  startY: number
  active: boolean
}

const DRAG_THRESHOLD = 6
const EDGE_SCROLL_ZONE = 28

export function useWatchlistDrag(options: {
  listRef: Ref<HTMLElement | null>
  onMove: (assetType: AssetType, fromIndex: number, toIndex: number) => void
  onStart?: () => void
}) {
  const dragState = ref<DragState | null>(null)
  const suppressNextCardClick = ref(false)
  let suppressClickTimer: ReturnType<typeof setTimeout> | null = null
  let dragHandleElement: HTMLElement | null = null

  function setSuppressNextCardClick() {
    suppressNextCardClick.value = true
    if (suppressClickTimer) clearTimeout(suppressClickTimer)
    suppressClickTimer = setTimeout(() => {
      suppressNextCardClick.value = false
      suppressClickTimer = null
    }, 120)
  }

  function scrollListNearEdges(clientY: number) {
    const list = options.listRef.value
    if (!list) return
    const rect = list.getBoundingClientRect()
    if (clientY < rect.top + EDGE_SCROLL_ZONE) {
      list.scrollTop -= 8
    } else if (clientY > rect.bottom - EDGE_SCROLL_ZONE) {
      list.scrollTop += 8
    }
  }

  function updateDragTargetFromPoint(clientX: number, clientY: number) {
    const state = dragState.value
    if (!state) return
    const element = document.elementFromPoint(clientX, clientY) as HTMLElement | null
    const card = element?.closest<HTMLElement>('[data-drag-card="true"]')
    if (!card || card.dataset.assetType !== state.assetType) return
    const overIndex = Number(card.dataset.index)
    if (Number.isInteger(overIndex) && overIndex !== state.overIndex) {
      dragState.value = { ...state, overIndex }
    }
  }

  function handleDragMove(event: PointerEvent) {
    const state = dragState.value
    if (!state || event.pointerId !== state.pointerId) return
    const distance = Math.hypot(event.clientX - state.startX, event.clientY - state.startY)
    if (!state.active && distance >= DRAG_THRESHOLD) {
      dragState.value = { ...state, active: true }
    }
    if (!dragState.value?.active) return
    updateDragTargetFromPoint(event.clientX, event.clientY)
    scrollListNearEdges(event.clientY)
  }

  function cleanupListeners() {
    window.removeEventListener('pointermove', handleDragMove)
    window.removeEventListener('pointerup', finishDrag)
    window.removeEventListener('pointercancel', cancelDrag)
  }

  function releaseDragCapture(pointerId: number | undefined) {
    if (pointerId !== undefined && dragHandleElement?.hasPointerCapture?.(pointerId)) {
      dragHandleElement.releasePointerCapture(pointerId)
    }
    dragHandleElement = null
  }

  function finishDrag(event: PointerEvent) {
    const state = dragState.value
    if (!state || event.pointerId !== state.pointerId) return
    if (state.active && state.overIndex !== state.fromIndex) {
      options.onMove(state.assetType, state.fromIndex, state.overIndex)
    }
    if (state.active) {
      setSuppressNextCardClick()
    }
    releaseDragCapture(event.pointerId)
    dragState.value = null
    cleanupListeners()
  }

  function cancelDrag(event?: PointerEvent) {
    if (event && dragState.value && event.pointerId !== dragState.value.pointerId) return
    releaseDragCapture(event?.pointerId)
    dragState.value = null
    cleanupListeners()
  }

  function startDrag(event: PointerEvent, assetType: AssetType, code: string, index: number) {
    if (event.button !== 0) return
    options.onStart?.()
    dragHandleElement = event.currentTarget as HTMLElement
    dragHandleElement.setPointerCapture?.(event.pointerId)
    dragState.value = {
      assetType,
      code,
      fromIndex: index,
      overIndex: index,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false
    }
    window.addEventListener('pointermove', handleDragMove)
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', cancelDrag)
  }

  function handleDragEnter(assetType: AssetType, index: number) {
    const state = dragState.value
    if (!state?.active || state.assetType !== assetType || state.overIndex === index) return
    dragState.value = { ...state, overIndex: index }
  }

  function isDragging(assetType: AssetType, code: string): boolean {
    return dragState.value?.active === true
      && dragState.value.assetType === assetType
      && dragState.value.code === code
  }

  function isDragOver(assetType: AssetType, index: number): boolean {
    return dragState.value?.active === true
      && dragState.value.assetType === assetType
      && dragState.value.overIndex === index
      && dragState.value.fromIndex !== index
  }

  function isCardClickSuppressed(): boolean {
    return suppressNextCardClick.value || dragState.value?.active === true
  }

  onUnmounted(() => {
    if (suppressClickTimer) clearTimeout(suppressClickTimer)
    cancelDrag()
  })

  return {
    dragState,
    startDrag,
    handleDragEnter,
    cancelDrag,
    isDragging,
    isDragOver,
    isCardClickSuppressed
  }
}
