<script setup lang="ts" generic="Rec extends CardRecord, F extends object">
// 整页卡片的页面模式：标题行（标题、主状态、保存三种、取消或返回、动作）、表头和分组、明细或子表页签、表头联动、校验、冲突、离开确认。
// 页面只给规格（./spec.ts），这里不写任何业务名词。由列表模式在同一个页签里打开，样板是单据样例、档案样例。
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import type { FormItemRule, FormRules } from 'element-plus'
import { Setting } from '@element-plus/icons-vue'
import { useSessionStore } from '@/app/session.store'
import { useTab } from '@/app/tabs/tabHost'
import { useEntryBill } from '@/shared/entry/useEntryBill'
import { useEntryLines, type LinesTable } from '@/shared/entry/useEntryLines'
import type { RowValues } from '@/shared/entry/rows'
import ActionBar from '@/shared/ui/ActionBar.vue'
import BillPage from '@/shared/ui/BillPage.vue'
import DetailBar from '@/shared/ui/DetailBar.vue'
import EditTable from '@/shared/ui/edit-table/EditTable.vue'
import type { EditColumn, EditRow } from '@/shared/ui/edit-table/types'
import EmptyHint from '@/shared/ui/EmptyHint.vue'
import { confirm, toast } from '@/shared/ui/feedback'
import FieldGroup from '@/shared/ui/FieldGroup.vue'
import FieldSection from '@/shared/ui/FieldSection.vue'
import FieldTable from '@/shared/ui/FieldTable.vue'
import { findRef, refText, type RefItem } from '@/shared/ui/refs'
import { useRefNames } from '../refNames'
import CardFieldItem, { type FieldContext } from './CardFieldItem.vue'
import type { CardField, CardRecord, CardSpec, Picked } from './spec'

const props = defineProps<{
  spec: CardSpec<Rec, F>
  /** 打开的一张；新增时不传 */
  record?: Rec
  /** 只看 */
  readonly?: boolean
}>()
const emit = defineEmits<{ close: []; saved: [record: Rec] }>()
const spec = props.spec
const record = props.record
const route = useRoute()
/** 标题、图标、颜色取自路由，和全部应用里的一样；卡片是在当前页签里点开的 */
const { title: routeTitle = '', icon, tone } = route.meta
const session = useSessionStore()
const tab = useTab()

/* ---------- 字段 ---------- */

type Field = CardField<F, Rec>
type Input = Exclude<Field, { kind: 'show' }>
type RefField = Extract<Field, { kind: 'ref' }>
const groups = spec.groups ?? []
const inputs = [...spec.head, ...groups.flatMap((g) => g.fields)].filter((f): f is Input => f.kind !== 'show')
const fieldOf = (key: string) => inputs.find((f) => f.key === key)
const refFields = inputs.filter((f): f is RefField => f.kind === 'ref')
const main = refFields.find((f) => f.main)

/** 表单值是接口数据的一份拷贝：改表单不动打开的那张 */
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const bill = useEntryBill<F, Rec>({
  initial: () => copy(record ? spec.toForm(record) : spec.blank()),
  version: () => record?.version ?? 0,
  submit: (values, context) => spec.save(values, { ...context, id: record?.id }),
  conflict: () => ({
    toValues: (latest) => copy(spec.toForm(latest as unknown as Rec)),
    fields: inputs.map((f) => ({ key: f.key as Extract<keyof F, string>, label: f.label, text: (v: F) => textOf(f, v) })),
  }),
})
const form = bill.form
const values = form as Record<string, unknown>
const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
const isFilled = (f: Input) => (typeof f.filled === 'function' ? f.filled(form) : !!f.filled)
/** 开关、勾选框总有值，不管必填 */
const canRequire = (f: Input) => f.kind !== 'switch' && f.kind !== 'check'
/** 现在是不是必填：函数按表单算 */
const isRequired = (f: Input) => canRequire(f) && (typeof f.required === 'function' ? f.required(form) : !!f.required)

/** 必填按“请填写”“请选择”；别的校验返回文字就是错 */
const blankValues = spec.blank() as Record<string, unknown>
const rules: FormRules = Object.fromEntries(
  inputs.flatMap((f) => {
    const list: FormItemRule[] = []
    const typed = f.kind === 'text' || f.kind === 'textarea'
    // 按条件必填的也写成必填规则，条件不成立时由 FieldItem 的 required 关掉
    if (f.required && canRequire(f))
      list.push({
        required: true,
        message: `${typed || f.kind === 'amount' || f.kind === 'quantity' ? '请填写' : '请选择'}${f.label}`,
        ...(typed ? { whitespace: true } : {}),
        ...(Array.isArray(blankValues[f.key]) ? { type: 'array' as const } : {}),
      })
    const check = f.check
    if (check)
      list.push({
        validator: (_rule, _value, done) => {
          const message = check(form)
          done(message ? new Error(message) : undefined)
        },
      })
    return list.length > 0 ? [[f.key, list]] : []
  }),
)
/** check 看了别的字段：别的字段一改结果就变，交给表头重算（显示着错的、有值的），不能等再改一次这个字段 */
const checked = inputs.filter((f) => f.check)
watch(
  () => checked.map((f) => f.check!(form)),
  (now, before) => bill.revalidate(checked.filter((_, i) => now[i] !== before[i]).map((f) => f.key)),
)
/** 按条件必填的：条件一变同样重算，不成立了显示着的错就消，成立了空着的等保存。等字段的 required 换过再算 */
const conditional = inputs.filter((f) => typeof f.required === 'function' && canRequire(f))
watch(
  () => conditional.map(isRequired),
  (now, before) => bill.revalidate(conditional.filter((_, i) => now[i] !== before[i]).map((f) => f.key)),
  { flush: 'post' },
)

/** 树型参照的候选从接口取的，打开卡片时取一次 */
const trees = Object.fromEntries(
  refFields.flatMap((f) =>
    typeof f.nodes === 'function' ? [[f.key, useQuery({ queryKey: ['pattern', 'card', String(route.name), f.key], queryFn: f.nodes })]] : [],
  ),
)
const nodesOf = (f: RefField) => trees[f.key]?.data.value ?? (Array.isArray(f.nodes) ? f.nodes : [])
const names = useRefNames(refFields, values)
/** 参照字段选中的几项：树型从候选里找，列表型用记下的名称；候选里的属性原样带着 */
function itemsOf(f: RefField, source: F): RefItem[] {
  const nodes = nodesOf(f)
  return ([(source as Record<string, unknown>)[f.key] ?? []].flat() as string[])
    .filter(Boolean)
    .flatMap((id) => findRef(nodes, id) ?? names.item(f.key, id) ?? [])
}
const picks = ((key: string) => {
  const f = fieldOf(key)
  return f?.kind === 'ref' ? itemsOf(f, form) : []
}) as Picked<F>

/** 字段的值写成文字：锁住时显示、冲突对比用 */
function textOf(f: Input, source: F): string {
  const v = (source as Record<string, unknown>)[f.key]
  if (f.kind === 'ref') return itemsOf(f, source).map(refText).join('、')
  if (f.kind === 'select') return f.options.find((o) => o.value === v)?.label ?? ''
  if (f.kind === 'switch' || f.kind === 'check') return v ? '是' : '否'
  return v === null || v === undefined ? '' : String(v)
}

/* ---------- 明细 ---------- */

/** 规格里每张明细的行不一样，这里按通用的行处理 */
interface Lines {
  key: string
  label: string
  tableKey: string
  columns: EditColumn<EditRow>[]
  blank: () => RowValues<EditRow>
  lineNo?: string
  copy?: (values: RowValues<EditRow>) => Partial<RowValues<EditRow>>
  min?: number
}
/** 列的 validate 第三个参数由这里给：表单和打开的那张。页面不用自己另存当前是哪一张 */
const withCard = (columns: EditColumn<EditRow>[]) =>
  columns.map((c) => (c.validate ? { ...c, validate: (v: string | null, row: EditRow) => c.validate!(v, row, { form, record }) } : c))
const lineSpecs = ((spec.lines ?? []) as unknown as Lines[]).map((l) => ({ ...l, columns: withCard(l.columns) }))
const current = ref(lineSpecs[0]?.key ?? '')
const detailOpen = ref(true)
const full = ref(false)
const tables: Record<string, LinesTable | null> = {}
const picked = reactive<Record<string, EditRow[]>>(Object.fromEntries(lineSpecs.map((l) => [l.key, []])))
const rowsOf = (key: string) => (values[key] ?? []) as EditRow[]
/** 下一个行号：现有最大的整十往后排 */
const nextNo = (rows: EditRow[], key: string) =>
  String(Math.floor(Math.max(0, ...rows.map((r) => Number.parseInt(String(r[key] ?? ''), 10) || 0)) / 10) * 10 + 10)
const entries = Object.fromEntries(
  lineSpecs.map((l) => [
    l.key,
    useEntryLines<EditRow, F>(bill, l.key as never, {
      label: l.label,
      columns: () => l.columns,
      blank: (rows) => ({ ...l.blank(), ...(l.lineNo ? { [l.lineNo]: nextNo(rows, l.lineNo) } : {}) }),
      onCopy: (row, rows) => ({ ...l.copy?.(row), ...(l.lineNo ? { [l.lineNo]: nextNo(rows, l.lineNo) } : {}) }),
      table: () => tables[l.key],
      min: l.min,
      // 有错要聚焦时先露出来：切到这张、展开明细
      reveal: () => {
        current.value = l.key
        detailOpen.value = true
      },
    }),
  ]),
)
/** 表头改了，明细里显示着的错跟着重算（列的 validate 能看表头），空着的等保存 */
const lineKeys = new Set(lineSpecs.map((l) => l.key))
if (lineSpecs.some((l) => l.columns.some((c) => c.validate))) {
  watch(
    () => JSON.stringify(Object.entries(values).filter(([k]) => !lineKeys.has(k))),
    () => {
      for (const l of lineSpecs) entries[l.key]!.recheckShown()
    },
  )
}
const at = computed(() => lineSpecs.find((l) => l.key === current.value))
const lines = (key: string) => entries[key]!
const tabs = computed(() => lineSpecs.map((l) => ({ key: l.key, label: l.label, count: rowsOf(l.key).length })))
const notice = computed(() => (current.value ? lines(current.value).notice.value : ''))
const pickedNow = computed(() => picked[current.value] ?? [])

/** 单据：表头必填的没填齐不能增行，写明缺什么（document.md“明细”） */
const missing = computed(() =>
  spec.kind === 'bill' ? inputs.filter((f) => isRequired(f) && !isFilled(f) && empty(values[f.key])).map((f) => f.label) : [],
)
const reason = computed(() => (missing.value.length > 0 && !props.readonly ? `先填${missing.value.join('、')}，才能增行` : ''))
const setTable = (key: string, el: unknown) => {
  tables[key] = el as LinesTable | null
}
function removePicked() {
  lines(current.value).remove(pickedNow.value.map((r) => r.id))
}
function copyPicked() {
  lines(current.value).copy(pickedNow.value)
}
/** 重排行号：按现在的顺序改成 10、20、30…… */
function renumber() {
  const key = at.value?.lineNo
  if (key) rowsOf(current.value).forEach((r, i) => (r[key] = String((i + 1) * 10)))
}
const REMOVE = [{ action: 'remove', label: '删行' }]
const REMOVE_OK = [{ action: 'remove', allowed: true }]

/* ---------- 表头联动 ---------- */

/** 换了会让明细失效的字段：有行时先列出受影响的行，确认了才换 */
function beforeChange(key: string) {
  const f = fieldOf(key)
  const target = f?.kind === 'ref' && f.clears ? lineSpecs.find((l) => l.key === f.clears) : undefined
  if (!f || !target) return undefined
  return async (items: RefItem[]) => {
    const rows = rowsOf(target.key)
    if (rows.length === 0) return true
    const described = target.columns.find((c) => c.kind === 'text' && c.editable)
    const list = rows.map((r, i) => `第 ${i + 1} 行：${(described && r[described.key]) || '没填内容'}`)
    return confirm({
      title: `换${f.label}`,
      message: `从 ${textOf(f, form)} 换成 ${items.map(refText).join('、') || '空'}，下面 ${rows.length} 行明细会清掉：\n${list.join('\n')}`,
      confirmText: `换${f.label}并清掉明细`,
      cancelText: '不换',
      danger: true,
    })
  }
}
function changed(key: string) {
  const f = fieldOf(key)
  const target = f?.kind === 'ref' ? f.clears : undefined
  if (target) lines(target).remove(rowsOf(target).map((r) => r.id))
}

const ctx: FieldContext<F, Rec> = {
  form,
  record,
  nodes: (key) => nodesOf(fieldOf(key) as RefField),
  loading: (key) => !!trees[key]?.isLoading.value,
  load: (key) => names.loader(key),
  picked: (key) => names.picked(key),
  items: picks,
  text: (key) => textOf(fieldOf(key)!, form),
  required: (key) => {
    const f = fieldOf(key)
    return f && typeof f.required === 'function' ? isRequired(f) : undefined
  },
  beforeChange,
  changed,
}

/* ---------- 标题行 ---------- */

const title = record ? spec.title(record) : routeTitle
const status = record && spec.status ? spec.status(record) : undefined
const blocked = computed(() => !!main && empty(values[main.key]))
const note = computed(() => spec.note?.(form) ?? '')
const actions = (spec.actions ?? []).filter((a) => !a.permission || session.has(a.permission))
/** 一个动作没做完不接下一个 */
let busy = false
async function act(action: string) {
  if (busy) return
  busy = true
  try {
    await spec.run?.(action, { form, record })
  } finally {
    busy = false
  }
}
</script>

<template>
  <BillPage
    v-model:full="full"
    :bill="bill"
    :title="title"
    :icon="icon"
    :tone="tone"
    :rules="rules"
    :status="status"
    :readonly="readonly"
    :addable="!record"
    :submittable="spec.submittable"
    :blocked="blocked"
    :note="note"
    @close="emit('close')"
    @saved="(r) => emit('saved', r)"
    @dirty-change="tab.setDirty"
  >
    <template v-if="actions.length > 0" #actions>
      <el-button v-for="a in actions" :key="a.action" @click="act(a.action)">{{ a.label }}</el-button>
    </template>
    <!-- 档案：取消后面是模板和设置（参照站 0033），功能还没有做 -->
    <template v-if="spec.kind === 'archive'" #tail>
      <el-button @click="toast.warning('模板还没有做')">模板</el-button>
      <el-button class="app-icon-btn" :icon="Setting" aria-label="设置" title="设置" @click="toast.warning('设置还没有做')" />
    </template>

    <template #head>
      <FieldGroup>
        <CardFieldItem v-for="f in spec.head" :key="f.label" :field="f" :ctx="ctx" />
      </FieldGroup>
      <template v-if="spec.kind === 'bill'">
        <FieldGroup v-for="(g, i) in groups" :key="i" :title="g.title" :open="g.open ?? true">
          <CardFieldItem v-for="f in g.fields" :key="f.label" :field="f" :ctx="ctx" />
        </FieldGroup>
      </template>
    </template>

    <template v-if="spec.kind === 'archive'" #body>
      <FieldSection :title="spec.section ?? '基本信息'">
        <FieldGroup v-for="(g, i) in groups" :key="i" :title="g.title" :open="g.open ?? true">
          <CardFieldItem v-for="f in g.fields" :key="f.label" :field="f" :ctx="ctx" />
        </FieldGroup>
        <FieldTable v-if="lineSpecs.length > 0" v-model:tab="current" :tabs="lineSpecs.map((l) => ({ key: l.key, label: l.label }))" :label="`${routeTitle}子表`">
          <template v-if="!readonly" #actions><el-button @click="lines(current).add()">增行</el-button></template>
          <EditTable
            v-for="l in lineSpecs"
            v-show="current === l.key"
            :key="l.key"
            :ref="(el) => setTable(l.key, el)"
            height="100%"
            :table-key="l.tableKey"
            :rows="rowsOf(l.key)"
            :columns="l.columns"
            :readonly="readonly"
            :problems="lines(l.key).errors.value"
            @change="(c) => lines(l.key).onChange(c.row.id, c.key)"
            @reach-end="lines(l.key).add()"
          >
            <template v-if="!readonly" #actions="{ row }">
              <ActionBar :actions="REMOVE" :allowed="REMOVE_OK" @run="lines(l.key).remove([row.id])" />
            </template>
          </EditTable>
        </FieldTable>
      </FieldSection>
    </template>

    <template v-if="spec.kind === 'bill' && lineSpecs.length > 0" #detail>
      <DetailBar
        v-model:open="detailOpen"
        v-model:full="full"
        v-model:tab="current"
        :title="lineSpecs.length > 1 ? '明细' : lineSpecs[0]!.label"
        :count="rowsOf(current).length"
        :tabs="lineSpecs.length > 1 ? tabs : undefined"
        :selected="readonly ? undefined : pickedNow.length"
        :reason="reason"
        :error="notice"
      >
        <el-button-group v-if="!readonly">
          <el-button :disabled="missing.length > 0" @click="lines(current).add()">增行</el-button>
          <el-button :disabled="pickedNow.length === 0" @click="removePicked">删行</el-button>
          <el-button :disabled="pickedNow.length === 0" @click="copyPicked">复制行</el-button>
        </el-button-group>
        <el-button v-if="!readonly && at?.lineNo" :disabled="rowsOf(current).length === 0" @click="renumber">重排行号</el-button>
      </DetailBar>
      <div v-for="l in lineSpecs" v-show="detailOpen && current === l.key" :key="l.key" class="app-page-fill">
        <EditTable
          :ref="(el) => setTable(l.key, el)"
          v-model:selection="picked[l.key]"
          height="100%"
          :selectable="!readonly"
          :table-key="l.tableKey"
          :rows="rowsOf(l.key)"
          :columns="l.columns"
          :readonly="readonly"
          :problems="lines(l.key).errors.value"
          @change="(c) => lines(l.key).onChange(c.row.id, c.key)"
          @reach-end="missing.length === 0 && lines(l.key).add()"
        >
          <!-- 只看时不出勾选列和操作列（form.md“只看”） -->
          <template v-if="!readonly" #actions="{ row }">
            <ActionBar :actions="REMOVE" :allowed="REMOVE_OK" @run="lines(l.key).remove([row.id])" />
          </template>
          <template #empty><EmptyHint /></template>
        </EditTable>
      </div>
    </template>
  </BillPage>
</template>
