# 参照原型

照 YonBIP 演示站截图做的设计稿，用户 2026-11-25 通过。尺寸、配色、字号以这里为准，数值已经迁进 `src/theme/` 和 `docs/standards/`。

**这是设计稿，不是代码样板。** 它自己写样式、用 `r-` 开头的类、不走护栏（`examples/` 不在检查范围）。写页面照 `src/samples/` 和 `src/features/` 里的页面，不要抄这里的代码。

## 和正文不一致的三处

样子定稿时定了按正式工程和正文，原型没跟着改。分页、空态后来已改成跟原型一样（`PagerBar`、“暂无数据”），不再算不一致：

| 原型里 | 按这个 |
|---|---|
| 操作列固定三个链接：修改、删除、更多 | 最多平铺 2 个，多出来的才进“更多”（[list.md](../../docs/standards/list.md)，`ActionBar`） |
| 空值单元格留空 | 显示 `—`（[visual.md](../../docs/standards/visual.md)） |
| 表内编辑的按钮叫“新增”（工程变更原因） | 叫“增行”（[form.md](../../docs/standards/form.md)） |

空态：正式工程用 `EmptyHint`，不传标题就是“暂无数据”；出错、无权写原因，在用上级的写明用的是谁的（[list.md](../../docs/standards/list.md#空态)）。
