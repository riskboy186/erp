// 整页卡片和档案参照：单据、档案两种卡片，多选、列表型、包含下级。用样例页验，样例页只在模拟模式有。
import { expect, test, type Locator, type Page } from '@playwright/test'
import { actionOf, box, dialog, login, mainRows, moreOf, overlayGone, pagerOn, pagerPage, pagerSize, pagerTotal, rowOf, seen, toastText, watchConsole } from './helpers'

watchConsole()

const total = (page: Page) => pagerTotal(page)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true })
/** 字段按标签找 */
const field = (page: Page, label: string) =>
  page.locator('.app-field').filter({ has: page.locator('.el-form-item__label', { hasText: new RegExp(`^${label}$`) }) })
const inputOf = (page: Page, label: string) => field(page, label).locator('input')
const cellOf = (page: Page, row: number, col: string) => page.locator('.vxe-table--main-wrapper .vxe-body--row').filter({ visible: true }).nth(row).locator(`td[colid="${col}"]`)

async function openDialog(page: Page, title: string): Promise<Locator> {
  await overlayGone(page)
  await button(page, `选择${title}`).click()
  const d = dialog(page, title).filter({ visible: true })
  await expect(d.locator('.el-loading-mask').filter({ visible: true })).toHaveCount(0)
  return d
}
async function pick(page: Page, title: string, text: string) {
  const d = await openDialog(page, title)
  await d.locator('.app-tree-node', { hasText: text }).click()
  await d.getByRole('button', { name: '确定' }).click()
  await overlayGone(page)
}
async function pickPerson(page: Page, code: string) {
  const d = await openDialog(page, '申请人')
  await d.locator('.vxe-body--row', { hasText: code }).dblclick()
  await overlayGone(page)
}
const openList = async (page: Page) => {
  await login(page, 'admin', '/samples/bill')
  // 照参照站打开时停在“待提交”；下面的用例都在“全部”上做
  await expect(page.getByRole('tab', { name: /^待提交/ })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: '全部' }).click()
  await expect(total(page)).toContainText('34')
  await overlayGone(page)
}
const openNew = async (page: Page) => {
  await openList(page)
  await button(page, '新增').click()
  await expect(seen(page, '暂无数据')).toHaveCount(1)
}
async function fillHead(page: Page) {
  await pick(page, '计划组织', '华东计划部')
  await pick(page, '申请组织', '示例制造公司')
  await pick(page, '申请部门', '工艺部')
  await pickPerson(page, 'E0002')
}
/** 增一行，全程键盘 */
async function addLine(page: Page, content: string, amount: string) {
  await button(page, '增行').click()
  const select = page.locator('.app-edit-cell input')
  await expect(select).toBeFocused()
  // 打字筛选，回车选中，再回车到下一格
  await page.keyboard.type('设计')
  await page.locator('.el-select-dropdown__item').filter({ visible: true }).first().waitFor()
  await page.keyboard.press('Enter')
  await page.locator('.el-select-dropdown__item').filter({ visible: true }).first().waitFor({ state: 'hidden' })
  await page.keyboard.press('Enter')
  await page.keyboard.type(content)
  await page.keyboard.press('Enter')
  await page.keyboard.type(amount)
}
/** 列表的表头（宽）和各行文字，按表头名取 */
const listTable = (page: Page) =>
  page.evaluate(() => {
    const main = [...document.querySelectorAll<HTMLElement>('.vxe-table--main-wrapper')].find((el) => el.offsetParent)!
    const heads = [...main.querySelectorAll('.vxe-header--column')].map((c) => ({
      id: c.getAttribute('colid'),
      label: (c.textContent ?? '').trim(),
      width: Math.round(c.getBoundingClientRect().width),
    }))
    const rows = [...main.querySelectorAll('.vxe-body--row')].map((tr) =>
      Object.fromEntries(heads.map((h) => [h.label, (tr.querySelector(`td[colid="${h.id}"]`)?.textContent ?? '').trim()])),
    )
    return { heads: heads.filter((h) => h.label && h.label !== '序号' && h.label !== '操作'), rows }
  })
const openEdit = async (page: Page, no: string) => {
  await openList(page)
  const id = await rowOf(page, no).getAttribute('rowid')
  await page.locator(`tr[rowid="${id}"] [data-action="edit"]`).filter({ visible: true }).last().click()
  await expect(page.locator('.app-page-header h1', { hasText: no })).toBeVisible()
}

/* ---------- 单据 ---------- */

test('新增单据：主组织没选其余置灰、明细写明缺什么、键盘录入、合计、保存回列表', async ({ page }) => {
  await openNew(page)
  await expect(inputOf(page, '计划组织')).toBeFocused()
  await expect(inputOf(page, '计划组织')).toHaveAttribute('placeholder', '先选计划组织')
  for (const label of ['申请日期', '申请组织', '申请部门', '申请人', '备注']) await expect(inputOf(page, label)).toBeDisabled()
  // 照参照站：不写“保存后不能修改”，增行不能点的原因悬停时提示
  await expect(field(page, '计划组织')).not.toContainText('保存后不能修改')
  await expect(button(page, '增行')).toBeDisabled()
  await expect(page.locator('.app-detail-acts').first()).toHaveAttribute('title', '先填计划组织、申请组织、申请部门、申请人，才能增行')

  await pick(page, '计划组织', '华东计划部')
  for (const label of ['申请日期', '申请组织', '备注']) await expect(inputOf(page, label)).toBeEnabled()
  // 带出的字段始终不能改
  await expect(inputOf(page, '单据状态')).toBeDisabled()
  await pick(page, '申请组织', '示例制造公司')
  await pick(page, '申请部门', '工艺部')
  await pickPerson(page, 'E0002')
  await expect(inputOf(page, '申请人')).toHaveValue('周二')
  await expect(page.locator('.app-detail-acts').first()).not.toHaveAttribute('title')
  await expect(page.locator('.app-field.is-error')).toHaveCount(0)

  await addLine(page, '第一行', '1200.5')
  await page.keyboard.press('Enter')
  // 最后一格回车，自动增行
  await expect(mainRows(page)).toHaveCount(2)
  await expect(page.getByRole('tab', { name: '变更明细 (2)' })).toBeVisible()
  await expect(page.locator('.vxe-footer--row').filter({ visible: true }).first()).toContainText('明细合计')
  await expect(page.locator('.vxe-table--main-wrapper .vxe-footer--row').filter({ visible: true })).toContainText('1,200.50')
  await expect(page.locator('.app-tab-dirty')).toHaveCount(1)

  // 没填的那一行删掉再存
  await page.locator('[data-action="remove"]').filter({ visible: true }).last().click()
  await expect(mainRows(page)).toHaveCount(1)
  await button(page, '保存').click()
  await toastText(page, '已保存')
  await expect(total(page)).toContainText('35')
  await expect(mainRows(page).first()).toContainText('0101 华东计划部')
  await expect(mainRows(page).first()).toContainText('自由')
  // 新单的制单人是当前用户
  await expect(mainRows(page).first()).toContainText('示例管理员')
  await expect(page.locator('.app-tab-dirty')).toHaveCount(0)
})

test('校验：表头和明细一次标全、聚焦第一个、错误摘要能跳、改了就清', async ({ page }) => {
  await openNew(page)
  await pick(page, '计划组织', '华东计划部')
  await button(page, '保存').click()
  await expect(field(page, '申请组织')).toContainText('请选择申请组织')
  await expect(field(page, '申请部门')).toContainText('请选择申请部门')
  await expect(field(page, '申请人')).toContainText('请选择申请人')
  await expect(page.locator('.app-detail-error')).toHaveText('变更明细至少要有 1 行')
  await expect(inputOf(page, '申请组织')).toBeFocused()
  // 错误写在控件下面，不压住下一排
  const error = await field(page, '申请部门').locator('.el-form-item__error').boundingBox()
  const below = await inputOf(page, '备注').boundingBox()
  expect(error!.y + error!.height).toBeLessThanOrEqual(below!.y)

  await pick(page, '申请组织', '示例制造公司')
  await expect(field(page, '申请组织')).not.toContainText('请选择申请组织')
  await pick(page, '申请部门', '工艺部')
  await pickPerson(page, 'E0002')
  await button(page, '增行').click()
  await page.getByRole('tab', { name: /图纸/ }).click()
  await button(page, '增行').click()
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await button(page, '保存').click()
  // 两张明细都有错，先跳到第一张，页签跟着切
  await expect(page.getByRole('tab', { name: '变更明细 (1)' })).toHaveAttribute('aria-selected', 'true')
  const problems = page.locator('.app-edit-problems').filter({ visible: true })
  await expect(problems).toContainText('有 2 处要改')
  await problems.getByText('第 1 行·变更内容').click()
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await page.keyboard.type('内容')
  await page.keyboard.press('Enter')
  await expect(problems).toContainText('有 1 处要改')
  await page.getByRole('tab', { name: /图纸/ }).click()
  await expect(page.locator('.app-edit-problems').filter({ visible: true })).toContainText('第 1 行·图纸名称')
})

test('明细的校验看得到整张表单：图纸名称同一张里不能重复，改了别的行、删了行，显示着的错跟着消', async ({ page }) => {
  await openNew(page)
  await fillHead(page)
  await page.getByRole('tab', { name: /图纸/ }).click()
  const problems = page.locator('.app-edit-problems').filter({ visible: true })
  for (let i = 0; i < 2; i++) {
    await button(page, '增行').click()
    await expect(page.locator('.app-edit-cell input')).toBeFocused()
    await page.keyboard.type('总平面图')
    await page.keyboard.press('Enter')
  }
  await expect(problems).toContainText('第 2 行·图纸名称：这张单据里已经有同名的图纸')
  // 改的是第 1 行，第 2 行显示着的错跟着消
  await page.keyboard.press('Escape')
  await mainRows(page).nth(0).getByText('总平面图', { exact: true }).click()
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('立面图')
  await page.keyboard.press('Enter')
  await expect(problems).toHaveCount(0)
  // 再撞上，删掉一行也消
  await page.keyboard.press('Escape')
  await mainRows(page).nth(0).getByText('立面图', { exact: true }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('总平面图')
  await page.keyboard.press('Enter')
  await expect(problems).toContainText('第 1 行·图纸名称：这张单据里已经有同名的图纸')
  await page.keyboard.press('Escape')
  const second = await mainRows(page).nth(1).getAttribute('rowid')
  await page.locator(`tr[rowid="${second}"] [data-action="remove"]`).filter({ visible: true }).last().click()
  await expect(mainRows(page)).toHaveCount(1)
  await expect(problems).toHaveCount(0)
})

test('服务端错误：落到字段、落到格子、指不到的和没权限的弹框，填的都还在', async ({ page }) => {
  await openEdit(page, 'GCBG2026110034')
  await page.getByRole('tab', { name: /图纸/ }).click()
  const remark = page.locator('input[name="remark"]')
  await remark.fill('字段错')
  await button(page, '保存').click()
  await expect(field(page, '申请人')).toContainText('申请人已调离，不能选')
  await expect(inputOf(page, '申请人')).toBeFocused()

  await remark.fill('行错')
  await button(page, '保存').click()
  await expect(page.getByRole('tab', { name: /变更明细/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.app-edit-problems').filter({ visible: true })).toContainText('第 1 行·预计费用（CNY）：超过预算余额 200.00')
  await expect(page.locator('.app-edit-cell input')).toBeFocused()

  await remark.fill('指不到')
  await button(page, '保存').click()
  await expect(box(page)).toContainText('会计期间已关闭')
  await box(page).getByRole('button', { name: '知道了' }).click()
  await overlayGone(page)

  await remark.fill('没权限')
  await button(page, '保存').click()
  await expect(box(page)).toContainText('没有权限保存这个组织的单据')
  await box(page).getByRole('button', { name: '知道了' }).click()
  await overlayGone(page)
  await expect(remark).toHaveValue('没权限')
  await expect(page.locator('.app-page-header h1').filter({ visible: true })).toContainText('GCBG2026110034')
})

test('版本冲突：表头和明细都并列；改用最新、保留我的', async ({ page }) => {
  await openEdit(page, 'GCBG2026110034')
  const remark = page.locator('input[name="remark"]')
  await remark.fill('冲突')
  await button(page, '保存').click()
  const d = dialog(page, '数据已被他人修改').filter({ visible: true })
  await expect(d).toContainText('你的值：10 工艺部')
  await expect(d).toContainText('最新值：30 质量部')
  await expect(d).toContainText('变更明细第 1 行')
  await expect(d).toContainText('最新值：同事改的内容')
  await expect(d).toContainText('变更明细第 2 行')
  await expect(d).toContainText('已被别人删除')
  await d.getByRole('button', { name: '改用最新值' }).click()
  await overlayGone(page)
  await expect(remark).toHaveValue('同事改的')
  await expect(inputOf(page, '申请部门')).toHaveValue('质量部')
  await expect(mainRows(page)).toHaveCount(1)
  // 改用最新值后没有改动，取消不问
  await button(page, '取消').click()
  await expect(total(page)).toContainText('34')

  const id = await rowOf(page, 'GCBG2026110031').getAttribute('rowid')
  await page.locator(`tr[rowid="${id}"] [data-action="edit"]`).filter({ visible: true }).last().click()
  await remark.fill('冲突')
  await button(page, '保存').click()
  await d.getByRole('button', { name: '保留我的值，重新保存' }).click()
  await toastText(page, '已保存')
  await expect(rowOf(page, 'GCBG2026110031')).toContainText('冲突')
})

test('明细的参照格：材料替换的行才选物料、必填；空格子回车打开弹层，选了带出规格和单位；打开旧单显示名称', async ({ page }) => {
  await openNew(page)
  await fillHead(page)
  await button(page, '增行').click()
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await page.keyboard.type('材料')
  await page.locator('.el-select-dropdown__item').filter({ visible: true }).first().waitFor()
  await page.keyboard.press('Enter')
  await page.locator('.el-select-dropdown__item').filter({ visible: true }).first().waitFor({ state: 'hidden' })
  await page.keyboard.press('Enter')
  await page.keyboard.type('换成耐候钢')
  await page.keyboard.press('Enter')
  await page.keyboard.type('800')
  await page.keyboard.press('Enter')
  // 材料替换的行物料必填：表头不带星，保存时报
  await expect(page.locator('.app-edit-cell input')).toHaveAttribute('aria-label', '物料')
  await expect(page.locator('.app-col-required', { hasText: '物料' })).toHaveCount(0)
  await button(page, '保存').click()
  const problems = page.locator('.app-edit-problems').filter({ visible: true })
  await expect(problems).toContainText('第 1 行·物料：物料不能为空')
  // 从错误摘要跳回去，空的参照格回车打开弹层，双击一行选中
  await problems.getByRole('button', { name: /物料/ }).click()
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await page.keyboard.press('Enter')
  const d = dialog(page, '物料').filter({ visible: true })
  await expect(d.locator('.vxe-body--row', { hasText: 'WL0001' })).toBeVisible()
  await d.locator('.vxe-body--row', { hasText: 'WL0001' }).dblclick()
  await overlayGone(page)
  // 选好了这一格还在编辑，框里显示名称
  await expect(page.locator('.app-edit-cell input')).toHaveValue('螺纹钢')
  const row = mainRows(page).first()
  await expect(row).toContainText('HRB400 Φ12')
  await expect(row).toContainText('吨')
  await expect(problems).toHaveCount(0)
  // 有值的回车到下一格：后面没有能填的格子，自动增行
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(mainRows(page)).toHaveCount(2)
  await expect(row).toContainText('螺纹钢')
  await page.locator('[data-action="remove"]').filter({ visible: true }).last().click()
  await button(page, '保存').click()
  await toastText(page, '已保存')

  // 打开旧单：物料按 id 补名称，规格、单位跟着带出；设计优化的行物料格不能改
  await openEdit(page, 'GCBG2026110034')
  const second = mainRows(page).nth(1)
  await expect(second).toContainText('耐高温密封圈')
  await expect(second).toContainText('FKM 80×5')
  const materialCol = await page.locator('.vxe-header--column', { hasText: /^物料$/ }).filter({ visible: true }).first().getAttribute('colid')
  await expect(mainRows(page).first().locator(`td[colid="${materialCol}"]`)).toHaveClass(/app-cell-readonly/)
})

test('连点只提交一次；保存途中不能改；保存新增留在新的一张；保存提交进审批', async ({ page }) => {
  await openNew(page)
  await fillHead(page)
  await addLine(page, '内容', '1')
  await page.locator('input[name="remark"]').fill('慢')
  await button(page, '保存新增').dblclick()
  await expect(page.locator('.app-bill-area')).toHaveAttribute('inert', '')
  await expect(button(page, '保存')).toBeDisabled()
  await toastText(page, '已保存')
  // 新的一张：空的，焦点回到主组织
  await expect(inputOf(page, '计划组织')).toHaveValue('')
  await expect(inputOf(page, '计划组织')).toBeFocused()
  await expect(mainRows(page)).toHaveCount(0)
  await expect(page.locator('.app-field.is-error')).toHaveCount(0)

  await fillHead(page)
  await addLine(page, '第二张', '2')
  await button(page, '保存提交').click()
  await toastText(page, '已保存并提交')
  await expect(total(page)).toContainText('36')
  await expect(mainRows(page).nth(0)).toContainText('审批中')
  await expect(mainRows(page).nth(1)).toContainText('自由')
})

test('离开：没改不问；改了才问；正在打字没写回也算改；关页签也问', async ({ page }) => {
  await openEdit(page, 'GCBG2026110034')
  // 标题前没有返回（照参照站），离开用取消
  await expect(page.getByRole('button', { name: '返回' })).toHaveCount(0)
  await button(page, '取消').click()
  await expect(total(page)).toContainText('34')

  const id = await rowOf(page, 'GCBG2026110034').getAttribute('rowid')
  await page.locator(`tr[rowid="${id}"] [data-action="edit"]`).filter({ visible: true }).last().click()
  await cellOf(page, 0, (await page.locator('.vxe-header--column', { hasText: '变更内容' }).filter({ visible: true }).first().getAttribute('colid'))!).click()
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await page.keyboard.type('还没回车')
  // 按下就松开：手快时不能把刚打的字丢掉
  await button(page, '取消').click({ delay: 0 })
  await expect(box(page)).toContainText('有未保存的内容')
  await box(page).getByRole('button', { name: '继续填写' }).click()
  await overlayGone(page)
  await expect(mainRows(page).first()).toContainText('还没回车')

  await page.locator('.el-tabs__item', { hasText: '单据样例' }).locator('.is-icon-close').click()
  await expect(box(page)).toContainText('“单据样例”有未保存的内容')
  await box(page).getByRole('button', { name: '不关闭' }).click()
  await overlayGone(page)
  await button(page, '取消').click()
  await box(page).getByRole('button', { name: '放弃修改' }).click()
  await expect(total(page)).toContainText('34')
  await expect(rowOf(page, 'GCBG2026110034')).toBeVisible()
})

test('表头联动：换主组织先列出受影响的行，不换就原样', async ({ page }) => {
  await openNew(page)
  await fillHead(page)
  await addLine(page, '要被清掉的', '1')
  await pickAndAsk(page)
  await expect(box(page)).toContainText('从 0101 华东计划部 换成 0102 华南计划部，下面 1 行明细会清掉')
  await expect(box(page)).toContainText('第 1 行：要被清掉的')
  await box(page).getByRole('button', { name: '不换' }).click()
  await overlayGone(page)
  await expect(inputOf(page, '计划组织')).toHaveValue('华东计划部')
  await expect(mainRows(page)).toHaveCount(1)
  await pickAndAsk(page)
  await box(page).getByRole('button', { name: '换计划组织并清掉明细' }).click()
  await overlayGone(page)
  await expect(inputOf(page, '计划组织')).toHaveValue('华南计划部')
  await expect(mainRows(page)).toHaveCount(0)

  async function pickAndAsk(p: Page) {
    const d = await openDialog(p, '计划组织')
    await d.locator('.app-tree-node', { hasText: '华南计划部' }).click()
    await d.getByRole('button', { name: '确定' }).click()
  }
})

test('明细：复制行清掉来源占用并排新行号、删行、全屏、收起', async ({ page }) => {
  await openEdit(page, 'GCBG2026110034')
  await expect(mainRows(page).nth(0)).toContainText('GCBD2026110007')
  await page.locator('.vxe-header--row .vxe-cell--checkbox').filter({ visible: true }).first().click()
  await expect(seen(page, '已选 2 条')).toBeVisible()
  await button(page, '复制行').click()
  await expect(mainRows(page)).toHaveCount(4)
  await expect(mainRows(page).nth(2)).toContainText('30')
  await expect(mainRows(page).nth(2)).toContainText('外壳开孔位置调整')
  await expect(mainRows(page).nth(2)).not.toContainText('GCBD')
  await expect(mainRows(page).nth(3)).toContainText('40')
  await button(page, '删行').first().click()
  await expect(mainRows(page)).toHaveCount(2)
  await expect(page.getByRole('tab', { name: '变更明细 (2)' })).toBeVisible()

  await button(page, '全屏看明细').click()
  await expect(page.locator('.app-page-header').filter({ visible: true })).toHaveCount(0)
  await expect(field(page, '备注').filter({ visible: true })).toHaveCount(0)
  await button(page, '退出全屏').click()
  await expect(field(page, '备注')).toBeVisible()
  await button(page, '收起明细').click()
  await expect(mainRows(page)).toHaveCount(0)
  await button(page, '展开明细').click()
  await expect(mainRows(page)).toHaveCount(2)
})

test('只看：全部置灰、没有保存、不标必填；返回时列表的条件和位置还在', async ({ page }) => {
  await openList(page)
  await page.locator('input[name="query-no"]').fill('GCBG')
  await page.locator('input[name="query-no"]').press('Enter')
  await overlayGone(page)
  // 默认每页 100，34 条只有一页；换成每页 20 才有第 2 页
  await pagerSize(page, 20)
  await pagerPage(page, 2).click()
  await expect(rowOf(page, 'GCBG2026110012')).toBeVisible()
  await page.locator('a', { hasText: 'GCBG2026110012' }).filter({ visible: true }).first().click()
  await expect(page.locator('.app-page-header').filter({ visible: true })).toContainText('GCBG2026110012')
  await expect(button(page, '保存')).toHaveCount(0)
  await expect(button(page, '取消')).toHaveCount(0)
  await expect(button(page, '增行')).toHaveCount(0)
  // 明细不出勾选列、已选条数、操作列（用户 2026-11-26 定）；编辑时有这几样，见“明细：复制行…”那条用例
  await expect(page.locator('.app-bill-detail .vxe-cell--checkbox').filter({ visible: true })).toHaveCount(0)
  await expect(page.locator('.app-bill-detail').getByText(/^已选 \d+ 条$/)).toHaveCount(0)
  await expect(page.locator('.app-bill-detail .vxe-header--column', { hasText: '操作' }).filter({ visible: true })).toHaveCount(0)
  await expect(page.locator('.app-bill-detail .vxe-body--row').filter({ visible: true })).not.toHaveCount(0)
  for (const label of ['申请日期', '申请组织', '备注']) await expect(inputOf(page, label)).toBeDisabled()
  await expect(field(page, '计划组织').locator('input')).toHaveCount(0)
  await expect(page.locator('.app-field:not(.is-fixed)')).toHaveCount(0)
  await button(page, '返回').click()
  await expect(rowOf(page, 'GCBG2026110012')).toBeVisible()
  await expect(page.locator('input[name="query-no"]')).toHaveValue('GCBG')
  await expect(pagerOn(page)).toHaveText('2')
})

test('列表：条件和列照参照站；审批人跟状态走；制单人、制单时间和卡片一致', async ({ page }) => {
  await openList(page)
  // 条件照参照站图 18，没有申请人
  const conditions = await page.locator('.app-query-fields input').filter({ visible: true }).evaluateAll((list) => list.map((i) => (i as HTMLInputElement).placeholder))
  expect(conditions).toEqual(['计划组织', '申请日期起', '申请日期止', '申请单号', '申请组织', '申请部门'])
  // 列和宽照图 18：默认 120，时间 240
  const { heads } = await listTable(page)
  expect(heads.map((h) => h.label)).toEqual([
    '计划组织', '申请单号', '申请日期', '申请组织', '申请部门', '申请人', '单据状态', '备注',
    '制单人', '制单日期', '审批人', '审批日期', '创建人', '创建时间', '最后修改人', '最后修改时间',
  ])
  for (const h of heads) expect(h.width, h.label).toBe(h.label.endsWith('时间') ? 240 : 120)
  // 审批人、审批日期只有审批通过的有；创建就是制单；修改在创建之后。表格只画看得见的行，按状态页签分开看（每页签十来行）
  for (const [label, state] of [['待提交', '自由'], ['审批中', '审批中'], ['执行中', '审批通过']] as const) {
    const tab = page.getByRole('tab', { name: new RegExp(`^${label}`) })
    await tab.click()
    await overlayGone(page)
    const { rows } = await listTable(page)
    expect(rows.length, label).toBe(Number(/\((\d+)\)/.exec((await tab.textContent()) ?? '')?.[1]))
    for (const r of rows) {
      const done = state === '审批通过'
      expect(r['单据状态'], r['申请单号']).toBe(state)
      expect(r['审批人'] !== '—', r['申请单号']).toBe(done)
      expect(r['审批日期'] !== '—', r['申请单号']).toBe(done)
      if (done) expect(r['审批日期']! >= r['制单日期']!, r['申请单号']).toBe(true)
      expect(r['创建人'], r['申请单号']).toBe(r['制单人'])
      expect(r['创建时间']!.slice(0, 10), r['申请单号']).toBe(r['制单日期'])
      expect(r['最后修改时间']! >= r['创建时间']!, r['申请单号']).toBe(true)
    }
  }
  await page.getByRole('tab', { name: '全部' }).click()
  await expect(total(page)).toContainText('34')

  // 按申请组织查，候选和卡片里的一样
  await pick(page, '申请组织', '示例装备公司')
  await button(page, '查询').click()
  await overlayGone(page)
  await expect(total(page)).toContainText('17')
  const picked = (await listTable(page)).rows
  expect(picked).toHaveLength(17)
  expect(new Set(picked.map((r) => r['申请组织']))).toEqual(new Set(['示例装备公司']))
  // 必填的计划组织不给清空，申请组织能清空
  await expect(page.getByRole('button', { name: '清空计划组织' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '清空申请组织' })).toHaveCount(1)

  // 卡片“操作信息”和列表同一个值
  const row = picked.find((r) => r['单据状态'] === '审批通过')!
  await page.locator('a', { hasText: row['申请单号'] }).filter({ visible: true }).first().click()
  await expect(page.locator('.app-page-header').filter({ visible: true })).toContainText(row['申请单号']!)
  await expect(inputOf(page, '申请组织')).toHaveValue('示例装备公司')
  await page.locator('.app-field-group-head', { hasText: '操作信息' }).click()
  await expect(inputOf(page, '制单人')).toHaveValue(row['制单人']!)
  await expect(inputOf(page, '制单时间')).toHaveValue(row['创建时间']!)
  await expect(inputOf(page, '制单时间')).toHaveValue(new RegExp(`^${row['制单日期']} `))
})

test('排布：1366 三列、1600 四列、2200 五列；字段多时整块滚动', async ({ page }) => {
  await openNew(page)
  const columns = () => page.locator('.app-field-grid').filter({ visible: true }).first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
  expect(await columns()).toBe(3)
  await page.setViewportSize({ width: 1600, height: 900 })
  expect(await columns()).toBe(4)
  await page.setViewportSize({ width: 2200, height: 1200 })
  expect(await columns()).toBe(5)
  // 矮屏：明细至少留 260，放不下就滚动
  await page.setViewportSize({ width: 1366, height: 480 })
  const detail = await page.locator('.app-bill-detail').evaluate((el) => el.clientHeight)
  expect(detail).toBeGreaterThanOrEqual(258)
  expect(await page.locator('.app-bill-area').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
})

/* ---------- 档案 ---------- */

test('档案卡片：收起的分组出错会展开；外部单位不带对应财务组织、切回还原，对应财务组织的错跟着消；编码保存后锁住', async ({ page }) => {
  await login(page, 'admin', '/samples/archive')
  await button(page, '新增').click()
  await expect(page.locator('input[name="code"]')).toBeFocused()
  await page.locator('input[name="code"]').fill('S001')
  await page.locator('input[name="name"]').fill('示例供应商')
  await pick(page, '供应商基本分类', '钢材')
  await inputOf(page, '注册资金').fill('1000000')
  await inputOf(page, '注册资金').blur()
  await expect(inputOf(page, '注册资金')).toHaveValue('1,000,000.00')
  await pick(page, '注册资金币种', '人民币')

  const group = page.locator('.app-field-group-head', { hasText: '联系信息' })
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await group.click()
  await page.locator('input[name="mail"]').fill('不是邮箱')
  await group.click()
  await button(page, '保存').click()
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('input[name="mail"]')).toBeFocused()
  await page.locator('input[name="mail"]').fill('')

  // 服务端的错误在收起的分组里，也要展开
  await page.locator('input[name="phone"]').fill('出错')
  await group.click()
  await button(page, '保存').click()
  await expect(page.locator('input[name="phone"]')).toBeFocused()
  await expect(field(page, '电话')).toContainText('电话格式不对')
  await page.locator('input[name="phone"]').fill('010')
  await expect(field(page, '电话')).not.toContainText('电话格式不对')

  // 选内部单位填财务组织，切回外部：不提交；再切回来还在
  const kind = async (text: string) => {
    await field(page, '财务组织供应商类型').locator('.el-select').click()
    await page.locator('.el-select-dropdown__item', { hasText: text }).filter({ visible: true }).click()
  }
  await kind('内部单位')
  // 校验看了别的字段：没选对应财务组织就保存，报错；切到外部单位，错跟着消掉，不用再动对应财务组织；切回来也不提前报
  await button(page, '保存').click()
  await expect(field(page, '对应财务组织')).toContainText('内部单位要选对应财务组织')
  await kind('外部单位')
  await expect(field(page, '对应财务组织')).not.toContainText('内部单位要选对应财务组织')
  await kind('内部单位')
  await expect(field(page, '对应财务组织')).not.toContainText('内部单位要选对应财务组织')
  await pick(page, '对应财务组织', '示例财务公司')
  // 照参照站：对应财务组织一直在，外部单位时置灰
  await kind('外部单位')
  await expect(inputOf(page, '对应财务组织')).toBeDisabled()
  await kind('内部单位')
  await expect(inputOf(page, '对应财务组织')).toHaveValue('示例财务公司')
  await kind('外部单位')

  await button(page, '增行').click()
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  await page.keyboard.type('张三')
  await button(page, '保存').click()
  await toastText(page, '已保存')
  const sent = JSON.parse((await page.locator('[data-sent]').textContent())!)
  expect(sent).toMatchObject({ code: 'S001', capital: '1000000.00', kind: 'out', finOrg: '', contacts: [{ name: '张三' }] })

  await page.getByText('S001', { exact: true }).click()
  await expect(page.locator('input[name="code"]')).toHaveCount(0)
  await expect(field(page, '供应商编码')).toContainText('S001')
  await expect(button(page, '保存新增')).toHaveCount(0)
})

test('按条件必填：条件成立才带星、保存时报，条件不成立错跟着消；明细按行必填；开关不带星', async ({ page }) => {
  await login(page, 'admin', '/samples/archive')
  await button(page, '新增').click()
  await page.locator('input[name="code"]').fill('S002')
  await page.locator('input[name="name"]').fill('条件必填')
  await pick(page, '供应商基本分类', '钢材')
  const currency = field(page, '注册资金币种')
  await expect(currency).not.toHaveClass(/is-required/)
  // 填了注册资金，币种才必填：带星，空着的不提前报
  await inputOf(page, '注册资金').fill('500')
  await inputOf(page, '注册资金').blur()
  await expect(currency).toHaveClass(/is-required/)
  await expect(currency).not.toContainText('请选择注册资金币种')
  await button(page, '保存').click()
  await expect(currency).toContainText('请选择注册资金币种')
  // 清掉注册资金：不必填了，显示着的错跟着消
  await inputOf(page, '注册资金').fill('')
  await inputOf(page, '注册资金').blur()
  await expect(currency).not.toHaveClass(/is-required/)
  await expect(currency).not.toContainText('请选择注册资金币种')

  // 明细：开关列不带星；默认联系人要留手机，表头不带星，保存时报
  await button(page, '增行').click()
  await page.keyboard.type('李四')
  const required = page.locator('.app-col-required').filter({ visible: true })
  await expect(required).toHaveText(['联系人'])
  await page.locator('.vxe-table--main-wrapper .vxe-body--row').filter({ visible: true }).last().locator('.el-switch').click()
  await button(page, '保存').click()
  await expect(page.locator('.app-edit-problems').filter({ visible: true })).toContainText('第 1 行·手机')
})

test('档案列表：新增和删除连成一组；点编码直接进修改；子表有错切回那张；删除后少一条', async ({ page }) => {
  await login(page, 'admin', '/samples/archive')
  await expect(total(page)).toContainText('63')
  // 新增是按钮时和删除连成一组（照原型“供应商-集团”）
  await expect(page.locator('.app-page-header .el-button-group').filter({ hasText: '新增' })).toContainText('删除')

  // 档案能改就直接进修改：编码锁住，名称取自接口
  await page.getByText('GYS00002', { exact: true }).click()
  await expect(page.locator('.app-page-header h1', { hasText: 'GYS00002' })).toBeVisible()
  await expect(field(page, '供应商编码')).toContainText('GYS00002')
  await expect(inputOf(page, '供应商基本分类')).toHaveValue('设备类')
  await expect(button(page, '保存新增')).toHaveCount(0)

  // 联系人增一行不填，切到税类再保存：切回联系人、聚焦那一格
  await button(page, '增行').click()
  await page.getByRole('tab', { name: '供应商国家税类' }).click()
  await button(page, '保存').click()
  await expect(page.getByRole('tab', { name: '供应商联系人' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.app-edit-problems').filter({ visible: true })).toContainText('第 1 行·联系人')
  await expect(page.locator('.app-edit-cell input')).toBeFocused()
  // 增了行一个字没填不算改动，取消不问
  await button(page, '取消').click()
  await expect(total(page)).toContainText('63')

  const id = await rowOf(page, 'GYS00002').getAttribute('rowid')
  await page.locator(`tr[rowid="${id}"] .vxe-cell--checkbox`).filter({ visible: true }).first().click()
  await page.locator('.app-page-header').getByRole('button', { name: '删除', exact: true }).click()
  await expect(box(page)).toContainText('删除 GYS00002')
  await box(page).getByRole('button', { name: '删除' }).click()
  await toastText(page, '已删除')
  await expect(total(page)).toContainText('62')
  await expect(page.getByText('GYS00002', { exact: true })).toHaveCount(0)
})

test('档案列表：操作列的停用先确认，启用、停用都提示，做完重新查', async ({ page }) => {
  await login(page, 'admin', '/samples/archive')
  await expect(total(page)).toContainText('63')
  await (await moreOf(page, 'GYS00003', 'disable')).click()
  await expect(box(page)).toContainText('停用 GYS00003')
  await expect(box(page)).toContainText('停用后新单据选不到，历史单据仍显示原值')
  await box(page).getByRole('button', { name: '取消' }).click()
  await overlayGone(page)
  await (await moreOf(page, 'GYS00003', 'disable')).click()
  await box(page).getByRole('button', { name: '停用' }).click()
  await toastText(page, '已停用')
  // 重新查过：这一行现在给的是“启用”
  await (await moreOf(page, 'GYS00003', 'enable')).click()
  await toastText(page, '已启用')
  await expect(await moreOf(page, 'GYS00003', 'disable')).toBeVisible()
})

const tick = async (page: Page, text: string) => {
  const id = await rowOf(page, text).getAttribute('rowid')
  await page.locator(`tr[rowid="${id}"] .vxe-cell--checkbox`).filter({ visible: true }).first().click()
}

test('档案列表：删被引用的，一行一个列出引用方，给“改为停用”；多选时没删的也列引用方', async ({ page }) => {
  await login(page, 'admin', '/samples/archive')
  await expect(total(page)).toContainText('63')
  await (await actionOf(page, 'GYS00001', 'delete')).click()
  await box(page).getByRole('button', { name: '删除' }).click()
  await expect(box(page)).toContainText('不能删除 GYS00001')
  await expect(box(page)).toContainText('已被采购订单引用，不能删除')
  await expect(box(page)).toContainText('采购订单 CG20261102-0003')
  await expect(box(page)).toContainText('采购订单 CG20261115-0012')
  await box(page).getByRole('button', { name: '改为停用' }).click()
  await toastText(page, '已停用')
  await expect(total(page)).toContainText('63')
  await expect(await moreOf(page, 'GYS00001', 'enable')).toBeVisible()
  await page.keyboard.press('Escape')
  await overlayGone(page)

  // 多选：删得掉的删了，没删的每条写原因、列引用方
  await tick(page, 'GYS00001')
  await tick(page, 'GYS00004')
  await page.locator('.app-page-header').getByRole('button', { name: '删除', exact: true }).click()
  await box(page).getByRole('button', { name: '删除' }).click()
  await expect(box(page)).toContainText('1 条已删除，1 条没删')
  await expect(box(page)).toContainText('GYS00001：已被采购订单引用，不能删除')
  await expect(box(page)).toContainText('采购订单 CG20261115-0012')
  await expect(box(page).getByRole('button', { name: '改为停用' })).toHaveCount(0)
  await box(page).getByRole('button', { name: '知道了' }).click()
  await expect(total(page)).toContainText('62')
})

test('查询条件的下拉：固定几项多选、进地址、刷新还在、清空回到默认', async ({ page }) => {
  await login(page, 'admin', '/samples/archive')
  await expect(total(page)).toContainText('63')
  await page.getByRole('button', { name: '高级查询' }).click()
  const d = dialog(page, '高级查询')
  await d.locator('.el-form-item', { hasText: '供应商状态' }).locator('.el-select').click()
  const options = page.locator('.el-select-dropdown__item').filter({ visible: true })
  await expect(options).toHaveText(['已核准', '未核准'])
  await options.filter({ hasText: '未核准' }).click()
  await d.locator('.el-dialog__title').click()
  await d.getByRole('button', { name: '查询' }).click()
  await overlayGone(page)
  // 每 4 个里有 1 个未核准
  await expect(total(page)).toContainText('15')
  await expect(page).toHaveURL(/[?&]state=pending(&|$)/)
  await page.reload()
  await expect(total(page)).toContainText('15')
  await page.getByRole('button', { name: '高级查询' }).click()
  await expect(d.locator('.el-form-item', { hasText: '供应商状态' })).toContainText('未核准')
  await d.getByRole('button', { name: '清空条件' }).click()
  await d.getByRole('button', { name: '查询' }).click()
  await overlayGone(page)
  await expect(total(page)).toContainText('63')
  await expect(page).not.toHaveURL(/state=/)
})

test('单据列表：提交、收回真做；状态不对的出错标题写“没有提交成功”，列出单号', async ({ page }) => {
  await openList(page)
  // GCBG2026110034 待提交，GCBG2026110033 审批中
  await tick(page, 'GCBG2026110034')
  await tick(page, 'GCBG2026110033')
  await button(page, '提交').click()
  await expect(box(page)).toContainText('没有提交成功')
  await expect(box(page)).toContainText('只有待提交的单据能提交')
  await expect(box(page)).toContainText('GCBG2026110033')
  await box(page).getByRole('button', { name: '知道了' }).click()
  await overlayGone(page)
  // 出错后清掉勾选、重新查
  await expect(button(page, '提交')).toBeDisabled()

  await tick(page, 'GCBG2026110034')
  await button(page, '提交').click()
  await toastText(page, '已提交 1 条')
  await overlayGone(page)
  await expect(rowOf(page, 'GCBG2026110034')).toContainText('审批中')

  await tick(page, 'GCBG2026110034')
  await page.locator('.app-page-header .el-dropdown', { hasText: '提交' }).locator('.el-dropdown__caret-button').click()
  await page.locator('.el-dropdown-menu__item', { hasText: '收回' }).filter({ visible: true }).click()
  await toastText(page, '已收回 1 条')
  await overlayGone(page)
  await expect(rowOf(page, 'GCBG2026110034')).toContainText('自由')
})

/* ---------- 档案参照 ---------- */

test('参照多选（树）：已选数、看已选、去掉、包含下级、停用', async ({ page }) => {
  await openList(page)
  const ref = page.locator('.app-ref input').filter({ visible: true }).first()
  await expect(ref).toHaveValue(/^示例计划中心、华东计划部、/)
  const d = await openDialog(page, '计划组织')
  const count = d.getByRole('button', { name: /^已选/ })
  await expect(count).toHaveText('已选: (5)')
  await count.click()
  await page.getByRole('button', { name: '去掉010101 上海计划组' }).click()
  await expect(count).toHaveText('已选: (4)')
  await expect(d.locator('.el-tree-node', { hasText: '上海计划组' }).last().locator('.el-checkbox').first()).not.toHaveClass(/is-checked/)
  await page.getByRole('button', { name: '全部去掉' }).click()
  await expect(count).toHaveText('已选: (0)')

  const node = (text: string) => d.locator('.app-tree-node', { hasText: text })
  // 不勾包含下级：只选自己
  await node('0101 华东计划部').click()
  await expect(count).toHaveText('已选: (1)')
  // 勾上：已选的连下级一起带上
  await d.getByText('包含下级').click()
  await expect(count).toHaveText('已选: (3)')
  await node('0101 华东计划部').click()
  await expect(count).toHaveText('已选: (0)')
  // 停用的默认不带
  await node('01 示例计划中心').click()
  await expect(count).toHaveText('已选: (5)')
  // 搜索不丢已选
  await d.getByPlaceholder('搜索计划组织').fill('苏州')
  await expect(d.locator('.app-tree-node')).toHaveText(['01 示例计划中心', '0101 华东计划部', '010102 苏州计划组'])
  await expect(count).toHaveText('已选: (5)')
  await d.getByPlaceholder('搜索计划组织').fill('')
  // 勾了显示停用：停用的列出来、灰着，不能选
  await d.getByText('显示停用').click()
  await expect(node('0103 华北计划部（已停用）')).toBeVisible()
  await expect(node('0103 华北计划部')).toHaveAttribute('title', '已停用，不能选')
  await node('0103 华北计划部').click()
  await expect(count).toHaveText('已选: (5)')
  await d.getByRole('button', { name: '取消' }).click()
  await overlayGone(page)
  // 取消不改
  await expect(ref).toHaveValue(/上海计划组/)
})

test('参照单选（列表）：回车才查、查询失败、暂无数据、显示停用、选一个才能确定', async ({ page }) => {
  // 列表型多选的演示在列表样例的供应商，这里用卡片的申请人验单选
  await openNew(page)
  await pick(page, '计划组织', '华东计划部')
  const d = await openDialog(page, '申请人')
  await expect(pagerTotal(d)).toHaveText('共 49 条')
  // 单选没有勾选列和已选数，没选时不能确定
  await expect(d.locator('.vxe-header--row .vxe-cell--checkbox')).toHaveCount(0)
  await expect(d.getByRole('button', { name: /^已选/ })).toHaveCount(0)
  await expect(d.getByRole('button', { name: '确定' })).toBeDisabled()

  // 回车才查；查询失败给重新查询，不显示共 0 条
  const search = d.getByPlaceholder('搜索申请人')
  await search.fill('E0003')
  await page.waitForTimeout(200)
  await expect(pagerTotal(d)).toHaveText('共 49 条')
  await search.press('Enter')
  await expect(pagerTotal(d)).toHaveText('共 1 条')
  await search.fill('出错')
  await search.press('Enter')
  await expect(d).toContainText('查询失败')
  await expect(d.getByRole('button', { name: '重新查询' })).toBeVisible()
  await expect(pagerTotal(d)).toHaveCount(0)
  await search.fill('没有这个人')
  await search.press('Enter')
  await expect(d).toContainText('暂无数据')
  await search.fill('')
  await search.press('Enter')
  await expect(pagerTotal(d)).toHaveText('共 49 条')
  await d.getByText('显示停用').click()
  await expect(pagerTotal(d)).toHaveText('共 57 条')
  await expect(d.locator('.vxe-body--row', { hasText: 'E0007' })).toContainText('（已停用）')
  // 停用的点了不算选中，双击也不带回
  await d.locator('.vxe-body--row', { hasText: 'E0007' }).click()
  await expect(d.getByRole('button', { name: '确定' })).toBeDisabled()
  await d.locator('.vxe-body--row', { hasText: 'E0007' }).dblclick()
  await expect(d).toBeVisible()

  // 点一行再确定
  await d.locator('.vxe-body--row', { hasText: 'E0003' }).click()
  await d.getByRole('button', { name: '确定' }).click()
  await overlayGone(page)
  await expect(inputOf(page, '申请人')).toHaveValue('陈三')
  // 清空
  await inputOf(page, '申请人').hover()
  await page.getByRole('button', { name: '清空申请人' }).click()
  await expect(inputOf(page, '申请人')).toHaveValue('')
})
