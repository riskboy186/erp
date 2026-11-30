// 条件写进地址：不打断没完成的跳转，不写到别的页面上，切回页签时条件还在。
// 先后全部由用例控制：目标页的代码块、接口都扣住，到点才放，不靠等时间碰运气。
import { expect, test, type Page } from '@playwright/test'
import { login, overlayGone, pagerTotal, rowOf, seen, watchConsole } from './helpers'

watchConsole()

/** 扣住某个页面的代码块。requested：跳转已经在等它了 */
async function holdChunk(page: Page, name: string) {
  let release!: () => void
  let onRequest!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  const requested = new Promise<void>((resolve) => (onRequest = resolve))
  // 请求由模拟接口的 Service Worker 转发，page.route 拦不到，要用 context.route
  await page.context().route(new RegExp(`/assets/${name}-[^/]+\\.js$`), async (route) => {
    onRequest()
    await gate
    await route.continue()
  })
  return { requested, release }
}

/** 扣住一个接口，返回放行的函数 */
async function holdApi(page: Page, part: string) {
  await page.addInitScript((p) => {
    const send = window.fetch
    const gate = new Promise<void>((resolve) => Object.assign(window, { releaseApi: resolve }))
    window.fetch = async (input, init) => {
      if ((input instanceof Request ? input.url : String(input)).includes(p)) await gate
      return send(input, init)
    }
  }, part)
  return () => page.evaluate(() => (window as unknown as { releaseApi(): void }).releaseApi())
}

const jump = async (page: Page, app: string) => {
  await page.getByPlaceholder('请输入应用').fill(app)
  await page.getByPlaceholder('请输入应用').press('Enter')
}
const tabOf = (page: Page, path: string) => page.locator(`[data-tab="${path}"]`)
/** 岗位列表开始查：组织和分类都选好了，两次补地址都已经发生 */
const listAsked = (page: Page) => page.waitForRequest((r) => r.url().includes('/api/project-roles?'))

test('刚打开就跳走：页面自动补的地址不打断跳转', async ({ page }) => {
  const chunk = await holdChunk(page, 'ListSample')
  const releaseOrgs = await holdApi(page, '/api/orgs/tree')
  await login(page, 'admin', '/project/roles')
  await expect(tabOf(page, '/project/roles')).toBeVisible()
  await jump(page, '列表样例')
  await chunk.requested

  const asked = listAsked(page)
  await releaseOrgs()
  await asked
  chunk.release()
  await expect(page).toHaveURL(/\/samples\/list$/)
  await expect(seen(page, '暂无数据')).toHaveCount(1)

  await tabOf(page, '/project/roles').click()
  await expect(page).toHaveURL(/\/project\/roles\?org=G&category=ROOT$/)
})

test('跳转没完成时改条件：照样跳过去，切回来条件还在', async ({ page }) => {
  const chunk = await holdChunk(page, 'ListSample')
  await login(page, 'admin', '/project/roles?org=G&category=GC')
  await expect(rowOf(page, 'GC01')).toBeVisible()
  await overlayGone(page)
  await jump(page, '列表样例')
  await chunk.requested

  const asked = listAsked(page)
  await page.getByText('显示停用岗位').click()
  await asked
  chunk.release()
  await expect(page).toHaveURL(/\/samples\/list$/)

  await tabOf(page, '/project/roles').click()
  await expect(page).toHaveURL(/\/project\/roles\?org=G&category=GC&disabled=true$/)
  await expect(page.locator('.el-checkbox', { hasText: '显示停用岗位' })).toHaveClass(/is-checked/)
  // 地址里的条件是真的：刷新后还是它
  await page.reload()
  await expect(page.locator('.el-checkbox', { hasText: '显示停用岗位' })).toHaveClass(/is-checked/)
})

test('跳转没完成时点查询：照样跳过去，切回来条件还在', async ({ page }) => {
  const chunk = await holdChunk(page, 'ProjectRolePage')
  const total = pagerTotal(page)
  // 列表样例停在“待提交”、默认勾着“需要我处理的单据”
  await login(page, 'admin', '/samples/list?org=C1')
  await expect(total).toHaveText('共 5 条')
  await overlayGone(page)
  await jump(page, '项目岗位')
  await chunk.requested

  await page.locator('.app-query-check').click()
  await page.getByRole('button', { name: '查询', exact: true }).filter({ visible: true }).click()
  await expect(total).toHaveText('共 35 条')
  chunk.release()
  await expect(page).toHaveURL(/\/project\/roles\?org=G&category=ROOT$/)

  await tabOf(page, '/samples/list').click()
  await expect(page).toHaveURL(/\/samples\/list\?org=C1&mine=0$/)
  await expect(total).toHaveText('共 35 条')
})

test('页签在后台：条件不写到别的页面的地址上，切回来才写', async ({ page }) => {
  const releaseOrgs = await holdApi(page, '/api/orgs/tree')
  await login(page, 'admin', '/project/roles')
  await expect(tabOf(page, '/project/roles')).toBeVisible()
  await tabOf(page, '/home').click()
  await expect(page.getByText('你好')).toBeVisible()

  const asked = listAsked(page)
  await releaseOrgs()
  await asked
  // 写地址是异步的，多等一会儿才能说明没写
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/home$/)

  await tabOf(page, '/project/roles').click()
  await expect(page).toHaveURL(/\/project\/roles\?org=G&category=ROOT$/)
})

test('应用搜索进已经开着的页签：地址留着原来的条件，刷新也在', async ({ page }) => {
  await login(page, 'admin', '/samples/list?org=C2&mine=0')
  await expect(page.getByRole('textbox', { name: '采购组织' })).toHaveValue('华东采购部')
  await jump(page, '项目岗位')
  await expect(page).toHaveURL(/\/project\//)
  // 搜索给的是不带条件的地址，回到页签记着的那个
  await jump(page, '列表样例')
  await expect(page).toHaveURL(/\/samples\/list\?/)
  await expect(page).toHaveURL(/org=C2/)
  await expect(page).toHaveURL(/mine=0/)
  await page.reload()
  await expect(page.getByRole('textbox', { name: '采购组织' })).toHaveValue('华东采购部')
  await expect(page.locator('.app-query-check')).not.toHaveClass(/is-checked/)
})
