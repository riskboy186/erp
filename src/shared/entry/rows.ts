// 表内编辑和单据明细共用的行工具。
import { refItemOf } from '@/shared/ui/edit-table/refCells'
import type { EditColumn, EditError, EditRow } from '@/shared/ui/edit-table/types'
import { refText } from '@/shared/ui/refs'

/** 一行去掉 id。EditRow 带索引签名，用 Omit 会把具名字段一起丢掉 */
export type RowValues<Row extends EditRow> = { [K in keyof Row as K extends 'id' ? never : K]: Row[K] }

/** 冲突对比时一格显示什么 */
export function cellText<Row extends EditRow>(column: EditColumn<Row>, values: RowValues<Row> | Row): string {
  const value = (values as Record<string, string | boolean | null>)[column.key]
  if (typeof value === 'boolean') return value ? '是' : '否'
  // 参照格写“编码 名称”；还不知道名称的先写 id
  if (column.kind === 'ref' && column.ref && value) {
    const item = refItemOf(column.ref, value)
    return item ? refText(item) : value
  }
  return column.options?.find((o) => o.value === value)?.label ?? value ?? ''
}

/** 按行、再按列的先后排 */
export function sortErrors<Row extends EditRow>(errors: EditError[], columns: EditColumn<Row>[]): EditError[] {
  const order = columns.map((c) => c.key as string)
  return errors.sort((a, b) => a.rowNo - b.rowNo || order.indexOf(a.key) - order.indexOf(b.key))
}

/* ---------- 前端校验：什么时候查哪一格（form.md“校验”） ---------- */

const isEmpty = (v: unknown) => v === null || v === undefined || v === ''

/** 这一行的这一格能不能改：不能改的不查，用户改不了它 */
export function editableIn<Row extends EditRow>(column: EditColumn<Row>, row: Row): boolean {
  return typeof column.editable === 'function' ? column.editable(row) : !!column.editable
}

/** 这一行的这一格是不是必填：函数按行算；开关总有值，不算 */
export function requiredIn<Row extends EditRow>(column: EditColumn<Row>, row: Row): boolean {
  if (column.kind === 'switch') return false
  return typeof column.required === 'function' ? column.required(row) : !!column.required
}

/** 一格的错：必填、列的 validate（能看整行，跨列校验写在这里）；没错返回 null */
export function cellError<Row extends EditRow>(column: EditColumn<Row>, row: Row): string | null {
  if (!editableIn(column, row)) return null
  const value = row[column.key] as string | boolean | null | undefined
  if (requiredIn(column, row) && isEmpty(value)) return `${column.label}不能为空`
  return column.validate?.((value ?? null) as string | null, row, undefined) ?? null
}

/** 整表的错：保存前查一遍，没碰过的空必填格到这时才报 */
export function tableErrors<Row extends EditRow>(rows: Row[], columns: EditColumn<Row>[]): EditError[] {
  const errors: EditError[] = []
  rows.forEach((row, i) => {
    for (const c of columns) {
      const message = cellError(c, row)
      if (message) errors.push({ rowId: row.id, rowNo: i + 1, key: c.key, label: c.label, message })
    }
  })
  return sortErrors(errors, columns)
}

/**
 * 改了一格之后，这一行的错怎么变：
 * 1. 改的这一格重查；服务端报的错前端查不了，改了就清；
 * 2. 同一行别的格子：错正显示着的重算，改对了就消；没显示的，格子里有值才当场报（开关总有值），空着的等离开那一格或保存；
 *    服务端报在别的格子上的错不动。
 */
export function recheckRow<Row extends EditRow>(errors: EditError[], row: Row, rowNo: number, changed: string, columns: EditColumn<Row>[]): EditError[] {
  const mine = new Map(errors.filter((e) => e.rowId === row.id).map((e) => [e.key, e]))
  const next: EditError[] = errors.filter((e) => e.rowId !== row.id)
  for (const c of columns) {
    const shown = mine.get(c.key)
    if (c.key !== changed && shown?.server) {
      next.push(shown)
      continue
    }
    const check = c.key === changed || !!shown || !isEmpty(row[c.key])
    const message = check ? cellError(c, row) : null
    if (message) next.push({ rowId: row.id, rowNo, key: c.key, label: c.label, message })
  }
  return sortErrors(next, columns)
}
