# 做法：查询列表

**适用**：查询列表、台账、单据列表，只查询、只做动作，不在这个页签里打开卡片（list.md）。要在同一个页签里新增、修改、打开卡片的，列表部分也照这份写，再按 [card.md](card.md) 加卡片。

## 抄哪张

| 要抄的 | 照哪个 |
|---|---|
| 规格：查询条件、状态页签、列、合计、动作、删除 | `src/samples/ListSample.vue`，只写 `defineList` 规格和一行 `<ListPattern :spec="spec" />` |
| 路由、权限码 | `src/features/project/role/route.ts` |
| 接口和模拟数据 | `src/features/project/role/api.yaml`、`src/features/project/role/mock.ts` |
| 用例 | `tests/e2e/list-sample.spec.ts` |

样例的 `list`、`run` 直接筛本地数据（`src/samples/data.ts`），因为样例页不走接口。真实页面不能这样：`list`、`remove.run` 调 `pnpm gen:api` 生成的函数，数据放 `mock.ts`。

规格每一项的写法在 `src/shared/patterns/list/spec.ts` 的注释里。

## 要自己定的

- **主组织条件**：写成必填的 `ref`，带 `fx`；打开时没有主组织，模式不调 `list`。
- **候选从哪来**：组织、部门、人员从接口取。树型给 `nodes` 一个取数函数；列表型给 `load` 分页取，再给 `lookup` 按 id 补名称（换查询方案、从地址打开时要显示名称）。项目组织、部门、员工有公共参照，用 `src/shared/patterns/commonRefs.ts`，一行接上：`nodes: orgTree('project')`、`nodes: deptTree()`、`...employeeRef()`；部门负责人用 `picked` 取 `managerName`（样板：项目立项申请的申请部门）。别的组织类型、别的档案先写在自己的 `api.yaml` 里，路径放在自己的资源下面。
- **固定几项的条件**（物资类别、供应商状态这类不会增减的）：写 `kind: 'select'` 和 `options`，多选加 `multiple`、默认条件写 `[]`，是下拉不是弹层；从档案取、会增减的才用 `ref`（样例：档案样例高级查询里的供应商状态）。
- **哪些条件进地址**：写了 `url` 才进；账号、证件号这类不写。
- **状态页签**：只写业务阶段，打开时停在哪个（`default`）照参照站那个应用；各阶段的条数由 `list` 返回的 `counts` 给。
- **动作**：
  - 哪一行能做什么只看接口返回的 `allowedActions`，`mock.ts` 按状态、权限算出来：没有权限的动作不返回，用户看不到；有权限、但这一行的状态不让做的给 `allowed: false` 和 `reason`，例如“已审核的不能修改”。
  - 动作名是字符串，和 `rowActions` 对上。常用的：`edit` 修改、`delete` 删除、`enable` 启用、`disable` 停用、`submit` 提交、`recall` 收回、`approve` 审批。
  - 新增和标题行动作按权限码隐藏，写 `permission`。
  - 删除写 `remove`，不进 `run`；`remove.run` 的第二个参数是模式生成的幂等标识，放进请求头 `Idempotency-Key`。被引用删不掉的，逐行结果里原因写 `message`（“已被领料单引用，不能删除”），引用方（单号）放 `references`，不要写进 `message`：模式一行一个列出来，只删一行、有 `setEnabled`、这一行能停用时给“改为停用”（样例：档案样例的 GYS00001）。
  - 档案列表操作列的启用、停用写 `setEnabled`，不进 `run`：停用先确认，提示、幂等标识、重新查由模式做。
  - 标题行和操作列同名的动作都进同一个 `run`，只想让一处真做就起不同的名字。
  - 提交、收回这类其余写操作写在 `run` 里：第三个参数是模式生成的幂等标识，放进请求头；成功了自己提示（“已提交 2 条”）并返回 `true`。出错直接抛，由模式提示“没有提交成功”（按钮名）、列出接口给的 `references` 并重新查，页面不自己弹错，也不引 `useSubmit`（护栏拦）。样例：单据样例的提交、收回。
- **数量列**：现存量、订单数量这类写 `kind: 'quantity'` 和 `scale`（小数位），合计也按它；`count` 只用于附件个数、条数这种整数，`amount` 只用于钱。
- **金额的币种**：先按单币种做，列头写“（CNY）”，需求没给币种就写本位币，例如“总价税合计（CNY）”（visual.md“金额”）。
- **有明细的单据列表**：写 `views: true`，照参照站一定要有“主表显示 / 主子表显示”。

## 容易漏的

- 文字条件框的 `name` 是 `query-键名`，用例按它找。
- 用例别假定自己的应用排第一（engineering.md“加一个页面”）。
- 同样的提示会合并，用例等提示出现就往下走，不要等它消失。
