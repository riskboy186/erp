// 整页卡片的规格：页面只写字段、分组、明细和接口，标题行、保存三种、主组织置灰、带出和锁定、分组收起、明细的增删复制和行号、
// 表头联动、校验、服务端错误、版本冲突、离开确认都由 CardPattern 给。适用：其余档案、所有单据（form.md“载体”）。
// 和列表在同一个页签：写在 defineList 的 card 上，新增、修改、点单号由列表模式打开卡片，返回时列表的条件和位置还在。
// 样板见 src/samples/BillSample.vue（单据）、src/samples/ArchiveSample.vue（档案）。
import type { PermissionCode } from '@/app/permissions'
import type { SubmitContext } from '@/shared/entry/useEntryForm'
import type { RowValues } from '@/shared/entry/rows'
import type { EditColumn, EditRow } from '@/shared/ui/edit-table/types'
import type { RefColumn, RefItem, RefLoader, RefNode, RefRow } from '@/shared/ui/refs'
import type { StatusTone } from '@/shared/ui/StatusTag.vue'

/** 打开的一张：要有 id 和版本号 */
export interface CardRecord {
  id: string
  version: number
}

/** 和表单值一起交给 save：修改时有这张的 id，新增时没有；版本号、幂等标识、按的是哪个保存 */
export interface CardSave extends SubmitContext {
  id?: string
}

/** F 里值是 V 类型的键 */
type KeyOf<F, V> = { [K in keyof F]-?: F[K] extends V ? K : never }[keyof F] & string

interface FieldBase<F> {
  /** 标签，也是“请填写××”“请选择××”、冲突对比里的字段名 */
  label: string
  /**
   * 必填：标签带星，没填时提示“请填写××”（文字、金额）或“请选择××”（其余）。
   * 写函数就是按条件必填，例如 (f) => f.batch（开了批次管理才必填）：条件成立时带星、照样报；条件一变，显示着的错跟着重算，空着的等保存。
   * 开关、勾选框总有值，写了也不管。
   */
  required?: boolean | ((form: F) => boolean)
  /**
   * 别的校验：返回错误文字，没错返回空，例如邮箱格式、内部单位要选对应财务组织。
   * 可以看别的字段（例如同行人里不能有申请人）：改了别的字段，这里的错已经显示着的会重新校验，不用再改一次这个字段。
   */
  check?: (form: F) => string | undefined
  /** 带出的：置灰不能改。写函数就是按条件置灰，例如分支字段（外部单位时的对应财务组织）；隐藏的不提交由 save 去掉 */
  filled?: boolean | ((form: F) => boolean)
  /** 保存后不能改：修改时显示文字加锁 */
  locked?: boolean
  /** 占一整行 */
  wide?: boolean
}

/** 卡片里的一个字段，控件由 kind 定，页面不写控件 */
export type CardField<F, Rec> =
  | (FieldBase<F> & { kind: 'text'; key: KeyOf<F, string>; maxLength?: number })
  /** 多行文字：占一整行，两行高，例如备注 */
  | (FieldBase<F> & { kind: 'textarea'; key: KeyOf<F, string>; maxLength?: number })
  /** 日期：值是 YYYY-MM-DD；必填的不能清空 */
  | (FieldBase<F> & { kind: 'date'; key: KeyOf<F, string> })
  /** 金额：值是字符串，小数位默认 2 */
  | (FieldBase<F> & { kind: 'amount'; key: KeyOf<F, string | null>; scale?: number })
  /** 数量：值是字符串，右对齐、千分位，小数位默认 2（库存、采购常用 3 到 8 位，按需求写）；负数不标红 */
  | (FieldBase<F> & { kind: 'quantity'; key: KeyOf<F, string | null>; scale?: number })
  /** 开关：是否类，例如客户、散户 */
  | (FieldBase<F> & { kind: 'switch'; key: KeyOf<F, boolean> })
  /** 勾选框，例如内部利润中心 */
  | (FieldBase<F> & { kind: 'check'; key: KeyOf<F, boolean> })
  /** 固定几项的下拉，例如财务组织供应商类型；从档案取的用 ref */
  | (FieldBase<F> & { kind: 'select'; key: KeyOf<F, string>; options: { value: string; label: string }[] })
  /** 档案参照：值是一个 id，或多选时的 id 数组 */
  | (FieldBase<F> & {
      kind: 'ref'
      key: KeyOf<F, string | string[]>
      /** 主组织：排第一个；没选之前其余字段置灰，框里写“先选××” */
      main?: boolean
      /** 候选范围，例如“有权申请的计划组织” */
      scope?: string
      /** 树型的候选：写死的，或从接口取（打开卡片时取一次） */
      nodes?: RefNode[] | (() => Promise<RefNode[]>)
      /** 列表型的候选，分页取 */
      load?: RefLoader
      /** 列表型：除了编码和名称还要看的列 */
      columns?: RefColumn[]
      /** 列表型：按 id 取名称。打开一张时框里要显示名称；弹层里查到过的模式记着，没见过的才调它 */
      lookup?: (ids: string[]) => Promise<RefItem[]>
      /** 树型多选：弹层里有“包含下级” */
      withChildren?: boolean
      /** 表头联动：换了它，这张明细要清掉。有行时先列出受影响的行（每行写第一个可编辑的文字列），确认了才换（document.md） */
      clears?: LineKey<F>
    })
  /**
   * 只显示、不录入：主状态、制单人这类操作信息，或别处带出的。值从表单和打开的那张算，新增时 record 是空的。
   * 从参照带出的（部门负责人、供应商的开户行）用 picked 取那个参照选中的一项，带着候选里的全部属性，页面不用自己再存一份候选。
   * 打开已有的一张要显示制单时的值（visual.md“参照”）：接口在那一张里带上制单时的名称，参照没改过（例如 form.dept === record?.dept）用 record 的，改过才用 picked。
   * 带出的值不提交：表单只交参照的 id，要留快照的由后端保存时记下（document.md“当前值与历史”）。
   * look 是控件的样子，和参照站一致：select 下拉、ref 参照、amount 金额框（右对齐、千分位，value 返回金额本身，例如 sumAmounts 的结果，
   * 小数位是 scale，默认 2），不写是文字框。
   */
  | {
      kind: 'show'
      label: string
      value: (form: F, record: Rec | undefined, picked: Picked<F>) => string
      look?: 'select' | 'ref' | 'amount'
      scale?: number
      wide?: boolean
    }

/**
 * 参照字段现在选中的几项（单选是 0 或 1 项）：树型的是 nodes 给的节点，列表型的是 load、lookup 给的行，候选里有的属性都在。
 * T 写候选的类型，例如 picked<Dept>('dept')[0]?.managerName。候选还没取到时是空数组，取到了会重新算。
 */
export type Picked<F> = <T extends RefItem = RefRow>(key: KeyOf<F, string | string[]>) => T[]

export interface CardGroup<F, Rec> {
  /** 不写就是没有标题、不能收起的一组 */
  title?: string
  /** 默认收起：制单、审批这类操作信息（form.md） */
  open?: boolean
  fields: CardField<F, Rec>[]
}

/** F 里是明细行数组的键 */
export type LineKey<F> = { [K in keyof F]-?: F[K] extends EditRow[] ? K : never }[keyof F] & string
type RowOf<F, K extends keyof F> = F[K] extends (infer R extends EditRow)[] ? R : never

/** 明细列 validate 的第三个参数：表单和打开的那张（新增时没有） */
export interface LineCard<F, Rec> {
  form: F
  record?: Rec
}

interface LinesSpec<Row extends EditRow, F, Rec> {
  /** 明细名，例如“变更明细”：页签、错误摘要、冲突对比、“至少要有 N 行”都用它 */
  label: string
  /** 记住列设置用的名字，全局唯一 */
  tableKey: string
  /** EditTable 的列；editable 写 true 才能改。validate 的第三个参数是表单和打开的那张，看得到表头、知道是哪一张 */
  columns: EditColumn<Row, LineCard<F, Rec>>[]
  /** 增行时的默认值；行号由 lineNo 排，这里写 null */
  blank: () => RowValues<Row>
  /** 行号列：增行、复制行排下一个号（10、20、30……），明细区多一个“重排行号” */
  lineNo?: Extract<keyof Row, string>
  /** 复制行要清掉的：来源占用、审批与结算结果（document.md“复制”） */
  copy?: (values: RowValues<Row>) => Partial<RowValues<Row>>
  /** 至少几行 */
  min?: number
}

/** 一张明细：key 是表单里明细行数组的键，列按那种行检查 */
export type CardLines<F, Rec = unknown> = { [K in LineKey<F>]: LinesSpec<RowOf<F, K>, F, Rec> & { key: K } }[LineKey<F>]

/** 标题行的其余动作：附件、联查、审批、打印（document.md“标题行”）；只看时也有 */
export interface CardAction {
  action: string
  label: string
  /** 当前用户没有这个权限码就不显示；用 route.ts 的 PERM */
  permission?: PermissionCode
}

/** 标题、图标、颜色不在这里写，取自路由的 meta，新增时的标题就是路由的标题 */
export interface CardSpec<Rec extends CardRecord, F extends object> {
  /**
   * bill 单据：表头、分组，下面是明细（多张用页签，增删复制在明细区右上）；点单号、双击打开是只看。
   * archive 档案：头几个字段不动，下面一块（section）里放分组和子表页签，取消后面有模板和设置；点编码、双击打开，能改就直接改。
   */
  kind: 'bill' | 'archive'
  /** 新增时的默认值；日期默认当天用 today()（src/shared/date/today.ts） */
  blank: () => F
  /** 打开一张：修改、只看都按 id 取最新的；取不到（接口报错）留在列表，提示原因 */
  load: (id: string) => Promise<Rec>
  /** 接口的一张变成表单值；版本冲突时最新数据也走它 */
  toForm: (record: Rec) => F
  /** 打开一张时标题行写什么，例如单号；新增时是路由的标题 */
  title: (record: Rec) => string
  /** 主状态：标题后面的状态标签，新增时没有 */
  status?: (record: Rec) => { tone: StatusTone; text: string }
  /** 表头：单据是最上面那组字段（主组织排第一）；档案是顶上不动的几个 */
  head: CardField<F, Rec>[]
  /** 分组：单据接在表头下面；档案放在 section 那一块里，第一组可以不写标题 */
  groups?: CardGroup<F, Rec>[]
  /** 档案：下面那一块的标题，不写是“基本信息” */
  section?: string
  /** 明细：单据在下面，表头必填的没填齐不能增行（悬停增行写明缺什么）；档案是 section 末尾的子表页签 */
  lines?: CardLines<F, Rec>[]
  /** 有“保存提交”：会进审批的单据 */
  submittable?: boolean
  /** 写在保存按钮旁：会预占、会进审批的，例如“保存提交后进入审批”；没有返回空 */
  note?: (form: F) => string
  actions?: CardAction[]
  /** 做 actions 里的动作 */
  run?: (action: string, card: { form: F; record?: Rec }) => unknown
  /**
   * 保存，返回存好的一张。保存、保存提交后回列表并重新查，保存新增留在新的一张；
   * 422 的 fieldErrors 落到字段（明细的带 rowId，新增行是临时号），409 的 latest 是最新的一张，两边并列给用户选。
   */
  save: (form: F, context: CardSave) => Promise<Rec>
}

declare const checked: unique symbol
/** defineCard 的结果：规格已按它自己的类型检查过，交给 defineList 的 card */
export interface Card {
  readonly [checked]: true
}

/** 让 TypeScript 按表单和接口的类型检查规格，原样返回 */
export function defineCard<Rec extends CardRecord, F extends object>(spec: CardSpec<Rec, F>): Card {
  return spec as unknown as Card
}
