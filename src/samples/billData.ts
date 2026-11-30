// 单据样例的数据和假接口，全部虚构，只在模拟模式下打包。没有后端契约，字段和动作照参照原型。
import { ApiError } from '@/api/http'
import { useSessionStore } from '@/app/session.store'
import type { EditRow } from '@/shared/ui/edit-table/types'
import type { RefItem, RefLoader, RefNode, RefRow } from '@/shared/ui/refs'

export interface ChangeLine extends EditRow {
  lineNo: string | null
  reason: string | null
  content: string | null
  amount: string | null
  /** 物料：参照格，材料替换的行才填 */
  material: string | null
  /** 已生成的变更单，来源占用：复制时要清掉 */
  made: string | null
}
export interface AttachLine extends EditRow {
  name: string | null
  note: string | null
}
export interface ChangeBill {
  planOrg: string
  date: string
  applyOrg: string
  dept: string
  applicant: string
  remark: string
  lines: ChangeLine[]
  drawings: AttachLine[]
}
export interface SavedBill extends ChangeBill {
  id: string
  no: string
  /** 接口带回的申请人名称：列表显示用 */
  applicantItem: RefItem[]
  version: number
  status: 'draft' | 'doing' | 'done'
  /** 操作信息。卡片“操作信息”里的制单人、制单时间取的也是这两个 */
  maker: string
  makeTime: string
  /** 审批通过才有，自由、审批中都是空的 */
  approver: string
  approveDate: string
  creator: string
  createTime: string
  modifier: string
  modifyTime: string
}

export const PLAN_ORGS: RefNode[] = [
  {
    id: 'P0',
    code: '01',
    name: '示例计划中心',
    children: [
      {
        id: 'P1',
        code: '0101',
        name: '华东计划部',
        children: [
          { id: 'P11', code: '010101', name: '上海计划组' },
          { id: 'P12', code: '010102', name: '苏州计划组' },
        ],
      },
      { id: 'P2', code: '0102', name: '华南计划部' },
      { id: 'P3', code: '0103', name: '华北计划部', enabled: false, children: [{ id: 'P31', code: '010301', name: '天津计划组' }] },
    ],
  },
]
export const APPLY_ORGS: RefNode[] = [
  { id: 'A1', code: 'M01', name: '示例制造公司' },
  { id: 'A2', code: 'M02', name: '示例装备公司' },
]
export const DEPTS: RefNode[] = [
  { id: 'D1', code: '10', name: '工艺部' },
  { id: 'D2', code: '20', name: '设计部' },
  { id: 'D3', code: '30', name: '质量部' },
]

const surnames = ['林', '周', '陈', '何', '沈', '方', '许', '丁']
const deptNames = ['工艺部', '设计部', '质量部']
export const PEOPLE: RefRow[] = Array.from({ length: 57 }, (_, i) => ({
  id: `U${i + 1}`,
  code: `E${String(i + 1).padStart(4, '0')}`,
  name: `${surnames[i % surnames.length]!}${['一', '二', '三', '四', '五'][i % 5]!}`,
  dept: deptNames[i % 3]!,
  post: ['工程师', '主管', '专员'][i % 3]!,
  // 第 7、14、21…个已停用
  enabled: (i + 1) % 7 !== 0,
}))
export const PEOPLE_COLUMNS = [
  { key: 'dept', label: '部门', width: 120 },
  { key: 'post', label: '岗位', width: 100 },
]

export const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms))

/** 样例专用：关键字填“出错”看查询失败 */
export const loadPeople: RefLoader = async ({ keyword, includeDisabled, page, size }) => {
  await wait()
  if (keyword === '出错') throw new ApiError('server', 500, {})
  const hits = PEOPLE.filter((r) => (includeDisabled || r.enabled) && `${r.code} ${r.name} ${String(r.dept)}`.includes(keyword))
  return { rows: hits.slice((page - 1) * size, page * size), total: hits.length }
}

const person = (i: number): RefItem[] => [{ id: PEOPLE[i]!.id, code: PEOPLE[i]!.code, name: PEOPLE[i]!.name }]
const line = (id: string, lineNo: string, reason: string, content: string, amount: string, made: string | null = null, material: string | null = null): ChangeLine => ({
  id,
  lineNo,
  reason,
  content,
  amount,
  material,
  made,
})

const two = (n: number) => String(n).padStart(2, '0')
/** 现在的时间，YYYY-MM-DD HH:mm:ss */
const stamp = (at = new Date()) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`

export const BILLS: SavedBill[] = Array.from({ length: 34 }, (_, i) => {
  const status = (['draft', 'doing', 'done'] as const)[i % 3]!
  const day = 25 - (i % 24)
  const date = `2026-11-${two(day)}`
  // 制单人替申请人录的；创建就是制单，之后改过一次（自由态是保存，审批中、审批通过是提交）
  const maker = PEOPLE[(i + 1) % 5]!.name
  const makeTime = `${date} ${two(8 + (i % 2))}:${two((i * 7) % 60)}:${two((i * 13) % 60)}`
  return {
    id: `B${i + 1}`,
    no: `GCBG202611${String(34 - i).padStart(4, '0')}`,
    version: 1,
    status,
    planOrg: ['P1', 'P2', 'P11'][i % 3]!,
    date,
    applyOrg: ['A1', 'A2'][i % 2]!,
    dept: ['D1', 'D2', 'D3'][i % 3]!,
    applicant: PEOPLE[i % 5]!.id,
    applicantItem: person(i % 5),
    remark: i % 4 === 0 ? '客户要求' : '',
    lines: [
      line(`B${i + 1}-1`, '10', 'design', '外壳开孔位置调整', '1200.00', i % 3 === 2 || i === 0 ? 'GCBD2026110007' : null),
      line(`B${i + 1}-2`, '20', 'material', '密封圈换成耐高温型', '380.50', null, 'M9'),
    ],
    drawings: [],
    maker,
    makeTime,
    // 审批在提交的第二天，最晚 25 日
    approver: status === 'done' ? PEOPLE[[5, 7][i % 2]!]!.name : '',
    approveDate: status === 'done' ? `2026-11-${two(Math.min(day + 1, 25))}` : '',
    creator: maker,
    createTime: makeTime,
    modifier: maker,
    modifyTime: `${date} ${two(14 + (i % 3))}:${two((i * 11) % 60)}:${two((i * 17) % 60)}`,
  }
})

export const STATUS_TEXT = { draft: '自由', doing: '审批中', done: '审批通过' }
export const allowedOf = (b: SavedBill) => [
  { action: 'edit', allowed: b.status === 'draft', reason: `已${STATUS_TEXT[b.status]}，不能改` },
  { action: 'delete', allowed: b.status === 'draft', reason: '只有草稿能删' },
]

let seq = 0
/**
 * 假保存。样例专用：备注填这些字看不同的失败——
 * 字段错（申请人不可用）、行错（第一行金额超预算）、冲突（别人刚改过）、没权限、指不到（错误字段页面上没有）、慢（2 秒）。
 */
export async function saveBill(id: string | undefined, values: ChangeBill, { version, intent }: { version: number; intent: string }): Promise<SavedBill> {
  await wait(values.remark === '慢' ? 2000 : 150)
  const first = values.lines[0]
  if (values.remark === '字段错') throw new ApiError('invalid', 422, { message: '填写内容有误', fieldErrors: [{ field: 'applicant', message: '申请人已调离，不能选' }] })
  if (values.remark === '行错' && first) throw new ApiError('invalid', 422, { message: '填写内容有误', fieldErrors: [{ rowId: first.id, field: 'amount', message: '超过预算余额 200.00' }] })
  if (values.remark === '指不到') throw new ApiError('invalid', 422, { message: '填写内容有误', fieldErrors: [{ field: 'period', message: '会计期间已关闭' }] })
  if (values.remark === '没权限') throw new ApiError('forbidden', 403, { message: '没有权限保存这个组织的单据' })
  const old = BILLS.find((b) => b.id === id)
  if (values.remark === '冲突' && version < 9) {
    const latest = { ...(old ?? values), version: 9, dept: 'D3', remark: '同事改的', lines: values.lines.slice(0, 1).map((l) => ({ ...l, content: '同事改的内容' })) }
    throw new ApiError('conflict', 409, { message: '示例同事刚修改过', latest })
  }
  // 新单的制单人、创建人是当前用户；改旧单只动最后修改人和时间
  const me = useSessionStore().me?.name ?? ''
  const now = stamp()
  const saved: SavedBill = {
    ...structuredClone(JSON.parse(JSON.stringify(values)) as ChangeBill),
    applicantItem: PEOPLE.filter((p) => p.id === values.applicant).map(({ id: pid, code, name }) => ({ id: pid, code, name })),
    id: id ?? `N${++seq}`,
    no: old?.no ?? `GCBG202611${String(34 + ++seq).padStart(4, '0')}`,
    version: version + 1,
    status: intent === 'saveSubmit' ? 'doing' : 'draft',
    maker: old?.maker ?? me,
    makeTime: old?.makeTime ?? now,
    approver: '',
    approveDate: '',
    creator: old?.creator ?? me,
    createTime: old?.createTime ?? now,
    modifier: me,
    modifyTime: now,
  }
  const at = BILLS.findIndex((b) => b.id === id)
  if (at >= 0) BILLS[at] = saved
  else BILLS.unshift(saved)
  return saved
}
