<script setup lang="ts" generic="V extends string | string[]">
// 档案参照：框里显示“编码 名称”，点开弹层选，提交稳定 ID。绑数组就是多选；给 nodes 是树型，给 load 是列表型。
import { computed, ref, shallowRef, watch } from 'vue'
import { useFormDisabled, useFormItem } from 'element-plus'
import { Close } from '@element-plus/icons-vue'
import RefDialog from './RefDialog.vue'
import { findRef, refName, refText, type RefColumn, type RefItem, type RefLoader, type RefNode } from './refs'

const props = withDefaults(
  defineProps<{
    /** 弹层标题，也用作占位文字，例如“项目组织” */
    title: string
    /** 树型的候选 */
    nodes?: RefNode[]
    /** 列表型的候选，分页取 */
    load?: RefLoader
    /** 列表型：除了编码和名称还要看的列 */
    columns?: RefColumn[]
    /** 树型多选：弹层里有“包含下级” */
    withChildren?: boolean
    /** 已知的选中项：列表型靠它显示名称；历史单据传制单时的名称 */
    picked?: RefItem[]
    /** 候选范围，例如“有权维护的项目组织” */
    scope?: string
    placeholder?: string
    /** 框内最左显示星号，并且不能清空；整页卡片里星号在标签上，不用传 */
    required?: boolean
    /** 不写就跟所在的表单 */
    disabled?: boolean
    invalid?: boolean
    loading?: boolean
    /** 换之前问一句，返回 false 就不换：切组织、换供应商会让已填的内容失效 */
    beforeChange?: (items: RefItem[]) => boolean | Promise<boolean>
    /** 弹层和遮罩加的 class：表格的参照格用它让表格点弹层时不收起这一格 */
    dialogClass?: string
  }>(),
  {
    nodes: () => [],
    load: undefined,
    columns: () => [],
    withChildren: false,
    picked: () => [],
    scope: '',
    placeholder: undefined,
    required: false,
    disabled: undefined,
    invalid: false,
    loading: false,
    beforeChange: undefined,
    dialogClass: undefined,
  },
)
// 弹层和输入框并列，外面给的 class 落到输入框上
defineOptions({ inheritAttrs: false })
const model = defineModel<V>({ required: true })
const emit = defineEmits<{ change: [items: RefItem[]] }>()

const off = useFormDisabled()
// 点开弹层时输入框会失焦，那时还没选，不能校验：值变了才校验
const { formItem } = useFormItem()
watch(model, () => void formItem?.validate('change').catch(() => {}))
const open = ref(false)
const multiple = computed(() => Array.isArray(model.value))
const ids = computed<string[]>(() => (Array.isArray(model.value) ? model.value : model.value ? [model.value as string] : []))
/** 这次在弹层里选过的，列表型靠它显示名称 */
const known = shallowRef(new Map<string, RefItem>())

function itemOf(id: string): RefItem | undefined {
  const node = findRef(props.nodes, id)
  const item = props.picked.find((x) => x.id === id) ?? node ?? known.value.get(id)
  // 名称以单据上的为准，停没停用看现在的档案
  return item && node ? { ...item, enabled: node.enabled } : item
}
const items = computed(() => ids.value.flatMap((id) => itemOf(id) ?? []))
const label = computed(() => items.value.map(refName).join('、'))
/** 悬停看全的编码和名称 */
const full = computed(() => items.value.map(refText).join('、'))

function show() {
  if (!off.value) open.value = true
}
async function take(chosen: RefItem[]) {
  const next = chosen.map((x) => x.id)
  if (next.join('\n') === ids.value.join('\n')) return
  if (props.beforeChange && !(await props.beforeChange(chosen))) return
  known.value = new Map([...known.value, ...chosen.map((x): [string, RefItem] => [x.id, x])])
  model.value = (multiple.value ? next : (next[0] ?? '')) as V
  emit('change', chosen)
}
</script>

<template>
  <el-input
    v-bind="$attrs"
    class="app-ref"
    :class="{ 'is-invalid': invalid }"
    :model-value="label"
    :placeholder="placeholder ?? title"
    :aria-label="title"
    :title="full || undefined"
    :disabled="off"
    :validate-event="false"
    readonly
    @click="show"
    @keydown.enter.stop="show"
  >
    <template v-if="required" #prefix><i class="app-star">*</i></template>
    <template #suffix>
      <button v-if="!required && !off && label" type="button" class="app-ref-btn is-clear" :aria-label="`清空${title}`" title="清空" @click.stop="take([])">
        <el-icon><Close /></el-icon>
      </button>
      <button type="button" class="app-ref-btn" :disabled="off" :aria-label="`选择${title}`" @click.stop="show">
        <svg width="14" height="12" viewBox="0 0 14 12" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true">
          <path d="M4.5 1.5h9M4.5 6h9M4.5 10.5h9" />
          <path d="M.6 1.5h1.6M.6 6h1.6M.6 10.5h1.6" stroke-width="1.6" />
        </svg>
      </button>
    </template>
  </el-input>
  <RefDialog
    v-model="open"
    :title="title"
    :scope="scope"
    :multiple="multiple"
    :nodes="nodes"
    :with-children="withChildren"
    :load="load"
    :columns="columns"
    :loading="loading"
    :picked="items"
    :dialog-class="dialogClass"
    @take="take"
  />
</template>

<style>
.app-ref .el-input__inner {
  cursor: pointer;
  text-overflow: ellipsis;
}
.app-ref.is-disabled .el-input__inner {
  cursor: default;
}
.app-ref.is-invalid .el-input__wrapper {
  box-shadow: 0 0 0 1px var(--el-color-danger) inset;
}
.app-ref .el-input__suffix-inner {
  align-items: center;
}
.app-ref-btn {
  display: inline-flex;
  padding: 0;
  border: none;
  background: none;
  color: var(--el-disabled-text-color);
  cursor: pointer;
}
.app-ref-btn:hover:not(:disabled),
.app-ref-btn:focus-visible {
  color: var(--el-color-primary);
}
/* 清空平时不占眼，移上去或聚焦才出来 */
.app-ref-btn.is-clear {
  margin-right: 6px;
  font-size: 12px;
  opacity: 0;
}
.app-ref:hover .app-ref-btn.is-clear,
.app-ref:focus-within .app-ref-btn.is-clear {
  opacity: 1;
}
</style>
