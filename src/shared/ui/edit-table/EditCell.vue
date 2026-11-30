<script setup lang="ts">
// 单元格编辑器：自己持有草稿，按键只更新这一格；确认（Enter/Tab/点别处）才写回行数据，Esc 丢弃。
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import AmountInput from '../AmountInput.vue'
import RefPicker from '../RefPicker.vue'
import { refItemOf, refLoader, refTree } from './refCells'
import { editTableKey, type CellEditor, type EditColumn, type EditRow } from './types'

const props = defineProps<{ column: EditColumn; row: EditRow }>()

const table = inject(editTableKey)
if (!table) throw new Error('EditCell 只能在 EditTable 内使用')

const root = useTemplateRef<HTMLElement>('root')
const initial = (props.row[props.column.key] ?? null) as string | null
const draft = ref<string | null>(initial)
// 行和列在激活期间固定下来：表格滚动复用节点时 props 可能先于卸载变化
const row = props.row
const key = props.column.key
/** 已经写回行里的值。空串和 null 都算空：原值是空串、没改过时，确认不算改动，不写回 null（写了会把刚打的字盖掉） */
let written = initial === '' ? null : initial
let finished = false

const editor: CellEditor = {
  commit() {
    if (finished) return
    // 日期框的键入文本要失焦才会解析，先让它失焦
    const active = document.activeElement
    if (active instanceof HTMLElement && root.value?.contains(active)) active.blur()
    const value = draft.value === '' ? null : draft.value
    if (value === written) return
    written = value
    table.write(row, key, value)
  },
  cancel() {
    finished = true
  },
  isPopupOpen() {
    return !!root.value?.querySelector('[aria-expanded="true"]')
  },
  ownsEnter() {
    // 空的参照格回车打开弹层；有值的回车到下一格
    if (props.column.kind === 'ref') return !draft.value
    return props.column.kind === 'select' && editor.isPopupOpen()
  },
  hasFocus() {
    return !!root.value && root.value.contains(document.activeElement)
  },
}

/* ---------- 参照格：弹层里选好就写回，焦点回到这一格，回车到下一格 ---------- */

const source = props.column.ref
const tree = source ? refTree(source) : undefined
const load = source ? refLoader(source) : undefined
const refPicked = computed(() => [refItemOf(source!, draft.value) ?? []].flat())
const refValue = computed({
  get: () => draft.value ?? '',
  set: (v: string) => (draft.value = v || null),
})
if (source) watch(draft, () => editor.commit())
/** 删除键清空，和别的格子删掉文字一样 */
function clearRef() {
  draft.value = null
}

onMounted(async () => {
  table.register(editor)
  // el-input 的焦点监听要等它自己挂载完才接上，同一拍里聚焦会丢事件
  await nextTick()
  const input = root.value?.querySelector<HTMLInputElement>('input')
  if (!input || finished) return
  input.focus()
  if (props.column.kind === 'text' || props.column.kind === 'code') input.select()
})
onBeforeUnmount(() => {
  // 点到别的格子、滚出可视区：视为确认
  editor.commit()
  finished = true
  table.unregister(editor)
})
</script>

<template>
  <div ref="root" class="app-edit-cell">
    <AmountInput
      v-if="column.kind === 'amount' || column.kind === 'quantity'"
      v-model="draft"
      :scale="column.scale ?? 2"
      :max-integer="column.maxInteger ?? 20"
      :allow-negative="column.allowNegative ?? true"
      :aria-label="column.label"
    />
    <el-select v-else-if="column.kind === 'select'" v-model="draft" filterable default-first-option :empty-values="[null, undefined]" :aria-label="column.label">
      <el-option v-for="o in column.options" :key="o.value" :value="o.value" :label="o.label" />
    </el-select>
    <el-date-picker
      v-else-if="column.kind === 'date'"
      v-model="draft"
      type="date"
      value-format="YYYY-MM-DD"
      format="YYYY-MM-DD"
      :automatic-dropdown="false"
      :clearable="false"
      :aria-label="column.label"
    />
    <!-- 弹层挂在页面上：vxe-table--ignore-clear 让点弹层时这一格不收起，弹层跟着格子一起留着 -->
    <RefPicker
      v-else-if="column.kind === 'ref'"
      v-model="refValue"
      :title="column.label"
      placeholder=""
      :nodes="tree?.nodes"
      :loading="tree?.loading"
      :load="load"
      :columns="column.ref?.columns"
      :picked="refPicked"
      :scope="column.ref?.scope"
      dialog-class="vxe-table--ignore-clear"
      @keydown.delete="clearRef"
      @keydown.backspace="clearRef"
    />
    <el-input v-else v-model="draft" autocomplete="off" :validate-event="false" :maxlength="column.maxLength" :aria-label="column.label" />
  </div>
</template>

<style>
.app-edit-cell {
  width: 100%;
}
.app-edit-cell .el-select,
.app-edit-cell .el-date-editor.el-input {
  width: 100%;
}
</style>
