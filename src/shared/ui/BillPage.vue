<script setup lang="ts" generic="T extends object, R">
// 整页卡片：档案和单据共用。标题行（返回、标题、主状态、保存一组、取消）、字段、明细。
// 单据用 head + detail：字段多了整块滚动，明细填满余下的高；档案用 head + body：头几个字段不动，下面滚动。
// 未保存、校验、幂等、冲突都在 useEntryBill 里，这里只管布局和聚焦。
import { nextTick, onBeforeUnmount, onMounted, provide, ref, toRef, useTemplateRef, watch, type Component } from 'vue'
import type { FormInstance, FormRules } from 'element-plus'
import type { EntryBill } from '@/shared/entry/useEntryBill'
import type { SaveIntent } from '@/shared/entry/useEntryForm'
import type { AppTone } from './AppIcon.vue'
import { billKey } from './bill'
import ConflictDialog from './ConflictDialog.vue'
import PageHeader from './PageHeader.vue'
import StatusTag from './StatusTag.vue'

const props = withDefaults(
  defineProps<{
    bill: EntryBill<T, R>
    title: string
    icon?: Component
    tone?: AppTone
    rules?: FormRules
    /** 主状态 */
    status?: { tone: 'draft' | 'doing' | 'done' | 'watch' | 'fail'; text: string }
    /** 只看不改 */
    readonly?: boolean
    /** 有“保存新增” */
    addable?: boolean
    /** 有“保存提交” */
    submittable?: boolean
    /** 会预占、会进审批的写在按钮旁，例如“保存后预占 ¥10,000.00” */
    note?: string
    /** 主组织还没选 */
    blocked?: boolean
  }>(),
  { icon: undefined, tone: undefined, rules: undefined, status: undefined, readonly: false, addable: false, submittable: false, note: '', blocked: false },
)
/** 明细全屏：标题行和表头让开 */
const full = defineModel<boolean>('full', { default: false })
const emit = defineEmits<{ close: []; saved: [result: R, intent: SaveIntent]; 'dirty-change': [dirty: boolean] }>()
const slots = defineSlots<{
  head?(): unknown
  body?(): unknown
  detail?(): unknown
  /** 附件、联查、审批、打印这些动作；只看时可办的动作也放这里 */
  actions?(): unknown
  /** 取消后面的动作：档案卡片的“模板”和设置 */
  tail?(): unknown
}>()

const FOCUSABLE = ':is(input, textarea, button):not([disabled])'
/** 刚打开时聚焦第一个能填的；日期框一聚焦就弹面板，跳过 */
const FIRST = '.app-field .el-form-item__content > :not(.el-date-editor):is(.el-input, .el-textarea, .el-select) :is(input, textarea):not([disabled])'

const { saving, round, isNew } = props.bill
const { open: conflictOpen, message: conflictMessage, groups: conflictGroups } = props.bill.conflict
const area = useTemplateRef<HTMLElement>('area')
const formRef = useTemplateRef<FormInstance>('formRef')
const fields = new Set<string>()

provide(billKey, {
  blocked: toRef(props, 'blocked'),
  readonly: toRef(props, 'readonly'),
  isNew,
  errors: props.bill.errors,
  addField: (prop) => fields.add(prop),
  removeField: (prop) => fields.delete(prop),
})

/** 返回有没有找到 */
async function focusFirst(selector: string): Promise<boolean> {
  await nextTick()
  const el = area.value?.querySelector<HTMLElement>(selector)
  if (!el) return false
  el.scrollIntoView({ block: 'nearest' })
  el.focus()
  return true
}
props.bill.attachHead({
  validate: async () => !!(await formRef.value?.validate().catch(() => false)),
  async focusError() {
    await nextTick()
    if (!area.value?.querySelector('.app-field.is-error')) return false
    full.value = false
    // 收起的分组要先展开，才能聚焦
    await nextTick()
    return focusFirst(`.app-field.is-error ${FOCUSABLE}`)
  },
  hasField: (field) => fields.has(field),
  // 别的字段改了，这几个字段的 check 结果变了：错正显示着的重算；没显示的，有值才当场报，空着的等保存（form.md“校验”）
  revalidate(keys) {
    const values = props.bill.form as Record<string, unknown>
    const filled = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)
    const due = keys.filter((k) => formRef.value?.getField(k)?.validateState === 'error' || filled(values[k]))
    if (due.length > 0) formRef.value?.validateField(due).catch(() => undefined)
  },
})

watch(props.bill.dirty, (v) => emit('dirty-change', v))
onMounted(() => {
  if (!props.readonly) void focusFirst(FIRST)
})
onBeforeUnmount(() => {
  props.bill.attachHead(undefined)
  emit('dirty-change', false)
})

const intent = ref<SaveIntent>('save')
async function save(how: SaveIntent) {
  intent.value = how
  const done = await props.bill.save(how)
  if (!done) return
  emit('saved', done.result, how)
  if (how !== 'saveNew') {
    emit('close')
    return
  }
  props.bill.start()
  await focusFirst(FIRST)
}
async function keepMine() {
  props.bill.conflict.keepMine()
  await save(intent.value)
}
async function leave() {
  if (props.readonly || (await props.bill.confirmLeave())) emit('close')
}
</script>

<template>
  <div class="app-page app-bill">
    <PageHeader v-show="!full" :title="title" :icon="icon" :tone="tone">
      <template #after><StatusTag v-if="status" :tone="status.tone" :text="status.text" /></template>
      <template v-if="!readonly">
        <span v-if="note" class="app-bill-note">{{ note }}</span>
        <el-button-group>
          <el-button type="primary" :loading="saving && intent === 'save'" :disabled="saving" @click="save('save')">保存</el-button>
          <el-button v-if="addable" :loading="saving && intent === 'saveNew'" :disabled="saving" @click="save('saveNew')">保存新增</el-button>
          <el-button v-if="submittable" :loading="saving && intent === 'saveSubmit'" :disabled="saving" @click="save('saveSubmit')">保存提交</el-button>
        </el-button-group>
      </template>
      <slot name="actions" />
      <!-- 标题前不放返回（照参照站）；只看时没有保存，右边这颗叫“返回” -->
      <el-button :disabled="saving" @click="leave">{{ readonly ? '返回' : '取消' }}</el-button>
      <!-- 取消后面的动作，例如档案卡片的“模板”和设置（参照站 0033） -->
      <slot name="tail" />
    </PageHeader>
    <!-- 保存途中不让改：改了也不在这次提交里 -->
    <div :key="round" ref="area" class="app-bill-area" :class="{ 'has-body': slots.body }" :inert="saving">
      <el-form
        ref="formRef"
        class="app-bill-form"
        :model="(bill.form as Record<string, unknown>)"
        :rules="rules"
        label-width="148px"
        :validate-on-rule-change="false"
        @submit.prevent
      >
        <div v-if="slots.head" v-show="!full" class="app-bill-head"><slot name="head" /></div>
        <div v-if="slots.body" class="app-bill-body"><slot name="body" /></div>
      </el-form>
      <div v-if="slots.detail" class="app-page-body app-bill-detail">
        <div class="app-page-main"><slot name="detail" /></div>
      </div>
    </div>
    <ConflictDialog v-model="conflictOpen" :message="conflictMessage" :groups="conflictGroups" @use-latest="bill.conflict.useLatest" @keep-mine="keepMine" />
  </div>
</template>

<style>
.app-bill-note {
  color: var(--el-text-color-secondary);
}
.app-bill-area {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
.app-bill-form {
  flex: none;
}
.app-bill-head {
  /* 参照站图 19：“+操作信息”下面到灰色隔断 13（逐行扫像素量的，2026-11-26） */
  padding: 3px 0 5px;
  background: var(--app-bg-container);
}
.app-bill-detail.app-page-body {
  flex: 1 0 260px;
}
/* 档案：头几个字段不动，下面滚动 */
.app-bill-area.has-body {
  overflow: hidden;
}
.has-body > .app-bill-form {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.has-body .app-bill-head {
  flex: none;
  /* 参照站 0033：表头下边框在输入框下沿往下 9（逐行扫像素量的） */
  padding: 3px 0 5px;
  border-bottom: 1px solid var(--app-divider);
}
/* 档案卡片的列比单据窄一点：参照站 0033 输入框 188 起、宽 337、列距 485；单据（图 19）是 180 起、列距 489，用默认值 */
.has-body .app-bill-head .app-field-grid {
  padding: 0 94px 0 40px;
}
/* 左右缩进由 FieldSection 的字段区给，标题通栏 */
.app-bill-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
</style>
