// 列按字段类型取对齐和默认宽度（照参照站默认 120、时间 240）。参照站这个应用的某一列不是默认宽时，在列上写 width。依据见 docs/standards/list.md。
import type { InjectionKey, Ref } from 'vue'

/** amount 金额、quantity 数量：右对齐、千分位、按 scale 补零（默认 2）；count 是整数个数（附件、条数） */
export type ColumnKind = 'code' | 'docNo' | 'name' | 'status' | 'enum' | 'amount' | 'quantity' | 'count' | 'org' | 'date' | 'time' | 'user'

export interface DataColumn<Row> {
  key: Extract<keyof Row, string>
  label: string
  kind: ColumnKind
  /** 显示的文字；需要标签、链接时用 cell-<key> 插槽 */
  text?: (row: Row) => string
  /** 金额、数量的小数位，默认 2 */
  scale?: number
  /** 默认不显示，在列设置里可以加回来 */
  hidden?: boolean
  /** 参照站这一列不是默认宽时才写，例如采购订单的组织、单号 160 */
  width?: number
}

export interface ColumnLayout {
  width?: number
  align?: 'left' | 'center' | 'right'
  fixed?: 'left' | 'right'
}

/** 参照站默认每列 120（图 18、0056、0072、图 19、图 10 逐列量的），时间 240 */
export const COLUMN_WIDTH = 120
export const COLUMN_LAYOUT: Record<ColumnKind, ColumnLayout> = {
  code: { width: COLUMN_WIDTH },
  docNo: { width: COLUMN_WIDTH },
  name: { width: COLUMN_WIDTH },
  status: { width: COLUMN_WIDTH },
  enum: { width: COLUMN_WIDTH },
  amount: { width: COLUMN_WIDTH, align: 'right' },
  quantity: { width: COLUMN_WIDTH, align: 'right' },
  count: { width: COLUMN_WIDTH, align: 'right' },
  org: { width: COLUMN_WIDTH },
  date: { width: COLUMN_WIDTH },
  time: { width: 240 },
  user: { width: COLUMN_WIDTH },
}

export const CHECK_WIDTH = 45
export const SEQ_WIDTH = 60
/** 操作列放得下“修改 删除 更多”，照参照站 188 */
export const ACTIONS_WIDTH = 188
/** 列设置的按钮挂在操作列表头；没有操作列时单独占一列 */
export const GEAR_WIDTH = 40

/** 表格行高：宽松 / 适中 / 默认 */
export const DENSITIES = [32, 28, 24] as const
export type Density = (typeof DENSITIES)[number]
export const DEFAULT_DENSITY: Density = 24
export const DENSITY_TEXT: Record<Density, string> = { 32: '宽松', 28: '适中', 24: '默认' }

/** 用户偏好由 src/app 提供；没提供时用默认行高 */
export const densityKey: InjectionKey<Ref<Density>> = Symbol('app-density')

/** 各表显示哪些列，由 src/app 提供；没提供时只在页面里有效 */
export interface ColumnPrefs {
  get(table: string): string[] | undefined
  /** 传 undefined 表示恢复默认 */
  set(table: string, keys: string[] | undefined): void
}
export const columnPrefsKey: InjectionKey<ColumnPrefs> = Symbol('app-column-prefs')
