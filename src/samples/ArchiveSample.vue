<script setup lang="ts">
// 档案样例：照参照站“供应商-集团”（0056 列表、0033 卡片）。页面只写规格：列表由 ListPattern 给，整页卡片由 CardPattern 给，
// 卡片头几个字段不动，下面分组可收起，带两张子表页签。数据虚构，只在模拟模式下出现，不进正式包。没做的动作点了提示“样例没有做”。
import { ref } from 'vue'
import { ApiError } from '@/api/http'
import { defineCard } from '@/shared/patterns/card/spec'
import ListPattern from '@/shared/patterns/list/ListPattern.vue'
import { defineList, type ListPage } from '@/shared/patterns/list/spec'
import type { EditColumn, EditRow } from '@/shared/ui/edit-table/types'
import { toast } from '@/shared/ui/feedback'
import { findRef, type RefNode } from '@/shared/ui/refs'
import {
  AREAS, CATEGORIES, COUNTRIES, CURRENCIES, ECO_TYPES, FIN_ORGS, FORMATS, INDUSTRIES, ORGS, RATE_TYPES, SUPPLIERS, TAX_TYPES, ZONES, type SupplierRow,
} from './archiveData'
import { wait } from './billData'

interface Contact extends EditRow {
  name: string | null
  gender: string | null
  post: string | null
  phone: string | null
  mobile: string | null
  isDefault: boolean
}
interface Tax extends EditRow {
  country: string | null
  taxType: string | null
  taxNo: string | null
}
interface Archive {
  /** 所属组织：带出默认组织，卡片里不能改（参照站也是置灰带出） */
  org: string
  code: string
  name: string
  en: string
  short: string
  mnemonic: string
  category: string
  area: string
  isCustomer: boolean
  credit: string
  parent: string
  rateType: string
  country: string
  zone: string
  format: string
  industry: string
  ecoType: string
  currency: string
  capital: string | null
  founded: string
  legal: string
  taxType: string
  remark: string
  kind: 'out' | 'in'
  finOrg: string
  retail: boolean
  innerProfit: boolean
  inspect: boolean
  carrier: boolean
  mobileWork: boolean
  buyWork: boolean
  phone: string
  mail: string
  contacts: Contact[]
  taxes: Tax[]
}
/** 接口的一张：表单值加 id、版本号 */
type Supplier = Archive & { id: string; version: number }

const blank = (): Archive => ({
  org: 'G', code: '', name: '', en: '', short: '', mnemonic: '', category: '', area: '', isCustomer: false, credit: '', parent: '', rateType: '',
  country: 'CN', zone: 'BJ', format: 'ZH', industry: '', ecoType: '', currency: '', capital: null, founded: '', legal: '', taxType: '', remark: '',
  kind: 'out', finOrg: '', retail: false, innerProfit: false, inspect: false, carrier: false, mobileWork: false, buyWork: false, phone: '', mail: '',
  contacts: [], taxes: [],
})

const todo = (what: string) => toast.warning(`样例没有做：${what}`)
/** 新增、改过的；列表里排在预置的前面 */
const saved: Supplier[] = []
/** 最近一次交给接口的，端到端核对用 */
const lastSent = ref('')
const idOf = (name: string, nodes: RefNode[]) => nodes.find((n) => n.name === name)?.id ?? ''
const nameOf = (id: string, nodes: RefNode[]) => findRef(nodes, id)?.name ?? ''

/** 预置的供应商只有列表上的几列，卡片按它们补出来 */
const fromRow = (r: SupplierRow): Supplier => ({
  ...blank(),
  id: r.id,
  version: 1,
  code: r.code,
  name: r.name,
  en: r.en,
  short: r.short,
  mnemonic: r.mnemonic,
  category: idOf(r.category, CATEGORIES),
  area: idOf(r.area, AREAS),
  credit: r.credit,
  rateType: idOf(r.rateType, RATE_TYPES),
  founded: r.founded,
  kind: r.finType === '内部单位' ? 'in' : 'out',
  finOrg: idOf(r.finOrg, FIN_ORGS),
})
const toRow = (a: Supplier): SupplierRow => ({
  id: a.id, attach: 0, org: '示例集团', code: a.code, name: a.name, en: a.en, short: a.short, mnemonic: a.mnemonic,
  category: nameOf(a.category, CATEGORIES), area: nameOf(a.area, AREAS), state: '未核准',
  customer: a.isCustomer ? '是' : '否', customerName: '', finType: a.kind === 'in' ? '内部单位' : '外部单位',
  finOrg: nameOf(a.finOrg, FIN_ORGS), credit: a.credit, rateType: nameOf(a.rateType, RATE_TYPES), parent: '', founded: a.founded,
})

/* ---------- 列表 ---------- */

interface Query {
  org: string
  category: string
  code: string
  name: string
  short: string
  area: string
  states: string[]
}
type Row = SupplierRow & { allowedActions: { action: string; allowed: boolean }[] }
/** 停用了的供应商：操作列给“启用”，没停用的给“停用” */
const off = new Set<string>()
/** 被采购订单用过的供应商：删的时候接口返回引用方，模式一行一个列出来，能停用的给“改为停用” */
const USED: Record<string, string[]> = { S1: ['采购订单 CG20261102-0003', '采购订单 CG20261115-0012'] }
const allowedOf = (id: string) => ['edit', 'delete', 'copy', off.has(id) ? 'enable' : 'disable'].map((action) => ({ action, allowed: true }))
const has = (value: string, word: string) => !word.trim() || value.includes(word.trim())
const all = () => [...saved.map(toRow), ...SUPPLIERS.filter((s) => !saved.some((a) => a.id === s.id))]

const STATES = [
  { value: 'approved', label: '已核准' },
  { value: 'pending', label: '未核准' },
]

async function list(q: Query, { page, size }: ListPage) {
  await wait()
  const category = nameOf(q.category, CATEGORIES)
  const area = nameOf(q.area, AREAS)
  const matched = all().filter(
    (r) =>
      has(r.category, category) && has(r.area, area) && has(r.code, q.code) && has(r.name, q.name) && has(r.short, q.short) &&
      (q.states.length === 0 || q.states.some((s) => STATES.find((o) => o.value === s)?.label === r.state)),
  )
  return { list: matched.slice((page - 1) * size, page * size).map((r) => ({ ...r, allowedActions: allowedOf(r.id) })), total: matched.length }
}

const LABELS: Record<string, string> = {
  assign: '分配', unassign: '取消分配', enable: '启用', disable: '停用', import: '导入', template: '下载导入模板',
  exportAll: '导出全部', exportPicked: '导出已选', copy: '复制', merge: '合并',
}

/* ---------- 卡片 ---------- */

const GENDERS = [
  { value: 'M', label: '男' },
  { value: 'F', label: '女' },
]
const contactColumns: EditColumn<Contact>[] = [
  { key: 'name', label: '联系人', kind: 'text', editable: true, required: true, maxLength: 30 },
  { key: 'gender', label: '性别', kind: 'select', editable: true, options: GENDERS },
  { key: 'post', label: '职位', kind: 'text', editable: true, maxLength: 30 },
  { key: 'phone', label: '电话', kind: 'code', editable: true, maxLength: 20 },
  // 按行必填：默认联系人要留手机
  { key: 'mobile', label: '手机', kind: 'code', editable: true, maxLength: 20, required: (r) => r.isDefault === true },
  { key: 'isDefault', label: '是否默认', kind: 'switch', editable: true },
]
const taxColumns: EditColumn<Tax>[] = [
  { key: 'country', label: '国家/地区', kind: 'text', editable: true, required: true, maxLength: 30 },
  { key: 'taxType', label: '税类', kind: 'select', editable: true, options: TAX_TYPES.map((t) => ({ value: t.id, label: t.name })) },
  { key: 'taxNo', label: '纳税人识别号', kind: 'code', editable: true, maxLength: 20 },
]
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const card = defineCard<Supplier, Archive>({
  kind: 'archive',
  blank,
  async load(id) {
    await wait()
    return saved.find((a) => a.id === id) ?? fromRow(SUPPLIERS.find((s) => s.id === id)!)
  },
  toForm: ({ id: _id, version: _version, ...values }) => values,
  title: (a) => `${a.code} ${a.name}`,
  head: [
    { kind: 'ref', key: 'org', label: '所属组织', required: true, filled: true, nodes: ORGS },
    { kind: 'text', key: 'code', label: '供应商编码', required: true, locked: true, maxLength: 20 },
    { kind: 'text', key: 'name', label: '供应商名称', required: true, maxLength: 60 },
    { kind: 'text', key: 'en', label: '供应商英文名称' },
  ],
  // 字段和顺序照参照站 0033
  groups: [
    {
      fields: [
        { kind: 'text', key: 'short', label: '供应商简称' },
        { kind: 'text', key: 'mnemonic', label: '助记码' },
        { kind: 'ref', key: 'category', label: '供应商基本分类', required: true, nodes: CATEGORIES },
        { kind: 'ref', key: 'area', label: '地区分类', nodes: AREAS },
        { kind: 'switch', key: 'isCustomer', label: '客户' },
        { kind: 'show', label: '对应客户', look: 'ref', value: () => '' },
        { kind: 'text', key: 'credit', label: '统一社会信用代码', maxLength: 18 },
        { kind: 'ref', key: 'parent', label: '上级供应商', nodes: [] },
        { kind: 'ref', key: 'rateType', label: '外币汇率类型', nodes: RATE_TYPES },
        { kind: 'ref', key: 'country', label: '国家/地区', required: true, nodes: COUNTRIES },
        { kind: 'ref', key: 'zone', label: '时区', required: true, nodes: ZONES },
        { kind: 'ref', key: 'format', label: '数据格式', required: true, nodes: FORMATS },
        { kind: 'ref', key: 'industry', label: '所属经济行业', nodes: INDUSTRIES },
        { kind: 'ref', key: 'ecoType', label: '经济类型', nodes: ECO_TYPES },
        // 按条件必填：填了注册资金，币种才必填
        { kind: 'ref', key: 'currency', label: '注册资金币种', nodes: CURRENCIES, required: (a) => !!a.capital },
        { kind: 'amount', key: 'capital', label: '注册资金' },
        { kind: 'date', key: 'founded', label: '成立日期' },
        { kind: 'text', key: 'legal', label: '法人' },
        { kind: 'ref', key: 'taxType', label: '供应商税类', nodes: TAX_TYPES },
        { kind: 'textarea', key: 'remark', label: '备注' },
      ],
    },
    {
      title: '供应商性质',
      fields: [
        {
          kind: 'select',
          key: 'kind',
          label: '财务组织供应商类型',
          required: true,
          options: [
            { value: 'out', label: '外部单位' },
            { value: 'in', label: '内部单位' },
          ],
        },
        // 照参照站：一直在，外部单位时置灰；切回内部单位时还原，外部单位时不提交（save 里去掉）
        {
          kind: 'ref',
          key: 'finOrg',
          label: '对应财务组织',
          nodes: FIN_ORGS,
          filled: (a) => a.kind === 'out',
          check: (a) => (a.kind === 'in' && !a.finOrg ? '内部单位要选对应财务组织' : undefined),
        },
        { kind: 'switch', key: 'retail', label: '散户' },
        { kind: 'check', key: 'innerProfit', label: '内部利润中心' },
        { kind: 'show', label: '对应利润中心', look: 'ref', value: () => '' },
        { kind: 'switch', key: 'inspect', label: '外部检测机构' },
        { kind: 'switch', key: 'carrier', label: '承运商' },
        { kind: 'switch', key: 'mobileWork', label: '移动协同' },
        { kind: 'switch', key: 'buyWork', label: '采购协同' },
      ],
    },
    {
      title: '联系信息',
      open: false,
      fields: [
        { kind: 'text', key: 'phone', label: '电话' },
        { kind: 'text', key: 'mail', label: '邮箱', check: (a) => (a.mail && !EMAIL.test(a.mail) ? '邮箱格式不对' : undefined) },
      ],
    },
    { title: '状态信息', open: false, fields: [{ kind: 'show', label: '供应商状态', value: () => '未核准' }] },
    { title: '版本信息', open: false, fields: [{ kind: 'show', label: '版本号', value: (_a, s) => (s ? String(s.version) : '') }] },
    { title: '审计信息', open: false, fields: [{ kind: 'show', label: '创建人', value: (_a, s) => (s ? '示例管理员' : '') }] },
  ],
  lines: [
    {
      key: 'contacts',
      label: '供应商联系人',
      tableKey: 'sample-archive-contacts',
      columns: contactColumns,
      blank: () => ({ name: null, gender: null, post: null, phone: null, mobile: null, isDefault: false }),
    },
    {
      key: 'taxes',
      label: '供应商国家税类',
      tableKey: 'sample-archive-taxes',
      columns: taxColumns,
      blank: () => ({ country: '中国', taxType: null, taxNo: null }),
    },
  ],
  /** 样例专用：编码填 DUP、电话填“出错”看服务端的字段错误 */
  async save(values, { id, version }) {
    await wait()
    if (values.code === 'DUP') throw new ApiError('invalid', 422, { message: '填写内容有误', fieldErrors: [{ field: 'code', message: '编码已被占用' }] })
    if (values.phone === '出错') throw new ApiError('invalid', 422, { message: '填写内容有误', fieldErrors: [{ field: 'phone', message: '电话格式不对' }] })
    // 外部单位不带对应财务组织
    const sent = values.kind === 'in' ? values : { ...values, finOrg: '' }
    lastSent.value = JSON.stringify(sent)
    const record: Supplier = { ...(JSON.parse(lastSent.value) as Archive), id: id ?? `new-${sent.code}`, version: version + 1 }
    saved.splice(0, saved.length, ...saved.filter((a) => a.id !== record.id), record)
    return record
  },
})

const spec = defineList<Row, Query>({
  tableKey: 'sample-archive',
  query: {
    blank: () => ({ org: 'G', category: '', code: '', name: '', short: '', area: '', states: [] }),
    fields: [
      { kind: 'ref', key: 'org', label: '所属组织', required: true, fx: true, nodes: ORGS },
      { kind: 'ref', key: 'category', label: '供应商基本分类', nodes: CATEGORIES },
      { kind: 'text', key: 'code', label: '供应商编码' },
      { kind: 'text', key: 'name', label: '供应商名称' },
      { kind: 'text', key: 'short', label: '供应商简称' },
      { kind: 'ref', key: 'area', label: '地区分类', nodes: AREAS, advancedOnly: true },
      // 固定几项的用下拉；查询行照参照站 0056 不加，放在高级查询里
      { kind: 'select', key: 'states', label: '供应商状态', options: STATES, multiple: true, url: 'state', advancedOnly: true },
    ],
    advanced: ['area', 'states'],
  },
  showDisabled: '显示停用',
  // 列的顺序和宽度照参照站 0056（默认 120，下面写了 width 的是量出来不是 120 的）
  columns: [
    { key: 'attach', label: '附件', kind: 'enum', text: (r) => (r.attach ? `${r.attach} 个` : ''), link: () => todo('附件') },
    { key: 'org', label: '所属组织', kind: 'org' },
    { key: 'code', label: '供应商编码', kind: 'code', width: 130, link: 'open' },
    { key: 'name', label: '供应商名称', kind: 'name', width: 130 },
    { key: 'en', label: '供应商英文名称', kind: 'name', width: 150 },
    { key: 'short', label: '供应商简称', kind: 'enum', width: 130 },
    { key: 'mnemonic', label: '助记码', kind: 'enum' },
    { key: 'category', label: '供应商基本分类', kind: 'enum', width: 140 },
    { key: 'area', label: '地区分类', kind: 'enum' },
    { key: 'state', label: '供应商状态', kind: 'enum', width: 130 },
    { key: 'customer', label: '客户', kind: 'enum' },
    { key: 'customerName', label: '对应客户', kind: 'enum' },
    { key: 'finType', label: '财务组织供应商类型', kind: 'enum', width: 130 },
    { key: 'finOrg', label: '对应财务组织', kind: 'org' },
    { key: 'credit', label: '统一社会信用代码', kind: 'name', width: 140 },
    { key: 'rateType', label: '外币汇率类型', kind: 'enum' },
    { key: 'parent', label: '上级供应商', kind: 'enum', width: 130 },
    { key: 'founded', label: '成立日期', kind: 'date' },
  ],
  card,
  create: {},
  remove: {
    noun: '供应商',
    title: (r) => `${r.code} ${r.name}`,
    async run(rows) {
      await wait()
      const results = rows.map((r) => {
        const used = USED[r.id]
        return used ? { id: r.id, title: r.code, ok: false, message: '已被采购订单引用，不能删除', references: used } : { id: r.id, title: r.code, ok: true }
      })
      for (const r of rows.filter((x) => !USED[x.id])) {
        const at = SUPPLIERS.findIndex((s) => s.id === r.id)
        if (at >= 0) SUPPLIERS.splice(at, 1)
        const mine = saved.findIndex((a) => a.id === r.id)
        if (mine >= 0) saved.splice(mine, 1)
      }
      return results
    },
  },
  // 操作列的启停：确认、幂等标识、提示、重新查由模式做
  setEnabled: {
    noun: '供应商',
    title: (r) => `${r.code} ${r.name}`,
    async run(row, enabled) {
      await wait()
      if (enabled) off.delete(row.id)
      else off.add(row.id)
    },
  },
  actions: [
    { action: 'assign', label: '分配', needs: 'some', split: true, menu: [{ action: 'unassign', label: '取消分配' }] },
    { action: 'enable', label: '启用', needs: 'some', split: true, menu: [{ action: 'disable', label: '停用' }] },
    {
      action: 'import',
      label: '导入',
      menu: [
        { action: 'import', label: '导入' },
        { action: 'template', label: '下载导入模板' },
      ],
    },
    {
      action: 'export',
      label: '导出',
      menu: [
        { action: 'exportAll', label: '导出全部' },
        { action: 'exportPicked', label: '导出已选' },
      ],
    },
    {
      action: 'more',
      label: '更多',
      menu: [
        { action: 'copy', label: '复制' },
        { action: 'merge', label: '合并' },
      ],
    },
  ],
  rowActions: [
    { action: 'edit', label: '修改' },
    { action: 'delete', label: '删除', danger: true },
    { action: 'copy', label: '复制' },
    { action: 'disable', label: '停用' },
    { action: 'enable', label: '启用' },
  ],
  list,
  run: (action) => todo(LABELS[action] ?? action),
})
</script>

<template>
  <ListPattern :spec="spec">
    <output hidden data-sent>{{ lastSent }}</output>
  </ListPattern>
</template>
