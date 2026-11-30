<script setup lang="ts">
// 列表样例：页面只写规格，标题行、查询行、状态页签、表格、合计行、底部由页面模式 ListPattern 给。另带一个录入对话框的样例。
// 数据虚构，只在模拟模式下出现，不进正式包。
import { ref } from 'vue'
import type { FormRules } from 'element-plus'
import { ApiError } from '@/api/http'
import { useSessionStore } from '@/app/session.store'
import { useTab } from '@/app/tabs/tabHost'
import { PERM } from '@/features/project/role/route'
import ListPattern from '@/shared/patterns/list/ListPattern.vue'
import { defineList, type ListPage } from '@/shared/patterns/list/spec'
import { toast } from '@/shared/ui/feedback'
import FormDialog from '@/shared/ui/FormDialog.vue'
import { loadMaterials, loadSuppliers, MATERIAL_COLUMNS, MATERIALS, ORDERS, ORGS, SUPPLIER_COLUMNS, SUPPLIERS, type OrderRow } from './data'

const session = useSessionStore()
const tab = useTab()

interface Query {
  orgId: string
  dates: string[] | null
  no: string
  /** 供应商：列表型多选参照 */
  suppliers: string[]
  /** 物料：列表型多选参照 */
  materials: string[]
  /** 需要我处理的单据：只留当前用户待处理的。照参照站默认勾上 */
  mine: boolean
}
type Order = OrderRow & { allowedActions: { action: string; allowed: boolean; reason?: string }[] }

const STATUS_TEXT = { draft: '自由', doing: '审批中', done: '审批通过' }
const allowed = (r: OrderRow) => [
  { action: 'edit', allowed: true },
  { action: 'submit', allowed: r.status === 'draft', reason: `已${STATUS_TEXT[r.status]}` },
  { action: 'copy', allowed: true },
  { action: 'delete', allowed: r.status === 'draft', reason: '只有草稿能删' },
]

/** 模拟查询：按条件筛、按状态数条数、分页。样例专用：订单编号填“出错”“无权”看这两种空态 */
async function list(q: Query, { status, page, size }: ListPage) {
  await new Promise((r) => setTimeout(r, 150))
  if (q.no === '出错') throw new ApiError('server', 500, { traceId: 'sample-1' })
  if (q.no === '无权') throw new ApiError('forbidden', 403, { permission: PERM.view })
  const [from = '', to = ''] = q.dates ?? []
  const me = session.me?.id
  const matched = ORDERS.filter(
    (r) =>
      (q.orgId === 'C1' || r.orgId === q.orgId) &&
      r.date >= from &&
      r.date <= to &&
      r.no.includes(q.no.trim()) &&
      (q.suppliers.length === 0 || q.suppliers.includes(r.supplierId)) &&
      (q.materials.length === 0 || q.materials.includes(r.materialId)) &&
      (!q.mine || r.handler === me),
  )
  const count = (s: OrderRow['status']) => matched.filter((r) => r.status === s).length
  const byStatus = status ? matched.filter((r) => r.status === status) : matched
  return {
    list: byStatus.slice((page - 1) * size, page * size).map((r) => ({ ...r, allowedActions: allowed(r) })),
    total: byStatus.length,
    counts: { draft: count('draft'), doing: count('doing'), done: count('done') },
  }
}

const LABELS: Record<string, string> = {
  fromRequest: '请购单',
  fromContract: '采购合同',
  submit: '提交',
  recall: '收回',
  copy: '复制',
  attach: '附件',
  traceRequest: '联查请购单',
  traceArrival: '联查到货单',
  print: '打印',
  output: '输出',
  edit: '修改',
}
const todo = (what: string) => toast.warning(`样例没有做：${what}`)

const spec = defineList<Order, Query>({
  tableKey: 'list-sample',
  query: {
    blank: () => ({ orgId: '', dates: ['2026-11-01', '2026-11-30'], no: '', suppliers: [], materials: [], mine: true }),
    // 查询行照参照站 0071：采购组织、订单日期、供应商、物料、需要我处理的单据；订单编号只在高级查询里
    fields: [
      { kind: 'ref', key: 'orgId', label: '采购组织', required: true, fx: true, scope: '有权查看的采购组织', nodes: ORGS, url: 'org' },
      { kind: 'dates', key: 'dates', label: '订单日期', required: true },
      {
        kind: 'ref',
        key: 'suppliers',
        label: '供应商',
        load: loadSuppliers,
        columns: SUPPLIER_COLUMNS,
        lookup: async (ids) => SUPPLIERS.filter((s) => ids.includes(s.id)),
        url: 'supplier',
      },
      {
        kind: 'ref',
        key: 'materials',
        label: '物料',
        load: loadMaterials,
        columns: MATERIAL_COLUMNS,
        lookup: async (ids) => MATERIALS.filter((m) => ids.includes(m.id)),
        url: 'material',
      },
      { kind: 'check', key: 'mine', label: '需要我处理的单据', url: 'mine' },
      { kind: 'text', key: 'no', label: '订单编号', url: 'no', advancedOnly: true },
    ],
    advanced: ['no', 'suppliers', 'materials'],
  },
  // 打开时停在“待提交”，照参照站 0071
  status: {
    tabs: [
      { key: 'draft', label: '待提交' },
      { key: 'doing', label: '审批中' },
      { key: 'done', label: '执行中' },
    ],
    default: 'draft',
  },
  views: true,
  // 宽度照参照站 0072：附件 65，采购组织、订单编号 160，其余默认 120
  columns: [
    { key: 'attach', label: '附件', kind: 'enum', width: 65, text: (r) => (r.attach ? `${r.attach} 个` : ''), link: () => todo('附件') },
    { key: 'orgName', label: '采购组织', kind: 'org', width: 160 },
    { key: 'type', label: '订单类型', kind: 'enum' },
    { key: 'no', label: '订单编号', kind: 'docNo', width: 160, link: (r) => todo(`打开 ${r.no}`) },
    { key: 'date', label: '订单日期', kind: 'date' },
    { key: 'supplier', label: '供应商', kind: 'name' },
    { key: 'qty', label: '总数量', kind: 'quantity', scale: 2 },
    { key: 'amount', label: '总价税合计（CNY）', kind: 'amount', scale: 2 },
    { key: 'status', label: '单据状态', kind: 'status', tag: (r) => ({ tone: r.status, text: STATUS_TEXT[r.status] }) },
    { key: 'maker', label: '制单人', kind: 'user' },
    { key: 'makeTime', label: '制单时间', kind: 'time', hidden: true },
  ],
  sum: ['qty', 'amount'],
  create: {
    from: [
      { action: 'fromRequest', label: '请购单' },
      { action: 'fromContract', label: '采购合同' },
    ],
  },
  // 只有草稿能删，其余逐行写明原因
  remove: {
    noun: '采购订单',
    title: (r) => r.no,
    async run(rows) {
      await new Promise((r) => setTimeout(r, 150))
      return rows.map((row) => {
        const ok = row.status === 'draft'
        if (ok) ORDERS.splice(ORDERS.findIndex((o) => o.id === row.id), 1)
        return { id: row.id, title: row.no, ok, message: ok ? undefined : '只有草稿能删' }
      })
    },
  },
  // 辅助功能、联查、打印照参照站（原型“采购订单维护”）占位
  actions: [
    { action: 'submit', label: '提交', needs: 'some', split: true, menu: [{ action: 'recall', label: '收回' }] },
    {
      action: 'assist',
      label: '辅助功能',
      menu: [
        { action: 'copy', label: '复制' },
        { action: 'attach', label: '附件' },
      ],
    },
    {
      action: 'trace',
      label: '联查',
      needs: 'one',
      menu: [
        { action: 'traceRequest', label: '请购单' },
        { action: 'traceArrival', label: '到货单' },
      ],
    },
    {
      action: 'print',
      label: '打印',
      needs: 'some',
      split: true,
      menu: [
        { action: 'print', label: '打印' },
        { action: 'output', label: '输出' },
      ],
    },
  ],
  rowActions: [
    { action: 'edit', label: '修改' },
    { action: 'submit', label: '提交' },
    { action: 'copy', label: '复制' },
    { action: 'delete', label: '删除', danger: true },
  ],
  list,
  run(action) {
    if (action === 'create') formOpen.value = true
    else todo(LABELS[action] ?? action)
  },
})

/* ---------- 录入对话框样例 ---------- */

interface Draft {
  code: string
  name: string
}
const formOpen = ref(false)
const rules: FormRules = {
  code: [{ required: true, whitespace: true, message: '请填写编码' }],
  name: [{ required: true, whitespace: true, message: '请填写名称' }],
}
/** 样例专用：编码填 DUP 看字段错误，填 BUSY 看版本冲突 */
async function submitForm(values: Draft, { version }: { version: number }) {
  await new Promise((r) => setTimeout(r, 150))
  if (values.code === 'DUP') throw new ApiError('invalid', 422, { message: '填写内容有误', fieldErrors: [{ field: 'code', message: '编码已被占用' }] })
  if (values.code === 'BUSY' && version < 2) throw new ApiError('conflict', 409, { message: '示例同事刚修改过', latest: { version: 2, code: 'BUSY', name: '同事改的' } })
  return values
}
const conflict = {
  toValues: (latest: Record<string, unknown>): Draft => ({ code: String(latest.code), name: String(latest.name) }),
  fields: [
    { key: 'code' as const, label: '编码' },
    { key: 'name' as const, label: '名称' },
  ],
}
</script>

<template>
  <ListPattern :spec="spec">
    <FormDialog
      v-model="formOpen"
      title="自制"
      :rules="rules"
      :initial="() => ({ code: '', name: '' })"
      :submit="submitForm"
      :conflict="conflict"
      saved-text="已保存"
      addable
      @dirty-change="tab.setDirty"
    >
      <template #default="{ form: draft, errors }">
        <el-form-item label="编码" prop="code" :error="errors.code"><el-input v-model="draft.code" class="app-w-sm" name="sample-code" /></el-form-item>
        <el-form-item label="名称" prop="name" :error="errors.name"><el-input v-model="draft.name" class="app-w-md" name="sample-name" /></el-form-item>
      </template>
    </FormDialog>
  </ListPattern>
</template>
