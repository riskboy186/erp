// 项目立项申请：单据，列表加整页卡片（按项目组织查，状态页签，部门带出负责人，预算明细自动汇总表头金额，表头联动，保存与保存提交）。
import { expect, test, type Page, type Request } from '@playwright/test'
import { actionOf, box, call, dialog, login, mainRows, overlayGone, pagerTotal, rowOf, seen, toastText, watchConsole } from './helpers'

watchConsole()

const PATH = '/project/proposals'
const total = (page: Page) => pagerTotal(page)
const header = (page: Page) => page.locator('.app-page-header').filter({ visible: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true })
const tab = (page: Page, name: RegExp) => page.getByRole('tab', { name })
/** 卡片里的字段按标签找 */
const field = (page: Page, label: string) =>
  page.locator('.app-field').filter({ has: page.locator('.el-form-item__label', { hasText: new RegExp(`^${label}$`) }) })
const inputOf = (page: Page, label: string) => field(page, label).locator('input')
const cardTitle = (page: Page, text: string) => page.locator('.app-page-header h1', { hasText: text }).filter({ visible: true })
const cellInput = (page: Page) => page.locator('.app-edit-cell input').filter({ visible: true })

/** 列表的表头和各行文字，按表头名取 */
const listTable = (page: Page) =>
  page.evaluate(() => {
    const main = [...document.querySelectorAll<HTMLElement>('.vxe-table--main-wrapper')].find((el) => el.offsetParent)!
    const heads = [...main.querySelectorAll('.vxe-header--column')].map((c) => ({ id: c.getAttribute('colid'), label: (c.textContent ?? '').trim() }))
    const rows = [...main.querySelectorAll('.vxe-body--row')].map((tr) =>
      Object.fromEntries(heads.map((h) => [h.label, (tr.querySelector(`td[colid="${h.id}"]`)?.textContent ?? '').trim()])),
    )
    return { heads: heads.map((h) => h.label).filter((l) => l && l !== '序号' && l !== '操作'), rows }
  })

/** 从地址带上华东项目部打开：12 张立项申请单 */
const open = async (page: Page, user = 'admin') => {
  await login(page, user, `${PATH}?org=O1`)
  await expect(total(page)).toHaveText('共 12 条')
  await overlayGone(page)
}

async function pickRef(page: Page, title: string, text: string) {
  await overlayGone(page)
  await button(page, `选择${title}`).click()
  const d = page.locator('.el-dialog').filter({ visible: true, has: page.locator('.el-dialog__title', { hasText: new RegExp(`^${title}$`) }) })
  await expect(d.locator('.el-loading-mask').filter({ visible: true })).toHaveCount(0)
  await d.locator('.app-tree-node', { hasText: text }).click()
  await d.getByRole('button', { name: '确定' }).click()
  await overlayGone(page)
}

async function choose(page: Page, label: string, option: string) {
  await field(page, label).locator('.el-select').click()
  await page.locator('.el-select-dropdown__item').filter({ hasText: new RegExp(`^${option}$`), visible: true }).click()
}

const writes = (page: Page) => {
  const list: Request[] = []
  page.on('request', (r) => /\/api\/project-proposals(\/LP\d+)?$/.test(new URL(r.url()).pathname) && ['POST', 'PUT'].includes(r.method()) && list.push(r))
  return list
}

async function check(page: Page, no: string) {
  const id = await rowOf(page, no).getAttribute('rowid')
  await page.locator(`tr[rowid="${id}"] .vxe-cell--checkbox`).filter({ visible: true }).first().click()
}

test('列表：打开默认带出示例集团与全部单据；切换项目组织进地址；状态页签计数、合计行、筛选与空态', async ({ page }) => {
  await login(page, 'admin', PATH)
  await expect(total(page)).toHaveText('共 18 条')
  await expect(tab(page, /^待提交/)).toHaveText('待提交 (6)')
  await expect(tab(page, /^审批中/)).toHaveText('审批中 (6)')
  await expect(tab(page, /^已通过/)).toHaveText('已通过 (6)')

  await pickRef(page, '项目组织', '华南项目部')
  await page.getByRole('button', { name: '查询', exact: true }).filter({ visible: true }).click()
  await expect(total(page)).toHaveText('共 6 条')
  await expect(page).toHaveURL(/org=O2/)

  await pickRef(page, '项目组织', '华东项目部')
  await page.getByRole('button', { name: '查询', exact: true }).filter({ visible: true }).click()
  await expect(total(page)).toHaveText('共 12 条')
  await expect(tab(page, /^待提交/)).toHaveText('待提交 (4)')
  await expect(tab(page, /^审批中/)).toHaveText('审批中 (4)')
  await expect(tab(page, /^已通过/)).toHaveText('已通过 (4)')

  const { heads, rows } = await listTable(page)
  expect(heads).toEqual([
    '项目组织', '申请单号', '申请日期', '拟建项目名称', '项目类型', '申请部门', '部门负责人', '申请人', '申请总金额（CNY）', '单据状态', '制单人',
  ])
  expect(rows[0]).toMatchObject({
    项目组织: '华东项目部',
    申请单号: 'LXSQ2026110012',
    拟建项目名称: '园区分布式光伏',
    项目类型: '投资类',
    申请部门: '投资发展部',
    部门负责人: '周建国',
    申请人: '孙丽',
    '申请总金额（CNY）': '150,500.50',
    单据状态: '自由',
  })
  await expect(page.locator('.vxe-footer--row').filter({ visible: true }).first()).toContainText('981,006.00')

  await tab(page, /^待提交/).click()
  await expect(total(page)).toHaveText('共 4 条')
  await expect(mainRows(page).first()).toContainText('LXSQ2026110012')
  await tab(page, /^全部/).click()

  const nameInput = page.locator('input[name="query-projectName"]')
  await nameInput.fill('光伏')
  await nameInput.press('Enter')
  await expect(total(page)).toHaveText('共 1 条')
  await expect(page).toHaveURL(/name=/)

  await nameInput.fill('不存在的立项单')
  await nameInput.press('Enter')
  await expect(seen(page, '暂无数据')).toHaveCount(1)
})

test('新增与保存提交：主组织置灰、部门带出负责人、表头联动、金额校验、服务端表头与行级错误、保存提交进审批', async ({ page }) => {
  const requests = writes(page)
  await open(page)
  await header(page).getByRole('button', { name: '新增' }).click()
  await expect(cardTitle(page, '项目立项申请（Gemini）')).toBeVisible()
  await expect(page.locator('input[name="projectName"]')).toBeDisabled()
  await expect(button(page, '增行')).toBeDisabled()
  await expect(page.locator('.app-detail-acts').first()).toHaveAttribute(
    'title',
    '先填项目组织、拟建项目名称、项目类型、申请部门、申请人，才能增行',
  )
  await expect(page.locator('.app-field-group-head', { hasText: '操作信息' })).toHaveAttribute('aria-expanded', 'false')

  await pickRef(page, '项目组织', '华东项目部')
  await page.locator('input[name="projectName"]').fill('园区分布式光伏')
  await choose(page, '项目类型', '工程类')
  await pickRef(page, '申请部门', '技术研发部')
  // 选了申请部门，自动带出部门负责人
  await expect(inputOf(page, '部门负责人')).toHaveValue('林晓燕')
  await expect(inputOf(page, '部门负责人')).toBeDisabled()
  await page.locator('input[name="applicant"]').fill('王强')
  await expect(button(page, '增行')).toBeEnabled()

  // 增行并校验金额负数、零
  await button(page, '增行').click()
  await expect(cellInput(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('核心配电柜采购')
  await page.keyboard.press('Enter')
  await page.keyboard.type('-10')
  await page.keyboard.press('Enter')
  await button(page, '保存').click()
  const problems = page.locator('.app-edit-problems').filter({ visible: true })
  await expect(problems).toContainText('第 1 行·预算金额（CNY）：预算金额不能是负数')
  await expect(cellInput(page)).toBeFocused()
  expect(requests).toHaveLength(0)

  // 保存失败后自动聚焦到错误格，改成 0 仍拦下，再改成超限额看服务端行级报错
  await page.keyboard.type('0')
  await page.keyboard.press('Enter')
  await button(page, '保存').click()
  await expect(problems).toContainText('预算金额必须大于 0')
  await expect(cellInput(page)).toBeFocused()
  await page.keyboard.type('60000000')
  await page.keyboard.press('Enter')

  // 表头联动：换项目组织前先列出受影响的明细行，点“不换”保留原样
  await button(page, '选择项目组织').click()
  const orgDialog = page.locator('.el-dialog').filter({ visible: true, has: page.locator('.el-dialog__title', { hasText: /^项目组织$/ }) })
  await orgDialog.locator('.app-tree-node', { hasText: '华南项目部' }).click()
  await orgDialog.getByRole('button', { name: '确定' }).click()
  await expect(box(page)).toContainText('下面 1 行明细会清掉')
  await expect(box(page)).toContainText('第 1 行：核心配电柜采购')
  await box(page).getByRole('button', { name: '不换' }).click()
  await overlayGone(page)
  await expect(inputOf(page, '项目组织')).toHaveValue('华东项目部')
  await expect(mainRows(page)).toHaveCount(1)

  // 提交触发服务端 422：表头项目名称重复 + 明细第 1 行超限额同时落位
  await button(page, '保存').click()
  await expect(field(page, '拟建项目名称')).toContainText('拟建项目名称已被单据“LXSQ2026110012”使用')
  await expect(problems).toContainText('第 1 行·预算金额（CNY）：单项预算超过授权限额 50,000,000.00')
  expect(requests).toHaveLength(1)

  // 修正表头名称，再点错误摘要跳到明细金额格修正，表头申请总金额跟着汇总，点“保存提交”进入审批
  await page.locator('input[name="projectName"]').fill('智能立体库立项')
  await problems.getByText('第 1 行·预算金额（CNY）').click()
  await expect(cellInput(page)).toBeFocused()
  await page.keyboard.type('250000.5')
  await page.keyboard.press('Enter')
  await expect(inputOf(page, '申请总金额（CNY）')).toHaveValue('250,000.50')
  await expect(page.locator('.app-bill-note')).toHaveText('保存提交后进入审批')

  await button(page, '保存提交').click()
  await toastText(page, '已保存并提交')
  await expect(total(page)).toHaveText('共 13 条')
  await expect(rowOf(page, '智能立体库立项')).toContainText('审批中')
  await expect(rowOf(page, '智能立体库立项')).toContainText('250,000.50')
  await expect(rowOf(page, '智能立体库立项')).toContainText('林晓燕')
})

test('只看与修改：点单号只看，返回保留条件；点修改进编辑，项目组织锁住，连点保存只发一次', async ({ page }) => {
  const requests = writes(page)
  await open(page)
  await page.locator('a', { hasText: 'LXSQ2026110011' }).filter({ visible: true }).first().click()
  await expect(cardTitle(page, 'LXSQ2026110011')).toBeVisible()
  await expect(button(page, '保存')).toHaveCount(0)
  await expect(button(page, '增行')).toHaveCount(0)
  await expect(page.locator('input[name="projectName"]')).toBeDisabled()
  await page.locator('.app-field-group-head', { hasText: '操作信息' }).click()
  await expect(inputOf(page, '审批人')).toHaveValue('周建国')
  await button(page, '返回').click()
  await expect(total(page)).toHaveText('共 12 条')

  await (await actionOf(page, 'LXSQ2026110012', 'edit')).click()
  await expect(cardTitle(page, 'LXSQ2026110012')).toBeVisible()
  await expect(field(page, '项目组织').locator('input')).toHaveCount(0)
  await expect(field(page, '项目组织')).toContainText('华东项目部')
  await expect(button(page, '保存新增')).toHaveCount(0)

  await page.locator('input[name="projectName"]').fill('园区分布式光伏二期')
  await button(page, '保存').dblclick()
  await toastText(page, '已保存')
  await expect(rowOf(page, 'LXSQ2026110012')).toContainText('园区分布式光伏二期')
  expect(requests).toHaveLength(1)
  expect(requests[0]!.headers()['idempotency-key']).toBeTruthy()
})

test('版本冲突：表头和明细同时并列两边的值；保留我的值重新保存', async ({ page }) => {
  await open(page)
  await (await actionOf(page, 'LXSQ2026110009', 'edit')).click()
  await expect(cardTitle(page, 'LXSQ2026110009')).toBeVisible()
  await call(page, '/api/__mock/project-proposals/LP9/touch')
  await page.locator('input[name="projectName"]').fill('我改的数字孪生平台')
  await button(page, '保存').click()

  const d = dialog(page, '数据已被他人修改').filter({ visible: true })
  await expect(d).toContainText('你的值：我改的数字孪生平台')
  await expect(d).toContainText('最新值：数字孪生调度平台（他人改）')
  await expect(d).toContainText('预算明细第 1 行')
  await expect(d).toContainText('最新值：同事改的预算内容')

  await d.getByRole('button', { name: '保留我的值，重新保存' }).click()
  await toastText(page, '已保存')
  await expect(rowOf(page, 'LXSQ2026110009')).toContainText('我改的数字孪生平台')
})

test('删除：只有自由态能删；多选部分失败逐张写明原因', async ({ page }) => {
  await open(page)
  await expect(await actionOf(page, 'LXSQ2026110011', 'delete')).toBeDisabled()

  await (await actionOf(page, 'LXSQ2026110012', 'delete')).click()
  await expect(box(page)).toContainText('删除 LXSQ2026110012')
  await box(page).getByRole('button', { name: '删除' }).click()
  await toastText(page, '已删除')
  await expect(total(page)).toHaveText('共 11 条')

  await overlayGone(page)
  await check(page, 'LXSQ2026110009')
  await check(page, 'LXSQ2026110011')
  await expect(page.getByText('已选 2 条')).toBeVisible()
  await header(page).getByRole('button', { name: '删除', exact: true }).click()
  await expect(box(page)).toContainText('删除选中的 2 条立项申请单')
  await box(page).getByRole('button', { name: '删除' }).click()
  await expect(box(page)).toContainText('1 条已删除，1 条没删')
  await expect(box(page)).toContainText('LXSQ2026110011：单据审批通过，只有自由态能删除')
  await box(page).getByRole('button', { name: '知道了' }).click()
  await expect(total(page)).toHaveText('共 10 条')
})

test('查阅员：看得到，没有新增、删除，修改不能点并写明原因', async ({ page }) => {
  await open(page, 'viewer')
  await expect(header(page).getByRole('button', { name: '新增' })).toHaveCount(0)
  await expect(header(page).getByRole('button', { name: '删除', exact: true })).toHaveCount(0)
  await expect(await actionOf(page, 'LXSQ2026110012', 'edit')).toBeDisabled()
  await (await actionOf(page, 'LXSQ2026110012', 'edit')).locator('xpath=..').hover()
  await expect(page.locator('.el-popper', { hasText: '没有“项目立项申请-维护”权限' }).filter({ visible: true }).first()).toBeVisible()
})

test('无权用户：进 403 写明缺什么', async ({ page }) => {
  await login(page, 'nobody', PATH)
  await expect(page.locator('.el-result')).toContainText('没有权限')
  await expect(page.getByText('项目立项申请-查看（project:proposal:view）')).toBeVisible()
})
