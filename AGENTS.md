# ERP 前端基座

给 ERP 后台做页面的仓库。规则只有一份：本文件是入口，正文在 `docs/standards/`，同一条规则只在一处写。

- 来加业务页面：看下面“做一个业务页面”。
- 来维护基座本身（改 `src/shared/`、`src/theme/`、`src/app/`、`src/mocks/`、`lint/`、`docs/`、根目录的配置，或者接着做基座的阶段任务）：先读 [docs/maintenance.md](docs/maintenance.md)。

## 做一个业务页面

1. 按页面类型读对应的做法，里面写了抄哪张样板、哪些要自己定、容易错在哪：

   | 页面 | 做法 |
   |---|---|
   | 档案、字典，在表格里直接增行、修改（可带主组织、左树） | [docs/pages/table-edit.md](docs/pages/table-edit.md) |
   | 查询列表、台账、单据列表，不在这个页签里打开卡片 | [docs/pages/query-list.md](docs/pages/query-list.md) |
   | 单据，或字段多、有子表的档案：列表和整页卡片在同一个页签 | [docs/pages/card.md](docs/pages/card.md) |
   | 审批办理、待办、参照选单、批量与导入、核销、对账、报表 | 还没有页面模式。先问给你派活的人，不要自己拼 |

2. 只加这三样：
   - 业务目录 `src/features/<域>/<资源>/` 里的四个文件，各写什么见 [engineering.md](docs/standards/engineering.md) 的“加一个页面”；
   - 端到端用例 `tests/e2e/<域>-<资源>.spec.ts`，要覆盖哪些情况见 engineering.md“护栏”里的“页面用例覆盖”；
   - 写完 `api.yaml` 跑 `pnpm gen:api` 生成的 `src/api/generated/`。它只由命令改，不手改；和别人同时加页面撞了，冲突的文件任取一边，再跑一遍 `pnpm gen:api` 覆盖。
3. 除此之外的文件都不改，现有的用例也不改。缺封装、护栏挡住了你认为该放行的写法、需求和规则对不上：停下来，写明缺什么、为什么，问给你派活的人。
4. 写的过程中只跑自己的用例：`pnpm e2e tests/e2e/<域>-<资源>.spec.ts`，半分钟左右；全量要两分钟，留到交付前跑一次。交付前 `pnpm check`、`pnpm build`、`pnpm e2e` 都通过，端口被占用时设 `E2E_PORT`，几个 worktree 同时跑端到端时设 `E2E_WORKERS`（如 3）少开几个进程。护栏报错就改代码。
5. 交付时在回复里写一段说明，不用另建文件：加了哪些文件、怎么验证的、哪里拿不准、规则哪里让你犹豫过。

## 做什么读什么

| 要做的事 | 先读 |
|---|---|
| 加页面、加封装、装依赖、改护栏、判断代码放哪 | [engineering.md](docs/standards/engineering.md) |
| 列表、标题行、查询、空态 | [list.md](docs/standards/list.md) |
| 录入：表内编辑、整页卡片、对话框 | [form.md](docs/standards/form.md) |
| 单据、明细、树、参照、审批、核销 | [document.md](docs/standards/document.md) |
| 导航、组织、保存提交、删除、批量、导入导出、提示、权限、页签 | [ux.md](docs/standards/ux.md) |
| 颜色、字号、间距、状态、金额日期编码的显示和录入 | [visual.md](docs/standards/visual.md) |
| 动画、浮层开合 | [motion.md](docs/standards/motion.md) |

## 约定

- 沟通、文档、注释用中文。
- 打开页面、起服务都用 `127.0.0.1`，不用 `localhost`。
