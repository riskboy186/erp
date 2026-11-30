import type { InjectionKey } from 'vue'
import type { RefColumn, RefItem, RefLoader, RefNode, RefRow } from '../refs'

export type EditKind = 'text' | 'code' | 'amount' | 'quantity' | 'date' | 'select' | 'switch' | 'ref'

/**
 * 参照格的候选，写法和卡片的参照字段一样：树型给 nodes（写死的，或取数函数，只调一次），列表型给 load 分页取、lookup 按 id 补名称。
 * 写成一个常量放在列上：同一个对象记着见过的名称，浏览、编辑、冲突对比都用它。
 */
export interface RefSource {
  nodes?: RefNode[] | (() => Promise<RefNode[]>)
  load?: RefLoader
  lookup?: (ids: string[]) => Promise<RefItem[]>
  /** 列表型：除了编码和名称还要看的列 */
  columns?: RefColumn[]
  /** 候选范围，例如“当前组织的物料” */
  scope?: string
}

/** 这一行某个参照格选中的那一项，带着候选的全部属性；还不知道（没取到）是 undefined */
export type PickedCell<Row extends EditRow> = <T extends RefItem = RefRow>(key: Extract<keyof Row, string>) => T | undefined

export interface SelectOption {
  value: string
  label: string
}

/** 明细行必须有稳定 ID；字段值是字符串或 null（金额、数量也是），开关是布尔 */
export type EditValue = string | boolean | null
export type EditRow = { id: string } & Record<string, EditValue>

/**
 * 一列。Card 是 validate 第三个参数的类型：整页卡片的明细是表单和打开的那张（card/spec.ts 的 LineCard），表内编辑没有。
 */
export interface EditColumn<Row extends EditRow = EditRow, Card = unknown> {
  key: Extract<keyof Row, string>
  label: string
  /** ref 是参照格：值是一个 id，格子里显示名称，单选；空格子回车、点格子打开弹层，有值回车到下一格 */
  kind: EditKind
  width?: number
  minWidth?: number
  fixed?: 'left' | 'right'
  /** 不写即只读；函数用于“按行决定能不能改” */
  editable?: boolean | ((row: Row) => boolean)
  /**
   * 必填：没填时报“××不能为空”，能改时表头带星。写函数就是按行必填，例如 (row) => row.batch；表头不带星，报错照常。
   * 开关列总有值，写了也不管、不带星。
   */
  required?: boolean | ((row: Row) => boolean)
  /** amount / quantity 的小数位 */
  scale?: number
  maxInteger?: number
  allowNegative?: boolean
  options?: SelectOption[]
  /** 开关列浏览时显示的文字，依次是真、假；默认“是 / 否” */
  switchText?: [on: string, off: string]
  /** 录入长度上限 */
  maxLength?: number
  /** 默认不显示，在列设置里可以加回来 */
  hidden?: boolean
  /** 参与合计 */
  total?: boolean
  /**
   * 返回错误文案，合法返回 null。能看整行，跨列校验写在这里。
   * 整页卡片的明细还能看第三个参数 card：表单 form 和打开的那张 record（新增时没有），例如替代物资不能是自己：
   * (v, row, card) => (v && v === card.record?.id ? '不能用自己替代自己' : null)。表头改了，明细里显示着的错跟着重算，空着的等保存。
   * 表内编辑没有 card。
   */
  validate?: (value: string | null, row: Row, card: Card) => string | null
  /** ref 列的候选 */
  ref?: RefSource
  /**
   * 只显示、不录入的列，值从这一行别的格子算：从参照带出的（物料的规格、单位）用 picked 取那个参照格选中的一项，
   * 例如 (row, picked) => picked<Material>('material')?.spec ?? ''。不提交，不写 editable，和卡片 show 的 picked 一个思路。
   */
  show?: (row: Row, picked: PickedCell<Row>) => string
}

export interface EditError {
  rowId: string
  /** 从 1 开始的行号，用于“第 8 行·申请金额” */
  rowNo: number
  key: string
  label: string
  message: string
  /** 服务端报的（如编码重复）：前端查不了，改了那一格就清，改别的格子不动 */
  server?: boolean
}

export interface CellChange<Row extends EditRow = EditRow> {
  row: Row
  key: Extract<keyof Row, string>
  value: EditValue
  previous: EditValue
}

/** 正在编辑的单元格向表格登记自己，表格统一控制提交和取消 */
export interface CellEditor {
  /** 把现在填的写回行里；之后还能接着填，再提交一次 */
  commit(): void
  cancel(): void
  /** 浮层是否展开，展开时 Esc 先关浮层 */
  isPopupOpen(): boolean
  /** 展开的下拉正在用回车选项；日期框键入后也会展开面板，但回车仍应确认并前进 */
  ownsEnter(): boolean
  /** 焦点在这一格里 */
  hasFocus(): boolean
}

export interface EditTableContext {
  register(editor: CellEditor): void
  unregister(editor: CellEditor): void
  write(row: EditRow, key: string, value: EditValue): void
}

export const editTableKey: InjectionKey<EditTableContext> = Symbol('app-edit-table')
