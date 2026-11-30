// 列表的规格：页面只写查询条件、列、动作和接口，标题行、查询区、查询方案、状态页签、表格、合计、分页、空态、条件进地址都由 ListPattern 给。
// 适用：查询列表、台账、单据列表（list.md）。样板见 src/samples/ListSample.vue；带整页卡片的见 BillSample.vue、ArchiveSample.vue。
import type { RowResult } from '@/api/generated/model'
import type { PermissionCode } from '@/app/permissions'
import type { Card } from '../card/spec'
import type { DataColumn } from '@/shared/ui/columns'
import type { RefColumn, RefItem, RefLoader, RefNode } from '@/shared/ui/refs'
import type { StatusTone } from '@/shared/ui/StatusTag.vue'

/** 接口返回的一行：要有 id；有操作列时，每个动作能不能做看 allowedActions（接口没返回的动作不显示） */
export interface ListRecord {
  id: string
  allowedActions?: { action: string; allowed: boolean; reason?: string }[]
}

/** 和查询条件一起交给 list：选中的状态页签（“全部”时不传）、第几页、每页几条、勾没勾“显示停用” */
export interface ListPage {
  status?: string
  page: number
  size: number
  /** 有 showDisabled 时才传 */
  disabled?: boolean
}

export interface ListResult<Rec> {
  /** 这一页的行 */
  list: Rec[]
  /** 符合条件的总条数（按选中的状态页签） */
  total: number
  /** 各状态的条数，按当前条件、不管选的哪个页签；键是 status.tabs 的 key */
  counts?: Record<string, number>
}

/** Q 里值是 V 类型的键 */
type KeyOf<Q, V> = { [K in keyof Q]-?: Q[K] extends V ? K : never }[keyof Q] & string

interface FieldBase {
  /** 占位文字，也是高级查询里的标签、缺必填时的提示，例如“订单编号” */
  label: string
  /** 写进地址时的参数名，例如 org；不写就不进地址。账号、证件号等敏感条件不写 */
  url?: string
  /** 只在高级查询里，不放查询行；key 也要写进 query.advanced */
  advancedOnly?: boolean
}

/** 查询条件。不写标签，用占位文字；必填的排最前，星号在框内最左（list.md“查询”） */
export type QueryField<Q> =
  /** 文字：框的 name 是 query-键名，和同一页签里卡片的同名字段错开 */
  | (FieldBase & { kind: 'text'; key: KeyOf<Q, string> })
  /** 日期范围：占位是“××起”“××止” */
  | (FieldBase & { kind: 'dates'; key: KeyOf<Q, string[] | null>; required?: boolean })
  /** 参照：值是一个 id，或多选时的 id 数组 */
  | (FieldBase & {
      kind: 'ref'
      key: KeyOf<Q, string | string[]>
      required?: boolean
      /** 后面带“fx”（按公式取值）：照参照站，主组织条件带 */
      fx?: boolean
      /** 候选范围，例如“有权查看的采购组织” */
      scope?: string
      /** 树型的候选：写死的，或从接口取（打开页面时取一次） */
      nodes?: RefNode[] | (() => Promise<RefNode[]>)
      /** 列表型的候选，分页取 */
      load?: RefLoader
      /** 列表型：除了编码和名称还要看的列 */
      columns?: RefColumn[]
      /** 列表型：按 id 取名称。换查询方案、从地址打开时，没在弹层里选过的也要显示名称；弹层里查到过的模式记着，没见过的才调它 */
      lookup?: (ids: string[]) => Promise<RefItem[]>
      /** 树型多选：弹层里有“包含下级” */
      withChildren?: boolean
    })
  /**
   * 固定几项的下拉，例如物资类别、供应商状态：值是选项的 value，多选（multiple）时是数组，默认条件写 '' 或 []。
   * 从档案取的（会增减的）用 ref，不写死成下拉。
   */
  | (FieldBase & { kind: 'select'; key: KeyOf<Q, string | string[]>; options: { value: string; label: string }[]; multiple?: boolean })
  /** 勾选条件，例如“需要我处理的单据” */
  | (FieldBase & { kind: 'check'; key: KeyOf<Q, boolean> })

/** 表格的列：在 DataTable 的列上加两种格子 */
export type ListColumn<Rec> = DataColumn<Rec> & {
  /** 这一格是链接（单号打开卡片、附件个数打开附件）；文字取 text，没有文字时格子空着。写 'open' 和双击一样：有 card 就打开卡片 */
  link?: ((row: Rec) => unknown) | 'open'
  /** 这一格是状态标签 */
  tag?: (row: Rec) => { tone: StatusTone; text: string }
}

export interface ListAction {
  action: string
  label: string
  /** 要选中几行才能点：some 至少一行（删除、提交、打印），one 正好一行（联查、追溯）；不写就不用选 */
  needs?: 'some' | 'one'
  /** 下拉里的动作 */
  menu?: { action: string; label: string }[]
  /** 有 menu 时：按钮本身做 action，箭头展开下拉（提交、打印）；不写就是点开下拉（辅助功能、联查） */
  split?: boolean
  /** 当前用户没有这个权限码就不显示，例如查阅员看不到删除、提交；用 route.ts 的 PERM */
  permission?: PermissionCode
}

/** 标题、图标、颜色不在这里写，取自路由的 meta，只写一处 */
export interface ListSpec<Rec extends ListRecord, Q extends object> {
  /** 记住列设置、查询方案用的名字，全局唯一 */
  tableKey: string
  query: {
    /** 默认条件：“快速查询”方案、清空条件都回到它。必填而这里给不出的（如主组织），清空时保留当前值 */
    blank: () => Q
    /** 查询行的条件，按顺序 */
    fields: QueryField<Q>[]
    /** 高级查询里的条件，写 fields 里的 key；不写就没有高级查询 */
    advanced?: string[]
  }
  /** 状态页签：有业务阶段的列表才有。只写各阶段，“全部”由模式加在最后 */
  status?: {
    tabs: { key: string; label: string }[]
    /** 打开时选哪个，不写是“全部”；照参照站那个应用 */
    default?: string
  }
  /** 页签行右侧的“主表显示 / 主子表显示”：有明细的单据列表都要写（照参照站），别的列表不写 */
  views?: boolean
  /** 标题后面“显示停用”勾选框的文字，例如“显示停用”：档案列表才有。勾了立即重新查，list 收到 disabled */
  showDisabled?: string
  columns: ListColumn<Rec>[]
  /** 合计行：本页合计这几列（金额、数量），小数位跟列的 scale；count 列按整数 */
  sum?: Extract<keyof Rec, string>[]
  /**
   * 整页卡片（defineCard）：在同一个页签里打开，返回时列表的条件和位置还在。
   * 有它时新增（自制）打开新的一张，操作列的 edit 打开修改，双击和 link 写 'open' 的格子打开这一张（单据只看，档案能改就改）；
   * 这几个不再交给 run。卡片存好了列表重新查。
   */
  card?: Card
  /** 新增：实心主按钮，排在动作最左。能从来源单生成的写 from，点开是来源菜单，“自制”排第一；没有 permission 这个权限码就不显示 */
  create?: { from?: { action: string; label: string }[]; permission?: PermissionCode }
  /**
   * 删除：标题行的“删除”（先选中行，排在新增后面）和操作列的 delete 都走这里。模式先确认，再按逐行结果提示，删了就重新查。
   * 哪一行能删看 allowedActions 的 delete；选中的行里有不能删的也照样交给接口，由接口逐行写明原因（ux.md“删除与纠正”）。
   * 被引用的：原因写在 message（例如“已被领料单引用”），引用方（单号）放 references，模式一行一个列出来，不要写进 message；
   * 只删一行、又有 setEnabled、这一行能停用时，模式给“改为停用”。
   */
  remove?: {
    /** 一行叫什么，例如“采购订单”：确认框用它 */
    noun: string
    /** 确认框里怎么称呼这一行，例如单号 */
    title: (row: Rec) => string
    /** 没有这个权限码就不显示标题行的“删除” */
    permission?: PermissionCode
    /** 幂等标识由模式生成，放进请求头 Idempotency-Key */
    run: (rows: Rec[], idempotencyKey: string) => Promise<RowResult[]>
  }
  /**
   * 启用、停用：操作列的 enable、disable 走这里，不进 run。停用前模式先确认（停用后新单据选不到，历史单据仍显示原值），
   * 成功了提示“已启用”“已停用”再重新查；出错由模式提示并重新查。档案列表才有，行上能不能做看 allowedActions。
   */
  setEnabled?: {
    /** 一行叫什么，例如“物料”：确认框用它 */
    noun: string
    /** 确认框里怎么称呼这一行，例如“编码 名称” */
    title: (row: Rec) => string
    /** 幂等标识由模式生成，放进请求头 Idempotency-Key */
    run: (row: Rec, enabled: boolean, idempotencyKey: string) => Promise<unknown>
  }
  /** 标题行的其余动作，按 list.md 的顺序写；刷新由模式加在最后 */
  actions?: ListAction[]
  /**
   * 操作列：最多平铺 2 个，其余进“更多”；不写就没有操作列。哪一行能做什么全看接口返回的 allowedActions，不按权限码、不按状态推断：
   * 没有权限的动作接口不返回，用户看不到；有权限、但这一行的状态不让做的，接口给 allowed: false 和 reason，灰着写原因。
   * 动作名是字符串，和接口给的对上；常用的写法见 docs/pages/query-list.md“动作”。启停写 enable、disable，交给 setEnabled。
   */
  rowActions?: { action: string; label: string; danger?: boolean }[]
  /** 查询。条件缺必填时不调 */
  list: (query: Q, page: ListPage) => Promise<ListResult<Rec>>
  /**
   * 做动作。标题行的传选中的行（不用选的传空数组），操作列的传那一行；新增是 create，来源单是它的 action。
   * 标题行和操作列同名的动作都到这里，只想让其中一处真做就起不同的名字（如标题行的批量提交叫 submitSelected）。
   * 返回 true 表示数据变了，模式会清掉勾选、重新查询。抛出的接口错误由模式提示（标题“没有××成功”，××是按钮名，原因下列出引用方）
   * 并重新查询，页面不自己弹错。一个动作没做完，模式不接下一个（防连点）。
   * 提交、收回这类写操作把 idempotencyKey 放进请求头 Idempotency-Key（每点一次模式给一个新的），成功了页面自己提示“已提交”，返回 true。
   */
  run: (action: string, rows: Rec[], idempotencyKey: string) => unknown
  /** 双击一行：打开卡片。有 card 时不用写 */
  open?: (row: Rec) => void
}

/** 只为让 TypeScript 检查规格，原样返回 */
export function defineList<Rec extends ListRecord, Q extends object>(spec: ListSpec<Rec, Q>): ListSpec<Rec, Q> {
  return spec
}
