// 模拟接口：这里放登录、首页、组织、部门、员工和测试开关；各业务的在自己目录的 mock.ts，自动收集，加页面不改本文件。
import type { RequestHandler } from 'msw'
import { delay, fail, http, HttpResponse, LATENCY, pageOf, serverError, switches, takeListFailure, unauthorized, userOf, withUser } from './kit'
import { deptTree, findEmployees } from './people'
import { homeSummary, projectOrgs, users } from './seed'

/** 各业务目录 mock.ts 导出的 handlers */
const featureHandlers = Object.values(import.meta.glob<RequestHandler[]>('/src/features/**/mock.ts', { eager: true, import: 'handlers' })).flat()

export const handlers: RequestHandler[] = [
  http.post('/api/auth/login', async ({ request }) => {
    await delay(LATENCY)
    const body = (await request.json()) as { username: string; password: string }
    const user = users.find((u) => u.username === body.username && u.password === body.password)
    switches.expired = false
    if (!user) return fail(401, { code: 'BAD_CREDENTIALS', message: '账号或密码错误' })
    return HttpResponse.json({
      token: `mock-token-${user.id}`,
      me: { id: user.id, name: user.name, permissions: user.permissions },
    })
  }),

  http.get('/api/auth/me', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    return HttpResponse.json({ id: user.id, name: user.name, permissions: user.permissions })
  }),

  http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),

  http.get('/api/home/summary', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (takeListFailure()) return serverError()
    return HttpResponse.json(homeSummary[user.id])
  }),

  http.get('/api/orgs/tree', async ({ request }) => {
    await delay(LATENCY)
    return userOf(request) ? HttpResponse.json(projectOrgs) : unauthorized()
  }),

  http.get('/api/depts/tree', ({ request }) => withUser(request, null, () => HttpResponse.json(deptTree(new URL(request.url).searchParams.get('orgId'))))),

  http.get('/api/employees', ({ request }) =>
    withUser(request, null, () => {
      const q = new URL(request.url).searchParams
      return HttpResponse.json(pageOf(findEmployees(q), q))
    }),
  ),

  ...featureHandlers,

  // ---------- 仅供测试：会话失效和出错 ----------
  http.post('/api/__mock/expire', () => {
    switches.expired = true
    return new HttpResponse(null, { status: 204 })
  }),
  http.post('/api/__mock/fail-list', () => {
    switches.failNextList = true
    return new HttpResponse(null, { status: 204 })
  }),
  http.post('/api/__mock/fail-save', () => {
    switches.failNextSave = 1
    return new HttpResponse(null, { status: 204 })
  }),
]
