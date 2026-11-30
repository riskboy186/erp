<script setup lang="ts">
// 项目档案（档案，列表加整页卡片）：按项目组织查，状态页签分筹备中、实施中、已完工。列表和项目卡片在同一个页签，
// 新增、修改、点项目编码都在这里打开卡片。卡片头几个字段不动，下面“基本信息”一块，审计信息默认收起，末尾是项目成员子表。
// 页面只写规格：列表由 ListPattern 给，整页卡片由 CardPattern 给。
import { getOrgTree } from '@/api/generated/org/org'
import {
  createProjectArchive,
  deleteProjectArchives,
  getProjectArchive,
  listProjectArchives,
  updateProjectArchive,
} from '@/api/generated/project-archive/project-archive'
import type { ProjectArchive, ProjectArchiveRow } from '@/api/generated/model'
import { today } from '@/shared/date/today'
import { isNegative } from '@/shared/money/amount'
import { defineCard } from '@/shared/patterns/card/spec'
import ListPattern from '@/shared/patterns/list/ListPattern.vue'
import { defineList } from '@/shared/patterns/list/spec'
import type { EditColumn, EditRow, SelectOption } from '@/shared/ui/edit-table/types'
import type { StatusTone } from '@/shared/ui/StatusTag.vue'
import { PERM } from './route'

/* ---------- 固定的选项 ---------- */

const TYPES: SelectOption[] = [
  { value: 'INVEST', label: '投资类' },
  { value: 'BUILD', label: '工程类' },
  { value: 'IT', label: '信息化类' },
]
const STATUSES: SelectOption[] = [
  { value: 'prep', label: '筹备中' },
  { value: 'doing', label: '实施中' },
  { value: 'done', label: '已完工' },
]
const MEMBER_ROLES: SelectOption[] = [
  { value: 'PM', label: '项目经理' },
  { value: 'TECH', label: '技术负责人' },
  { value: 'MEMBER', label: '成员' },
]
const labelOf = (options: SelectOption[], value: string) => options.find((o) => o.value === value)?.label ?? value
const TONES: Record<string, StatusTone> = { prep: 'draft', doing: 'doing', done: 'done' }

/** 项目组织：公共契约里的项目组织树，列表条件和卡片同一份 */
const loadOrgs = () => getOrgTree({ type: 'project' })

/* ---------- 卡片 ---------- */

interface MemberLine extends EditRow {
  name: string | null
  role: string | null
  phone: string | null
  remark: string | null
}
/** 表单的键和接口一样，服务端的字段错误直接落到字段上 */
interface ArchiveForm {
  orgId: string
  code: string
  name: string
  type: string
  status: string
  manager: string
  startDate: string
  endDate: string
  budget: string | null
  remark: string
  members: MemberLine[]
}

const blank = (): ArchiveForm => ({
  orgId: '',
  code: '',
  name: '',
  type: '',
  status: 'prep',
  manager: '',
  startDate: today(),
  endDate: '',
  budget: null,
  remark: '',
  members: [],
})

const toForm = (p: ProjectArchive): ArchiveForm => ({
  orgId: p.orgId,
  code: p.code,
  name: p.name,
  type: p.type,
  status: p.status,
  manager: p.manager ?? '',
  startDate: p.startDate,
  endDate: p.endDate ?? '',
  budget: p.budget ?? null,
  remark: p.remark ?? '',
  members: p.members.map((m) => ({ id: m.id, name: m.name, role: m.role, phone: m.phone ?? null, remark: m.remark ?? null })),
})

/** 提交给接口的值：去掉首尾空格，空的传 null；成员行带着行 id，新增行是临时号，报错时指到行 */
const values = (f: ArchiveForm) => ({
  orgId: f.orgId,
  code: f.code.trim(),
  name: f.name.trim(),
  type: f.type,
  status: f.status,
  manager: f.manager.trim() || null,
  startDate: f.startDate,
  endDate: f.endDate || null,
  budget: f.budget,
  remark: f.remark.trim() || null,
  members: f.members.map((m) => ({ id: m.id, name: m.name?.trim() ?? '', role: m.role ?? '', phone: m.phone?.trim() || null, remark: m.remark?.trim() || null })),
})

const memberColumns: EditColumn<MemberLine>[] = [
  { key: 'name', label: '姓名', kind: 'text', editable: true, required: true, maxLength: 20 },
  { key: 'role', label: '项目角色', kind: 'select', editable: true, required: true, options: MEMBER_ROLES },
  { key: 'phone', label: '联系电话', kind: 'code', editable: true, maxLength: 20, validate: (v) => (v && !/^[\d-]{5,20}$/.test(v.trim()) ? '只能是数字和短横线' : null) },
  { key: 'remark', label: '备注', kind: 'text', editable: true, maxLength: 50 },
]

const card = defineCard<ProjectArchive, ArchiveForm>({
  kind: 'archive',
  blank,
  load: (id) => getProjectArchive(id),
  toForm,
  title: (p) => `${p.code} ${p.name}`,
  status: (p) => ({ tone: TONES[p.status] ?? 'draft', text: labelOf(STATUSES, p.status) }),
  head: [
    { kind: 'ref', key: 'orgId', label: '项目组织', required: true, main: true, locked: true, scope: '有权维护的项目组织', nodes: loadOrgs },
    { kind: 'text', key: 'code', label: '项目编码', required: true, locked: true, maxLength: 20 },
    { kind: 'text', key: 'name', label: '项目名称', required: true, maxLength: 60 },
    { kind: 'select', key: 'type', label: '项目类型', required: true, options: TYPES },
  ],
  groups: [
    {
      fields: [
        { kind: 'select', key: 'status', label: '项目状态', required: true, options: STATUSES },
        { kind: 'text', key: 'manager', label: '项目经理', maxLength: 20 },
        { kind: 'date', key: 'startDate', label: '计划开始日期', required: true },
        {
          kind: 'date',
          key: 'endDate',
          label: '计划完成日期',
          check: (f) => (f.endDate && f.startDate && f.endDate < f.startDate ? '计划完成日期不能早于开始日期' : undefined),
        },
        { kind: 'amount', key: 'budget', label: '预算金额', scale: 2, check: (f) => (isNegative(f.budget) ? '预算金额不能是负数' : undefined) },
        { kind: 'textarea', key: 'remark', label: '备注', maxLength: 200 },
      ],
    },
    {
      title: '审计信息',
      open: false,
      fields: [
        { kind: 'show', label: '创建人', value: (_f, p) => p?.createdBy ?? '' },
        { kind: 'show', label: '创建时间', value: (_f, p) => p?.createdAt ?? '' },
        { kind: 'show', label: '最后修改人', value: (_f, p) => p?.updatedBy ?? '' },
        { kind: 'show', label: '最后修改时间', value: (_f, p) => p?.updatedAt ?? '' },
      ],
    },
  ],
  lines: [
    {
      key: 'members',
      label: '项目成员',
      tableKey: 'project-archive-members',
      columns: memberColumns,
      blank: () => ({ name: null, role: 'MEMBER', phone: null, remark: null }),
    },
  ],
  save(form, { id, version, idempotencyKey }) {
    const headers = { 'Idempotency-Key': idempotencyKey }
    return id ? updateProjectArchive(id, { ...values(form), version }, headers) : createProjectArchive(values(form), headers)
  },
})

/* ---------- 列表 ---------- */

interface Query {
  orgId: string
  code: string
  name: string
}
const text = (v: string) => v.trim() || undefined

const spec = defineList<ProjectArchiveRow, Query>({
  tableKey: 'project-archive',
  query: {
    // 打开就按示例的默认项目组织（华东项目部）查，不用先选组织；清空条件时也回到它
    blank: () => ({ orgId: 'O1', code: '', name: '' }),
    fields: [
      { kind: 'ref', key: 'orgId', label: '项目组织', required: true, fx: true, scope: '有权查看的项目组织', nodes: loadOrgs, url: 'org' },
      { kind: 'text', key: 'code', label: '项目编码', url: 'code' },
      { kind: 'text', key: 'name', label: '项目名称' },
    ],
  },
  status: { tabs: STATUSES.map((s) => ({ key: s.value, label: s.label })) },
  columns: [
    { key: 'orgName', label: '项目组织', kind: 'org' },
    { key: 'code', label: '项目编码', kind: 'code', link: 'open' },
    { key: 'name', label: '项目名称', kind: 'name', width: 200 },
    { key: 'type', label: '项目类型', kind: 'enum', text: (r) => labelOf(TYPES, r.type) },
    { key: 'status', label: '项目状态', kind: 'status', tag: (r) => ({ tone: TONES[r.status] ?? 'draft', text: labelOf(STATUSES, r.status) }) },
    { key: 'manager', label: '项目经理', kind: 'user' },
    { key: 'startDate', label: '计划开始日期', kind: 'date' },
    { key: 'endDate', label: '计划完成日期', kind: 'date' },
    { key: 'budget', label: '预算金额', kind: 'amount', scale: 2 },
    { key: 'updatedBy', label: '最后修改人', kind: 'user', hidden: true },
    { key: 'updatedAt', label: '最后修改时间', kind: 'time', hidden: true },
  ],
  sum: ['budget'],
  card,
  create: { permission: PERM.edit },
  remove: {
    noun: '项目',
    title: (r) => `${r.code} ${r.name}`,
    permission: PERM.edit,
    run: (rows, key) => deleteProjectArchives({ items: rows.map((r) => ({ id: r.id, version: r.version })) }, { 'Idempotency-Key': key }),
  },
  rowActions: [
    { action: 'edit', label: '修改' },
    { action: 'delete', label: '删除', danger: true },
  ],
  async list(q, { status, page, size }) {
    const result = await listProjectArchives({ orgId: q.orgId, code: text(q.code), name: text(q.name), status, page, size })
    return { list: result.list, total: result.total, counts: { ...result.counts } }
  },
  // 新增、修改、删除都由模式交给 card 和 remove，这里没有别的动作
  run: () => undefined,
})
</script>

<template>
  <ListPattern :spec="spec" />
</template>
