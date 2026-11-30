<script setup lang="ts" generic="F extends object, Rec">
// 整页卡片模式里的一个字段：按规格的 kind 出控件，标签、必填星、置灰、锁定由 FieldItem 给。只给 CardPattern 用。
import { computed } from 'vue'
import AmountInput from '@/shared/ui/AmountInput.vue'
import FieldItem from '@/shared/ui/FieldItem.vue'
import RefPicker from '@/shared/ui/RefPicker.vue'
import type { RefItem, RefLoader, RefNode } from '@/shared/ui/refs'
import type { CardField, Picked } from './spec'

/** CardPattern 交给每个字段的：表单、打开的那张、参照的候选和名称、锁住时显示的文字、表头联动 */
export interface FieldContext<F, Rec> {
  form: F
  record?: Rec
  nodes: (key: string) => RefNode[]
  loading: (key: string) => boolean
  load: (key: string) => RefLoader | undefined
  picked: (key: string) => RefItem[] | undefined
  /** 参照字段选中的几项，带候选的全部属性：只显示的字段算值用 */
  items: Picked<F>
  /** 字段现在的值写成文字：参照是“编码 名称”，下拉是选项文字 */
  text: (key: string) => string
  /** 按条件必填的字段现在是不是必填；固定的返回 undefined，由校验规则定 */
  required: (key: string) => boolean | undefined
  beforeChange: (key: string) => ((items: RefItem[]) => Promise<boolean>) | undefined
  changed: (key: string) => void
}

const props = defineProps<{ field: CardField<F, Rec>; ctx: FieldContext<F, Rec> }>()
const form = props.ctx.form
// 同一份表单按控件取：v-model 要知道值的类型
const text = form as Record<string, string>
const amounts = form as Record<string, string | null>
const flags = form as Record<string, boolean>
const ids = form as Record<string, string | string[]>
/** 只显示的参照：框里要有一项才显示得出名称 */
const SHOWN = 'shown'
/** 只显示的字段的值：跟着表单、打开的那张、参照的候选变 */
const shown = computed(() => (props.field.kind === 'show' ? props.field.value(props.ctx.form, props.ctx.record, props.ctx.items) : ''))
</script>

<template>
  <FieldItem v-if="field.kind === 'show'" :label="field.label" :wide="field.wide" filled>
    <el-select v-if="field.look === 'select'" :model-value="shown" :aria-label="field.label">
      <el-option :value="shown" :label="shown" />
    </el-select>
    <RefPicker
      v-else-if="field.look === 'ref'"
      :model-value="shown ? SHOWN : ''"
      :nodes="shown ? [{ id: SHOWN, code: '', name: shown }] : []"
      :title="field.label"
      placeholder=""
    />
    <AmountInput v-else-if="field.look === 'amount'" :model-value="shown || null" :scale="field.scale" :aria-label="field.label" />
    <el-input v-else :model-value="shown" :aria-label="field.label" />
  </FieldItem>
  <FieldItem
    v-else
    :label="field.label"
    :prop="field.key"
    :required="ctx.required(field.key)"
    :main="field.kind === 'ref' && field.main"
    :filled="typeof field.filled === 'function' ? field.filled(ctx.form) : field.filled"
    :locked="field.locked"
    :text="field.locked ? ctx.text(field.key) : ''"
    :wide="field.wide || field.kind === 'textarea'"
  >
    <el-input v-if="field.kind === 'text'" v-model="text[field.key]" :name="field.key" :maxlength="field.maxLength" />
    <el-input
      v-else-if="field.kind === 'textarea'"
      v-model="text[field.key]"
      :name="field.key"
      :maxlength="field.maxLength"
      type="textarea"
      :rows="2"
      resize="vertical"
    />
    <el-date-picker
      v-else-if="field.kind === 'date'"
      v-model="text[field.key]"
      type="date"
      value-format="YYYY-MM-DD"
      :clearable="!(ctx.required(field.key) ?? field.required)"
      :aria-label="field.label"
    />
    <AmountInput v-else-if="field.kind === 'amount' || field.kind === 'quantity'" v-model="amounts[field.key]!" :scale="field.scale" />
    <el-switch v-else-if="field.kind === 'switch'" v-model="flags[field.key]" :aria-label="field.label" />
    <el-checkbox v-else-if="field.kind === 'check'" v-model="flags[field.key]" :aria-label="field.label" />
    <el-select v-else-if="field.kind === 'select'" v-model="text[field.key]" :aria-label="field.label">
      <el-option v-for="o in field.options" :key="o.value" :value="o.value" :label="o.label" />
    </el-select>
    <RefPicker
      v-else
      v-model="ids[field.key]!"
      :title="field.label"
      :placeholder="field.main ? `先选${field.label}` : ''"
      :scope="field.scope"
      :nodes="ctx.nodes(field.key)"
      :loading="ctx.loading(field.key)"
      :load="ctx.load(field.key)"
      :columns="field.columns"
      :picked="ctx.picked(field.key)"
      :with-children="field.withChildren"
      :before-change="ctx.beforeChange(field.key)"
      @change="ctx.changed(field.key)"
    />
  </FieldItem>
</template>
