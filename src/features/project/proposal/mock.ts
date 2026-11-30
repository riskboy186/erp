// 项目立项申请的模拟接口和数据，全部虚构。只在模拟模式加载（src/mocks/handlers.ts 自动收集），页面不引用。
import type {
  AllowedAction,
  FieldError,
  OrgNode,
  ProjectProposal,
  ProjectProposalCreate,
  ProjectProposalDelete,
  ProjectProposalLine,
  ProjectProposalRow,
  ProjectProposalUpdate,
  ProjectProposalValues,
  RowResult,
} from '@/api/generated/model'
import { delay, deptOf, fail, forbidden, http, HttpResponse, LATENCY, notFound as missing, now, serverError, takeListFailure, takeSaveFailure, unauthorized, userOf, type MockUser } from '@/mocks/kit'
import { projectOrgs } from '@/mocks/seed'
import { Decimal } from 'decimal.js'
import type { RequestHandler } from 'msw'
import { PERM } from './route'

/* ---------- 项目组织与申请部门 ---------- */

function findOrg(id: string, nodes: OrgNode[] = projectOrgs): OrgNode | undefined {
  for (const n of nodes) {
    const hit = n.id === id ? n : findOrg(id, n.children)
    if (hit) return hit
  }
  return undefined
}
const orgName = (id: string) => findOrg(id)?.name ?? ''
/** 包含自身和所有下级项目组织，选集团时能查到下属全部项目部的单据 */
function orgScope(id: string): Set<string> {
  const root = findOrg(id)
  if (!root) return new Set([id])
  const ids = new Set<string>()
  const walk = (n: OrgNode) => {
    ids.add(n.id)
    for (const c of n.children) walk(c)
  }
  walk(root)
  return ids
}

/** 申请部门用公共的部门（@/mocks/kit 的 deptOf） */
const findDept = deptOf

/* ---------- 固定选项 ---------- */

const TYPES = ['INVEST', 'BUILD', 'IT']
const COST_TYPES = ['EQUIP', 'CONST', 'SOFT', 'OTHER']
const STATUSES = ['draft', 'doing', 'done'] as const
const STATUS_TEXT: Record<string, string> = { draft: '自由', doing: '审批中', done: '审批通过' }

/* ---------- 立项申请单 ---------- */

interface ProposalRecord {
  id: string
  no: string
  orgId: string
  applyDate: string
  projectName: string
  projectType: string
  deptId: string
  deptLeader: string
  applicant: string
  remark: string | null
  status: string
  lines: ProjectProposalLine[]
  approver: string | null
  approvedAt: string | null
  version: number
  createdBy: string
  createdAt: string
  updatedBy: string
  updatedAt: string
}

const pad = (n: number, width: number) => String(n).padStart(width, '0')
const PROJECT_NAMES = [
  '园区智能安防改造',
  '研发中心机房扩容',
  '二期厂房主体建设',
  '生产制造执行系统升级',
  '仓储物流自动化产线',
  '污水处理站提标改造',
  '光储充一体化车棚',
  '总部办公楼节能改造',
  '数字孪生调度平台',
  '精密车间恒温恒湿工程',
  '新材料中试基地建设',
  '园区分布式光伏',
]
const APPLICANTS = ['王强', '李娜', '张伟', '刘洋', '赵敏', '孙丽']

function sumLines(lines: ProjectProposalLine[]): string {
  return lines.reduce((acc, l) => acc.plus(new Decimal(l.amount || '0')), new Decimal(0)).toFixed(2)
}

/** 第 n 张示例立项申请单：前 12 张在华东项目部（O1），其余在华南项目部（O2）；状态按自由、审批中、审批通过轮流 */
function sample(n: number): ProposalRecord {
  const status = STATUSES[n % 3]!
  const day = pad((n % 20) + 1, 2)
  const applyDate = `2026-11-${day}`
  const stamp = `${applyDate} 09:30:00`
  const dept = deptOf(['D1', 'D2', 'D3'][(n - 1) % 3]!)!
  const applicant = APPLICANTS[(n - 1) % APPLICANTS.length]!
  const baseAmt = new Decimal(n).times('10000').toFixed(2)
  const secondAmt = new Decimal(n).times('2500').plus('500.5').toFixed(2)
  return {
    id: `LP${n}`,
    no: `LXSQ202611${pad(n, 4)}`,
    orgId: n <= 12 ? 'O1' : 'O2',
    applyDate,
    projectName: `${PROJECT_NAMES[(n - 1) % PROJECT_NAMES.length]!}${n > PROJECT_NAMES.length ? `（${Math.ceil(n / PROJECT_NAMES.length)}）` : ''}`,
    projectType: TYPES[n % TYPES.length]!,
    deptId: dept.id,
    deptLeader: dept.managerName,
    applicant,
    remark: n % 4 === 0 ? '年度重点规划项目' : null,
    status,
    lines: [
      { id: `LPL${n}1`, lineNo: '10', costType: COST_TYPES[n % 3]!, content: '主体设备及核心设施采购', amount: baseAmt, remark: null },
      { id: `LPL${n}2`, lineNo: '20', costType: 'OTHER', content: '配套安装与调试服务', amount: secondAmt, remark: null },
    ],
    approver: status === 'done' ? '周建国' : null,
    approvedAt: status === 'done' ? `2026-11-${pad((n % 20) + 2, 2)}` : null,
    version: 1,
    createdBy: applicant,
    createdAt: stamp,
    updatedBy: applicant,
    updatedAt: stamp,
  }
}

// 内存数据，刷新即还原
let proposals: ProposalRecord[] = Array.from({ length: 18 }, (_, i) => sample(i + 1))
/** 幂等：同一个标识只做一次，重发返回上次那张单据 */
const idempotent = new Map<string, string>()
let nextId = 1000
let nextSeq = 19
const notFound = () => missing('立项申请单不存在，可能已被删除')
const find = (id: string) => proposals.find((p) => p.id === id)

/* ---------- 动作和返回 ---------- */

const NO_RIGHT = '没有“项目立项申请-维护”权限'
const canMaintain = (user: MockUser) => user.permissions.includes(PERM.edit)
const lockedReason = (p: ProposalRecord, verb: string) => `单据${STATUS_TEXT[p.status]}，只有自由态能${verb}`

/** 行级动作由“后端”算好：只有自由态能修改、删除；没有维护权限时照样给，都不能做 */
function actionsOf(p: ProposalRecord, user: MockUser): AllowedAction[] {
  if (!canMaintain(user)) return (['edit', 'delete'] as const).map((action) => ({ action, allowed: false, reason: NO_RIGHT }))
  return [
    p.status === 'draft' ? { action: 'edit', allowed: true } : { action: 'edit', allowed: false, reason: lockedReason(p, '修改') },
    p.status === 'draft' ? { action: 'delete', allowed: true } : { action: 'delete', allowed: false, reason: lockedReason(p, '删除') },
  ]
}

function toRow(p: ProposalRecord, user: MockUser): ProjectProposalRow {
  return {
    id: p.id,
    no: p.no,
    orgName: orgName(p.orgId),
    applyDate: p.applyDate,
    projectName: p.projectName,
    projectType: p.projectType,
    deptName: findDept(p.deptId)?.name ?? '',
    deptLeader: p.deptLeader,
    applicant: p.applicant,
    totalAmount: sumLines(p.lines),
    status: p.status,
    remark: p.remark,
    approver: p.approver,
    approvedAt: p.approvedAt,
    version: p.version,
    createdBy: p.createdBy,
    createdAt: p.createdAt,
    updatedBy: p.updatedBy,
    updatedAt: p.updatedAt,
    allowedActions: actionsOf(p, user),
  }
}

function toDto(p: ProposalRecord, user: MockUser): ProjectProposal {
  return {
    ...structuredClone(p),
    orgName: orgName(p.orgId),
    deptName: findDept(p.deptId)?.name ?? '',
    totalAmount: sumLines(p.lines),
    allowedActions: actionsOf(p, user),
  }
}

/* ---------- 保存的校验 ---------- */

const AMOUNT = /^-?\d+(\.\d+)?$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const LIMIT = new Decimal('50000000')
const decimals = (v: string) => v.split('.')[1]?.length ?? 0
const tooLong = (v: string | null | undefined, max: number) => (v ?? '').length > max

function check(body: ProjectProposalValues, current?: ProposalRecord): FieldError[] {
  const errors: FieldError[] = []
  const err = (field: string, message: string, rowId?: string) => errors.push({ ...(rowId ? { rowId } : {}), field, message })
  const orgId = current ? current.orgId : body.orgId
  const org = findOrg(orgId)
  if (!org) err('orgId', '请选择项目组织')
  else if (!current && !org.enabled) err('orgId', `项目组织“${org.name}”已停用，不能选`)
  if (!DATE.test(body.applyDate)) err('applyDate', '请选择申请日期')
  const projectName = body.projectName.trim()
  if (projectName === '') err('projectName', '请填写拟建项目名称')
  else if (projectName.length > 60) err('projectName', '拟建项目名称最长 60 个字')
  else {
    const same = proposals.find((p) => p.orgId === orgId && p.projectName === projectName && p.id !== current?.id)
    if (same) err('projectName', `拟建项目名称已被单据“${same.no}”使用`)
  }
  if (!TYPES.includes(body.projectType)) err('projectType', '请选择项目类型')
  const dept = findDept(body.deptId)
  if (!dept) err('deptId', '请选择申请部门')
  else if (body.deptId !== current?.deptId && !dept.enabled) err('deptId', `申请部门“${dept.name}”已停用，不能选`)
  if (body.applicant.trim() === '') err('applicant', '请填写申请人')
  else if (body.applicant.trim().length > 20) err('applicant', '申请人最长 20 个字')
  if (tooLong(body.remark, 200)) err('remark', '立项说明最多 200 字')

  for (const l of body.lines) {
    if (!COST_TYPES.includes(l.costType)) err('costType', '请选择费用类型', l.id)
    if ((l.content ?? '').trim() === '') err('content', '预算内容不能为空', l.id)
    else if (l.content.trim().length > 100) err('content', '预算内容最长 100 个字', l.id)
    if (!l.amount || !AMOUNT.test(l.amount) || decimals(l.amount) > 2) err('amount', '请填写最多两位小数的预算金额', l.id)
    else if (new Decimal(l.amount).lte(0)) err('amount', '预算金额必须大于 0', l.id)
    else if (new Decimal(l.amount).gt(LIMIT)) err('amount', '单项预算超过授权限额 50,000,000.00', l.id)
    if (tooLong(l.remark, 100)) err('remark', '备注最长 100 个字', l.id)
  }
  return errors
}

const lineId = (id: string, old: { id: string }[]) => (old.some((x) => x.id === id) ? id : `LPL${nextId++}`)

function values(body: ProjectProposalValues, current?: ProposalRecord) {
  const dept = findDept(body.deptId)
  const deptLeader = current && body.deptId === current.deptId ? current.deptLeader : (dept?.managerName ?? '')
  return {
    applyDate: body.applyDate,
    projectName: body.projectName.trim(),
    projectType: body.projectType,
    deptId: body.deptId,
    deptLeader,
    applicant: body.applicant.trim(),
    remark: body.remark?.trim() || null,
    lines: body.lines.map((l, i) => ({
      id: lineId(l.id, current?.lines ?? []),
      lineNo: l.lineNo || String((i + 1) * 10),
      costType: l.costType,
      content: l.content.trim(),
      amount: new Decimal(l.amount).toFixed(2),
      remark: l.remark?.trim() || null,
    })),
  }
}

const invalid = (fieldErrors: FieldError[]) => fail(422, { code: 'INVALID', message: '填写内容有误', fieldErrors })

export const handlers: RequestHandler[] = [
  http.get('/api/project-proposals', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.view)) return forbidden(PERM.view)
    if (takeListFailure()) return serverError()
    const q = new URL(request.url).searchParams
    const has = (value: string, key: string) => value.includes((q.get(key) ?? '').trim())
    const from = q.get('dateFrom') ?? ''
    const to = q.get('dateTo') ?? ''
    const deptId = q.get('deptId') ?? ''
    const page = Number.parseInt(q.get('page') ?? '1', 10)
    const size = Number.parseInt(q.get('size') ?? '100', 10)
    const scope = orgScope(q.get('orgId') ?? '')
    const matched = proposals
      .filter(
        (p) =>
          scope.has(p.orgId) &&
          has(p.no, 'no') &&
          has(p.projectName, 'projectName') &&
          (!from || p.applyDate >= from) &&
          (!to || p.applyDate <= to) &&
          (!deptId || p.deptId === deptId),
      )
      .sort((a, b) => b.no.localeCompare(a.no))
    const count = (s: string) => matched.filter((p) => p.status === s).length
    const shown = q.get('status') ? matched.filter((p) => p.status === q.get('status')) : matched
    return HttpResponse.json({
      list: shown.slice((page - 1) * size, page * size).map((p) => toRow(p, user)),
      total: shown.length,
      counts: { draft: count('draft'), doing: count('doing'), done: count('done') },
    })
  }),

  http.get('/api/project-proposals/:id', async ({ request, params }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.view)) return forbidden(PERM.view)
    const p = find(String(params.id))
    return p ? HttpResponse.json(toDto(p, user)) : notFound()
  }),

  http.post('/api/project-proposals', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!canMaintain(user)) return forbidden(PERM.edit)
    if (takeSaveFailure()) return serverError()
    const key = request.headers.get('Idempotency-Key') ?? ''
    const done = key ? find(idempotent.get(key) ?? '') : undefined
    if (done) return HttpResponse.json(toDto(done, user))
    const body = (await request.json()) as ProjectProposalCreate
    const errors = check(body)
    if (errors.length > 0) return invalid(errors)
    const stamp = now()
    const p: ProposalRecord = {
      id: `LP${nextId++}`,
      no: `LXSQ202611${pad(nextSeq++, 4)}`,
      orgId: body.orgId,
      ...values(body),
      status: body.submit ? 'doing' : 'draft',
      approver: null,
      approvedAt: null,
      version: 1,
      createdBy: user.name,
      createdAt: stamp,
      updatedBy: user.name,
      updatedAt: stamp,
    }
    proposals.push(p)
    if (key) idempotent.set(key, p.id)
    return HttpResponse.json(toDto(p, user))
  }),

  http.put('/api/project-proposals/:id', async ({ request, params }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!canMaintain(user)) return forbidden(PERM.edit)
    if (takeSaveFailure()) return serverError()
    const p = find(String(params.id))
    if (!p) return notFound()
    const key = request.headers.get('Idempotency-Key') ?? ''
    if (key && idempotent.get(key) === p.id) return HttpResponse.json(toDto(p, user))
    const body = (await request.json()) as ProjectProposalUpdate
    if (body.version !== p.version) {
      return fail(409, { code: 'VERSION_CONFLICT', message: `${p.updatedBy} 在 ${p.updatedAt} 修改过这张申请单`, latest: { ...toDto(p, user) } })
    }
    if (p.status !== 'draft') {
      return fail(409, { code: 'STATUS_LOCKED', message: lockedReason(p, '修改') })
    }
    const errors = check(body, p)
    if (errors.length > 0) return invalid(errors)
    Object.assign(p, values(body, p), {
      status: body.submit ? 'doing' : 'draft',
      version: p.version + 1,
      updatedBy: user.name,
      updatedAt: now(),
    })
    if (key) idempotent.set(key, p.id)
    return HttpResponse.json(toDto(p, user))
  }),

  http.post('/api/project-proposals/batch-delete', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!canMaintain(user)) return forbidden(PERM.edit)
    const { items } = (await request.json()) as ProjectProposalDelete
    const results: RowResult[] = items.map(({ id, version }) => {
      const p = find(id)
      if (!p) return { id, title: id, ok: false, message: '已被别人删除' }
      if (p.status !== 'draft') return { id, title: p.no, ok: false, message: lockedReason(p, '删除') }
      if (p.version !== version) return { id, title: p.no, ok: false, message: `${p.updatedBy} 刚修改过，请刷新后再删` }
      proposals = proposals.filter((x) => x.id !== id)
      return { id, title: p.no, ok: true }
    })
    return HttpResponse.json(results)
  }),

  // ---------- 仅供测试：模拟“别人”的动作 ----------
  http.post('/api/__mock/project-proposals/:id/touch', ({ params }) => {
    const p = find(String(params.id))
    if (!p) return notFound()
    const first = p.lines[0]
    Object.assign(p, {
      projectName: `${p.projectName}（他人改）`,
      lines: first ? [{ ...first, content: '同事改的预算内容' }, ...p.lines.slice(1)] : p.lines,
      version: p.version + 1,
      updatedAt: now(),
      updatedBy: '示例同事',
    })
    return HttpResponse.json({ version: p.version })
  }),
]
