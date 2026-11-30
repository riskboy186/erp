# 做法：表内编辑档案

**适用**：可编辑字段一行放得下、没有子表和附件的档案，在表格里直接增行、修改，整表一次保存，例如岗位、计量单位、字典（form.md“载体”）。字段多、有子表或附件的档案用 [card.md](card.md)。

## 抄哪张

`src/features/project/role/` 整套四个文件照抄改名，它是唯一一个真实的业务目录：

| 文件 | 照着看什么 |
|---|---|
| `src/features/project/role/ProjectRolePage.vue` | 只写 `defineTableEdit` 规格和一行 `<TableEditPattern :spec="spec" />` |
| `src/features/project/role/route.ts` | 路由、`meta`、`PERM`（查看、维护两个权限码） |
| `src/features/project/role/api.yaml` | 查询、整表保存、启停、删除四个接口，公共结构引用 `openapi/base.yaml` |
| `src/features/project/role/mock.ts` | 示例数据，`allowedActions` 怎么给，按维护权限码判断能不能维护，出错、冲突怎么返回 |

规格每一项的写法在 `src/shared/patterns/table-edit/spec.ts` 的注释里。用例照 `tests/e2e/project-role.spec.ts`。

## 要自己定的

- **主组织、左树**：有主组织写 `org`，有分类树写 `tree`。集团级、不分类的档案两个都不写。
- **能不能维护**：维护权限码登记在 `route.ts`，`mock.ts` 按它给 `canMaintain` 和每行的 `allowedActions`，页面里不判断。
  - 查询结果最外层一定要给 `canMaintain`（不能时加 `reason`），类型上是必填的，照项目岗位的 `ProjectRoleList`。
  - 有树时节点上也给 `canMaintain`，两处都“能”才能增行、修改，照项目岗位。
  - 没有维护权限的，每行的 `allowedActions` 一个都不返回，操作列是空的；有权限、这一行的状态不让做的才给 `allowed: false` 和 `reason`（list.md“操作列”）。
- **从别的档案取值的列**（例如计量单位的单位组）：写 `kind: 'ref'`，候选写成一个常量放在 `ref` 上（树型给 `nodes`，列表型给 `load`、`lookup`、`columns`），格子里存 id、显示名称。要显示参照属性的（规格、单位）加只显示的列，写 `show: (row, picked) => picked('列名')?.属性`。选项固定的仍用 `select`。样例在单据样例的变更明细（物料、规格型号、主计量单位），写法见 `src/shared/ui/edit-table/types.ts`。
- **组织候选**：公共的有项目组织（`getOrgTree`，`type=project`），部门、员工也有公共参照（`src/shared/patterns/commonRefs.ts`）。别的组织类型先写在自己的 `api.yaml` 里，路径放在自己的资源下面，不改 `openapi/base.yaml`。
- **删除被引用**：查列表时不算引用，被引用的行“删除”照常能点；删的时候由删除接口逐行返回原因和 `references`，模式在对话框里一行一个列出来，能停用的给“改为停用”。引用方不写进 `allowedActions` 的 `reason`，`reason` 只写状态不让删的。照项目岗位的 `mock.ts`。
- **幂等标识**：`save`、`setEnabled`、`remove` 的最后一个参数都是模式生成的幂等标识，放进请求头 `Idempotency-Key`；`api.yaml` 里这三个接口都引用 `IdempotencyKey`，照项目岗位。
- **必填**：列上写 `required`；按行必填写函数，例如 `(row) => row.batch`，表头不带星、报错照常。开关列总有值，不写 `required`。
- **编码校验**：长度、字符写在列上（`maxLength`、`validate`）；重复由保存接口按行返回 422。
- **跨列校验**（例如废品库不能计入成本）：写在被报错的那一列的 `validate(value, row)` 里，看 `row` 的别的列。改了别的列，这一格会跟着重算、当场报，不用等保存（form.md“校验”）。

## 容易漏的

- 用例别假定自己的应用排第一（engineering.md“加一个页面”）。
