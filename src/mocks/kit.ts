// 模拟接口的公共部分：当前用户、出错的返回、延迟、测试开关、认人查权限、分页、谁引用了我。各业务目录的 mock.ts 从这里取。
import { delay, HttpResponse } from 'msw'
import type { ApiErrorBody } from '@/api/generated/model'
import { users, type MockUser } from './seed'

export { delay, http, HttpResponse } from 'msw'
/** 公共的部门、员工：业务的 mock.ts 按 id 取名称、负责人 */
export { deptOf, employeeOf } from './people'
export type { MockUser }

/** 每个请求都等这么久，看得到加载中 */
export const LATENCY = 120

export function fail(status: number, body: ApiErrorBody) {
  return HttpResponse.json({ traceId: `mock-${Date.now().toString(36)}`, ...body }, { status })
}
export const unauthorized = () => fail(401, { code: 'UNAUTHORIZED', message: '登录已失效，请重新登录' })
export const forbidden = (permission: string) => fail(403, { code: 'FORBIDDEN', message: '没有权限', permission })
export const notFound = (message = '数据不存在，可能已被删除') => fail(404, { code: 'NOT_FOUND', message })
export const serverError = () => fail(500, { code: 'SERVER_ERROR', message: '服务器出错，请稍后重试' })

/* ---------- 测试开关：端到端用 /api/__mock/* 打开 ---------- */

export const switches = {
  /** 会话失效：之后的请求都当没登录 */
  expired: false,
  /** 下一次列表查询失败 */
  failNextList: false,
  /** 接下来几次保存失败 */
  failNextSave: 0,
}
/** 这次查询要不要失败；失败一次就复位 */
export function takeListFailure() {
  const hit = switches.failNextList
  switches.failNextList = false
  return hit
}
/** 这次保存要不要失败 */
export function takeSaveFailure() {
  if (switches.failNextSave <= 0) return false
  switches.failNextSave--
  return true
}

/** 请求头里的令牌对应哪个示例账号；会话失效或没带令牌就是 undefined */
export function userOf(request: Request): MockUser | undefined {
  if (switches.expired) return undefined
  const token = request.headers.get('Authorization')?.replace('Bearer ', '')
  return users.find((u) => `mock-token-${u.id}` === token)
}

/* ---------- 每个接口开头的几步 ---------- */

/**
 * 等一会、认人、查权限，再交给 run：没登录 401，没权限 403。
 * permission 给数组时有一个就行；只要登录、不看权限的（例如候选树）给 null。
 */
export async function withUser(
  request: Request,
  permission: string | string[] | null,
  run: (user: MockUser) => Response | Promise<Response>,
): Promise<Response> {
  await delay(LATENCY)
  const user = userOf(request)
  if (!user) return unauthorized()
  const need = permission === null ? [] : [permission].flat()
  if (need.length > 0 && !need.some((p) => user.permissions.includes(p))) return forbidden(need[0]!)
  return run(user)
}

/** 分页：查询参数 page 从 1 开始，size 默认 100（列表模式的默认）；返回这一页和总数 */
export function pageOf<T>(list: T[], query: URLSearchParams): { list: T[]; total: number } {
  const page = Math.max(1, Number.parseInt(query.get('page') ?? '1', 10) || 1)
  const size = Math.max(1, Number.parseInt(query.get('size') ?? '100', 10) || 100)
  return { list: list.slice((page - 1) * size, page * size), total: list.length }
}

/* ---------- 谁引用了我：删除、停用前查 ---------- */

export interface References {
  /** 引用方登记：from 是引用方叫什么（如“物料”），find 返回引用了这个 id 的有哪些（如“WL0001 示例物料01”） */
  add(from: string, find: (id: string) => string[]): void
  /** 被引用方删除前查：各引用方的合在一起，没有就是空数组 */
  of(id: string): string[]
}

/**
 * 被引用的档案在自己的 mock.ts 里建一个并导出，例如 `export const warehouseRefs = references()`；
 * 引用它的 mock.ts 本来就引它（引用方向跟着档案引用走），顺手 `warehouseRefs.add(...)` 登记。
 * 这样被引用方不用反过来引引用方，不会成环。同一个 from 再登记一次是覆盖（热更新时不重复）。
 */
export function references(): References {
  const finders = new Map<string, (id: string) => string[]>()
  return {
    add: (from, find) => void finders.set(from, find),
    of: (id) => [...finders.values()].flatMap((find) => find(id)),
  }
}

/** 现在的时间，格式和接口一样：YYYY-MM-DD HH:mm:ss */
export function now(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}
