<template>
  <BaseModal
    :visible="visible"
    :label="title"
    :return-focus-to="returnFocusTo"
    size="xs"
    overlay-class="confirm-overlay"
    dialog-class="confirm-dialog"
    @close="$emit('cancel')"
  >
    <header class="cl-dialog__head">
      <h3 class="cl-dialog__title">{{ title }}</h3>
    </header>
    <div class="cl-dialog__body confirm-body">
      <p class="confirm-message">{{ message }}</p>
    </div>
    <footer class="cl-dialog__foot">
      <button class="cl-btn cl-btn--ghost" type="button" @click="$emit('cancel')">
        {{ cancelText }}
      </button>
      <button
        class="cl-btn"
        :class="danger ? 'cl-btn--danger' : 'cl-btn--primary'"
        type="button"
        data-autofocus
        @click="$emit('confirm')"
      >
        {{ confirmText }}
      </button>
    </footer>
  </BaseModal>
</template>

<script setup lang="ts">
import BaseModal from './BaseModal.vue'

withDefaults(defineProps<{
  visible: boolean
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  returnFocusTo?: HTMLElement | null
}>(), {
  confirmText: '确认',
  cancelText: '取消',
  danger: false
})

defineEmits<{
  confirm: []
  cancel: []
}>()
</script>

<style scoped>
.confirm-body {
  padding-top: 2px;
}

.confirm-message {
  margin: 0;
  font-size: var(--fs-sm);
  line-height: 1.55;
  color: var(--text-secondary);
}
</style>
