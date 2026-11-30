// 单据的一张明细：增行、删行、复制行、校验、行级错误、冲突对比。行放在表单里，跟着整张单据一起保存。
import { reactive, ref } from 'vue'
import type { FieldError } from '@/api/http'
import type { ConflictGroup } from '@/shared/ui/ConflictDialog.vue'
import { toast } from '@/shared/ui/feedback'
import type { EditColumn, EditError, EditRow } from '@/shared/ui/edit-table/types'
import { cellError, cellText, recheckRow, sortErrors, type RowValues } from './rows'

/** useEntryBill 认得的样子 */
export interface EntryLines {
  key: string
  /** 填过的行：增了行但一个字没填的不算 */
  filled: () => unknown[]
  commit: () => void
  validate: () => Promise<boolean>
  /** 返回有没有错可以聚焦 */
  focusFirst: () => Promise<boolean>
  place: (errors: FieldError[]) => FieldError[]
  compare: (mine: unknown, latest: unknown) => ConflictGroup[]
  reset: () => void
}

/** EditTable 暴露出来的 */
export interface LinesTable {
  validate: () => Promise<EditError[]>
  focusCell: (rowId: string, key: string) => Promise<void>
  clearSelection: () => Promise<void>
  commit: () => void
}

export interface EntryLinesOptions<Row extends EditRow> {
  /** 明细的名称，例如“变更明细” */
  label: string
  columns: () => EditColumn<Row>[]
  /** 增行时的默认值；能用到已有的行，例如排行号 */
  blank: (rows: Row[]) => RowValues<Row>
  table: () => LinesTable | null | undefined
  /** 复制行要改掉的：来源占用、审批与结算结果 */
  onCopy?: (values: RowValues<Row>, rows: Row[]) => Partial<RowValues<Row>>
  /** 至少几行 */
  min?: number
  /** 聚焦之前先露出来：切页签、展开 */
  reveal?: () => void | Promise<void>
}

type LineKey<T, Row> = { [K in keyof T]: T[K] extends Row[] ? K : never }[keyof T] & string

export function useEntryLines<Row extends EditRow, T extends object>(
  bill: { form: T; attachLines: (lines: EntryLines) => void },
  key: LineKey<T, Row>,
  options: EntryLinesOptions<Row>,
) {
  const errors = ref<EditError[]>([])
  /** 整张明细的错误，例如至少要一行 */
  const notice = ref('')
  /** 这次新增的行：临时号 → 刚增出来的样子；复制来的没有“没填过”一说，记空 */
  const fresh = new Map<string, string>()
  let seq = 0

  const rows = () => bill.form[key] as unknown as Row[]
  const valuesOf = (row: Row): RowValues<Row> => {
    const { id: _id, ...values } = row
    return values as unknown as RowValues<Row>
  }
  const snapshot = (row: Row) => JSON.stringify(valuesOf(row))

  /* ---------- 行 ---------- */

  function push(values: RowValues<Row>, untouched: boolean): Row {
    const row = reactive({ ...values, id: `new-${key}-${++seq}` } as unknown as Row) as Row
    fresh.set(row.id, untouched ? snapshot(row) : '')
    rows().push(row)
    notice.value = ''
    return row
  }
  async function add(): Promise<Row> {
    const row = push(options.blank(rows()), true)
    const first = options.columns().find((c) => (typeof c.editable === 'function' ? c.editable(row) : c.editable))
    await options.reveal?.()
    if (first) await options.table()?.focusCell(row.id, first.key)
    return row
  }
  function remove(ids: string[]) {
    ;(bill.form as Record<string, unknown>)[key] = rows().filter((r) => !ids.includes(r.id))
    for (const id of ids) fresh.delete(id)
    const no = new Map(rows().map((r, i) => [r.id, i + 1]))
    errors.value = errors.value.filter((e) => !ids.includes(e.rowId)).map((e) => ({ ...e, rowNo: no.get(e.rowId) ?? 0 }))
    // 校验可能看别的行（同一张里不能重复）：删了行，别的行显示着的错重算
    recheckShown()
  }
  /** 复制出来的行排在最后，是全新的行 */
  function copy(source: Row[]) {
    for (const r of source) {
      const values = valuesOf(r)
      push({ ...values, ...options.onCopy?.(values, rows()) }, false)
    }
  }
  /** 改了一格：这一格重查，同一行的跨列校验跟着变（规则见 recheckRow）；校验可能看别的行，别的行显示着的错也重算 */
  function onChange(rowId: string, column: string) {
    const at = rows().findIndex((r) => r.id === rowId)
    const row = rows()[at]
    if (row) errors.value = recheckRow(errors.value, row, at + 1, column, options.columns())
    recheckShown()
  }

  /** 显示着的错（服务端报的除外）重算，改对了就消；没显示的等离开那一格或保存。列的 validate 能看表头、别的行，表头或别的行一改就要重算 */
  function recheckShown() {
    const columns = new Map(options.columns().map((c) => [c.key as string, c]))
    errors.value = errors.value.flatMap((e) => {
      if (e.server) return [e]
      const row = rows().find((r) => r.id === e.rowId)
      const column = columns.get(e.key)
      const message = row && column ? cellError(column, row) : null
      return message ? [{ ...e, message }] : []
    })
  }

  /* ---------- 校验和服务端错误 ---------- */

  async function validate(): Promise<boolean> {
    errors.value = (await options.table()?.validate()) ?? []
    notice.value = rows().length < (options.min ?? 0) ? `${options.label}至少要有 ${options.min} 行` : ''
    if (notice.value) toast.warning(notice.value)
    return errors.value.length === 0 && notice.value === ''
  }
  async function focusFirst(): Promise<boolean> {
    const first = errors.value[0]
    if (!first && !notice.value) return false
    await options.reveal?.()
    if (first) await options.table()?.focusCell(first.rowId, first.key)
    return true
  }
  function place(list: FieldError[]): FieldError[] {
    const columns = new Map(options.columns().map((c) => [c.key as string, c]))
    const found: EditError[] = []
    const rest: FieldError[] = []
    for (const f of list) {
      const rowNo = f.rowId ? rows().findIndex((r) => r.id === f.rowId) + 1 : 0
      const column = columns.get(f.field)
      if (f.rowId && rowNo > 0 && column) found.push({ rowId: f.rowId, rowNo, key: f.field, label: column.label, message: f.message, server: true })
      else if (!f.rowId && f.field === key) notice.value = f.message
      // 指到行但指不到列的，写明是哪一行
      else rest.push(rowNo > 0 ? { ...f, message: `${options.label}第 ${rowNo} 行：${f.message}` } : f)
    }
    errors.value = sortErrors(found, options.columns())
    return rest
  }

  /* ---------- 版本冲突 ---------- */

  function compare(mineList: unknown, latestList: unknown): ConflictGroup[] {
    const mine = mineList as Row[]
    const latest = (latestList ?? []) as Row[]
    const fields = (a: Row | undefined, b: Row | undefined) =>
      options
        .columns()
        .filter((c) => c.editable)
        .map((c) => ({ label: c.label, mine: a ? cellText(c, a) : '', latest: b ? cellText(c, b) : '' }))
    return [
      ...mine.flatMap((r, i): ConflictGroup[] => {
        const title = `${options.label}第 ${i + 1} 行`
        const theirs = latest.find((x) => x.id === r.id)
        if (theirs) return snapshot(theirs) === snapshot(r) ? [] : [{ title, fields: fields(r, theirs) }]
        return [{ title, fields: [], note: fresh.has(r.id) ? '你新增的，最新数据里没有' : '已被别人删除' }]
      }),
      ...latest.flatMap((r, i): ConflictGroup[] =>
        mine.some((x) => x.id === r.id) ? [] : [{ title: `${options.label}最新数据第 ${i + 1} 行，你这边没有`, fields: fields(undefined, r) }],
      ),
    ]
  }

  function reset() {
    errors.value = []
    notice.value = ''
    fresh.clear()
  }

  bill.attachLines({
    key,
    filled: () => rows().filter((r) => fresh.get(r.id) !== snapshot(r)),
    commit: () => options.table()?.commit(),
    validate,
    focusFirst,
    place,
    compare,
    reset,
  })

  return { errors, notice, add, remove, copy, onChange, recheckShown, isNew: (id: string) => fresh.has(id) }
}
