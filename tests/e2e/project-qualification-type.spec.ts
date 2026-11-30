import { expect, test, type Page } from '@playwright/test'
import { actionOf, box, dialog, login, mainRow, overlayGone, pagerTotal, rowOf, seen, toastText, watchConsole } from './helpers'

watchConsole()

const PATH = '/project/qualification-types'
const API = '/api/project-qualification-types'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true })
const heading = (page: Page) => page.locator('.app-page-header h1').filter({ visible: true })
const field = (page: Page, name: string) => page.locator(`input[name="${name}"]`)

async function open(page: Page, user = 'admin') {
  await login(page, user, PATH)
  await expect(rowOf(page, 'JS-001')).toBeVisible()
  await overlayGone(page)
}

test('新增、查询、查看、修改、停用和删除走同一个页签', async ({ page }) => {
  await open(page)
  const showDisabled = page.locator('.el-checkbox', { hasText: '显示停用' })
  await expect(rowOf(page, 'ZZ-001')).toHaveCount(0)
  await showDisabled.click()
  await expect(rowOf(page, 'ZZ-001')).toContainText('已停用')
  await showDisabled.click()
  await expect(rowOf(page, 'ZZ-001')).toHaveCount(0)

  await button(page, '新增').click()
  await field(page, 'code').fill('TEST-001')
  await field(page, 'name').fill('岩土现场核验资质')
  await field(page, 'issuer').fill('示例技术中心')
  await page.locator('textarea[name="verification"]').fill('检查资质原件')

  const saves: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith(`${API}/save`)) saves.push(request.headers()['idempotency-key'] ?? '')
  })
  await button(page, '保存').dblclick()
  await toastText(page, '已保存')
  await expect(rowOf(page, 'TEST-001')).toContainText('岩土现场核验资质')
  expect(saves).toHaveLength(1)
  expect(saves[0]).toBeTruthy()

  const code = field(page, 'query-code')
  const name = field(page, 'query-name')
  await code.fill('test')
  await name.fill('岩土')
  await expect(rowOf(page, 'JS-001')).toBeVisible()
  await name.press('Enter')
  await expect(page).toHaveURL(/code=test/)
  await expect(pagerTotal(page)).toHaveText('共 1 条')
  await expect(rowOf(page, 'JS-001')).toHaveCount(0)
  await seen(page, 'TEST-001').click()
  await expect(heading(page)).toHaveText('TEST-001 岩土现场核验资质')
  await expect(field(page, 'code')).toHaveCount(0)
  await expect(field(page, 'issuer')).toHaveValue('示例技术中心')
  await expect(page.locator('textarea[name="verification"]')).toHaveValue('检查资质原件')
  await field(page, 'name').fill('岩土现场复核资质')
  await button(page, '保存').click()
  await expect(rowOf(page, 'TEST-001')).toContainText('岩土现场复核资质')
  await expect(name).toHaveValue('岩土')
  await expect(page).toHaveURL(/name=/)

  await (await actionOf(page, 'TEST-001', 'edit')).click()
  await page.locator('.app-field', { hasText: '启用状态' }).locator('.el-switch').click()
  await button(page, '保存').click()
  await expect(seen(page, '暂无数据')).toHaveCount(1)
  await showDisabled.click()
  await expect(rowOf(page, 'TEST-001')).toContainText('已停用')

  await (await actionOf(page, 'TEST-001', 'delete')).click()
  await expect(box(page)).toContainText('删除 TEST-001 岩土现场复核资质')
  await box(page).getByRole('button', { name: '删除', exact: true }).click()
  await toastText(page, '已删除')
  await expect(seen(page, '暂无数据')).toHaveCount(1)
})

test('必填和重复编码错误落到对应字段，改正后可以保存', async ({ page }) => {
  await open(page)
  await button(page, '新增').click()
  await button(page, '保存').click()
  await expect(field(page, 'code')).toBeFocused()
  await expect(seen(page, '请填写资质编码')).toHaveCount(1)
  await field(page, 'code').fill('JS-001')
  await field(page, 'name').fill('示例测量复核资质')
  await field(page, 'issuer').fill('示例技术中心')
  await button(page, '保存').click()
  await expect(seen(page, '资质编码已存在')).toHaveCount(1)
  await expect(field(page, 'name')).toHaveValue('示例测量复核资质')
  await field(page, 'code').fill('JS-099')
  await button(page, '保存').click()
  await expect(rowOf(page, 'JS-099')).toContainText('示例测量复核资质')
})

test('查阅员可以打开只读卡片', async ({ page }) => {
  await open(page, 'viewer')
  await expect(button(page, '新增')).toHaveCount(0)
  await expect(button(page, '删除')).toHaveCount(0)
  await seen(page, 'JS-001').click()
  await expect(field(page, 'name')).toBeDisabled()
  await expect(field(page, 'name')).toHaveValue('工程测量资质')
  await expect(button(page, '保存')).toHaveCount(0)
  await button(page, '返回').click()
  await expect(rowOf(page, 'JS-001')).toBeVisible()
})

test('无查看权限的账号看到缺少的权限', async ({ page }) => {
  await login(page, 'nobody', PATH)
  await expect(page.getByText('人员资质类型-查看（project:qualification-type:view）')).toBeVisible()
  await expect(rowOf(page, 'JS-001')).toHaveCount(0)
})

test('版本冲突并列显示两边的值，保留我的值后使用新版本保存', async ({ page }) => {
  await open(page)
  const loaded = page.waitForResponse((response) => response.url().endsWith(`${API}/JS-001`))
  await (await actionOf(page, 'JS-001', 'edit')).click()
  const response = await loaded
  const record = (await response.json()) as { id: string; version: number; updatedAt: string; updatedBy: string }
  const authorization = (await response.request().allHeaders()).authorization!
  await field(page, 'name').fill('我的测量资质')

  // 用同一个模拟接口写入新版本，模拟卡片打开后他人先保存。
  const touched = await page.evaluate(async ({ path, record, authorization }) => {
    const { id, version, updatedAt: _updatedAt, updatedBy: _updatedBy, ...values } = record
    const response = await fetch(`${path}/save`, {
      method: 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json', 'Idempotency-Key': 'concurrent-edit' },
      body: JSON.stringify({ id, version, values: { ...values, name: '同事的测量资质' } }),
    })
    return response.status
  }, { path: API, record, authorization })
  expect(touched).toBe(200)

  await button(page, '保存').click()
  const conflict = dialog(page, '数据已被他人修改').filter({ visible: true })
  await expect(conflict).toContainText('你的值：我的测量资质')
  await expect(conflict).toContainText('最新值：同事的测量资质')
  await conflict.getByRole('button', { name: '保留我的值，重新保存' }).click()
  await expect(rowOf(page, 'JS-001')).toContainText('我的测量资质')
})

test('批量删除部分失败时保留被引用的行并列出原因', async ({ page }) => {
  await open(page)
  for (const code of ['AQ-001', 'JS-001']) {
    await (await mainRow(page, code)).locator('.vxe-cell--checkbox').click()
  }
  await page.locator('.app-page-header').getByRole('button', { name: '删除', exact: true }).click()
  await expect(box(page)).toContainText('删除选中的 2 条资质类型')
  await box(page).getByRole('button', { name: '删除', exact: true }).click()
  await expect(box(page)).toContainText('1 条已删除，1 条没删')
  await expect(box(page)).toContainText('AQ-001 施工安全管理资质：已被 2 个项目引用')
  await box(page).getByRole('button', { name: '知道了' }).click()
  await expect(rowOf(page, 'AQ-001')).toBeVisible()
  await expect(rowOf(page, 'JS-001')).toHaveCount(0)
})
