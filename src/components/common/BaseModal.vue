<template>
  <div
    v-if="visible"
    class="cl-backdrop cl-backdrop--contained"
    :class="overlayClass"
    data-no-window-drag
    @click.self="handleBackdropClick"
  >
    <component
      :is="dialogTag"
      ref="dialogRef"
      class="cl-dialog"
      :class="[sizeClass, dialogClass]"
      role="dialog"
      aria-modal="true"
      :aria-label="label"
      tabindex="-1"
      @click.stop
      @keydown="handleDialogKeydown"
      @submit.prevent="handleSubmit"
    >
      <slot />
    </component>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { focusFirstModalControl, trapModalFocus } from '../../utils/modalFocus'

const props = withDefaults(defineProps<{
  visible: boolean
  label: string
  dialogTag?: 'div' | 'form' | 'section'
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'tall'
  overlayClass?: string
  dialogClass?: string
  closeOnBackdrop?: boolean
  closeOnEsc?: boolean
  returnFocusTo?: HTMLElement | null
}>(), {
  dialogTag: 'div',
  size: 'sm',
  overlayClass: '',
  dialogClass: '',
  closeOnBackdrop: true,
  closeOnEsc: true,
  returnFocusTo: null
})

const emit = defineEmits<{
  close: []
  submit: []
}>()

const dialogRef = ref<HTMLElement | null>(null)
const sizeClass = computed(() => `cl-dialog--${props.size}`)
let triggerElement: HTMLElement | null = null

function requestClose() {
  emit('close')
}

function handleBackdropClick() {
  if (props.closeOnBackdrop) {
    requestClose()
  }
}

function handleSubmit() {
  if (props.dialogTag === 'form') {
    emit('submit')
  }
}

function handleDialogKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.closeOnEsc) {
    event.preventDefault()
    event.stopPropagation()
    requestClose()
    return
  }
  trapModalFocus(event, dialogRef.value)
}

function handleWindowKeydown(event: KeyboardEvent) {
  if (!props.visible || !props.closeOnEsc || event.key !== 'Escape') return
  if (event.defaultPrevented) return
  event.preventDefault()
  requestClose()
}

function focusFirst() {
  void nextTick(() => focusFirstModalControl(dialogRef.value))
}

function restoreFocus() {
  const target = props.returnFocusTo ?? triggerElement
  triggerElement = null
  if (target && target.isConnected) {
    target.focus()
  }
}

watch(() => props.visible, (open, wasOpen) => {
  if (open && !wasOpen) {
    triggerElement = props.returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    focusFirst()
  } else if (!open && wasOpen) {
    void nextTick(restoreFocus)
  }
})

onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown)
  if (props.visible) {
    triggerElement = props.returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    focusFirst()
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleWindowKeydown)
})

defineExpose({ dialogRef, focusFirst })
</script>
