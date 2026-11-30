// 项目档案：档案，列表加整页卡片（按项目组织查，状态页签，一张项目成员子表）。
import { expect, test, type Page, type Request } from '@playwright/test'
import { actionOf, box, call, dialog, login, mainRows, overlayGone, pagerTotal, rowOf, seen, toastText, watchConsole } from './helpers'

watchConsole()

const PATH = '/project/archives'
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
/** 从地址带上华东项目部打开：14 个项目 */
const open = async (page: Page, user = 'admin') => {
  await login(page, user, `${PATH}?org=O1`)
  await expect(total(page)).toHaveText('共 14 条')
  await overlayGone(page)
}
async function pickOrg(page: Page, text: string) {
  await overlayGone(page)
  await button(page, '选择项目组织').click()
  const d = page.locator('.el-dialog').filter({ visible: true, has: page.locator('.el-dialog__title', { hasText: /^项目组织$/ }) })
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
  page.on('request', (r) => /\/api\/project-archives(\/P\d+)?$/.test(new URL(r.url()).pathname) && ['POST', 'PUT'].includes(r.method()) && list.push(r))
  return list
}
async function check(page: Page, code: string) {
  const id = await rowOf(page, code).getAttribute('rowid')
  await page.locator(`tr[rowid="${id}"] .vxe-cell--checkbox`).filter({ visible: true }).first().click()
}

test('列表：打开就按默认项目组织查；换组织按它查，进地址；各状态条数；列和合计；编码、名称包含就算；查不到是暂无数据', async ({ page }) => {
  await login(page, 'admin', PATH)
  await expect(page.getByRole('textbox', { name: '项目组织' })).toHaveValue('华东项目部')
  await expect(total(page)).toHaveText('共 14 条')
  await pickOrg(page, '华南项目部')
  await page.getByRole('button', { name: '查询', exact: true }).filter({ visible: true }).click()
  await expect(total(page)).toHaveText('共 10 条')
  await expect(page).toHaveURL(/org=O2/)

  await pickOrg(page, '华东项目部')
  await page.getByRole('button', { name: '查询', exact: true }).filter({ visible: true }).click()
  await expect(total(page)).toHaveText('共 14 条')
  await expect(tab(page, /^筹备中/)).toHaveText('筹备中 (4)')
  await expect(tab(page, /^实施中/)).toHaveText('实施中 (5)')
  await expect(tab(page, /^已完工/)).toHaveText('已完工 (5)')

  const { heads, rows } = await listTable(page)
  // 最后修改人、最后修改时间默认不显示
  expect(heads).toEqual(['项目组织', '项目编码', '项目名称', '项目类型', '项目状态', '项目经理', '计划开始日期', '计划完成日期', '预算金额'])
  expect(rows[0]).toMatchObject({ 项目组织: '华东项目部', 项目编码: 'XM2026001', 项目名称: '城东综合楼', 项目类型: '工程类', 项目状态: '实施中', 项目经理: '李娜', 计划开始日期: '2026-01-01', 计划完成日期: '2027-01-28', 预算金额: '128,600.50' })
  expect(rows[3]).toMatchObject({ 项目编码: 'XM2026004', 计划完成日期: '—' })
  await expect(page.locator('.vxe-footer--row').filter({ visible: true }).first()).toContainText('13,175,407.00')

  await tab(page, /^筹备中/).click()
  await expect(total(page)).toHaveText('共 4 条')
  await expect(mainRows(page).first()).toContainText('XM2026003')
  await tab(page, /^全部/).click()

  const code = page.locator('input[name="query-code"]')
  await code.fill('XM202601')
  await code.press('Enter')
  await expect(total(page)).toHaveText('共 5 条')
  await expect(page).toHaveURL(/code=XM202601/)
  const name = page.locator('input[name="query-name"]')
  await name.fill('物流')
  await name.press('Enter')
  await expect(total(page)).toHaveText('共 1 条')
  await name.fill('没有这个项目')
  await name.press('Enter')
  await expect(seen(page, '暂无数据')).toHaveCount(1)
})

test('新增：项目组织没选其余置灰；必填、日期先后、预算负数在保存前报；编码重复由后端落到字段；成员增行；存好回列表', async ({ page }) => {
  const requests = writes(page)
  await open(page)
  await header(page).getByRole('button', { name: '新增' }).click()
  await expect(cardTitle(page, '项目档案')).toBeVisible()
  await expect(page.locator('input[name="code"]')).toBeDisabled()
  // 审计信息默认收起
  await expect(page.locator('.app-field-group-head', { hasText: '审计信息' })).toHaveAttribute('aria-expanded', 'false')

  await button(page, '保存').click()
  await expect(field(page, '项目组织')).toContainText('请选择项目组织')
  expect(requests).toHaveLength(0)

  await pickOrg(page, '华东项目部')
  await button(page, '保存').click()
  await expect(field(page, '项目编码')).toContainText('请填写项目编码')
  await expect(field(page, '项目名称')).toContainText('请填写项目名称')
  await expect(field(page, '项目类型')).toContainText('请选择项目类型')
  expect(requests).toHaveLength(0)

  // 编码和已有的 XM2026001 重复：前端不知道，由后端落到字段
  await page.locator('input[name="code"]').fill('XM2026001')
  await page.locator('input[name="name"]').fill('演示新建项目')
  await choose(page, '项目类型', '工程类')
  await inputOf(page, '计划完成日期').fill('2020-01-01')
  await inputOf(page, '计划完成日期').press('Enter')
  await inputOf(page, '预算金额').fill('-1')
  await inputOf(page, '预算金额').blur()
  await button(page, '保存').click()
  await expect(field(page, '计划完成日期')).toContainText('计划完成日期不能早于开始日期')
  await expect(field(page, '预算金额')).toContainText('预算金额不能是负数')
  expect(requests).toHaveLength(0)

  await inputOf(page, '计划完成日期').fill('2099-12-31')
  await inputOf(page, '计划完成日期').press('Enter')
  // 金额：零也能存，显示两位小数
  await inputOf(page, '预算金额').fill('0')
  await inputOf(page, '预算金额').blur()
  await expect(inputOf(page, '预算金额')).toHaveValue('0.00')
  await button(page, '增行').click()
  await expect(cellInput(page)).toBeFocused()
  await page.keyboard.type('孙丽')
  await button(page, '保存').click()
  await expect(field(page, '项目编码')).toContainText('项目编码已被“城东综合楼”使用')
  expect(requests).toHaveLength(1)

  await page.locator('input[name="code"]').fill('XM2026900')
  await button(page, '保存').click()
  await toastText(page, '已保存')
  await expect(total(page)).toHaveText('共 15 条')
  expect(requests).toHaveLength(2)
  expect(requests[1]!.postDataJSON()).toMatchObject({
    orgId: 'O1',
    code: 'XM2026900',
    name: '演示新建项目',
    type: 'BUILD',
    status: 'prep',
    endDate: '2099-12-31',
    budget: '0.00',
    members: [{ name: '孙丽', role: 'MEMBER' }],
  })
  await expect(rowOf(page, 'XM2026900')).toContainText('筹备中')
  await expect(rowOf(page, 'XM2026900')).toContainText('0.00')
})

test('修改：点编码直接进修改，组织、编码锁住；连点保存只提交一次；改了回列表跟着变', async ({ page }) => {
  const requests = writes(page)
  await open(page)
  await page.getByText('XM2026003', { exact: true }).filter({ visible: true }).click()
  await expect(cardTitle(page, 'XM2026003 污水处理厂扩建')).toBeVisible()
  await expect(page.locator('input[name="code"]')).toHaveCount(0)
  await expect(field(page, '项目编码')).toContainText('XM2026003')
  await expect(field(page, '项目组织')).toContainText('华东项目部')
  await expect(button(page, '保存新增')).toHaveCount(0)
  await expect(mainRows(page)).toHaveCount(2)

  await page.locator('input[name="name"]').fill('污水处理厂扩建二期')
  await inputOf(page, '预算金额').fill('1234567.8')
  await inputOf(page, '预算金额').blur()
  await expect(inputOf(page, '预算金额')).toHaveValue('1,234,567.80')
  await button(page, '保存').dblclick()
  await toastText(page, '已保存')
  await expect(rowOf(page, 'XM2026003')).toContainText('污水处理厂扩建二期')
  await expect(rowOf(page, 'XM2026003')).toContainText('1,234,567.80')
  expect(requests).toHaveLength(1)
  expect(requests[0]!.postDataJSON()).toMatchObject({ code: 'XM2026003', budget: '1234567.80', version: 1 })
})

test('版本冲突：别人先改过，并列给出两边的值；改用最新值', async ({ page }) => {
  await open(page)
  await (await actionOf(page, 'XM2026006', 'edit')).click()
  await expect(cardTitle(page, 'XM2026006')).toBeVisible()
  await call(page, '/api/__mock/project-archives/P6/touch')
  await page.locator('textarea[name="remark"]').fill('我的备注')
  await button(page, '保存').click()
  const d = dialog(page, '数据已被他人修改').filter({ visible: true })
  await expect(d).toContainText('（他人改）')
  await d.getByRole('button', { name: '改用最新值' }).click()
  await overlayGone(page)
  await expect(page.locator('input[name="name"]')).toHaveValue('产业园一期（他人改）')
  // 换成最新的一张后再保存，按新版本号提交，不再冲突
  await page.locator('textarea[name="remark"]').fill('我的备注')
  await button(page, '保存').click()
  await toastText(page, '已保存')
  await expect(rowOf(page, 'XM2026006')).toContainText('产业园一期（他人改）')
})

test('删除：只有筹备中的能删，不能删的写明原因；多选部分失败逐行写明；删了少一条', async ({ page }) => {
  await open(page)
  const blocked = await actionOf(page, 'XM2026001', 'delete')
  await expect(blocked).toBeDisabled()

  await (await actionOf(page, 'XM2026003', 'delete')).click()
  await expect(box(page)).toContainText('删除 XM2026003 污水处理厂扩建')
  await box(page).getByRole('button', { name: '删除' }).click()
  await toastText(page, '已删除')
  await expect(total(page)).toHaveText('共 13 条')

  await overlayGone(page)
  await check(page, 'XM2026006')
  await check(page, 'XM2026001')
  await expect(page.getByText('已选 2 条')).toBeVisible()
  await header(page).getByRole('button', { name: '删除', exact: true }).click()
  await expect(box(page)).toContainText('删除选中的 2 条项目')
  await box(page).getByRole('button', { name: '删除' }).click()
  await expect(box(page)).toContainText('1 条已删除，1 条没删')
  await expect(box(page)).toContainText('XM2026001 城东综合楼：项目实施中，只有筹备中的项目能删除')
  await box(page).getByRole('button', { name: '知道了' }).click()
  await expect(total(page)).toHaveText('共 12 条')
  await expect(page.getByText('已选 0 条')).toBeVisible()
})

test('查阅员：看得到，没有新增、删除，修改不能点并写明原因', async ({ page }) => {
  await open(page, 'viewer')
  await expect(header(page).getByRole('button', { name: '新增' })).toHaveCount(0)
  await expect(header(page).getByRole('button', { name: '删除', exact: true })).toHaveCount(0)
  await expect(await actionOf(page, 'XM2026003', 'edit')).toBeDisabled()
  await (await actionOf(page, 'XM2026003', 'edit')).locator('xpath=..').hover()
  await expect(page.locator('.el-popper', { hasText: '没有“项目档案-维护”权限' }).filter({ visible: true }).first()).toBeVisible()
})

test('无权用户：进 403 写明缺什么', async ({ page }) => {
  await login(page, 'nobody', PATH)
  await expect(page.locator('.el-result')).toContainText('没有权限')
  await expect(page.getByText('项目档案-查看（project:archive:view）')).toBeVisible()
})
