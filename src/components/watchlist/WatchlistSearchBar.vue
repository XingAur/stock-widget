<template>
  <div class="cl-search search-shell">
    <div
      v-if="notice"
      class="cl-search__message search-error"
      :class="`cl-search__message--${notice.type}`"
      :role="notice.type === 'danger' ? 'alert' : 'status'"
      aria-live="polite"
    >
      {{ notice.text }}
    </div>
    <div class="cl-input-wrap">
      <span class="cl-input-wrap__prefix search-icon"><Search aria-hidden="true" /></span>
      <input
        class="cl-input cl-input--sm"
        :class="{ 'has-clear': query.length > 0 }"
        :value="query"
        type="text"
        role="combobox"
        autocomplete="off"
        :aria-expanded="dropdownVisible"
        :aria-controls="listboxId"
        :aria-activedescendant="activeOptionId"
        :placeholder="placeholder"
        :aria-label="placeholder"
        @input="handleInput"
        @focus="$emit('focus')"
        @blur="$emit('blur')"
        @keydown="handleKeydown"
      />
      <button
        v-if="query.length > 0"
        class="search-clear-btn"
        type="button"
        aria-label="清空搜索"
        title="清空"
        @mousedown.prevent
        @click="$emit('clear')"
      >
        <X aria-hidden="true" />
      </button>
    </div>

    <div
      v-if="dropdownVisible"
      :id="listboxId"
      class="cl-search__results cl-search__results--up cl-scroll search-results search-results-top"
      role="listbox"
    >
      <div v-if="searching" class="cl-search__empty">
        <span class="cl-spinner"></span>正在搜索…
      </div>
      <div v-else-if="results.length === 0" class="cl-search__empty">
        未找到匹配标的
      </div>
      <button
        v-for="(item, idx) in results"
        v-else
        :id="`${listboxId}-opt-${idx}`"
        :key="item.code"
        class="cl-search__item search-item"
        :class="{ 'is-active': idx === activeIndex }"
        role="option"
        :aria-selected="idx === activeIndex"
        type="button"
        @mouseenter="activeIndex = idx"
        @mousedown.prevent="$emit('select', item.code)"
      >
        <span class="cl-search__name search-name">
          <span>{{ item.name }}</span>
          <span v-if="item.tag" class="search-item-tag">{{ item.tag }}</span>
        </span>
        <span class="cl-search__code search-code">{{ item.sub || item.code }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Search, X } from 'lucide-vue-next'

export interface SearchNotice {
  type: 'danger' | 'success' | 'info'
  text: string
}

const props = withDefaults(defineProps<{
  query: string
  placeholder: string
  notice: SearchNotice | null
  showResults: boolean
  searching?: boolean
  searchedOnce?: boolean
  results: { code: string; name: string; tag?: string; sub?: string }[]
}>(), {
  searching: false,
  searchedOnce: false
})

const emit = defineEmits<{
  'update:query': [value: string]
  input: []
  focus: []
  blur: []
  enter: [code?: string]
  select: [code: string]
  clear: []
  dismiss: []
}>()

const listboxId = 'watchlist-search-listbox'
const activeIndex = ref(0)

const dropdownVisible = computed(() => {
  if (!props.showResults || !props.query.trim()) return false
  return props.searching || props.results.length > 0 || props.searchedOnce
})

const activeOptionId = computed(() => (
  dropdownVisible.value && props.results[activeIndex.value]
    ? `${listboxId}-opt-${activeIndex.value}`
    : undefined
))

watch(() => props.results, () => {
  activeIndex.value = 0
})

function handleInput(event: Event) {
  emit('update:query', (event.target as HTMLInputElement).value)
  emit('input')
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (dropdownVisible.value) {
      event.preventDefault()
      event.stopPropagation()
      emit('dismiss')
    }
    return
  }

  if (event.key === 'ArrowDown') {
    if (props.results.length === 0) return
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % props.results.length
    return
  }

  if (event.key === 'ArrowUp') {
    if (props.results.length === 0) return
    event.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + props.results.length) % props.results.length
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    const picked = !props.searching ? props.results[activeIndex.value]?.code : undefined
    emit('enter', picked)
  }
}
</script>

<style scoped>
.cl-input.has-clear {
  padding-right: 24px;
}

.search-clear-btn {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-muted);
  display: inline-grid;
  place-items: center;
  cursor: pointer;
}

.search-clear-btn:hover {
  background: var(--surface-3);
  color: var(--text-primary);
}

.search-clear-btn svg {
  width: 11px;
  height: 11px;
}

.search-name {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.search-item-tag {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: var(--radius-xs);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: var(--fs-2xs);
  line-height: 14px;
  font-weight: 700;
}
</style>
