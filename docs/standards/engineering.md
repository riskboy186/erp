# 工程

## 技术栈

版本以 `package.json` 为准，全部写精确版本。

- Vue 只用 `<script setup lang="ts">`；TypeScript 留在 6.0.x，typescript-eslint 8.74 只支持 `<6.1.0`。
- 列表和明细统一用 vxe-table 免费版。区域选取、复制粘贴、查找替换、数据汇总是企业版收费功能，不用。
- 服务端数据用 Vue Query；Pinia 只放组织上下文、页签、用户偏好。
- 性能先只记录不优化；丢数据、丢焦点、算错金额必须停下来修（用户 2026-11-24 定）。

| 升级谁 | 必须做 |
|---|---|
| vxe-table | 单独走验证，重跑 `trial2 E` 连按测试：`EditTable` 用了类型声明里没有的 `isPos`；`useScrollSync` 补的固定列同步要重看 |
| Element Plus | 按 [motion.md](motion.md) 重看对比页；`src/theme/controls.css` 靠类名覆盖，逐屏看一遍；`FieldItem` 改写 `formContextKey` 里的 `disabled` 来统一置灰，要重看 |
| ESLint、Stylelint 及插件 | `tests/guard` 全过，它会抓到悄悄失效的护栏 |

## 目录

```text
src/app/                   路由、权限码、会话、页签、布局
src/api/generated/         orval 产物，不手改
src/api/http.ts            唯一的请求出口
src/shared/ui/             组合封装
src/shared/entry/          录入逻辑，不含界面
src/shared/patterns/       页面模式：页面只写规格，样子和交互由模式给
src/features/<域>/<资源>/   业务目录：页面、route.ts、api.yaml、mock.ts，只写字段、规则、业务动作
src/theme/                 token 与动效，唯一一份
src/mocks/                 MSW 模拟接口，不进正式包
src/samples/               封装的样例页，只在模拟模式有
lint/、tests/guard/        护栏清单与回归
```

## 封装

- 不自研基础控件，每个封装只由 Element Plus 或 vxe-table 拼装。
- 至少两个真实页面出现同一需求，或参照站多个页面做法一致，才扩展封装。

| 规范名 | 现状 |
|---|---|
| `AppShell` | 有，在 `src/app/layout/` 和 `src/app/tabs/`；全部应用、应用搜索、面包屑、首页常用应用都取自路由的 `meta.nav`（业务域、模块、分组）、`icon`、`tone` |
| `PageHeader` | 有：图标、标题、`after` 插槽（组织、显示停用、主状态）、动作 |
| `QueryBar` `StatusTabs` `QueryFx` `ViewSwitch` `QueryCheck` | 有：查询方案、条件、查询、高级查询、更多、收起；主组织条件后的 fx 用 `QueryFx` 包（占位）；勾选条件用 `QueryCheck`（`<QueryCheck v-model="form.mine" label="需要我处理的单据" />`，点查询才生效）；状态页签在表格上方，右边放 `ViewSwitch`（主表 / 主子表，主子表占位） |
| `DataTable` `ColumnSettings` `EmptyHint` `PagerBar` | 有：勾选、序号、按类型排宽、操作列、合计行、列设置（含行高）、底部和分页（`PagerBar`，参照框弹窗也用）、空态（暂无数据；出错、无权写原因；在用上级的写明用的是谁的） |
| `EditTable` | 有：单据明细和表内编辑共用；勾选、操作列、列设置（没有操作列时右端只放齿轮）、开关列、参照列（`ref`，点弹层时这一格不收起，靠弹层的 `vxe-table--ignore-clear`）、从参照带出的只显示列（`show`）、错误摘要 |
| `DetailBar` | 有：明细条，名称和行数或多张明细的页签、已选、整张明细的错误、动作（不能用的原因悬停时提示）、收起、全屏 |
| `TreeLayout` | 有：左树右表，树可收起，加载中不露空态，换节点前可先问 |
| `RefPicker` | 有：给 `nodes` 是树型，给 `load` 是列表型（分页）；绑数组就是多选，跨页保留、看已选；搜索、显示停用、包含下级、候选范围、清空、换之前问（`beforeChange`） |
| `useSubmit` `useEntryForm` `useEntryTable` `useEntryBill` `useEntryLines` | 有，在 `src/shared/entry/`：未保存、字段错误、幂等、冲突、连点，对话框、表内编辑、整页卡片共用；`useEntryBill` 管表头加任意张明细，`useEntryLines` 管一张明细的增删复制和行级错误。都由页面模式调，业务页面不引 `useSubmit`（护栏拦），列表的写操作见 `docs/pages/query-list.md`“动作” |
| `BillPage` `FieldGroup` `FieldItem` `FieldSection` `FieldTable` | 有：整页卡片，单据用 `head` + `detail`，档案用 `head` + `body`，档案里的子表用 `FieldTable`（页签 + 增行，没有勾选列）；取消后的模板、设置放 `tail` 插槽；主组织没选其余置灰、带出和锁定字段、分组收起（里面出错自己展开）、保存三种、副作用写在按钮旁、只看 |
| `FormDialog` `ConflictDialog` | 有；对话框只管布局，逻辑在 `useEntryForm` |
| `AmountInput` `StatusTag` `ActionBar` `AppIcon` | 有 |
| `orgTree` `deptTree` `employeeRef` | 有，在 `src/shared/patterns/commonRefs.ts`：组织、部门（带负责人）、员工的公共参照，接口在 `openapi/base.yaml`，模拟数据在 `src/mocks/people.ts`；页面的参照字段一行接上 |
| `useTab` `useTabQuery` | 有，在 `src/app/tabs/`：标记未保存、改页签标题；条件写进地址。页面不直接调 `router.replace` 写条件，会取消还没完成的跳转 |
| `confirm` `confirmWithReason` `promptText` `alertError` `toast` | 有，在 `src/shared/ui/feedback.ts` |
| `SourcePicker` `AmountText` `ApprovalPanel` `DocTrace` `ChangeCompare` `ImportWizard` `BatchResult` `AttachmentList` | 还没有；选来源单的样子在原型“付款申请” |

列表、整页卡片、参照多选和列表型没有真实页面在用，样子和端到端都在 `src/samples/`，只在模拟模式登记，正式包里没有。

## 加一个页面

一个页面一个业务目录，只在目录里加文件，不改公共文件；目录外只多这一页的端到端用例和 `pnpm gen:api` 生成的接口代码（AGENTS.md“做一个业务页面”）。目录名用英文，业务域现在只有 `project`（项目管理）；新的业务域、模块、分组照需求写，需求没给的先问：

| 文件 | 写什么 |
|---|---|
| `XxxPage.vue` | 有对应的页面模式就只写规格（见下表），没有再用封装拼 |
| `route.ts` | 默认导出路由：`meta` 写标题、在全部应用里的位置（业务域、模块、分组）、图标、颜色、权限码；标题、图标、颜色只写这里，页面模式从这里取。业务域用全部应用里已有的（`src/app/layout/AppNav.vue` 的 `domainIcons`），颜色是 `src/shared/ui/AppIcon.vue` 的 `AppTone`。权限码用 `export const PERM = definePermissions({ view: ['码', '名称'] })` 登记，只有这里能写权限码字符串；码写成 `域:资源:动作` 三段，查看用 `view`（示例查阅员按 `*:*:view` 给） |
| `api.yaml` | 模拟契约片段：只写 `tags`、`paths`、`components`，公共结构直接引用 `openapi/base.yaml` 的；写完跑 `pnpm gen:api` |
| `mock.ts` | 模拟接口，导出 `handlers`；当前用户、出错的返回、测试开关从 `@/mocks/kit` 取，接口开头的认人查权限用 `withUser`，分页用 `pageOf`。页面不引用它。几个页面共用数据：A 的数据里存了 B 的 id（物料存默认仓库），A 的 `mock.ts` 可以引 B 的 `mock.ts`，反过来不行、不许成环，别的业务目录只能引它的 `mock.ts`；B 要知道谁引用了自己（删除前），在 B 里导出 `references()`（如 `warehouseRefs`），A 用 `add` 登记，B 用 `of(id)` 取到引用方放进删除结果的 `references`。`tests/guard/mock-imports.test.ts` 查。示例管理员自动拥有全部登记过的权限码，示例查阅员拥有全部 `*:*:view`，示例无权用户什么都没有；能不能维护按登记的维护权限码判断（项目岗位是 `PERM.edit`），不改示例账号 |

路由表、权限名称、契约、模拟接口都自动收集；路径、名称、权限码重名由 `pnpm check` 报出来。全部应用按业务目录的路径排序，用例不要假定哪个应用排第一。

| 页面模式 | 规格 | 样板 | 现状 |
|---|---|---|---|
| 表内编辑档案（可带主组织、左树） | `defineTableEdit`，`TableEditPattern`（`table-edit/`） | 项目岗位 | 有；不带树、不带组织的写法盲测跑通过（计量单位，没进主干） |
| 列表（查询列表、台账、单据列表） | `defineList`，`ListPattern`（`list/`）；页面自己的对话框放默认插槽 | 列表样例 | 有；候选从接口取、接口分页、删除、按权限码隐藏动作的写法盲测跑通过（费用报销单，没进主干） |
| 整页卡片（档案和单据） | `defineCard`，`CardPattern`（`card/`）；写在 `defineList` 的 `card` 上，和列表在同一个页签 | 单据样例、档案样例 | 有；只有一张明细、候选从接口取、卡片里多选参照、只显示字段的几种样子和从参照带出（`picked`）、动作带权限码、打开时取不到的写法盲测跑通过（出差申请单，没进主干） |

每种模式抄哪张、要自己定什么，见 [docs/pages/](../pages/) 里对应的做法。

## 页面：生成到什么程度

| 级别 | 页面 | 做法 |
|---|---|---|
| A | 档案、字典、树形分类、查询列表、台账、简单申请 | 直接生成 |
| B | 主子表单据、参照选单、对象卡片、待办与审批、批量与导入 | 生成骨架，再填业务；参照选单、待办与审批、批量与导入还没有页面模式，先问 |
| C | 核销、对账、计划矩阵、分析报表 | 写专页，不进页面模式 |

页面模式规划五种：列表、表内编辑档案（可带左树）、整页卡片（档案和单据）、参照、工作台与审批。现在只有前三种（上表），后两种的页面先问，不自己拼。

## 配置与代码的边界

- **进配置**：字段、顺序、显隐、查询条件、校验、参照来源、权限码、动作标识。
- **写代码**：多步临时状态、协调两个数据集、金额分配、拉推单、外部回执。
- 规格用带类型的 TS 写，不做 JSON 低代码引擎。接口直接引用 orval 生成的函数，不写字符串。
- 生成文件可重建，人工扩展放独立文件，重复生成不覆盖人工代码。

## 护栏

`pnpm check` 依次跑类型检查、ESLint 与 Stylelint、单测（含护栏回归、路由与权限码唯一）、接口重新生成无漂移。

推送 main 时 `.githooks/pre-push` 自动跑 `pnpm check`、`pnpm build`、`pnpm e2e`，不过就推不上去；它要求工作区干净、要推的就是当前检出的提交。`pnpm install` 会启用它，不要用 `--no-verify` 绕过。没有上 CI 平台（用户 2026-11-25 定）。

| 拦下 | 改用 | 放行的位置 |
|---|---|---|
| `vxe-table` 及其配套包、`<vxe-*>` | `DataTable` / `EditTable` | `src/shared/ui/` |
| `ElMessage`、`ElMessageBox`、`ElNotification`、`$message` 一类 | `toast` / `confirm` / `confirmWithReason` / `alertError` | `feedback.ts` |
| `el-table` | `DataTable` / `EditTable` | 无 |
| `el-input-number` | `AmountInput` | 无 |
| 颜色值（脚本、模板、`<style>`、`.css`） | CSS 变量 | `src/theme/` |
| 动画时长、`animate()` | `--app-dur-*` | `src/theme/` |
| `localStorage`、`sessionStorage` 等浏览器存储 | 接口；登录态和偏好归 `src/app/` | `src/app/` |
| `fetch`、`axios` 一类裸请求，`request()` | orval 生成的函数 | `src/api/http.ts` |
| Options API、`this`、Vue 2 写法、`.js` / `.tsx` | `<script setup lang="ts">` | 无 |
| 第二套 UI 库、没登记的组件 | Element Plus 和封装 | 无 |

- 以上对整个 `src/` 生效。业务目录再加两条：引入用白名单，注释关不掉规则。`mock.ts` 的白名单多一个 `msw`，能引 `@/mocks/kit`；业务目录里 `mock.ts` 以外的文件不能引 `mock.ts` 和 `@/mocks`。
- 清单只在 `lint/guard.js`、`lint/page-structure.js` 和 `stylelint.config.js`。业务目录要用新包、新组件，或专页要放行，先问用户，再改白名单。
- 误报就改清单，并在 `tests/guard/` 加一个样例；现有代码违规就改代码，不放宽规则。
- 页面用例覆盖：正常、空、403、字段错、版本冲突、重复点击、批量部分失败；金额覆盖零、负数、不同精度、含税尾差。
- `examples/`（样页原型）和 `element-theme/`（对比页）不在检查范围。

### 页面规则

业务目录和样例页另守下表。页面只填字段、列、动作和接口，外观由公共封装给；缺什么先补封装。

| 拦下 | 改用 |
|---|---|
| 没登记的 `el-*`，原生的标题、表格、按钮、输入框 | 公共封装；登记的在 `lint/guard.js` 的 `PAGE_COMPONENTS` |
| `<style>`、`.css`、`style`、不是 `app-` 开头的 class、`v-html` | 公共封装 |
| `*Page.vue` 没有标题行 | 页面模式（`*Pattern`）；或 `PageHeader`、`BillPage`，最外层是 `app-page` |
| 两个实心主按钮、彩色按钮、逐个设大小和形状 | 一个主按钮，其余普通按钮 |
| “暂存”“确定”“确认” | 保存、保存新增、保存提交，或具体动作 |
| 表格单元格里的裸按钮 | `ActionBar` |
| 按状态判断能不能做、写死的权限码 | `allowedActions`、`PERM` |
| `useRouter`，`useQueryClient`、`QueryClient` | 条件进地址写规格的 `url`；别处改了数据，列表切回页签自己重新查 |
| “暂无数据”、`el-empty`、`el-result` | `<EmptyHint />`（不传标题就是“暂无数据”） |
| `Number()`、`parseFloat`、`toFixed`、一元 `+` | `src/shared/money/amount.ts`；页码用 `Number.parseInt(x, 10)` |
| `toLocaleString` 一类、`Intl` | 日期按接口给的字符串显示；要今天的日期（新增时的默认值）用 `src/shared/date/today.ts` 的 `today()` |

- `tests/e2e/page-standard.spec.ts` 按 1366、1920、2560 三种宽度，把全部应用里的页面逐个打开量：标题行、主按钮、行高、按钮高、字号字重、横向溢出、占位文字。新页面登记了路由就自动进来。
- 和参照比对齐用 `tests/visual/ref-compare.ts`，不进 `pnpm check`，手动跑：`pages` 把原型和我们的同一页按 2559×1215 截图、按文字配对列出位置和样式的差；`rows` 对参照截图逐行扫灰度，找横线和文字行（JPEG 有 ±1～2px 误差）。原型和参照截图不一致时按参照截图。
- 拦不住：普通下拉冒充参照；在脚本里按状态算好再传给按钮；编辑中、对话框打开后的样子（巡检只看刚打开的页面）。
