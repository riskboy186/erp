<script setup lang="ts" generic="Rec extends ArchiveRecord, Row extends EditRow">
// 表内编辑档案的页面模式：标题行选组织，左树选节点，右表增行、修改、删除，整表一次保存；浏览时逐行启停、删除。
// 页面只给规格（./spec.ts），这里不写任何业务名词。样板是项目岗位。
import { computed, nextTick, onActivated, ref, useTemplateRef, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { Grid, RefreshRight } from '@element-plus/icons-vue'
import { ApiError, newIdempotencyKey } from '@/api/http'
import type { OrgNode } from '@/api/generated/model'
import { useTab } from '@/app/tabs/tabHost'
import { useTabQuery } from '@/app/tabs/useTabQuery'
import { useEntryTable } from '@/shared/entry/useEntryTable'
import ActionBar from '@/shared/ui/ActionBar.vue'
import ConflictDialog from '@/shared/ui/ConflictDialog.vue'
import DetailBar from '@/shared/ui/DetailBar.vue'
import EditTable from '@/shared/ui/edit-table/EditTable.vue'
import type { EditColumn, EditError, EditRow } from '@/shared/ui/edit-table/types'
import EmptyHint from '@/shared/ui/EmptyHint.vue'
import PageHeader from '@/shared/ui/PageHeader.vue'
import RefPicker from '@/shared/ui/RefPicker.vue'
import TreeLayout from '@/shared/ui/TreeLayout.vue'
import { confirm, toast } from '@/shared/ui/feedback'
import { alertFailed, explainBlocked, reportRemoved } from '../outcome'
import PageBody from './PageBody.vue'
import type { ArchiveNode, ArchiveRecord, ArchiveScope, TableEditSpec } from './spec'

const props = defineProps<{ spec: TableEditSpec<Rec, Row> }>()
const spec = props.spec
const route = useRoute()
/** 标题、图标、颜色取自路由，和全部应用里的一样；页签切走后 route 会变，所以打开时取一次 */
const { title = '', icon, tone } = route.meta
const tab = useTab()
const writeQuery = useTabQuery()

/* ---------- 组织、节点、显示停用：都在地址里 ---------- */

const param = spec.tree?.param ?? ''
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const orgId = ref(str(route.query.org))
const nodeId = ref(param ? str(route.query[param]) : '')
const showDisabled = ref(route.query.disabled === 'true')

const orgs = useQuery({
  queryKey: ['pattern', spec.tableKey, 'orgs'],
  queryFn: () => spec.org!.load(),
  enabled: !!spec.org,
})
/** 有组织的页面要先有组织 */
const orgReady = computed(() => !spec.org || orgId.value !== '')
const tree = useQuery({
  queryKey: ['pattern', spec.tableKey, 'tree', orgId],
  queryFn: () => spec.tree!.load(orgId.value),
  enabled: computed(() => !!spec.tree && orgReady.value),
})

const firstEnabled = (nodes: OrgNode[]): OrgNode | undefined => nodes.find((n) => n.enabled) ?? nodes.map((n) => firstEnabled(n.children)).find(Boolean)
watch(
  () => orgs.data.value,
  (list) => {
    if (list && !orgId.value) orgId.value = firstEnabled(list)?.id ?? ''
  },
  { immediate: true },
)

const nodes = computed(() => tree.data.value ?? [])
function findNode(list: ArchiveNode[], id: string): ArchiveNode | undefined {
  for (const n of list) {
    const hit = n.id === id ? n : findNode(n.children, id)
    if (hit) return hit
  }
  return undefined
}
const node = computed(() => findNode(nodes.value, nodeId.value))
watch(nodes, (list) => {
  if (list.length > 0 && !node.value) nodeId.value = list[0]!.id
})
watch([orgId, nodeId, showDisabled], () => {
  writeQuery({
    org: orgId.value || undefined,
    ...(param ? { [param]: nodeId.value || undefined } : {}),
    disabled: showDisabled.value ? 'true' : undefined,
  })
})
const label = (n: { code: string | null; name: string | null }) => `${n.code ?? ''} ${n.name ?? ''}`.trim()
const loadingScope = computed(() => orgs.isLoading.value || tree.isLoading.value)

/** 正在编辑就先问要不要放弃；不放弃就留在原来的节点 */
const leaveEdit = async () => !entry.editing.value || (await entry.cancel())

/* ---------- 列表 ---------- */

const scope = computed<ArchiveScope>(() => ({ org: orgId.value, node: nodeId.value, disabled: showDisabled.value }))
/** 范围定了才查：有组织要先有组织，有树要先选中节点 */
const scopeReady = computed(() => orgReady.value && (!spec.tree || node.value !== undefined))
const list = useQuery({
  queryKey: ['pattern', spec.tableKey, 'list', scope],
  queryFn: () => spec.list(scope.value),
  enabled: scopeReady,
})
const error = computed(() => (list.error.value instanceof ApiError ? list.error.value : null))
const records = computed(() => (error.value?.kind === 'forbidden' ? [] : (list.data.value?.list ?? [])))
const byId = computed(() => new Map(records.value.map((r) => [r.id, r])))
/** 节点自己没有数据时，接口给出在用的是哪一级的 */
const inherited = computed(() => list.data.value?.inheritedFrom)
/** 能不能在这里增行、修改：查询结果说能、有树时节点也说能，才能 */
const maintain = computed(() => {
  if (spec.tree && !node.value?.canMaintain) return { can: false, reason: node.value?.reason }
  const result = list.data.value
  return { can: !!result?.canMaintain, reason: result?.reason }
})

const viewRows = computed<Row[]>(() => records.value.map((r) => ({ id: r.id, ...spec.toRow(r) }) as unknown as Row))

// 切回本页签时刷新：别处可能改过；正在编辑就不动
let first = true
onActivated(() => {
  if (first) first = false
  else if (!entry.editing.value) void list.refetch()
})

const canEditRow = (row: Row) => entry.isNew(row.id) || allowedOf(row, 'edit').allowed
/** 规格里写了能改的列，再看这一行能不能改 */
const columns: EditColumn<Row>[] = spec.columns.map((c) =>
  c.editable ? { ...c, editable: (row: Row) => canEditRow(row) && (typeof c.editable === 'function' ? c.editable(row) : true) } : c,
)

/* ---------- 表内编辑 ---------- */

const table = useTemplateRef<{ validate(): Promise<EditError[]>; focusCell(rowId: string, key: string): Promise<void>; clearSelection(): Promise<void> }>('table')
const selection = ref([]) as Ref<Row[]>
const firstKey = columns.find((c) => c.editable)?.key ?? columns[0]!.key

const entry = useEntryTable<Row>({
  columns: () => columns,
  blank: spec.blank,
  versionOf: (id) => byId.value.get(id)?.version ?? 0,
  validate: async () => (await table.value?.validate()) ?? [],
  focusCell: async (rowId, key) => table.value?.focusCell(rowId, key),
  rowTitle: (row) => label(row as unknown as { code: string | null; name: string | null }),
  async submit(changes, idempotencyKey) {
    await spec.save(changes, scope.value, idempotencyKey)
    await list.refetch()
  },
  readLatest: (latest) => ({
    rows: (latest.rows as Rec[]).map((r) => ({ id: r.id, version: r.version, values: spec.toRow(r) })),
    removed: latest.removed as string[],
  }),
})
const { editing, draft, errors, saving, dirty } = entry
const { open: conflictOpen, message: conflictMessage, groups: conflictGroups } = entry.conflict
watch(dirty, (v) => tab.setDirty(v))

const rows = computed(() => (editing.value ? draft.value : viewRows.value))
/** 取消或保存后回到原来选中的行 */
let backTo: string | undefined

async function startEdit() {
  if (editing.value) return
  backTo = selection.value[0]?.id
  entry.start(viewRows.value)
  await nextTick()
}
async function addRow() {
  await startEdit()
  const row = entry.addRow()
  await table.value?.focusCell(row.id, firstKey)
}
async function editRow(row?: Row) {
  await startEdit()
  const target = row?.id ?? backTo ?? draft.value[0]?.id
  if (target) await table.value?.focusCell(target, firstKey)
}
const canRemove = (row: Row) => entry.isNew(row.id) || allowedOf(row, 'delete').allowed
function removeSelected() {
  const blocked = selection.value.filter((r) => !canRemove(r))
  entry.removeRows(selection.value.filter(canRemove).map((r) => r.id))
  if (blocked.length > 0) toast.warning(`${blocked.map((r) => rowLabel(r)).join('、')}不能删：${allowedOf(blocked[0]!, 'delete').reason ?? ''}`)
}
async function cancelEdit() {
  if (await entry.cancel()) await table.value?.clearSelection()
}

/* ---------- 浏览态的动作 ---------- */

const rowLabel = (row: Row) => label(row as unknown as { code: string | null; name: string | null })
function allowedOf(row: { id: string }, action: string) {
  return byId.value.get(row.id)?.allowedActions.find((a) => a.action === action) ?? { action, allowed: false, reason: '当前不可用' }
}
const rowActions = (row: Row) => [
  { action: 'edit', label: '修改' },
  byId.value.get(row.id)?.enabled ? { action: 'disable', label: '停用' } : { action: 'enable', label: '启用' },
  { action: 'delete', label: '删除' },
]

async function setEnabled(record: Rec, enabled: boolean): Promise<boolean> {
  await spec.setEnabled(record, enabled, newIdempotencyKey())
  toast.success(enabled ? '已启用' : '已停用')
  return true
}
async function removeRecords(targets: Rec[]): Promise<boolean> {
  const ok = await confirm({
    title: `删除${spec.noun}`,
    message: `删除${targets.length === 1 ? ` ${label(targets[0]!)}` : `选中的 ${targets.length} 个${spec.noun}`}？删除后不能恢复。`,
    confirmText: '删除',
    cancelText: '不删',
    danger: true,
  })
  if (!ok) return false
  const results = await spec.remove(
    targets.map((r) => ({ id: r.id, version: r.version })),
    newIdempotencyKey(),
  )
  const only = targets.length === 1 ? targets[0]! : undefined
  await reportRemoved(results, '个', only && { title: label(only), disable: disableOf(only) })
  return true
}
/** 这一行能停用：给“改为停用”用 */
const disableOf = (record: Rec) => (record.allowedActions.some((a) => a.action === 'disable' && a.allowed) ? () => setEnabled(record, false) : undefined)
/** 点了灰着的动作（删除）：说明原因，能停用的给“改为停用” */
const explainRow = (record: Rec, reason: string) => explainBlocked(label(record), reason, [], disableOf(record))
const notYet = (what: string) => toast.warning(`${what}还没有做`)

/** 动过或失败了就刷新：失败时数据可能已被他人改动，要拿最新的行和可办动作。没动就不刷 */
async function guarded(job: () => Promise<boolean>, what: string) {
  try {
    if (!(await job())) return
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    await alertFailed(what, e)
  }
  await table.value?.clearSelection()
  await list.refetch()
}
async function run(action: string, row: Row) {
  const record = byId.value.get(row.id)
  if (!record) return
  if (action === 'edit') return editRow(row)
  if (action === 'delete') return guarded(() => removeRecords([record]), '删除')
  if (action === 'enable') return guarded(() => setEnabled(record, true), '启用')
  const ok = await confirm({ title: `停用${spec.noun}`, message: `停用 ${label(record)}？停用后新单据选不到，历史单据仍显示原值。`, confirmText: '停用' })
  if (ok) await guarded(() => setEnabled(record, false), '停用')
}
const deleteSelected = () => guarded(() => removeRecords(selection.value.flatMap((r) => byId.value.get(r.id) ?? [])), '删除')

/* ---------- 布局 ---------- */

const listOpen = ref(true)
const full = ref(false)
</script>

<template>
  <div class="app-page">
    <PageHeader v-show="!full" :title="title" :icon="icon" :tone="tone">
      <template #after>
        <RefPicker
          v-if="spec.org"
          v-model="orgId"
          :nodes="orgs.data.value ?? []"
          :loading="orgs.isLoading.value"
          :title="spec.org.title"
          :scope="spec.org.scope"
          required
          :disabled="editing"
        />
        <el-checkbox v-model="showDisabled" :label="spec.showDisabled" :disabled="editing" />
      </template>
    </PageHeader>
    <component
      :is="spec.tree ? TreeLayout : PageBody"
      v-model="nodeId"
      :noun="spec.tree?.noun"
      :nodes="nodes"
      :label="label"
      :loading="loadingScope"
      :before-select="leaveEdit"
      :full="full"
    >
      <template #empty>
        <EmptyHint v-if="orgs.isError.value" title="组织没取到"><el-button @click="orgs.refetch()">重新查询</el-button></EmptyHint>
        <EmptyHint v-else-if="!orgReady" />
        <EmptyHint v-else-if="tree.isError.value" :title="`${spec.tree?.noun}没取到`"><el-button @click="tree.refetch()">重新查询</el-button></EmptyHint>
      </template>
      <DetailBar v-model:open="listOpen" v-model:full="full" :title="spec.noun" :count="rows.length" :selected="selection.length" :reason="scopeReady && !maintain.can ? maintain.reason : undefined">
        <template v-if="maintain.can && editing">
          <el-button-group>
            <el-button :disabled="saving" @click="addRow">增行</el-button>
            <el-button :disabled="saving || selection.length === 0" @click="removeSelected">删行</el-button>
          </el-button-group>
          <el-button-group>
            <el-button type="primary" :loading="saving" @click="entry.save()">保存</el-button>
            <el-button :disabled="saving" @click="cancelEdit">取消</el-button>
          </el-button-group>
        </template>
        <template v-else>
          <el-button-group v-if="maintain.can">
            <el-button type="primary" :disabled="!list.isSuccess.value" @click="addRow">增行</el-button>
            <el-button :disabled="rows.length === 0" @click="editRow()">修改</el-button>
            <el-button :disabled="selection.length === 0" @click="deleteSelected">删除</el-button>
          </el-button-group>
          <!-- 打印、视图照参照站占位，还没有做（用户 2026-11-26 定：跟参照） -->
          <el-dropdown split-button trigger="click" :disabled="selection.length === 0" @click="notYet('打印')" @command="notYet">
            打印
            <template #dropdown><el-dropdown-menu><el-dropdown-item command="输出">输出</el-dropdown-item></el-dropdown-menu></template>
          </el-dropdown>
          <el-button class="app-icon-btn" :icon="RefreshRight" aria-label="刷新" title="刷新" @click="list.refetch()" />
          <el-button class="app-icon-btn" :icon="Grid" aria-label="视图" title="视图" @click="notYet('视图')" />
        </template>
      </DetailBar>
      <el-alert v-if="error && rows.length > 0" type="error" :closable="false" show-icon :title="error.message">
        <el-button link @click="list.refetch()">重新查询</el-button>
      </el-alert>
      <div v-show="listOpen" class="app-page-fill">
        <EditTable
          ref="table"
          v-model:selection="selection"
          height="100%"
          selectable
          :table-key="spec.tableKey"
          :rows="rows"
          :columns="columns"
          :readonly="!editing"
          :problems="errors"
          :loading="loadingScope || list.isFetching.value || saving"
          @change="(c) => entry.onChange(c.row.id, c.key)"
        >
          <template #actions="{ row }">
            <ActionBar
              v-if="editing"
              :actions="[{ action: 'remove', label: '删行' }]"
              :allowed="[{ action: 'remove', allowed: canRemove(row), reason: allowedOf(row, 'delete').reason }]"
              @run="entry.removeRows([row.id])"
            />
            <ActionBar
              v-else
              :actions="rowActions(row)"
              :allowed="byId.get(row.id)?.allowedActions ?? []"
              @run="(action) => run(action, row)"
              @blocked="(_action, reason) => guarded(() => explainRow(byId.get(row.id)!, reason), '停用')"
            />
          </template>
          <template #empty>
            <EmptyHint v-if="error?.kind === 'forbidden'" title="没有权限查看" :note="error.permission ? `缺少权限：${error.permission}` : '请联系管理员开通'" />
            <EmptyHint v-else-if="error" title="查询失败" :note="`${error.message}${error.traceId ? `，追踪号 ${error.traceId}` : ''}`">
              <el-button @click="list.refetch()">重新查询</el-button>
            </EmptyHint>
            <EmptyHint v-else-if="!orgReady && !orgs.isLoading.value" />
            <!-- 沿用上级节点的数据时写明用的是谁的，照原型（用户 2026-11-26 定） -->
            <EmptyHint
              v-else-if="!list.isFetching.value && node && inherited"
              :title="`${label(node)}下还没有${spec.noun}`"
              :note="`现在用的是上级${spec.tree?.noun} ${inherited.categoryName} 的 ${inherited.count} 个${spec.noun}`"
            />
            <EmptyHint v-else-if="!list.isFetching.value && scopeReady" />
          </template>
        </EditTable>
      </div>
    </component>
    <ConflictDialog v-model="conflictOpen" :message="conflictMessage" :groups="conflictGroups" @use-latest="entry.conflict.useLatest" @keep-mine="entry.conflict.keepMine" />
  </div>
</template>
