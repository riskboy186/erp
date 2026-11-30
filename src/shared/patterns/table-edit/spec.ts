// 表内编辑档案的规格：页面只写字段、列和接口，标题行、组织、左树、增删改、启停、空态、冲突都由 TableEditPattern 给。
// 适用：可编辑字段一行放得下、没有子表和附件的档案（form.md“载体”）。样板见 src/features/project/role/。
import type { AllowedAction, OrgNode, RowResult, RowVersion } from '@/api/generated/model'
import type { RowValues, TableChanges } from '@/shared/entry/useEntryTable'
import type { EditColumn, EditRow } from '@/shared/ui/edit-table/types'

/**
 * 接口返回的一行：模式要用到的字段。能不能改、删、启停全看 allowedActions（action 是 edit、delete、enable、disable）：
 * 没有维护权限的动作不返回；有权限、但这一行的状态不让做的给 allowed: false 和 reason（list.md“操作列”）。
 */
export interface ArchiveRecord {
  id: string
  code: string
  name: string
  enabled: boolean
  version: number
  allowedActions: AllowedAction[]
}

/** 左树的节点：能不能在这个节点下维护由接口给，不能时 reason 写原因 */
export interface ArchiveNode {
  id: string
  code: string
  name: string
  canMaintain: boolean
  reason?: string
  children: ArchiveNode[]
}

/** 当前的查询范围：标题行的组织、左树选中的节点、是否显示停用；没有组织或树时是空串 */
export interface ArchiveScope {
  org: string
  node: string
  disabled: boolean
}

/** 查询结果。节点自己没有数据、在用上级的时，inheritedFrom 写明上级的名称和条数（list.md 空态） */
export interface ArchiveList<Rec> {
  list: Rec[]
  inheritedFrom?: { categoryName: string; count: number }
  /** 当前用户在这个范围里能不能增行、修改，一定要给；有左树时还要节点的 canMaintain 也能。不能时 reason 写原因 */
  canMaintain: boolean
  reason?: string
}

/** 标题、图标、颜色不在这里写，取自 route.ts 的 meta，只写一处 */
export interface TableEditSpec<Rec extends ArchiveRecord, Row extends EditRow> {
  /** 一行叫什么，例如“岗位”：表名、确认框、空态都用它 */
  noun: string
  /** 记住列设置用的名字，全局唯一 */
  tableKey: string
  /** 标题行的主组织：默认带出第一个启用的；不传就没有组织 */
  org?: {
    /** 例如“项目组织” */
    title: string
    /** 候选范围，例如“有权维护的项目组织” */
    scope: string
    load: () => Promise<OrgNode[]>
  }
  /** 左树：默认选第一个节点；不传就没有树 */
  tree?: {
    /** 例如“分类” */
    noun: string
    /** 选中的节点写进地址时用的名字，例如 category */
    param: string
    load: (org: string) => Promise<ArchiveNode[]>
  }
  /** “显示停用”勾选框的文字，例如“显示停用岗位” */
  showDisabled: string
  /** 列：editable 写 true 即可，新增的行和接口允许 edit 的行才能改 */
  columns: EditColumn<Row>[]
  /** 接口的一行变成表格的一行 */
  toRow: (record: Rec) => RowValues<Row>
  /** 增行时的默认值 */
  blank: () => RowValues<Row>
  list: (scope: ArchiveScope) => Promise<ArchiveList<Rec>>
  /** 整表一次保存。409 的 latest 是 { rows, removed }，422 的 fieldErrors 带 rowId（新增行是 tempId） */
  save: (changes: TableChanges<RowValues<Row>>, scope: ArchiveScope, idempotencyKey: string) => Promise<unknown>
  /** 启用、停用一行。停用前的确认、成功提示、重新查由模式做；幂等标识由模式生成，放进请求头 Idempotency-Key */
  setEnabled: (record: Rec, enabled: boolean, idempotencyKey: string) => Promise<unknown>
  /**
   * 删除，逐行返回结果；幂等标识由模式生成，放进请求头 Idempotency-Key。
   * 被引用删不了的行：message 只写原因（如“已被 14 个物料引用，不能删除，可以停用”），references 列出引用方，
   * 模式在对话框里逐行列出（多了就滚动），能停用的给“改为停用”。
   * 引用方不写进 allowedActions 的 reason：查列表时不算引用，被引用的行“删除”照常能点，删的时候由这里返回。
   * reason 只写状态不让删的，例如“已审核的不能删”。
   */
  remove: (items: RowVersion[], idempotencyKey: string) => Promise<RowResult[]>
}

/** 只为让 TypeScript 检查规格，原样返回 */
export function defineTableEdit<Rec extends ArchiveRecord, Row extends EditRow>(spec: TableEditSpec<Rec, Row>): TableEditSpec<Rec, Row> {
  return spec
}
