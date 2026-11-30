// 模拟数据，全部虚构。只在 VITE_MOCK=1 时打包。
import type { HomeSummary, OrgNode } from '@/api/generated/model'
import usersJson from './users.json'

export interface MockUser {
  id: string
  username: string
  password: string
  name: string
  /** 展开后的权限码 */
  permissions: string[]
}

/** 各业务目录 route.ts 登记的权限码 */
const codes = Object.values(import.meta.glob<Record<string, string>>('/src/features/**/route.ts', { eager: true, import: 'PERM' })).flatMap((perm) => Object.values(perm))

/**
 * users.json 里的权限可以写通配：`*` 是全部已登记的，`*:*:view` 是全部查看权限。
 * 加页面时在自己的 route.ts 登记权限码就行，示例账号不用改。
 */
function expand(patterns: string[]): string[] {
  /** 只认 * 这一个通配，按冒号分段逐段比 */
  const fits = (pattern: string, code: string) => {
    if (pattern === '*') return true
    const want = pattern.split(':')
    const have = code.split(':')
    return want.length === have.length && want.every((part, i) => part === '*' || part === have[i])
  }
  return codes.filter((code) => patterns.some((p) => fits(p, code)))
}

export const users: MockUser[] = usersJson.map((u) => ({ ...u, permissions: expand(u.permissions) }))

/* ---------- 项目组织 ---------- */

export const projectOrgs: OrgNode[] = [
  {
    id: 'G',
    code: '01',
    name: '示例集团',
    enabled: true,
    children: [
      { id: 'O1', code: '0101', name: '华东项目部', enabled: true, children: [] },
      { id: 'O2', code: '0102', name: '华南项目部', enabled: true, children: [] },
      { id: 'O3', code: '0103', name: '华北项目部', enabled: false, children: [] },
    ],
  },
]

/* ---------- 首页 ---------- */

const drafts = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`,
    no: `${prefix}202611${25 - i}000${i + 1}`,
    party: ['示例建材有限公司', '示例机电股份有限公司', '示例钢构有限公司'][i % 3]!,
    amount: ['128600.00', '46200.00', '310055.80'][i % 3]!,
    date: `2026-11-${25 - i}`,
  }))

/** 首期做哪几条业务还没定，卡片内容只为看版式 */
export const homeSummary: Record<string, HomeSummary> = {
  u1: {
    todos: { approval: 6, business: 12, warning: 2, notice: 9 },
    cards: [
      {
        key: 'track',
        type: 'metrics',
        title: '采购订单执行跟踪',
        span: 3,
        items: [
          { key: 'qty', label: '订单物料数量', value: '1286.00' },
          { key: 'arrive', label: '累计到货数量', value: '1040.00' },
          { key: 'stock', label: '累计入库数量', value: '1012.00' },
          { key: 'invoice', label: '累计发票数量', value: '960.00' },
          { key: 'invoiceAmt', label: '累计发票金额（万元）', value: '328.46' },
          { key: 'payAmt', label: '累计付款金额（万元）', value: '251.90' },
        ],
      },
      {
        key: 'daily',
        type: 'counts',
        title: '日常业务',
        span: 2,
        items: [
          { key: 'no-manager', label: '没定经理岗位的分类', value: '3', unit: '个', path: '/project/roles' },
          { key: 'contract', label: '合同待生效', value: '1', unit: '份' },
          { key: 'order', label: '采购待下单', value: '8', unit: '行' },
          { key: 'receive', label: '未来7天待收货', value: '5', unit: '行' },
          { key: 'invoice', label: '采购待收票', value: '4', unit: '行' },
        ],
      },
      {
        key: 'pay',
        type: 'counts',
        title: '付款计划提醒',
        span: 1,
        items: [
          { key: 'now', label: '订单当前可付款', value: '2', unit: '行' },
          { key: 'late', label: '订单逾期未付款', value: '1', unit: '行' },
        ],
      },
      {
        key: 'drafts',
        type: 'drafts',
        title: '待提交单据',
        span: 3,
        items: [
          { key: 'contract', label: '采购合同', value: '1', unit: '份', drafts: drafts('HT', 1) },
          { key: 'order', label: '采购订单', value: '3', unit: '张', drafts: drafts('CG', 3) },
          { key: 'arrive', label: '到货单', value: '2', unit: '张', drafts: drafts('DH', 2) },
          { key: 'progress', label: '进度确认单', value: '0', unit: '张', drafts: [] },
          { key: 'invoice', label: '采购发票', value: '1', unit: '张', drafts: drafts('FP', 1) },
        ],
      },
    ],
  },
  u2: { todos: { approval: 0, business: 0, warning: 0, notice: 3 }, cards: [] },
  u3: { todos: { approval: 0, business: 0, warning: 0, notice: 0 }, cards: [] },
}
