<script setup lang="ts">
// 项目立项申请（单据，列表加整页卡片）：按项目组织查询，状态页签分待提交、审批中、已通过。
// 列表和立项申请单卡片在同一个页签：新增、修改、点申请单号都在当前页签打开卡片，返回时列表条件、页码和位置还在。
// 表头选申请部门自动带出部门负责人，预算明细自动汇总到表头申请总金额，换项目组织前若有明细先列出受影响的行确认。
// 页面只写规格：列表由 ListPattern 给，整页卡片由 CardPattern 给。
import { deptTree, orgTree } from '@/shared/patterns/commonRefs'
import {
  createProjectProposal,
  deleteProjectProposals,
  getProjectProposal,
  listProjectProposals,
  updateProjectProposal,
} from '@/api/generated/project-proposal/project-proposal'
import type { Dept, ProjectProposal, ProjectProposalRow } from '@/api/generated/model'
import { today } from '@/shared/date/today'
import { compareAmounts, isNegative, sumAmounts } from '@/shared/money/amount'
import { defineCard } from '@/shared/patterns/card/spec'
import ListPattern from '@/shared/patterns/list/ListPattern.vue'
import { defineList } from '@/shared/patterns/list/spec'
import type { EditColumn, EditRow, SelectOption } from '@/shared/ui/edit-table/types'
import type { StatusTone } from '@/shared/ui/StatusTag.vue'
import { PERM } from './route'

/* ---------- 固定选项 ---------- */

const TYPES: SelectOption[] = [
  { value: 'INVEST', label: '投资类' },
  { value: 'BUILD', label: '工程类' },
  { value: 'IT', label: '信息化类' },
]
const COST_TYPES: SelectOption[] = [
  { value: 'EQUIP', label: '设备购置' },
  { value: 'CONST', label: '建筑安装' },
  { value: 'SOFT', label: '软件研发' },
  { value: 'OTHER', label: '其他费用' },
]
const STATUSES: SelectOption[] = [
  { value: 'draft', label: '自由' },
  { value: 'doing', label: '审批中' },
  { value: 'done', label: '审批通过' },
]
const labelOf = (options: SelectOption[], value: string) => options.find((o) => o.value === value)?.label ?? value
const TONES: Record<string, StatusTone> = { draft: 'draft', doing: 'doing', done: 'done' }

/** 项目组织与申请部门树：公共参照，列表条件和卡片共用 */
const loadOrgs = orgTree('project')
const loadDepts = deptTree()

/* ---------- 卡片 ---------- */

interface BudgetLine extends EditRow {
  lineNo: string | null
  costType: string | null
  content: string | null
  amount: string | null
  remark: string | null
}

interface ProposalForm {
  orgId: string
  applyDate: string
  projectName: string
  projectType: string
  deptId: string
  applicant: string
  remark: string
  lines: BudgetLine[]
}

const blank = (): ProposalForm => ({
  orgId: '',
  applyDate: today(),
  projectName: '',
  projectType: '',
  deptId: '',
  applicant: '',
  remark: '',
  lines: [],
})

const toForm = (p: ProjectProposal): ProposalForm => ({
  orgId: p.orgId,
  applyDate: p.applyDate,
  projectName: p.projectName,
  projectType: p.projectType,
  deptId: p.deptId,
  applicant: p.applicant,
  remark: p.remark ?? '',
  lines: p.lines.map((l) => ({
    id: l.id,
    lineNo: l.lineNo,
    costType: l.costType,
    content: l.content,
    amount: l.amount,
    remark: l.remark ?? null,
  })),
})

/** 提交给接口的值：去掉首尾空格，空的传 null；明细行保留行 id，新增行是临时号，服务端报错时指到具体行 */
const values = (f: ProposalForm) => ({
  orgId: f.orgId,
  applyDate: f.applyDate,
  projectName: f.projectName.trim(),
  projectType: f.projectType,
  deptId: f.deptId,
  applicant: f.applicant.trim(),
  remark: f.remark.trim() || null,
  lines: f.lines.map((l) => ({
    id: l.id,
    lineNo: l.lineNo ?? '',
    costType: l.costType ?? '',
    content: l.content?.trim() ?? '',
    amount: l.amount ?? '',
    remark: l.remark?.trim() || null,
  })),
})

const lineColumns: EditColumn<BudgetLine>[] = [
  { key: 'lineNo', label: '行号', kind: 'code' },
  { key: 'costType', label: '费用类型', kind: 'select', editable: true, required: true, options: COST_TYPES },
  { key: 'content', label: '预算内容', kind: 'text', editable: true, required: true, maxLength: 100 },
  {
    key: 'amount',
    label: '预算金额（CNY）',
    kind: 'amount',
    scale: 2,
    editable: true,
    required: true,
    total: true,
    validate: (v) => (isNegative(v) ? '预算金额不能是负数' : v && compareAmounts(v, '0') === 0 ? '预算金额必须大于 0' : null),
  },
  { key: 'remark', label: '备注', kind: 'text', editable: true, maxLength: 100 },
]

const totalOf = (f: ProposalForm) => sumAmounts(f.lines.map((l) => l.amount), 2)

const card = defineCard<ProjectProposal, ProposalForm>({
  kind: 'bill',
  blank,
  load: (id) => getProjectProposal(id),
  toForm,
  title: (p) => p.no,
  status: (p) => ({ tone: TONES[p.status] ?? 'draft', text: labelOf(STATUSES, p.status) }),
  head: [
    { kind: 'ref', key: 'orgId', label: '项目组织', main: true, locked: true, required: true, scope: '有权申请的项目组织', nodes: loadOrgs, clears: 'lines' },
    { kind: 'date', key: 'applyDate', label: '申请日期', required: true },
    { kind: 'text', key: 'projectName', label: '拟建项目名称', required: true, maxLength: 60 },
    { kind: 'select', key: 'projectType', label: '项目类型', required: true, options: TYPES },
    { kind: 'ref', key: 'deptId', label: '申请部门', required: true, nodes: loadDepts },
    {
      kind: 'show',
      label: '部门负责人',
      value: (f, r, picked) => (r && f.deptId === r.deptId ? r.deptLeader : (picked<Dept>('deptId')[0]?.managerName ?? '')),
    },
    { kind: 'text', key: 'applicant', label: '申请人', required: true, maxLength: 20 },
    { kind: 'show', label: '申请总金额（CNY）', look: 'amount', scale: 2, value: (f) => totalOf(f) },
    { kind: 'show', label: '单据状态', look: 'select', value: (_f, r) => (r ? labelOf(STATUSES, r.status) : '自由') },
    { kind: 'textarea', key: 'remark', label: '立项说明', maxLength: 200 },
  ],
  groups: [
    {
      title: '操作信息',
      open: false,
      fields: [
        { kind: 'show', label: '制单人', value: (_f, r) => r?.createdBy ?? '' },
        { kind: 'show', label: '制单时间', value: (_f, r) => r?.createdAt ?? '' },
        { kind: 'show', label: '审批人', value: (_f, r) => r?.approver ?? '' },
        { kind: 'show', label: '审批日期', value: (_f, r) => r?.approvedAt ?? '' },
        { kind: 'show', label: '最后修改人', value: (_f, r) => r?.updatedBy ?? '' },
        { kind: 'show', label: '最后修改时间', value: (_f, r) => r?.updatedAt ?? '' },
      ],
    },
  ],
  lines: [
    {
      key: 'lines',
      label: '预算明细',
      tableKey: 'project-proposal-lines',
      columns: lineColumns,
      blank: () => ({ lineNo: null, costType: 'EQUIP', content: null, amount: null, remark: null }),
      lineNo: 'lineNo',
      min: 1,
    },
  ],
  submittable: true,
  note: (f) => (compareAmounts(totalOf(f), '0') > 0 ? '保存提交后进入审批' : ''),
  save(form, { id, version, idempotencyKey, intent }) {
    const submit = intent === 'saveSubmit'
    const headers = { 'Idempotency-Key': idempotencyKey }
    return id
      ? updateProjectProposal(id, { ...values(form), version, submit }, headers)
      : createProjectProposal({ ...values(form), submit }, headers)
  },
})

/* ---------- 列表 ---------- */

interface Query {
  orgId: string
  dates: string[] | null
  no: string
  projectName: string
  deptId: string
}
const text = (v: string) => v.trim() || undefined

const spec = defineList<ProjectProposalRow, Query>({
  tableKey: 'project-proposal',
  query: {
    blank: () => ({ orgId: 'G', dates: null, no: '', projectName: '', deptId: '' }),
    fields: [
      { kind: 'ref', key: 'orgId', label: '项目组织', required: true, fx: true, scope: '有权查看的项目组织', nodes: loadOrgs, url: 'org' },
      { kind: 'dates', key: 'dates', label: '申请日期' },
      { kind: 'text', key: 'no', label: '申请单号', url: 'no' },
      { kind: 'text', key: 'projectName', label: '拟建项目名称', url: 'name' },
      { kind: 'ref', key: 'deptId', label: '申请部门', nodes: loadDepts, url: 'dept' },
    ],
    advanced: ['no', 'deptId'],
  },
  status: {
    tabs: [
      { key: 'draft', label: '待提交' },
      { key: 'doing', label: '审批中' },
      { key: 'done', label: '已通过' },
    ],
  },
  views: true,
  columns: [
    { key: 'orgName', label: '项目组织', kind: 'org' },
    { key: 'no', label: '申请单号', kind: 'docNo', width: 150, link: 'open' },
    { key: 'applyDate', label: '申请日期', kind: 'date' },
    { key: 'projectName', label: '拟建项目名称', kind: 'name', width: 180 },
    { key: 'projectType', label: '项目类型', kind: 'enum', text: (r) => labelOf(TYPES, r.projectType) },
    { key: 'deptName', label: '申请部门', kind: 'enum' },
    { key: 'deptLeader', label: '部门负责人', kind: 'user' },
    { key: 'applicant', label: '申请人', kind: 'user' },
    { key: 'totalAmount', label: '申请总金额（CNY）', kind: 'amount', scale: 2, width: 140 },
    { key: 'status', label: '单据状态', kind: 'status', tag: (r) => ({ tone: TONES[r.status] ?? 'draft', text: labelOf(STATUSES, r.status) }) },
    { key: 'createdBy', label: '制单人', kind: 'user' },
    { key: 'createdAt', label: '制单时间', kind: 'time', hidden: true },
    { key: 'updatedBy', label: '最后修改人', kind: 'user', hidden: true },
    { key: 'updatedAt', label: '最后修改时间', kind: 'time', hidden: true },
  ],
  sum: ['totalAmount'],
  card,
  create: { permission: PERM.edit },
  remove: {
    noun: '立项申请单',
    title: (r) => r.no,
    permission: PERM.edit,
    run: (rows, key) => deleteProjectProposals({ items: rows.map((r) => ({ id: r.id, version: r.version })) }, { 'Idempotency-Key': key }),
  },
  rowActions: [
    { action: 'edit', label: '修改' },
    { action: 'delete', label: '删除', danger: true },
  ],
  async list(q, { status, page, size }) {
    const [dateFrom, dateTo] = q.dates ?? []
    const result = await listProjectProposals({
      orgId: q.orgId,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      no: text(q.no),
      projectName: text(q.projectName),
      deptId: q.deptId || undefined,
      status,
      page,
      size,
    })
    return { list: result.list, total: result.total, counts: { ...result.counts } }
  },
  run: () => undefined,
})
</script>

<template>
  <ListPattern :spec="spec" />
</template>
