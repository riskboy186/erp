<script setup lang="ts">
// 单据样例：页面只写规格。列表由 ListPattern 给，整页卡片由 CardPattern 给，两者在同一个页签里，返回时列表的条件和位置还在。
// 数据虚构，只在模拟模式下出现，不进正式包。没做的动作点了提示“样例没有做”。
import { ApiError } from '@/api/http'
import { compareAmounts, sumAmounts } from '@/shared/money/amount'
import { defineCard, type LineCard } from '@/shared/patterns/card/spec'
import ListPattern from '@/shared/patterns/list/ListPattern.vue'
import { defineList, type ListPage } from '@/shared/patterns/list/spec'
import type { EditColumn } from '@/shared/ui/edit-table/types'
import type { RefSource } from '@/shared/ui/edit-table/types'
import { toast } from '@/shared/ui/feedback'
import { findRef, refText } from '@/shared/ui/refs'
import {
  allowedOf, APPLY_ORGS, BILLS, DEPTS, loadPeople, PEOPLE, PEOPLE_COLUMNS, PLAN_ORGS, saveBill, STATUS_TEXT, wait,
  type AttachLine, type ChangeBill, type ChangeLine, type SavedBill,
} from './billData'
import { loadMaterials, MATERIAL_COLUMNS, MATERIALS } from './data'

const todo = (what: string) => toast.warning(`样例没有做：${what}`)
const orgText = (id: string) => {
  const node = findRef(PLAN_ORGS, id)
  return node ? refText(node) : ''
}

/* ---------- 列表 ---------- */

interface Query {
  planOrgs: string[]
  dates: string[] | null
  no: string
  applyOrg: string
  dept: string
}
type Row = SavedBill & { allowedActions: ReturnType<typeof allowedOf> }

/** 模拟查询：按条件筛、按状态数条数、分页 */
async function list(q: Query, { status, page, size }: ListPage) {
  await wait()
  const [from = '', to = ''] = q.dates ?? []
  const matched = BILLS.filter(
    (b) =>
      q.planOrgs.includes(b.planOrg) &&
      b.date >= from &&
      b.date <= to &&
      b.no.includes(q.no.trim()) &&
      (!q.applyOrg || b.applyOrg === q.applyOrg) &&
      (!q.dept || b.dept === q.dept),
  )
  const count = (s: SavedBill['status']) => matched.filter((b) => b.status === s).length
  const byStatus = status ? matched.filter((b) => b.status === status) : matched
  return {
    list: byStatus.slice((page - 1) * size, page * size).map((b) => ({ ...b, allowedActions: allowedOf(b) })),
    total: byStatus.length,
    counts: { draft: count('draft'), doing: count('doing'), done: count('done') },
  }
}

/* ---------- 卡片 ---------- */

/** 明细的物料：列表型参照，写成常量，名称按它记着 */
const MATERIAL: RefSource = {
  load: loadMaterials,
  columns: MATERIAL_COLUMNS,
  lookup: async (ids) => MATERIALS.filter((m) => ids.includes(m.id)),
}
interface Material {
  id: string
  code: string
  name: string
  spec: string
  unit: string
}
/** 材料替换的行才选物料，选了就必填 */
const swapsMaterial = (row: ChangeLine) => row.reason === 'material'

const lineColumns: EditColumn<ChangeLine>[] = [
  { key: 'lineNo', label: '行号', kind: 'code' },
  {
    key: 'reason',
    label: '变更原因',
    kind: 'select',
    editable: true,
    required: true,
    options: [
      { value: 'design', label: '设计优化' },
      { value: 'material', label: '材料替换' },
      { value: 'customer', label: '客户要求' },
    ],
  },
  { key: 'content', label: '变更内容', kind: 'text', editable: true, required: true, maxLength: 100 },
  { key: 'amount', label: '预计费用（CNY）', kind: 'amount', scale: 2, editable: true, total: true },
  { key: 'material', label: '物料', kind: 'ref', ref: MATERIAL, editable: swapsMaterial, required: swapsMaterial },
  // 从物料带出，只显示、不提交
  { key: 'spec', label: '规格型号', kind: 'text', show: (_row, picked) => picked<Material>('material')?.spec ?? '' },
  { key: 'unit', label: '主计量单位', kind: 'text', show: (_row, picked) => picked<Material>('material')?.unit ?? '' },
  { key: 'made', label: '已生成变更单', kind: 'text' },
]
// validate 的第三个参数是表单和打开的那张：看得到别的行、表头，知道是哪一张
const drawingColumns: EditColumn<AttachLine, LineCard<ChangeBill, SavedBill>>[] = [
  {
    key: 'name',
    label: '图纸名称',
    kind: 'text',
    editable: true,
    required: true,
    maxLength: 50,
    validate: (v, row, card) => (v && card.form.drawings.some((d) => d.id !== row.id && d.name === v) ? '这张单据里已经有同名的图纸' : null),
  },
  { key: 'note', label: '说明', kind: 'text', editable: true, maxLength: 100 },
]

const card = defineCard<SavedBill, ChangeBill>({
  kind: 'bill',
  blank: () => ({ planOrg: '', date: '2026-11-25', applyOrg: '', dept: '', applicant: '', remark: '', lines: [], drawings: [] }),
  async load(id) {
    await wait()
    return BILLS.find((b) => b.id === id)!
  },
  toForm: (b) => ({
    planOrg: b.planOrg,
    date: b.date,
    applyOrg: b.applyOrg,
    dept: b.dept,
    applicant: b.applicant,
    remark: b.remark,
    lines: b.lines,
    drawings: b.drawings,
  }),
  title: (b) => b.no,
  status: (b) => ({ tone: b.status, text: STATUS_TEXT[b.status] }),
  head: [
    { kind: 'ref', key: 'planOrg', label: '计划组织', main: true, locked: true, required: true, nodes: PLAN_ORGS, scope: '有权申请的计划组织', clears: 'lines' },
    { kind: 'date', key: 'date', label: '申请日期', required: true },
    { kind: 'ref', key: 'applyOrg', label: '申请组织', required: true, nodes: APPLY_ORGS },
    { kind: 'ref', key: 'dept', label: '申请部门', required: true, nodes: DEPTS },
    {
      kind: 'ref',
      key: 'applicant',
      label: '申请人',
      required: true,
      load: loadPeople,
      columns: PEOPLE_COLUMNS,
      lookup: async (ids) => PEOPLE.filter((p) => ids.includes(p.id)),
    },
    { kind: 'show', label: '单据状态', look: 'select', value: (_form, b) => (b ? STATUS_TEXT[b.status] : '自由') },
    { kind: 'text', key: 'remark', label: '备注', maxLength: 200 },
  ],
  groups: [
    {
      title: '操作信息',
      open: false,
      fields: [
        { kind: 'show', label: '制单人', value: (_form, b) => b?.maker ?? '' },
        { kind: 'show', label: '制单时间', value: (_form, b) => b?.makeTime ?? '' },
      ],
    },
  ],
  lines: [
    {
      key: 'lines',
      label: '变更明细',
      tableKey: 'sample-bill-lines',
      columns: lineColumns,
      blank: () => ({ lineNo: null, reason: null, content: null, amount: null, material: null, made: null }),
      lineNo: 'lineNo',
      copy: () => ({ made: null }),
      min: 1,
    },
    {
      key: 'drawings',
      label: '图纸',
      tableKey: 'sample-bill-drawings',
      columns: drawingColumns,
      blank: () => ({ name: null, note: null }),
    },
  ],
  submittable: true,
  note: (form) => (compareAmounts(sumAmounts(form.lines.map((l) => l.amount), 2), '0') > 0 ? '保存提交后进入审批' : ''),
  actions: [{ action: 'attach', label: '附件' }],
  run: () => todo('附件'),
  save: (form, { id, ...context }) => saveBill(id, form, context),
})

/**
 * 提交、收回：真做，状态不对的整批不做，接口报错（409）带上那几张的单号，由模式提示“没有提交成功”并列出单号。
 * 幂等标识由模式给，真接口放进请求头 Idempotency-Key；模拟数据用不着。
 */
async function turn(action: 'submit' | 'recall', rows: Row[]): Promise<boolean> {
  await wait()
  const from = action === 'submit' ? 'draft' : 'doing'
  const wrong = rows.filter((r) => r.status !== from)
  if (wrong.length > 0) {
    const message = action === 'submit' ? '只有待提交的单据能提交' : '只有审批中的单据能收回'
    throw new ApiError('conflict', 409, { message, references: wrong.map((r) => r.no) })
  }
  for (const r of rows) {
    const bill = BILLS.find((b) => b.id === r.id)
    if (bill) bill.status = action === 'submit' ? 'doing' : 'draft'
  }
  toast.success(`${action === 'submit' ? '已提交' : '已收回'} ${rows.length} 条`)
  return true
}

const LABELS: Record<string, string> = {
  copy: '复制',
  attach: '附件',
  trace: '单据追溯',
  print: '打印',
  output: '输出',
}

const spec = defineList<Row, Query>({
  tableKey: 'bill-sample',
  query: {
    blank: () => ({ planOrgs: ['P0', 'P1', 'P11', 'P12', 'P2'], dates: ['2026-11-01', '2026-11-30'], no: '', applyOrg: '', dept: '' }),
    fields: [
      { kind: 'ref', key: 'planOrgs', label: '计划组织', required: true, fx: true, scope: '有权查看的计划组织', nodes: PLAN_ORGS, withChildren: true },
      { kind: 'dates', key: 'dates', label: '申请日期', required: true },
      { kind: 'text', key: 'no', label: '申请单号' },
      { kind: 'ref', key: 'applyOrg', label: '申请组织', nodes: APPLY_ORGS },
      { kind: 'ref', key: 'dept', label: '申请部门', nodes: DEPTS },
    ],
    advanced: ['no', 'dept'],
  },
  // 参照站打开时停在“待提交”
  status: {
    tabs: [
      { key: 'draft', label: '待提交' },
      { key: 'doing', label: '审批中' },
      { key: 'done', label: '执行中' },
    ],
    default: 'draft',
  },
  // 列和顺序照参照站图 18，宽都是默认（时间 240）
  columns: [
    { key: 'planOrg', label: '计划组织', kind: 'org', text: (b) => orgText(b.planOrg) },
    { key: 'no', label: '申请单号', kind: 'docNo', link: 'open' },
    { key: 'date', label: '申请日期', kind: 'date' },
    { key: 'applyOrg', label: '申请组织', kind: 'org', text: (b) => findRef(APPLY_ORGS, b.applyOrg)?.name ?? '' },
    { key: 'dept', label: '申请部门', kind: 'enum', text: (b) => findRef(DEPTS, b.dept)?.name ?? '' },
    { key: 'applicant', label: '申请人', kind: 'user', text: (b) => b.applicantItem[0]?.name ?? '' },
    { key: 'status', label: '单据状态', kind: 'status', tag: (b) => ({ tone: b.status, text: STATUS_TEXT[b.status] }) },
    { key: 'remark', label: '备注', kind: 'name' },
    { key: 'maker', label: '制单人', kind: 'user' },
    // 制单日期取制单时间的日期，和卡片“操作信息”的制单时间是同一个值
    { key: 'makeTime', label: '制单日期', kind: 'date', text: (b) => b.makeTime.slice(0, 10) },
    { key: 'approver', label: '审批人', kind: 'user' },
    { key: 'approveDate', label: '审批日期', kind: 'date' },
    { key: 'creator', label: '创建人', kind: 'user' },
    { key: 'createTime', label: '创建时间', kind: 'time' },
    { key: 'modifier', label: '最后修改人', kind: 'user' },
    { key: 'modifyTime', label: '最后修改时间', kind: 'time' },
  ],
  card,
  create: {},
  // 只有草稿能删，其余逐行写明原因
  remove: {
    noun: '单据',
    title: (b) => b.no,
    async run(rows) {
      await wait()
      return rows.map((row) => {
        const ok = row.status === 'draft'
        if (ok) BILLS.splice(BILLS.findIndex((b) => b.id === row.id), 1)
        return { id: row.id, title: row.no, ok, message: ok ? undefined : '只有草稿能删' }
      })
    },
  },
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
    { action: 'trace', label: '单据追溯', needs: 'one' },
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
    { action: 'delete', label: '删除', danger: true },
  ],
  list,
  run: (action, rows) => (action === 'submit' || action === 'recall' ? turn(action, rows) : todo(LABELS[action] ?? action)),
})
</script>

<template>
  <ListPattern :spec="spec" />
</template>
