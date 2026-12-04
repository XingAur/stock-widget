<template>
  <BaseModal
    :visible="visible"
    dialog-tag="form"
    :label="title"
    size="xs"
    overlay-class="position-overlay"
    dialog-class="position-dialog"
    :return-focus-to="returnFocusTo"
    @close="$emit('close')"
    @submit="handleSubmit"
  >
    <header class="cl-dialog__head position-dialog-header">
      <div class="position-title-group">
        <h3 class="cl-dialog__title">{{ title }}</h3>
        <span v-if="dialog.assetName || dialog.code" class="position-subtitle">
          {{ dialog.assetName || dialog.code }}<template v-if="dialog.assetName && dialog.code"> · {{ dialog.code }}</template>
        </span>
      </div>
      <button class="cl-close position-close-btn" type="button" aria-label="关闭持仓录入" title="关闭" @click="$emit('close')">
        <X aria-hidden="true" />
      </button>
    </header>

    <div v-if="dialog.assetType === 'stock'" class="cl-dialog__body cl-stack position-fields">
      <label class="cl-field position-field">
        <span class="cl-field__label">成本价</span>
        <input
          v-model="draft.stockCostPrice"
          class="cl-input cl-num"
          type="number"
          min="0"
          step="0.001"
          placeholder="例如 12.50"
          inputmode="decimal"
          autofocus
        />
      </label>
      <label class="cl-field position-field">
        <span class="cl-field__label">股数</span>
        <input
          v-model="draft.stockShares"
          class="cl-input cl-num"
          type="number"
          min="0"
          step="1"
          placeholder="例如 100"
          inputmode="decimal"
        />
      </label>
      <p v-if="dialog.error" class="cl-field__error position-error" role="alert">{{ dialog.error }}</p>
    </div>

    <div v-else class="cl-dialog__body cl-stack position-fields">
      <label class="cl-field position-field">
        <span class="cl-field__label">持有金额</span>
        <input
          v-model="draft.fundHoldingAmount"
          class="cl-input cl-num"
          type="number"
          min="0"
          step="0.01"
          placeholder="例如 10000.00"
          inputmode="decimal"
          autofocus
        />
      </label>
      <label class="cl-field position-field">
        <span class="cl-field__label">收益</span>
        <input
          v-model="draft.fundProfit"
          class="cl-input cl-num"
          type="number"
          step="0.01"
          placeholder="正数为盈利，负数为亏损"
          inputmode="decimal"
        />
      </label>
      <p v-if="dialog.error" class="cl-field__error position-error" role="alert">{{ dialog.error }}</p>
    </div>

    <footer class="cl-dialog__foot position-dialog-actions">
      <button
        class="cl-btn cl-btn--ghost position-secondary-btn"
        type="button"
        :disabled="!dialog.hasExisting"
        @click="$emit('clear')"
      >
        清除
      </button>
      <button class="cl-btn cl-btn--primary position-primary-btn" type="submit">保存</button>
    </footer>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { X } from 'lucide-vue-next'
import BaseModal from '../common/BaseModal.vue'
import type { AssetType } from '../../api/stock'

export interface WatchlistPositionDialogModel {
  assetType: AssetType
  code: string
  assetName?: string
  hasExisting?: boolean
  stockCostPrice: string
  stockShares: string
  fundHoldingAmount: string
  fundProfit: string
  error: string
}

export interface WatchlistPositionDraft {
  stockCostPrice: string
  stockShares: string
  fundHoldingAmount: string
  fundProfit: string
}

const props = withDefaults(defineProps<{
  visible: boolean
  dialog: WatchlistPositionDialogModel
  returnFocusTo?: HTMLElement | null
}>(), {
  returnFocusTo: null
})

const emit = defineEmits<{
  close: []
  save: [draft: WatchlistPositionDraft]
  clear: []
}>()

const draft = reactive<WatchlistPositionDraft>({
  stockCostPrice: '',
  stockShares: '',
  fundHoldingAmount: '',
  fundProfit: ''
})

watch(
  () => [props.visible, props.dialog.assetType, props.dialog.code, props.dialog.stockCostPrice, props.dialog.stockShares, props.dialog.fundHoldingAmount, props.dialog.fundProfit],
  () => {
    draft.stockCostPrice = props.dialog.stockCostPrice
    draft.stockShares = props.dialog.stockShares
    draft.fundHoldingAmount = props.dialog.fundHoldingAmount
    draft.fundProfit = props.dialog.fundProfit
  },
  { immediate: true }
)

const title = computed(() => props.dialog.assetType === 'stock' ? '录入股票持仓' : '录入基金持有')

function handleSubmit() {
  emit('save', { ...draft })
}
</script>

<style scoped>
.position-title-group {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.position-subtitle {
  font-size: var(--fs-xs);
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
