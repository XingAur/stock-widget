<template>
  <BaseModal
    :visible="state.visible"
    label="软件更新"
    size="sm"
    overlay-class="update-overlay"
    dialog-class="update-dialog"
    :close-on-backdrop="!state.downloading"
    :close-on-esc="!state.downloading"
    @close="$emit('close')"
  >
    <div class="cl-dialog__head">
      <h3 class="cl-dialog__title">软件更新</h3>
    </div>

    <template v-if="state.checking">
      <div class="cl-dialog__body update-status">
        <span class="cl-spinner"></span>正在检查更新…
      </div>
    </template>

    <template v-else-if="state.error">
      <div class="cl-dialog__body">
        <p class="update-status update-error" role="alert">{{ state.error }}</p>
      </div>
      <div class="cl-dialog__foot update-actions">
        <button class="cl-btn cl-btn--ghost update-btn secondary" type="button" @click="$emit('close')">关闭</button>
        <button class="cl-btn cl-btn--primary update-btn" type="button" @click="$emit('open-release')">手动打开下载页</button>
      </div>
    </template>

    <template v-else-if="info?.hasUpdate">
      <div class="cl-dialog__body">
        <p class="update-status">
          发现新版本 <strong class="update-version">v{{ info.latestVersion }}</strong>（当前 v{{ info.currentVersion }}）
        </p>
        <div class="update-notes cl-scroll">
          <p class="update-notes-title">更新内容</p>
          <p v-if="info.notes.trim()" class="update-notes-body">{{ info.notes }}</p>
          <p v-else class="update-notes-empty">本次更新暂无详细说明，可打开下载页查看变更。</p>
        </div>
        <div v-if="state.downloading" class="update-download">
          <span class="update-status">正在下载更新包…</span>
          <div class="cl-progress cl-progress--sm cl-progress--indeterminate"><div class="cl-progress__bar"></div></div>
        </div>
      </div>
      <div class="cl-dialog__foot update-actions">
        <button class="cl-btn cl-btn--ghost update-btn secondary" type="button" :disabled="state.downloading" @click="$emit('close')">稍后再说</button>
        <button
          class="cl-btn cl-btn--primary update-btn"
          :class="{ 'is-loading': state.downloading }"
          type="button"
          :disabled="state.downloading || !info.downloadUrl"
          @click="$emit('start-update')"
        >
          {{ state.downloading ? '下载中…' : '立即升级' }}
        </button>
      </div>
    </template>

    <template v-else>
      <div class="cl-dialog__body">
        <p class="update-status">已是最新版本 v{{ info?.currentVersion }}</p>
      </div>
      <div class="cl-dialog__foot update-actions">
        <button class="cl-btn cl-btn--primary update-btn" type="button" @click="$emit('close')">好的</button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import BaseModal from './common/BaseModal.vue'

export interface UpdateCheckInfo {
  currentVersion: string
  latestVersion: string
  hasUpdate: boolean
  releaseUrl: string
  downloadUrl: string | null
  notes: string
}

export interface UpdateDialogState {
  visible: boolean
  checking: boolean
  downloading: boolean
  error: string
}

defineProps<{
  info: UpdateCheckInfo | null
  state: UpdateDialogState
}>()

defineEmits<{
  close: []
  'start-update': []
  'open-release': []
}>()
</script>

<style scoped>
.update-status {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sm);
  line-height: 1.5;
  color: var(--text-secondary);
}

.update-version {
  color: var(--accent-text);
}

.update-error {
  color: var(--c-err-text);
}

.update-notes {
  margin: 10px 0 0;
  max-height: 180px;
  padding: 8px 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-1);
  font-size: var(--fs-xs);
  line-height: 1.6;
  color: var(--text-muted);
  user-select: text;
}

.update-notes-title {
  margin: 0 0 4px;
  font-weight: 700;
  color: var(--text-secondary);
}

.update-notes-body,
.update-notes-empty {
  margin: 0;
  white-space: pre-line;
}

.update-download {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
</style>
