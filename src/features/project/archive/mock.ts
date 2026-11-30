// 项目档案的模拟接口和数据，全部虚构。只在模拟模式加载（src/mocks/handlers.ts 自动收集），页面不引用。
// 项目组织取自公共的示例项目组织（src/mocks/seed.ts），名称是那边现在的值。
import type {
  AllowedAction,
  FieldError,
  OrgNode,
  ProjectArchive,
  ProjectArchiveDelete,
  ProjectArchiveRow,
  ProjectArchiveUpdate,
  ProjectArchiveValues,
  ProjectMember,
  RowResult,
} from '@/api/generated/model'
import { delay, fail, forbidden, http, HttpResponse, LATENCY, notFound as missing, now, serverError, takeListFailure, takeSaveFailure, unauthorized, userOf, type MockUser } from '@/mocks/kit'
import { projectOrgs } from '@/mocks/seed'
import { Decimal } from 'decimal.js'
import type { RequestHandler } from 'msw'
import { PERM } from './route'

/* ---------- 项目组织 ---------- */

function findOrg(id: string, nodes: OrgNode[] = projectOrgs): OrgNode | undefined {
  for (const n of nodes) {
    const hit = n.id === id ? n : findOrg(id, n.children)
    if (hit) return hit
  }
  return undefined
}
const orgName = (id: string) => findOrg(id)?.name ?? ''

/* ---------- 固定的选项 ---------- */

const TYPES = ['INVEST', 'BUILD', 'IT']
const STATUSES = ['prep', 'doing', 'done'] as const
const STATUS_TEXT: Record<string, string> = { prep: '筹备中', doing: '实施中', done: '已完工' }
const MEMBER_ROLES = ['PM', 'TECH', 'MEMBER']

/* ---------- 项目 ---------- */

interface ArchiveRecord {
  id: string
  orgId: string
  code: string
  name: string
  type: string
  status: string
  manager: string | null
  startDate: string
  endDate: string | null
  budget: string | null
  remark: string | null
  members: ProjectMember[]
  version: number
  createdBy: string
  createdAt: string
  updatedBy: string
  updatedAt: string
}

const pad = (n: number, width: number) => String(n).padStart(width, '0')
const NAMES = ['城东综合楼', '智慧园区平台', '污水处理厂扩建', '物流中心', '数据中心机房', '产业园一期', '道路改造', '办公系统升级']
const MANAGERS = ['张伟', '李娜', '王强', '刘洋', '陈静']

/** 第 n 个示例项目：前 14 个在华东项目部，其余在华南项目部；状态轮流 */
function sample(n: number): ArchiveRecord {
  const status = STATUSES[n % 3]!
  const stamp = '2026-11-01 09:00:00'
  const month = pad(((n - 1) % 12) + 1, 2)
  const manager = MANAGERS[n % MANAGERS.length]!
  return {
    id: `P${n}`,
    orgId: n <= 14 ? 'O1' : 'O2',
    code: `XM2026${pad(n, 3)}`,
    name: `${NAMES[(n - 1) % NAMES.length]!}${n > NAMES.length ? `（${Math.ceil(n / NAMES.length)}）` : ''}`,
    type: TYPES[n % TYPES.length]!,
    status,
    manager,
    startDate: `2026-${month}-01`,
    endDate: n % 4 === 0 ? null : `2027-${month}-28`,
    budget: new Decimal(n).times('125000').plus('3600.5').toFixed(2),
    remark: null,
    members:
      n % 2 === 1
        ? [
            { id: `MB${n}1`, name: manager, role: 'PM', phone: '021-60000001', remark: null },
            { id: `MB${n}2`, name: '赵敏', role: 'TECH', phone: null, remark: null },
          ]
        : [],
    version: 1,
    createdBy: '示例管理员',
    createdAt: stamp,
    updatedBy: '示例管理员',
    updatedAt: stamp,
  }
}

// 内存数据，刷新即还原
let archives: ArchiveRecord[] = Array.from({ length: 24 }, (_, i) => sample(i + 1))
/** 幂等：同一个标识只做一次，重发返回上次那个项目 */
const idempotent = new Map<string, string>()
let nextId = 1000
const notFound = () => missing('项目不存在，可能已被删除')
const find = (id: string) => archives.find((a) => a.id === id)
const title = (a: { code: string; name: string }) => `${a.code} ${a.name}`

/* ---------- 动作和返回 ---------- */

const NO_RIGHT = '没有“项目档案-维护”权限'
const canMaintain = (user: MockUser) => user.permissions.includes(PERM.edit)
const undeletable = (a: ArchiveRecord) => `项目${STATUS_TEXT[a.status]}，只有筹备中的项目能删除`

/** 行级动作由“后端”算好：只有筹备中的能删；没有维护权限时照样给，都不能做 */
function actionsOf(a: ArchiveRecord, user: MockUser): AllowedAction[] {
  if (!canMaintain(user)) return (['edit', 'delete'] as const).map((action) => ({ action, allowed: false, reason: NO_RIGHT }))
  return [{ action: 'edit', allowed: true }, a.status === 'prep' ? { action: 'delete', allowed: true } : { action: 'delete', allowed: false, reason: undeletable(a) }]
}

function toRow(a: ArchiveRecord, user: MockUser): ProjectArchiveRow {
  return {
    id: a.id,
    orgName: orgName(a.orgId),
    code: a.code,
    name: a.name,
    type: a.type,
    status: a.status,
    manager: a.manager,
    startDate: a.startDate,
    endDate: a.endDate,
    budget: a.budget,
    version: a.version,
    updatedBy: a.updatedBy,
    updatedAt: a.updatedAt,
    allowedActions: actionsOf(a, user),
  }
}
function toDto(a: ArchiveRecord, user: MockUser): ProjectArchive {
  return { ...structuredClone(a), orgName: orgName(a.orgId), allowedActions: actionsOf(a, user) }
}

/* ---------- 保存的校验 ---------- */

const AMOUNT = /^-?\d+(\.\d+)?$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const decimals = (v: string) => v.split('.')[1]?.length ?? 0
const tooLong = (v: string | null | undefined, max: number) => (v ?? '').length > max

/** current：修改时现在的那个；项目组织、项目编码保存后不能改，按现在的校验 */
function check(body: ProjectArchiveValues, current?: ArchiveRecord): FieldError[] {
  const errors: FieldError[] = []
  const err = (field: string, message: string, rowId?: string) => errors.push({ ...(rowId ? { rowId } : {}), field, message })
  const orgId = current ? current.orgId : body.orgId
  const org = findOrg(orgId)
  if (!org) err('orgId', '请选择项目组织')
  else if (!current && !org.enabled) err('orgId', `项目组织“${org.name}”已停用，不能选`)
  const code = current ? current.code : body.code.trim()
  if (code === '') err('code', '项目编码不能为空')
  else if (code.length > 20) err('code', '项目编码最长 20 个字')
  else {
    const same = archives.find((a) => a.orgId === orgId && a.code === code && a.id !== current?.id)
    if (same) err('code', `项目编码已被“${same.name}”使用`)
  }
  if (body.name.trim() === '') err('name', '项目名称不能为空')
  else if (body.name.trim().length > 60) err('name', '项目名称最长 60 个字')
  if (!TYPES.includes(body.type)) err('type', '请选择项目类型')
  if (!(STATUSES as readonly string[]).includes(body.status)) err('status', '请选择项目状态')
  if (tooLong(body.manager, 20)) err('manager', '项目经理最长 20 个字')
  if (!DATE.test(body.startDate)) err('startDate', '请选择计划开始日期')
  if (body.endDate && DATE.test(body.startDate) && body.endDate < body.startDate) err('endDate', '计划完成日期不能早于开始日期')
  if (body.budget) {
    if (!AMOUNT.test(body.budget) || decimals(body.budget) > 2) err('budget', '预算金额最多两位小数')
    else if (new Decimal(body.budget).isNegative()) err('budget', '预算金额不能是负数')
  }
  if (tooLong(body.remark, 200)) err('remark', '备注最多 200 字')

  const pms = body.members.filter((m) => m.role === 'PM')
  for (const m of body.members) {
    if ((m.name ?? '').trim() === '') err('name', '姓名不能为空', m.id)
    else if (m.name.trim().length > 20) err('name', '姓名最长 20 个字', m.id)
    if (!MEMBER_ROLES.includes(m.role)) err('role', '请选择项目角色', m.id)
    else if (m.role === 'PM' && pms.length > 1 && m !== pms[0]) err('role', '项目经理只能有一个', m.id)
    if (m.phone && !/^[\d-]{5,20}$/.test(m.phone.trim())) err('phone', '联系电话只能是数字和短横线', m.id)
    if (tooLong(m.remark, 50)) err('remark', '备注最长 50 个字', m.id)
  }
  return errors
}

/** 现有的行留着行 id，新增的行（临时号）换成正式的 */
const lineId = (id: string, old: { id: string }[]) => (old.some((x) => x.id === id) ? id : `MB${nextId++}`)

function values(body: ProjectArchiveValues, current?: ArchiveRecord) {
  return {
    name: body.name.trim(),
    type: body.type,
    status: body.status,
    manager: body.manager?.trim() || null,
    startDate: body.startDate,
    endDate: body.endDate || null,
    budget: body.budget ? new Decimal(body.budget).toFixed(2) : null,
    remark: body.remark?.trim() || null,
    members: body.members.map((m) => ({ id: lineId(m.id, current?.members ?? []), name: m.name.trim(), role: m.role, phone: m.phone?.trim() || null, remark: m.remark?.trim() || null })),
  }
}

const invalid = (fieldErrors: FieldError[]) => fail(422, { code: 'INVALID', message: '填写内容有误', fieldErrors })

export const handlers: RequestHandler[] = [
  http.get('/api/project-archives', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.view)) return forbidden(PERM.view)
    if (takeListFailure()) return serverError()
    const q = new URL(request.url).searchParams
    const has = (value: string, key: string) => value.includes((q.get(key) ?? '').trim())
    const page = Number.parseInt(q.get('page') ?? '1', 10)
    const size = Number.parseInt(q.get('size') ?? '100', 10)
    const matched = archives
      .filter((a) => a.orgId === q.get('orgId') && has(a.code, 'code') && has(a.name, 'name') && (!q.get('type') || a.type === q.get('type')))
      .sort((a, b) => a.code.localeCompare(b.code))
    const count = (s: string) => matched.filter((a) => a.status === s).length
    const shown = q.get('status') ? matched.filter((a) => a.status === q.get('status')) : matched
    return HttpResponse.json({
      list: shown.slice((page - 1) * size, page * size).map((a) => toRow(a, user)),
      total: shown.length,
      counts: { prep: count('prep'), doing: count('doing'), done: count('done') },
    })
  }),

  http.get('/api/project-archives/:id', async ({ request, params }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.view)) return forbidden(PERM.view)
    const a = find(String(params.id))
    return a ? HttpResponse.json(toDto(a, user)) : notFound()
  }),

  http.post('/api/project-archives', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!canMaintain(user)) return forbidden(PERM.edit)
    if (takeSaveFailure()) return serverError()
    const key = request.headers.get('Idempotency-Key') ?? ''
    const done = key ? find(idempotent.get(key) ?? '') : undefined
    if (done) return HttpResponse.json(toDto(done, user))
    const body = (await request.json()) as ProjectArchiveValues
    const errors = check(body)
    if (errors.length > 0) return invalid(errors)
    const stamp = now()
    const a: ArchiveRecord = {
      id: `P${nextId++}`,
      orgId: body.orgId,
      code: body.code.trim(),
      ...values(body),
      version: 1,
      createdBy: user.name,
      createdAt: stamp,
      updatedBy: user.name,
      updatedAt: stamp,
    }
    archives.push(a)
    if (key) idempotent.set(key, a.id)
    return HttpResponse.json(toDto(a, user))
  }),

  http.put('/api/project-archives/:id', async ({ request, params }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!canMaintain(user)) return forbidden(PERM.edit)
    if (takeSaveFailure()) return serverError()
    const a = find(String(params.id))
    if (!a) return notFound()
    const key = request.headers.get('Idempotency-Key') ?? ''
    if (key && idempotent.get(key) === a.id) return HttpResponse.json(toDto(a, user))
    const body = (await request.json()) as ProjectArchiveUpdate
    if (body.version !== a.version) {
      return fail(409, { code: 'VERSION_CONFLICT', message: `${a.updatedBy} 在 ${a.updatedAt} 修改过这个项目`, latest: { ...toDto(a, user) } })
    }
    const errors = check(body, a)
    if (errors.length > 0) return invalid(errors)
    // 项目组织、项目编码保存后不能改：传了也不改
    Object.assign(a, values(body, a), { version: a.version + 1, updatedBy: user.name, updatedAt: now() })
    if (key) idempotent.set(key, a.id)
    return HttpResponse.json(toDto(a, user))
  }),

  http.post('/api/project-archives/batch-delete', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!canMaintain(user)) return forbidden(PERM.edit)
    const { items } = (await request.json()) as ProjectArchiveDelete
    const results: RowResult[] = items.map(({ id, version }) => {
      const a = find(id)
      if (!a) return { id, title: id, ok: false, message: '已被别人删除' }
      if (a.status !== 'prep') return { id, title: title(a), ok: false, message: undeletable(a) }
      if (a.version !== version) return { id, title: title(a), ok: false, message: `${a.updatedBy} 刚修改过，请刷新后再删` }
      archives = archives.filter((x) => x.id !== id)
      return { id, title: title(a), ok: true }
    })
    return HttpResponse.json(results)
  }),

  // ---------- 仅供测试：模拟“别人”的动作 ----------
  http.post('/api/__mock/project-archives/:id/touch', ({ params }) => {
    const a = find(String(params.id))
    if (!a) return notFound()
    Object.assign(a, { name: `${a.name}（他人改）`, version: a.version + 1, updatedAt: now(), updatedBy: '示例同事' })
    return HttpResponse.json({ version: a.version })
  }),
]
