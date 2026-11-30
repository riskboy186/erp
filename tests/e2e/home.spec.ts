// 首页：待办计数、我的任务、常用应用和最近访问。
import { expect, test } from '@playwright/test'
import { call, dialog, login, overlayGone, toastText, watchConsole } from './helpers'

watchConsole()

test('待办计数和任务：切回首页刷新，能点的任务直达', async ({ page }) => {
  await login(page, 'admin', '/home')
  await expect(page.getByText('你好！示例管理员')).toBeVisible()
  await expect(page.getByText('有 6 条审批等你处理')).toBeVisible()
  await expect(page.locator('.home-center')).toHaveText(['6审批中心', '12业务中心', '2预警中心', '9通知中心'])
  await expect(page.locator('.home-card h2')).toHaveText(['消息处理中心', '采购订单执行跟踪', '日常业务', '付款计划提醒', '待提交单据'])
  await expect(page.locator('.home-metrics > div').first()).toContainText('1,286.00')
  // 待提交单据默认看第一种有单据的，点了切换
  await expect(page.locator('.home-draft-rows > div')).toHaveCount(1)
  await page.locator('.home-drafts button', { hasText: '采购订单' }).click()
  await expect(page.locator('.home-draft-rows > div')).toHaveCount(3)
  await page.locator('.home-drafts button', { hasText: '进度确认单' }).click()
  await expect(page.getByText('没有待提交的进度确认单')).toBeVisible()
  const task = page.locator('.home-tasks > *')
  // 日常业务 5 项、付款计划提醒 2 项，照原型
  await expect(page.locator('.home-card', { hasText: '日常业务' }).locator('.home-tasks > *')).toHaveCount(5)
  await expect(task).toHaveCount(7)
  // 没有去处的任务不做成按钮
  await expect(page.locator('.home-tasks > button')).toHaveCount(1)
  await task.filter({ hasText: '没定经理岗位的分类' }).click()
  await expect(page).toHaveURL(/\/project\/roles/)
  const again = page.waitForRequest((r) => r.url().endsWith('/api/home/summary'))
  await page.locator('[data-tab="/home"]').click()
  await again
})

test('执行跟踪标题右边的查询：照原型占位，参照还没有候选', async ({ page }) => {
  await login(page, 'admin', '/home')
  const head = page.locator('.home-card-head')
  // 只有执行跟踪有查询
  await expect(head).toHaveCount(1)
  await expect(head.locator('h2')).toHaveText('采购订单执行跟踪')
  const no = head.getByPlaceholder('订单编号')
  await expect(head.getByRole('textbox', { name: '供应商' })).toHaveAttribute('placeholder', '供应商')
  await expect(head.getByRole('textbox', { name: '物料' })).toHaveAttribute('placeholder', '物料')

  // 参照用正式的参照框；供应商、物料还没有接口，弹层里是空的
  for (const title of ['供应商', '物料']) {
    await head.getByRole('button', { name: `选择${title}` }).click()
    const d = dialog(page, title).filter({ visible: true })
    await expect(d).toContainText('暂无数据')
    await expect(d).toContainText('共 0 条')
    await d.getByRole('button', { name: '取消' }).click()
    await overlayGone(page)
  }

  // 查询之后的样子还没定，点了只提示；回车同样
  await no.fill('CG2026')
  await head.getByRole('button', { name: '查询', exact: true }).click()
  await toastText(page, '查询还没有做')
  await no.press('Enter')
  await toastText(page, '查询还没有做')
  // 刷新计数不丢已填的条件
  await page.getByRole('button', { name: '刷新待办' }).click()
  await expect(no).toHaveValue('CG2026')
})

test('常用应用：挑选、刷新还在；最近访问按先后', async ({ page }) => {
  await login(page, 'admin', '/home')
  const apps = page.locator('.home-apps a')
  const exactly = (name: string) => new RegExp(`^${name}$`)
  const app = (name: string) => apps.filter({ hasText: exactly(name) })
  // 没挑过：取全部应用里排在最前的 8 个（不到 8 个就是全部）。挑选框按目录顺序列出全部应用，用例不写死是哪几个，加页面不影响
  await page.getByRole('button', { name: '挑选常用应用' }).click()
  const d = dialog(page, '常用应用')
  const all = await d.locator('.el-checkbox').allInnerTexts()
  await d.getByRole('button', { name: '取消' }).click()
  await overlayGone(page)
  const defaults = all.slice(0, 8)
  expect(defaults.length).toBeGreaterThanOrEqual(3)
  await expect(apps).toHaveText(defaults)
  const [first, second] = defaults as [string, string]
  const firstPath = await app(first).getAttribute('href')
  const secondPath = await app(second).getAttribute('href')
  await page.getByRole('button', { name: '最近访问' }).click()
  await expect(page.getByText('还没有访问记录')).toBeVisible()
  await page.getByRole('button', { name: '常用应用', exact: true }).click()
  // 去掉第一个，保存、刷新都还是去掉的
  await page.getByRole('button', { name: '挑选常用应用' }).click()
  await d.locator('.el-checkbox').filter({ hasText: exactly(first) }).click()
  await d.getByRole('button', { name: '保存' }).click()
  await overlayGone(page)
  await expect(apps).toHaveText(defaults.slice(1))
  await page.reload()
  await expect(apps).toHaveText(defaults.slice(1))
  await app(second).click()
  await expect(page).toHaveURL(new RegExp(`${secondPath}$`))
  // 不在常用里的照样能从应用搜索打开
  await page.getByPlaceholder('请输入应用').fill(first)
  await page.getByPlaceholder('请输入应用').press('Enter')
  await expect(page).toHaveURL(new RegExp(`${firstPath}$`))
  await page.locator('[data-tab="/home"]').click()
  await page.getByRole('button', { name: '最近访问' }).click()
  await expect(apps).toHaveText([first, second])
})

test('没有任务、没有应用、取不到数，各有说明', async ({ page }) => {
  await login(page, 'viewer', '/home')
  await expect(page.getByText('没有等你处理的审批')).toBeVisible()
  await expect(page.getByText('没有要办的任务')).toBeVisible()
  await call(page, '/api/__mock/fail-list')
  await page.getByRole('button', { name: '刷新待办' }).click()
  await expect(page.getByText('没有取到任务')).toBeVisible()
  await page.getByRole('button', { name: '重新查询' }).click()
  await expect(page.getByText('没有要办的任务')).toBeVisible()
})
