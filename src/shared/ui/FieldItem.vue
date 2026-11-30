<script setup lang="ts">
// 整页卡片里的一个字段：标签在左、右对齐，控件撑满，错误写在控件下面。置灰由卡片统一管，页面不逐个写。
import { computed, inject, onBeforeUnmount, provide, reactive, toRefs, useTemplateRef, watch } from 'vue'
import { formContextKey, type FormContext, type FormItemInstance } from 'element-plus'
import { Lock } from '@element-plus/icons-vue'
import { billKey, fieldGroupKey } from './bill'

const props = withDefaults(
  defineProps<{
    label: string
    /** 字段名，和表单、校验规则、接口的字段错误一致；只显示不录入的可以不写 */
    prop?: string
    /** 主组织：没选之前只有它能填 */
    main?: boolean
    /** 带出的字段：置灰，不能改 */
    filled?: boolean
    /** 保存后不能改：新增时提示，编辑时显示文字加锁 */
    locked?: boolean
    /** 锁住时显示的文字 */
    text?: string
    /** 占一整行 */
    wide?: boolean
    /** 按条件必填：true 带星、照规则报，false 不带星、不报；不传由校验规则定 */
    required?: boolean
  }>(),
  { prop: undefined, main: false, filled: false, locked: false, text: '', wide: false, required: undefined },
)

const bill = inject(billKey)
const form = inject(formContextKey)
if (!bill || !form) throw new Error('FieldItem 只能在 BillPage 内使用')
const group = inject(fieldGroupKey, null)

const disabled = computed(() => bill.readonly.value || props.filled || (bill.blocked.value && !props.main))
provide(formContextKey, reactive({ ...toRefs(form), disabled }) as unknown as FormContext)

if (props.prop) bill.addField(props.prop)
onBeforeUnmount(() => props.prop && bill.removeField(props.prop))

const { isNew, readonly } = bill
const error = computed(() => (props.prop ? bill.errors[props.prop] : undefined))
const item = useTemplateRef<FormItemInstance>('item')
watch(
  () => item.value?.validateState,
  (state) => {
    if (state === 'error') group?.reveal()
  },
)
</script>

<template>
  <el-form-item ref="item" class="app-field" :class="{ 'is-wide': wide, 'is-fixed': readonly || (locked && !isNew) }" :label="label" :prop="prop" :required="required" :error="error">
    <span v-if="locked && !isNew" class="app-field-locked" :title="text">
      <span>{{ text || '—' }}</span><el-icon aria-label="保存后不能修改"><Lock /></el-icon>
    </span>
    <slot v-else />
  </el-form-item>
</template>

<style>
.app-field.el-form-item {
  min-width: 0;
  min-height: 26px;
  margin: 0;
  padding: 3px 0;
}
.app-field.is-wide {
  grid-column: 1 / -1;
}
/* 多行的框（备注）标签竖向居中，照参照站 0033 */
.app-field.is-wide > .el-form-item__label {
  align-self: center;
}
.app-field > .el-form-item__label {
  color: var(--el-text-color-regular);
  white-space: nowrap;
}
.app-field.is-required > .el-form-item__label::before {
  position: relative;
  top: 9px;
  margin-right: 1px !important;
  font: 700 20px/14px Arial, sans-serif;
}
/* 不能填的不标必填 */
.app-field.is-fixed > .el-form-item__label::before {
  content: none !important;
}
.app-field > .el-form-item__content {
  min-width: 0;
}
.app-field > .el-form-item__content > .el-input,
.app-field > .el-form-item__content > .el-select,
.app-field > .el-form-item__content > .el-textarea {
  width: 100%;
}
.app-field > .el-form-item__content > .el-date-editor.el-input {
  --el-date-editor-width: 100%;
}
/* 错误占自己的一行，不压住下面的字段 */
.app-field .el-form-item__error {
  position: static;
  width: 100%;
  padding-top: 2px;
}
.app-field-locked {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  color: var(--el-text-color-primary);
}
.app-field-locked > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.app-field-locked .el-icon {
  flex: none;
  color: var(--el-text-color-secondary);
}
</style>
