# 维护基座

改 `src/shared/`、`src/theme/`、`src/app/`、`src/mocks/`、`lint/`、`docs/`、根目录的配置，或者接着做基座的阶段任务时，在 [AGENTS.md](../AGENTS.md) 之外再守这一份。只加业务页面的，守 AGENTS.md 就够。

## 开工前

1. 问派活的人上一步做到哪、哪些没核实。进度和决策记录不放在这个仓库里，开发过程的记录也不提交进来。
2. 新会话用独立 worktree。要用到还没提交的内容才留在主目录，并先告诉用户。
3. 写共享文件前先查有没有别人在写：列出其他会话，看 `git status` 和文件修改时间。发现别人正在改同一批文件，停下来问用户。共享文件：`src/shared/`、`src/theme/`、`src/api/`、`lint/`、`docs/`、根目录的配置。

## 交付前

- `pnpm check` 通过；改了页面或封装，再跑 `pnpm build` 和 `pnpm e2e`。
- 护栏报错就改代码。认为是误报，按 [engineering.md](standards/engineering.md) 的“护栏”改清单。
- 交付说明里写清改了什么、没核实的部分。

## 约定

- 涉及选型、版本、维护状态：联网查 npm、仓库分支、官方公告和后继项目再下结论，只看最后发版日期不算查过。
- 提交、推送、换分支由用户决定。
- 待定项不写进规则、护栏和封装。现在待定、要问业务的：首期做哪几条业务，OA、应收应付的需求；经理岗位唯一的范围是哪一层，不同分类能不能有同名岗位；每个状态能做什么、审批退回给谁、核销撤销的结果；后端接口沿用哪套骨架。
- 本机 `localhost` 连不上，服务统一绑 `127.0.0.1`。
- 结束进程先核对命令行，再按 PID 结束。本机还有别的会话和 Codex 的 node 进程。
- 子目录里的文件不要叫 `claude.md` 或 `agents.md`：Windows 不分大小写，会被当成规则自动载入。
- 参照站指 YonBIP 演示站。布局、操作顺序、动作名、观感跟它，照 `examples/ref-prototype/`（用户 2026-11-25 定），它是设计稿，不抄它的代码，和正文不一致的几处见它的 README；正文写了的按正文；它没有样单的（审批办理、各状态能做什么、核销结果）先问，不猜。
- 不拿参照站的代码、商标、图标、插画和文档原文。微盟和用友文档只当功能参考。

## AI 入口

做页面的人可能用任何一家 AI，入口只有 AGENTS.md。各家读不读它（2026-11-27 查的官方文档）：

| 工具 | 读法 | 本仓库放的 |
|---|---|---|
| Codex、Cursor、VS Code 的 Copilot、Windsurf（Devin Desktop）、Kiro、Qoder、CodeBuddy、Cline、JetBrains AI Assistant | 自动读根目录的 AGENTS.md | 不用另放 |
| Claude Code | 读 CLAUDE.md | `CLAUDE.md`：`@AGENTS.md` |
| Visual Studio 的 Copilot | 只认 `.github/copilot-instructions.md` | 指路文件 |
| Gemini CLI | 默认读 GEMINI.md，支持 `@文件` | `GEMINI.md`：`@AGENTS.md` |
| Trae | 读 AGENTS.md 要在设置里打开；全部规则合计不超过 32K 字节 | `.trae/rules/erp.md`，始终生效 |
| 通义灵码 | 只认 `.lingma/rules`，不解析链接，单个文件不超过 10000 字符 | `.lingma/rules/erp.md`，始终生效 |

- 指路文件只写“先读 AGENTS.md”，不写规则正文。规则改在 AGENTS.md 和 `docs/` 里，指路文件不用跟着改。
- 每种页面模式一份做法，放在 `docs/pages/`，写抄哪张样板、哪些要自己定、盲测里错过的地方；规格每一项的写法留在 `spec.ts` 的注释里，不搬进做法。
- `tests/guard/ai-entry.test.ts` 核对：入口和做法里写到的文件都在；每个 `define*` 规格都有做法；指路文件只指路、不超过各家的上限。新加页面模式，先补做法，否则 `pnpm check` 不过。
- Trae、通义灵码的“始终生效”是照文档写的文件头，没在这两个工具里实测过。
