// 项目岗位的模拟接口和数据，全部虚构。只在模拟模式加载（src/mocks/handlers.ts 自动收集），页面不引用。
import type {
  AllowedAction,
  FieldError,
  ProjectCategory,
  ProjectRole,
  ProjectRoleDelete,
  ProjectRoleList,
  ProjectRoleSave,
  ProjectRoleValues,
  RowResult,
} from '@/api/generated/model'
import { fail, http, HttpResponse, notFound as missing, now, serverError, takeListFailure, takeSaveFailure, withUser, type MockUser } from '@/mocks/kit'
import type { RequestHandler } from 'msw'
import { PERM } from './route'

/* ---------- 项目基本分类 ---------- */

interface CategoryRecord {
  id: string
  code: string
  name: string
  /** 不能维护岗位的原因；没有就能维护 */
  locked?: string
  children: CategoryRecord[]
}
const category = (id: string, code: string, name: string, children: CategoryRecord[] = []): CategoryRecord => ({ id, code, name, children })

const categories: CategoryRecord[] = [
  {
    ...category('ROOT', '', '项目基本分类', [
      category('TZ', 'TZ', '投资类', [
        category('TZ1', 'TZ-001', '固定资产投资类'),
        category('TZ2', 'TZ-002', '股权投资类'),
        category('TZ3', 'TZ-003', '其他投资类'),
      ]),
      category('GC', 'GC', '工程类', [category('GC1', 'GC-001', '房建工程'), category('GC2', 'GC-002', '市政工程')]),
      category('XX', 'XX', '信息化类'),
    ]),
    locked: '这一层不能维护岗位，请选下面的分类',
  },
]

/* ---------- 岗位 ---------- */

interface RoleRecord {
  id: string
  orgId: string
  categoryId: string
  code: string
  name: string
  isManager: boolean
  enabled: boolean
  remark: string | null
  references: string[]
  version: number
  updatedAt: string
  updatedBy: string
}

function role(id: number, categoryId: string, code: string, name: string, extra: Partial<RoleRecord> = {}): RoleRecord {
  return {
    id: `R${id}`,
    orgId: 'G',
    categoryId,
    code,
    name,
    isManager: false,
    enabled: true,
    remark: null,
    references: [],
    version: 1,
    updatedAt: '2026-11-20 09:30:00',
    updatedBy: '示例管理员',
    ...extra,
  }
}

function seedRoles(): RoleRecord[] {
  const list: RoleRecord[] = [
    role(1, 'TZ', 'TZ01', '投资负责人', { isManager: true, references: ['XM2026001 示例项目一'] }),
    role(2, 'TZ', 'TZ02', '投资专员'),
    role(3, 'GC', 'GC01', '项目经理', {
      isManager: true,
      references: ['XM2026001 示例项目一', 'XM2026002 示例项目二', 'XM2026007 示例项目七'],
      remark: '立项时必须指定',
    }),
    role(4, 'GC', 'GC02', '项目副经理', { references: ['XM2026002 示例项目二'] }),
    role(5, 'GC', 'GC03', '造价工程师'),
    role(6, 'GC', 'GC04', '安全员'),
    role(7, 'GC', 'GC05', '施工员'),
    role(8, 'GC', 'GC06', '资料员'),
    role(9, 'GC', 'GC07', '见习工程师', { enabled: false, remark: '2026 年起停用，历史项目仍显示' }),
    role(10, 'GC1', 'FJ01', '项目经理', { isManager: true }),
    role(11, 'GC1', 'FJ02', '栋号长'),
  ]
  // 一张长表，看滚动
  const names = ['测量员', '材料员', '质量员', '预算员', '劳务员', '机械员']
  for (let i = 0; i < 60; i++) list.push(role(100 + i, 'XX', `XX${String(i + 1).padStart(3, '0')}`, `${names[i % names.length]!} ${Math.floor(i / names.length) + 1}`))
  return list
}

// 内存数据，刷新即还原
let roles = seedRoles()
/** 幂等：同一个标识只做一次，重发直接返回上次的范围 */
const idempotent = new Set<string>()
let nextId = 1000
const notFound = () => missing('岗位不存在，可能已被删除')

/* ---------- 分类 ---------- */

/** 从根到这个分类的路径，找不到返回空 */
function pathTo(id: string, nodes = categories): CategoryRecord[] {
  for (const n of nodes) {
    if (n.id === id) return [n]
    const rest = pathTo(id, n.children)
    if (rest.length > 0) return [n, ...rest]
  }
  return []
}
const NO_RIGHT = '没有“项目岗位-维护”权限'
const canMaintain = (user: MockUser) => user.permissions.includes(PERM.edit)
function toCategory(n: CategoryRecord, user: MockUser): ProjectCategory {
  const reason = n.locked ?? (canMaintain(user) ? undefined : NO_RIGHT)
  return {
    id: n.id,
    code: n.code,
    name: n.name,
    canMaintain: reason === undefined,
    ...(reason === undefined ? {} : { reason }),
    children: n.children.map((c) => toCategory(c, user)),
  }
}

/* ---------- 岗位 ---------- */

const title = (r: { code: string; name: string }) => `${r.code} ${r.name}`
const referenced = (r: RoleRecord) => `已被 ${r.references.length} 个项目引用，不能删除，可以停用`

/**
 * 行级动作由“后端”算好，前端不按状态推断。没有维护权限的一个都不返回，操作列是空的（list.md“操作列”）。
 * 被引用的照样能点删除：查列表时不逐行算引用，删的时候由删除接口返回引用方（table-edit 的 spec.ts remove）。
 */
function actionsOf(role: RoleRecord, user: MockUser): AllowedAction[] {
  if (!canMaintain(user)) return []
  return [
    { action: 'edit', allowed: true },
    { action: role.enabled ? 'disable' : 'enable', allowed: true },
    { action: 'delete', allowed: true },
  ]
}

function toDto(role: RoleRecord, user: MockUser): ProjectRole {
  const { references, ...rest } = role
  return { ...rest, refCount: references.length, allowedActions: actionsOf(role, user) }
}

const inScope = (orgId: string, categoryId: string) => roles.filter((r) => r.orgId === orgId && r.categoryId === categoryId)

function listOf(orgId: string, categoryId: string, includeDisabled: boolean, user: MockUser): ProjectRoleList {
  const own = inScope(orgId, categoryId)
  const list = own.filter((r) => includeDisabled || r.enabled).map((r) => toDto(r, user))
  const maintain = canMaintain(user) ? { canMaintain: true } : { canMaintain: false, reason: NO_RIGHT }
  if (own.length > 0) return { list, ...maintain }
  // 没定义岗位时向上找最近的父分类
  for (const parent of pathTo(categoryId).slice(0, -1).reverse()) {
    const count = inScope(orgId, parent.id).filter((r) => r.enabled).length
    if (count > 0) return { list, ...maintain, inheritedFrom: { categoryId: parent.id, categoryName: `${parent.code} ${parent.name}`.trim(), count } }
  }
  return { list, ...maintain }
}

function checkRows(body: ProjectRoleSave): FieldError[] {
  const gone = new Set(body.removed.map((r) => r.id))
  const touched = new Set(body.updated.map((r) => r.id))
  const rows: (ProjectRoleValues & { rowId: string })[] = [
    ...inScope(body.orgId, body.categoryId)
      .filter((r) => !gone.has(r.id) && !touched.has(r.id))
      .map((r) => ({ ...r, rowId: '' })),
    ...body.updated.map((r) => ({ ...r, rowId: r.id })),
    ...body.created.map((r) => ({ ...r, rowId: r.tempId })),
  ]
  const errors: FieldError[] = []
  for (const r of rows) {
    if (r.rowId === '') continue
    if (r.code.trim() === '') errors.push({ rowId: r.rowId, field: 'code', message: '岗位编码不能为空' })
    if (r.name.trim() === '') errors.push({ rowId: r.rowId, field: 'name', message: '岗位名称不能为空' })
    const same = rows.find((o) => o !== r && o.code === r.code)
    if (same) errors.push({ rowId: r.rowId, field: 'code', message: `岗位编码已被“${same.name}”使用` })
    // 【待定】经理唯一的范围业务没答复。这里只为演示服务端报错，按同组织同分类模拟；前端不写这条规则
    const manager = rows.find((o) => o !== r && o.isManager && o.enabled)
    if (r.isManager && r.enabled && manager) errors.push({ rowId: r.rowId, field: 'isManager', message: `已有启用的项目经理岗位“${title(manager)}”` })
  }
  return errors
}

export const handlers: RequestHandler[] = [
  http.get('/api/project-categories/tree', ({ request }) => withUser(request, null, (user) => {
    return HttpResponse.json(categories.map((n) => toCategory(n, user)))
  })),

  http.get('/api/project-roles', ({ request }) => withUser(request, PERM.view, (user) => {
    if (takeListFailure()) return serverError()
    const q = new URL(request.url).searchParams
    return HttpResponse.json(listOf(q.get('orgId') ?? '', q.get('categoryId') ?? '', q.get('includeDisabled') === 'true', user))
  })),

  http.post('/api/project-roles/batch-save', ({ request }) => withUser(request, PERM.edit, async (user) => {
    if (takeSaveFailure()) return serverError()
    const body = (await request.json()) as ProjectRoleSave
    const key = request.headers.get('Idempotency-Key') ?? ''
    if (key && idempotent.has(key)) return HttpResponse.json(listOf(body.orgId, body.categoryId, true, user))

    const stale: ProjectRole[] = []
    const removed: string[] = []
    for (const r of [...body.updated, ...body.removed]) {
      const current = roles.find((x) => x.id === r.id)
      if (!current) removed.push(r.id)
      else if (current.version !== r.version) stale.push(toDto(current, user))
    }
    if (stale.length > 0 || removed.length > 0) {
      const who = stale[0] ? `${stale[0].updatedBy} 在 ${stale[0].updatedAt} 修改过` : '别人刚删除过'
      return fail(409, { code: 'VERSION_CONFLICT', message: `${who}这张表里的数据`, latest: { rows: stale, removed } })
    }
    const locked = roles.filter((r) => body.removed.some((x) => x.id === r.id) && r.references.length > 0)
    if (locked.length > 0) {
      return fail(409, { code: 'REFERENCED', message: `${locked.map(title).join('、')}${referenced(locked[0]!)}`, references: locked.flatMap((r) => r.references) })
    }
    const fieldErrors = checkRows(body)
    if (fieldErrors.length > 0) return fail(422, { code: 'INVALID', message: '填写内容有误', fieldErrors })

    const stamp = { updatedAt: now(), updatedBy: user.name }
    const values = (v: ProjectRoleValues) => ({ code: v.code.trim(), name: v.name.trim(), isManager: v.isManager, enabled: v.enabled, remark: v.remark ?? null })
    roles = roles.filter((r) => !body.removed.some((x) => x.id === r.id))
    for (const r of body.updated) {
      const current = roles.find((x) => x.id === r.id)
      if (current) Object.assign(current, values(r), stamp, { version: current.version + 1 })
    }
    for (const r of body.created) {
      roles.push({ id: `R${nextId++}`, orgId: body.orgId, categoryId: body.categoryId, ...values(r), references: [], version: 1, ...stamp })
    }
    if (key) idempotent.add(key)
    return HttpResponse.json(listOf(body.orgId, body.categoryId, true, user))
  })),

  http.post('/api/project-roles/batch-delete', ({ request }) => withUser(request, PERM.edit, async () => {
    const { items } = (await request.json()) as ProjectRoleDelete
    const results: RowResult[] = items.map(({ id, version }) => {
      const r = roles.find((x) => x.id === id)
      if (!r) return { id, title: id, ok: false, message: '已被别人删除' }
      if (r.references.length > 0) return { id, title: title(r), ok: false, message: referenced(r), references: r.references }
      if (r.version !== version) return { id, title: title(r), ok: false, message: `${r.updatedBy} 刚修改过，请刷新后再删` }
      roles = roles.filter((x) => x.id !== id)
      return { id, title: title(r), ok: true }
    })
    return HttpResponse.json(results)
  })),

  http.put('/api/project-roles/:id/status', ({ request, params }) => withUser(request, PERM.edit, async (user) => {
    const role = roles.find((r) => r.id === params.id)
    if (!role) return notFound()
    const body = (await request.json()) as { enabled: boolean; version: number }
    if (body.version !== role.version) {
      return fail(409, { code: 'VERSION_CONFLICT', message: `${role.updatedBy} 在 ${role.updatedAt} 修改过这条数据，已刷新，请再操作一次` })
    }
    Object.assign(role, { enabled: body.enabled, version: role.version + 1, updatedAt: now(), updatedBy: user.name })
    return HttpResponse.json(toDto(role, user))
  })),

  // ---------- 仅供测试：模拟“别人”的动作 ----------
  http.post('/api/__mock/roles/:id/touch', ({ params }) => {
    const role = roles.find((r) => r.id === params.id)
    if (!role) return notFound()
    Object.assign(role, { name: `${role.name}（他人改）`, version: role.version + 1, updatedAt: now(), updatedBy: '示例同事' })
    return HttpResponse.json({ version: role.version })
  }),
  http.post('/api/__mock/roles/:id/remove', ({ params }) => {
    roles = roles.filter((r) => r.id !== params.id)
    return new HttpResponse(null, { status: 204 })
  }),
  http.post('/api/__mock/roles/:id/reference', ({ params }) => {
    const role = roles.find((r) => r.id === params.id)
    if (!role) return notFound()
    role.references.push('XM2026099 示例项目九十九')
    return HttpResponse.json({ count: role.references.length })
  }),
]
