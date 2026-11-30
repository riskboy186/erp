# 做法：列表加整页卡片

**适用**：所有单据；字段多、有子表或附件的档案（form.md“载体”）。列表和卡片在同一个页签：新增、修改、点单号在这个页签里打开卡片，返回时列表的条件和位置还在。字段一行放得下的档案用 [table-edit.md](table-edit.md)。

## 抄哪张

| 要抄的 | 照哪个 |
|---|---|
| 单据：列表规格加 `card`，表头、分组、明细 | `src/samples/BillSample.vue` |
| 档案：列表规格加 `card`，头几个字段、`section` 里的分组和子表页签 | `src/samples/ArchiveSample.vue` |
| 列表部分 | [query-list.md](query-list.md) |
| 路由、权限码 | `src/features/project/role/route.ts` |
| 接口和模拟数据 | `src/features/project/role/api.yaml`、`src/features/project/role/mock.ts` |
| 用例 | `tests/e2e/bill-sample.spec.ts`（单据和档案都在里面） |

页面只写一个 `defineList`，卡片用 `defineCard` 写好放在它的 `card` 上，模板只有一行 `<ListPattern :spec="spec" />`。

样例和真实页面不一样的地方：

- 样例的 `load`、`save` 和候选用的是本地写死的数据（`src/samples/billData.ts`、`src/samples/archiveData.ts`）。真实页面调 `pnpm gen:api` 生成的函数，数据放 `mock.ts`，候选从接口取。
- 样例新增时的日期是写死的，真实页面用 `today()`。
- 部门带出负责人（`picked`）、申请总金额（`look: 'amount'`）、申请日期默认今天（`today()`）这三样，样板是项目立项申请：`src/features/project/proposal/ProjectProposalPage.vue`，用例 `tests/e2e/project-proposal.spec.ts`。

规格其余各项照 `src/shared/patterns/card/spec.ts` 的注释写。

## 要自己定的

- **单据还是档案**（`kind`）：单据点开是只看，档案能改就直接进修改。
- **主组织**：表头第一个字段，`ref` 写 `main`；没选之前其余置灰。换了它要清掉明细的，写 `clears`。需求没写用哪种组织的，先问（ux.md“组织”）。
- **带出、只显示的字段**：
  - 不进表单、不提交的用 `show`。从参照带出的（部门负责人、开户行）用 `value` 的第三个参数 `picked` 取那个参照选中的一项，不要在页面里另存一份候选。部门、员工用公共参照（`src/shared/patterns/commonRefs.ts` 的 `deptTree()`、`employeeRef()`），部门负责人是 `managerName`。金额写 `look: 'amount'`，下拉、参照的样子写 `look: 'select'`、`look: 'ref'`。
  - 打开已有的一张要显示制单时的值，带出的值不提交：怎么写见 `spec.ts` 里 `show` 的注释。
  - 表单里有、要提交、按条件不能改的字段（例如外部单位时的对应财务组织），用对应的控件加 `filled`。
- **校验**：必填写 `required`；按条件必填写函数，例如开了批次管理才要批号 `required: (f) => f.batch`，条件成立时带星、照样报，不要自己在 `check` 里报“请选择××”（样例：档案样例的注册资金币种、联系人的手机）。开关、勾选框不写 `required`。别的写 `check(form)`，可以看别的字段（例如同行人里不能有申请人），改了别的字段，错会跟着重新校验（这个字段有值的当场报，空着的等保存）。明细的写在列的 `validate(value, row, card)` 上，规则一样：第三个参数 `card` 是表单 `form` 和打开的那张 `record`（新增时没有），要看表头、别的行、是哪一张的都从它取，不要在模块里另存变量，例如替代物资不能是自己 `(v, row, card) => (v && v === card.record?.id ? '不能用自己替代自己' : null)`、同一张里不能重名（样例：单据样例的图纸名称）。列的类型写 `EditColumn<行, LineCard<表单, 接口的一张>>`。
- **默认值**：`blank` 里当天的日期用 `today()`（`src/shared/date/today.ts`），不要自己拼。
- **打开取不到**：`load` 抛出接口错误就行，模式留在列表并提示原因。
- **会进审批的**：写 `submittable`，有“保存提交”；`note` 写在保存按钮旁，例如“保存提交后进入审批”。
- **保存**：`save` 带上 `context` 里的版本号和幂等标识；字段错误用 422 的 `fieldErrors`（明细的带 `rowId`），冲突用 409 的 `latest`，格式见 `spec.ts` 里 `save` 的注释。
- **卡片里的动作**：写在 `actions`，要权限的写 `permission`，在 `run` 里做。
- **有明细的单据列表**：列表规格写 `views: true`，页签行右侧有“主表显示 / 主子表显示”，照参照站，一定要写。
- **档案的启用、停用**：操作列写 `enable`、`disable`，列表规格写 `setEnabled`，确认、提示、幂等标识、重新查由模式做，不进 `run`（样例：档案样例）。
- **数量字段**：写 `kind: 'quantity'` 和 `scale`，不拿 `amount` 凑；明细列同样有 `quantity`。
- **明细里从别的档案取值的列**（物料、仓库）：列写 `kind: 'ref'` 加 `ref` 候选，带出的规格、单位用只显示的列写 `show`，照单据样例的物料（`src/samples/BillSample.vue`）。
- **金额的币种**：先按单币种做，金额的列头和字段名写“（CNY）”，需求没给币种就写本位币，例如“申请总金额（CNY）”。客户答复要多币种时改成逐行显示（visual.md“金额”）。

## 容易漏的

- 卡片里的文字字段和列表的查询条件同名时，列表的框是 `query-键名`，卡片的是键名，用例别找混。
- 金额全用字符串，加总用 `src/shared/money/amount.ts`（`sumAmounts`）。
- 用例别假定自己的应用排第一（engineering.md“加一个页面”）。
