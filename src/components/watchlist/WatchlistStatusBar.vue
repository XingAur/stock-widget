<template>
  <div class="cl-statusbar__actions bottom-actions">
    <button
      v-if="showImport"
      class="cl-iconbtn cl-iconbtn--accent import-btn"
      type="button"
      title="图片导入持仓"
      aria-label="图片导入持仓"
      @click.stop="handleImportClick"
    >
      <ImagePlus aria-hidden="true" />
    </button>
    <input v-if="showImport" ref="fileInput" class="import-file-input" type="file" accept="image/*" hidden @change="$emit('file', $event)" />
    <button
      class="cl-iconbtn cl-iconbtn--accent market-btn"
      type="button"
      title="市场助手"
      aria-label="打开市场助手"
      @click.stop="$emit('market')"
    >
      <Globe aria-hidden="true" />
    </button>
    <span
      v-if="refreshError"
      class="cl-badge refresh-status"
      :class="stale ? 'cl-badge--warning stale' : 'cl-badge--danger'"
      role="status"
      aria-live="polite"
      :title="refreshError"
    >{{ stale ? '延迟' : '失败' }}</span>
    <button
      class="cl-iconbtn refresh-btn"
      type="button"
      title="刷新"
      aria-label="刷新行情"
      :disabled="loading"
      @click.stop="$emit('refresh')"
    >
      <RotateCw :class="{ 'is-spinning': loading }" aria-hidden="true" />
    </button>
    <span class="cl-statusbar__time update-time" :class="[freshnessLevel, timeClass]" :title="freshnessTitle">{{ freshnessText }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Globe, ImagePlus, RotateCw } from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  refreshError: string
  stale: boolean
  loading?: boolean
  showImport?: boolean
  freshnessLevel: string
  freshnessTitle?: string
  freshnessText: string
}>(), {
  loading: false,
  showImport: true
})

const emit = defineEmits<{
  import: []
  file: [event: Event]
  market: []
  refresh: []
}>()

const timeClass = computed(() => (
  props.freshnessLevel === 'delayed' ? 'is-delayed' : props.freshnessLevel === 'stale' ? 'is-stale' : ''
))
const fileInput = ref<HTMLInputElement | null>(null)

function handleImportClick() {
  emit('import')
  fileInput.value?.click()
}

defineExpose({
  pickFile() {
    fileInput.value?.click()
  }
})
</script>
