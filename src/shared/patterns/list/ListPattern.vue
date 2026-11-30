<script setup lang="ts" generic="Rec extends ListRecord, Q extends object">
// 列表的页面模式：标题行、查询区（查询方案、条件、高级查询）、状态页签、表格、合计、分页、空态，条件进地址；有整页卡片时在同一个页签里打开。
// 页面只给规格（./spec.ts），这里不写任何业务名词。样板是列表样例。页面自己的对话框放默认插槽。
import { computed, onActivated, reactive, ref, shallowRef, toRaw, useTemplateRef, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { ArrowDown, RefreshRight } from '@element-plus/icons-vue'
import { ApiError, newIdempotencyKey } from '@/api/http'
import type { PermissionCode } from '@/app/permissions'
import { usePreferencesStore } from '@/app/preferences.store'
import { useSessionStore } from '@/app/session.store'
import { useTabQuery } from '@/app/tabs/useTabQuery'
import { formatAmount, sumAmounts } from '@/shared/money/amount'
import ActionBar from '@/shared/ui/ActionBar.vue'
import DataTable from '@/shared/ui/DataTable.vue'
import { confirm, toast } from '@/shared/ui/feedback'
import { alertFailed, reportRemoved } from '../outcome'
import PageHeader from '@/shared/ui/PageHeader.vue'
import QueryBar from '@/shared/ui/QueryBar.vue'
import QueryCheck from '@/shared/ui/QueryCheck.vue'
import QueryFx from '@/shared/ui/QueryFx.vue'
import RefPicker from '@/shared/ui/RefPicker.vue'
import StatusTabs from '@/shared/ui/StatusTabs.vue'
import StatusTag from '@/shared/ui/StatusTag.vue'
import ViewSwitch from '@/shared/ui/ViewSwitch.vue'
import CardPattern from '../card/CardPattern.vue'
import type { CardRecord, CardSpec } from '../card/spec'
import { useRefNames } from '../refNames'
import type { ListAction, ListColumn, ListRecord, ListSpec, QueryField } from './spec'

const props = defineProps<{ spec: ListSpec<Rec, Q> }>()
defineSlots<{ /** 页面自己的对话框 */ default?(): unknown }>()
const spec = props.spec
const route = useRoute()
/** 标题、图标、颜色取自路由，和全部应用里的一样；页签切走后 route 会变，所以打开时取一次 */
const { title = '', icon, tone } = route.meta
const prefs = usePreferencesStore()
const session = useSessionStore()
const writeQuery = useTabQuery()

/* ---------- 条件 ---------- */

type Value = string | string[] | boolean | null
type Values = Record<string, Value>
const fields = spec.query.fields
const advanced = (spec.query.advanced ?? []).flatMap((key) => fields.filter((f) => f.key === key))
const blankValues = spec.query.blank() as unknown as Values
const form = reactive(spec.query.blank()) as unknown as Values
// 同一份条件按条件类型取：v-model 要知道值的类型
const text = form as Record<string, string>
const dates = form as Record<string, string[] | null>
const ids = form as Record<string, string | string[]>
const checks = form as Record<string, boolean>
const copy = (): Q => structuredClone(toRaw(form)) as unknown as Q

const empty = (v: Value | undefined) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
const isRequired = (f: QueryField<Q>) => (f.kind === 'ref' || f.kind === 'dates') && !!f.required
const missingOf = () => fields.filter((f) => isRequired(f) && empty(form[f.key])).map((f) => f.label)
/** 必填而默认条件给不出的（如主组织）：清空条件、换回快速查询时保留当前值 */
const kept = (): Values => Object.fromEntries(fields.filter((f) => isRequired(f) && empty(blankValues[f.key])).map((f) => [f.key, form[f.key]!]))

/** 树型参照的候选从接口取的，打开页面时取一次 */
const trees = Object.fromEntries(
  fields.flatMap((f) =>
    f.kind === 'ref' && typeof f.nodes === 'function' ? [[f.key, useQuery({ queryKey: ['pattern', spec.tableKey, 'ref', f.key], queryFn: f.nodes })]] : [],
  ),
)
/** 列表型参照的名称：弹层里查到过的记着（按条件分开），没见过的用 lookup 按 id 补 */
type RefField = Extract<QueryField<Q>, { kind: 'ref' }>
const names = useRefNames(
  fields.filter((f): f is RefField => f.kind === 'ref'),
  form,
)
/** 查询行放哪些：只在高级查询里的不放 */
const rowFields = fields.filter((f) => !f.advancedOnly)

const tried = ref(false)
function refProps(f: RefField) {
  const tree = trees[f.key]
  return {
    title: f.label,
    nodes: tree ? (tree.data.value ?? []) : Array.isArray(f.nodes) ? f.nodes : undefined,
    loading: tree?.isLoading.value,
    load: names.loader(f.key),
    columns: f.columns,
    picked: names.picked(f.key),
    withChildren: f.withChildren,
    scope: f.scope,
    required: f.required,
    invalid: tried.value && !!f.required && empty(form[f.key]),
  }
}

/* ---------- 地址 ---------- */

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** 和默认条件一样的不写；勾选写 1 / 0，多选用逗号连起来 */
function toUrl(values: Values) {
  return Object.fromEntries(
    fields.flatMap((f) => {
      if (!f.url) return []
      const v = values[f.key] ?? null
      if (same(v, blankValues[f.key])) return [[f.url, undefined]]
      return [[f.url, typeof v === 'boolean' ? (v ? '1' : '0') : Array.isArray(v) ? v.join(',') : (v ?? undefined)]]
    }),
  )
}
for (const f of fields) {
  const raw = f.url ? route.query[f.url] : undefined
  if (typeof raw !== 'string') continue
  form[f.key] = f.kind === 'check' ? raw === '1' : f.kind === 'dates' || Array.isArray(blankValues[f.key]) ? raw.split(',').filter(Boolean) : raw
}

/* ---------- 查询 ---------- */

const asked = ref(null) as Ref<Q | null>
const missing = ref(missingOf())
const status = ref(spec.status?.default ?? 'all')
const page = ref(1)
const size = ref(100)
/** 标题后面的“显示停用”：勾了立即重新查 */
const showDisabled = ref(false)
watch(showDisabled, () => {
  page.value = 1
})

const list = useQuery({
  queryKey: ['pattern', spec.tableKey, 'list', asked, status, page, size, showDisabled],
  queryFn: () =>
    spec.list(asked.value!, {
      status: status.value === 'all' ? undefined : status.value,
      page: page.value,
      size: size.value,
      ...(spec.showDisabled ? { disabled: showDisabled.value } : {}),
    }),
  enabled: computed(() => asked.value !== null),
  // 换页、换页签时先留着上一批，查到再换，加载中不露空态
  placeholderData: keepPreviousData,
})
const data = computed(() => (asked.value ? list.data.value : undefined))
const error = computed(() => (asked.value && list.error.value instanceof ApiError ? list.error.value : null))
const rows = computed(() => data.value?.list ?? [])

/** Enter、点查询、刷新、重新查询都走这里：按现在框里的条件查 */
function run() {
  tried.value = true
  const lack = missingOf()
  if (lack.length > 0) {
    asked.value = null
    missing.value = lack
    // 参照框能标红；日期范围标不了，提示一句
    const unmarked = fields.filter((f) => f.kind === 'dates' && isRequired(f) && empty(form[f.key])).map((f) => f.label)
    if (unmarked.length > 0) toast.warning(`${unmarked.join('、')}必填`)
    return
  }
  const next = copy()
  const again = same(next, asked.value) && page.value === 1
  missing.value = []
  asked.value = next
  page.value = 1
  writeQuery(toUrl(next as unknown as Values))
  if (again) void list.refetch()
}
// 打开时条件齐了（默认的或地址里的）就查
if (missing.value.length === 0) run()

// 切回本页签时按刚才的条件重新查：别的页签可能改过数据（list.md“切回页签”）。没查过的不查；卡片开着也只刷背后的列表。
// 数据没变时 vue-query 给回原来那一份，勾选、滚动位置都在；变了按 DataTable 的规矩清掉勾选
let first = true
onActivated(() => {
  if (first) first = false
  else if (asked.value) void list.refetch()
})

const tabs = computed(() => {
  const counts = data.value?.counts
  return [...(spec.status?.tabs ?? []).map((t) => ({ ...t, count: counts?.[t.key] })), { key: 'all', label: '全部' }]
})

/** 合计行：本页合计，小数位跟列 */
const summary = computed(() => {
  if (!spec.sum) return null
  const values = Object.fromEntries(
    spec.sum.map((key) => {
      const column = spec.columns.find((c) => c.key === key)
      const scale = column?.kind === 'amount' || column?.kind === 'quantity' ? (column.scale ?? 2) : 0
      return [key, formatAmount(sumAmounts(rows.value.map((r) => r[key] as string | null), scale), scale)]
    }),
  )
  return { label: '本页合计', values }
})

/* ---------- 查询方案 ---------- */

const scheme = ref('default')
const schemes = computed(() => [{ key: 'default', label: '快速查询' }, ...prefs.schemesOf(spec.tableKey).map((s) => ({ key: s.key, label: s.label, own: true }))])
function pickScheme(key: string) {
  scheme.value = key
  const saved = prefs.schemesOf(spec.tableKey).find((s) => s.key === key)
  Object.assign(form, spec.query.blank(), saved?.values ?? kept())
  run()
}
function saveScheme(label: string) {
  scheme.value = prefs.saveScheme(spec.tableKey, label, copy() as Record<string, unknown>)
  toast.success('已存为查询方案')
}
function removeScheme(key: string) {
  prefs.removeScheme(spec.tableKey, key)
  scheme.value = 'default'
  toast.success('已删除查询方案')
}
function reset() {
  Object.assign(form, spec.query.blank(), kept())
  status.value = spec.status?.default ?? 'all'
  scheme.value = 'default'
  run()
}

/* ---------- 动作 ---------- */

/** 没有权限码的动作不显示；哪一行能做什么看行里的 allowedActions */
const can = (permission?: PermissionCode) => !permission || session.has(permission)
const create = computed(() => (spec.create && can(spec.create.permission) ? spec.create : undefined))
const canRemove = computed(() => !!spec.remove && can(spec.remove.permission))
const actions = computed(() => (spec.actions ?? []).filter((a) => can(a.permission)))
const table = useTemplateRef<{ clearSelection(): Promise<void> }>('table')
const selection = ref([]) as Ref<Rec[]>
const blocked = (a: ListAction) => (a.needs === 'some' ? selection.value.length === 0 : a.needs === 'one' ? selection.value.length !== 1 : false)
const rowsFor = (a: ListAction) => (a.needs ? selection.value : [])

/** 先确认，再按逐行结果提示；只删一行被引用、这一行又能停用时给“改为停用”。返回是否删了 */
async function removeRows(targets: Rec[]): Promise<boolean> {
  const { noun, title, run } = spec.remove!
  const ok = await confirm({
    title: `删除${noun}`,
    message: `删除${targets.length === 1 ? ` ${title(targets[0]!)}` : `选中的 ${targets.length} 条${noun}`}？删除后不能恢复。`,
    confirmText: '删除',
    cancelText: '不删',
    danger: true,
  })
  if (!ok) return false
  const results = await run(targets, newIdempotencyKey())
  const only = targets.length === 1 ? targets[0]! : undefined
  const canDisable = !!spec.setEnabled && !!only?.allowedActions?.some((a) => a.action === 'disable' && a.allowed)
  await reportRemoved(results, '条', only && { title: title(only), disable: canDisable ? () => toggle(only, false) : undefined })
  return true
}

/** 启用、停用：停用先确认，成功了提示；返回是否做了 */
async function setEnabled(row: Rec, enabled: boolean): Promise<boolean> {
  const { noun, title } = spec.setEnabled!
  if (!enabled) {
    const ok = await confirm({ title: `停用${noun}`, message: `停用 ${title(row)}？停用后新单据选不到，历史单据仍显示原值。`, confirmText: '停用' })
    if (!ok) return false
  }
  await toggle(row, enabled)
  return true
}
async function toggle(row: Rec, enabled: boolean) {
  await spec.setEnabled!.run(row, enabled, newIdempotencyKey())
  toast.success(enabled ? '已启用' : '已停用')
}

/** 动作的按钮名：出错标题“没有××成功”用 */
const FIXED: Record<string, string> = { create: '新增', edit: '修改', open: '打开', delete: '删除', enable: '启用', disable: '停用' }
function labelOf(action: string): string | undefined {
  for (const a of spec.actions ?? []) {
    if (a.action === action) return a.label
    const m = a.menu?.find((x) => x.action === action)
    if (m) return m.label
  }
  return spec.rowActions?.find((a) => a.action === action)?.label ?? FIXED[action] ?? spec.create?.from?.find((f) => f.action === action)?.label
}

/* ---------- 整页卡片 ---------- */

/** 规格在 defineCard 里按自己的类型检查过，这里只管打开 */
const cardSpec = spec.card as unknown as CardSpec<CardRecord, object> | undefined
/** 打开着的卡片：新增时没有 record；每打开一次换一个 key，卡片从头建 */
const card = shallowRef<{ key: number; record?: CardRecord; readonly: boolean } | null>(null)
let opened = 0
const canEditRow = (row: Rec) => !!row.allowedActions?.some((a) => a.action === 'edit' && a.allowed)
/** 新增、修改、打开（单据只看，档案能改就改）。按 id 取最新的一张，取不到留在列表 */
async function openCard(action: 'create' | 'edit' | 'open', row?: Rec) {
  if (!cardSpec) return
  const record = row ? await cardSpec.load(row.id) : undefined
  const readonly = action === 'open' && (cardSpec.kind === 'bill' || !(row && canEditRow(row)))
  card.value = { key: ++opened, record, readonly }
}
async function onCardSaved() {
  await table.value?.clearSelection()
  if (asked.value) await list.refetch()
}
const opensCard = (action: string) => !!cardSpec && (action === 'create' || action === 'edit' || action === 'open')

/** 一个动作没做完不接下一个：连点不重发 */
let busy = false
/** 数据变了（删了，或页面返回 true）或出错了就清掉勾选、重新查：出错时数据可能已被他人改动 */
async function act(action: string, targets: Rec[], fromRow = false) {
  if (busy) return
  busy = true
  try {
    try {
      if (opensCard(action)) {
        await openCard(action as 'create' | 'edit' | 'open', targets[0])
        return
      }
      // 操作列的启停归模式；标题行的批量启停照常交给 run
      const onOff = fromRow && (action === 'enable' || action === 'disable') && !!spec.setEnabled
      const changed =
        action === 'delete' && spec.remove
          ? await removeRows(targets)
          : onOff
            ? await setEnabled(targets[0]!, action === 'enable')
            : await spec.run(action, targets, newIdempotencyKey())
      if (changed !== true) return
    } catch (e) {
      if (!(e instanceof ApiError)) throw e
      await alertFailed(labelOf(action), e)
    }
    await table.value?.clearSelection()
    if (asked.value) await list.refetch()
  } finally {
    busy = false
  }
}
/** 双击、单号链接：有卡片就打开它 */
const openRow = (row: Rec) => (cardSpec ? act('open', [row]) : spec.open?.(row))

/* ---------- 格子 ---------- */

const links = spec.columns.filter((c) => c.link)
const tags = spec.columns.filter((c) => c.tag)
const cellText = (row: Rec, c: ListColumn<Rec>) => (c.text ? c.text(row) : String(row[c.key] ?? ''))
const follow = (row: Rec, c: ListColumn<Rec>) => (c.link === 'open' ? openRow(row) : c.link?.(row))
</script>

<template>
  <!-- 卡片打开时列表只藏不卸：返回时条件、页码、滚动位置都还在 -->
  <div v-show="!card" class="app-page">
    <PageHeader :title="title" :icon="icon" :tone="tone">
      <template v-if="spec.showDisabled" #after><el-checkbox v-model="showDisabled" :label="spec.showDisabled" /></template>
      <!-- 新增是按钮时和删除连成一组，是菜单时分开（照原型“供应商-集团”“采购订单维护”） -->
      <el-button-group v-if="create && !create.from && canRemove">
        <el-button type="primary" @click="act('create', [])">新增</el-button>
        <el-button :disabled="selection.length === 0" @click="act('delete', selection)">删除</el-button>
      </el-button-group>
      <el-dropdown v-else-if="create?.from" trigger="click" @command="(a: string) => act(a, [])">
        <el-button type="primary">新增<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="create">自制</el-dropdown-item>
            <el-dropdown-item v-for="s in create.from" :key="s.action" :command="s.action">{{ s.label }}</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-button v-else-if="create" type="primary" @click="act('create', [])">新增</el-button>
      <el-button v-if="canRemove && !(create && !create.from)" :disabled="selection.length === 0" @click="act('delete', selection)">删除</el-button>
      <template v-for="a in actions" :key="a.action">
        <el-dropdown v-if="a.menu && a.split" split-button trigger="click" :disabled="blocked(a)" @click="act(a.action, rowsFor(a))" @command="(c: string) => act(c, rowsFor(a))">
          {{ a.label }}
          <template #dropdown>
            <el-dropdown-menu><el-dropdown-item v-for="m in a.menu" :key="m.action" :command="m.action">{{ m.label }}</el-dropdown-item></el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-dropdown v-else-if="a.menu" trigger="click" :disabled="blocked(a)" @command="(c: string) => act(c, rowsFor(a))">
          <el-button :disabled="blocked(a)">{{ a.label }}<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
          <template #dropdown>
            <el-dropdown-menu><el-dropdown-item v-for="m in a.menu" :key="m.action" :command="m.action">{{ m.label }}</el-dropdown-item></el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-button v-else :disabled="blocked(a)" @click="act(a.action, rowsFor(a))">{{ a.label }}</el-button>
      </template>
      <el-button class="app-icon-btn" :icon="RefreshRight" aria-label="刷新" title="刷新" @click="run" />
    </PageHeader>
    <QueryBar :scheme="scheme" :schemes="schemes" @update:scheme="pickScheme" @save-scheme="saveScheme" @remove-scheme="removeScheme" @search="run" @reset="reset">
      <template v-for="f in rowFields" :key="f.key">
        <QueryFx v-if="f.kind === 'ref' && f.fx"><RefPicker v-model="ids[f.key]!" v-bind="refProps(f)" /></QueryFx>
        <RefPicker v-else-if="f.kind === 'ref'" v-model="ids[f.key]!" v-bind="refProps(f)" />
        <el-date-picker
          v-else-if="f.kind === 'dates'"
          v-model="dates[f.key]"
          class="app-dates is-wide"
          :class="{ 'is-required': f.required }"
          type="daterange"
          value-format="YYYY-MM-DD"
          range-separator="~"
          :start-placeholder="`${f.label}起`"
          :end-placeholder="`${f.label}止`"
        />
        <el-input v-else-if="f.kind === 'text'" v-model="text[f.key]" :name="`query-${f.key}`" :placeholder="f.label" clearable />
        <el-select v-else-if="f.kind === 'select'" v-model="ids[f.key]" :placeholder="f.label" :multiple="f.multiple" collapse-tags collapse-tags-tooltip clearable>
          <el-option v-for="o in f.options" :key="o.value" :value="o.value" :label="o.label" />
        </el-select>
        <QueryCheck v-else v-model="checks[f.key]!" :label="f.label" />
      </template>
      <template v-if="advanced.length > 0" #advanced>
        <el-form label-width="80px">
          <el-form-item v-for="f in advanced" :key="f.key" :label="f.label">
            <RefPicker v-if="f.kind === 'ref'" v-model="ids[f.key]!" v-bind="refProps(f)" />
            <el-date-picker
              v-else-if="f.kind === 'dates'"
              v-model="dates[f.key]"
              class="app-dates is-wide"
              :class="{ 'is-required': f.required }"
              type="daterange"
              value-format="YYYY-MM-DD"
              range-separator="~"
              :start-placeholder="`${f.label}起`"
              :end-placeholder="`${f.label}止`"
            />
            <el-input v-else-if="f.kind === 'text'" v-model="text[f.key]" :name="`query-${f.key}`" />
            <el-select v-else-if="f.kind === 'select'" v-model="ids[f.key]" :multiple="f.multiple" collapse-tags collapse-tags-tooltip clearable>
              <el-option v-for="o in f.options" :key="o.value" :value="o.value" :label="o.label" />
            </el-select>
            <QueryCheck v-else v-model="checks[f.key]!" :label="f.label" />
          </el-form-item>
        </el-form>
      </template>
    </QueryBar>
    <div class="app-page-body">
      <div class="app-page-main">
        <StatusTabs v-if="spec.status" v-model="status" :tabs="tabs" @update:model-value="page = 1"><ViewSwitch v-if="spec.views" /></StatusTabs>
        <div class="app-page-fill">
          <DataTable
            ref="table"
            v-model:selection="selection"
            v-model:page="page"
            v-model:size="size"
            :table-key="spec.tableKey"
            :rows="rows"
            :columns="spec.columns"
            :total="data?.total ?? 0"
            :loading="list.isFetching.value"
            :error="error"
            :missing="missing"
            :summary="summary"
            @retry="run"
            @row-open="openRow"
          >
            <template v-for="c in links" :key="c.key" #[`cell-${c.key}`]="{ row }">
              <a v-if="cellText(row, c)" class="app-link" @click="follow(row, c)">{{ cellText(row, c) }}</a><span v-else />
            </template>
            <template v-for="c in tags" :key="c.key" #[`cell-${c.key}`]="{ row }">
              <StatusTag v-bind="c.tag!(row)" />
            </template>
            <template v-if="spec.rowActions" #actions="{ row }">
              <ActionBar :actions="spec.rowActions" :allowed="row.allowedActions ?? []" @run="(a) => act(a, [row], true)" @blocked="(_a, reason) => toast.warning(reason)" />
            </template>
          </DataTable>
        </div>
      </div>
    </div>
  </div>
  <CardPattern v-if="card && cardSpec" :key="card.key" :spec="cardSpec" :record="card.record" :readonly="card.readonly" @saved="onCardSaved" @close="card = null" />
  <!-- 页面自己的对话框：卡片打开时也要能弹 -->
  <slot />
</template>
