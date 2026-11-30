// 列表样例的数据，全部虚构。只在模拟模式下打包。
import { ApiError } from '@/api/http'
import type { RefColumn, RefLoader, RefNode, RefRow } from '@/shared/ui/refs'

export interface OrderRow {
  id: string
  /** 附件个数 */
  attach: number
  orgId: string
  orgName: string
  type: string
  no: string
  date: string
  supplierId: string
  supplier: string
  /** 主要物料：查询条件“物料”按它筛 */
  materialId: string
  qty: string
  amount: string
  status: 'draft' | 'doing' | 'done'
  maker: string
  makeTime: string
  /** 待处理人（示例账号的 id）：草稿等他提交、审批中等他审批；审批通过的没有 */
  handler: string
}

export const ORGS: RefNode[] = [
  {
    id: 'C1',
    code: '01',
    name: '示例采购中心',
    children: [
      { id: 'C2', code: '0101', name: '华东采购部' },
      { id: 'C3', code: '0102', name: '华南采购部' },
      { id: 'C4', code: '0103', name: '华北采购部', enabled: false },
    ],
  },
]
const names: Record<string, string> = { C1: '示例采购中心', C2: '华东采购部', C3: '华南采购部' }

const pick = <T>(list: T[], i: number): T => list[i % list.length]!
const p2 = (n: number) => String(n).padStart(2, '0')

/* ---------- 供应商：列表型多选参照，一页放不下，有几家停用 ---------- */

const kinds = ['建材', '机电', '钢构', '物流', '检测', '劳务']
const suffixes = ['有限公司', '股份有限公司']
const regions = ['华东', '华南', '华北', '华中', '西南', '西北', '东北', '沿海', '江南']
const areas = ['上海', '广州', '北京', '武汉', '成都', '西安', '沈阳']
/** 前 6 家是订单上用到的；第 7、14、21…家已停用 */
export const SUPPLIERS: RefRow[] = Array.from({ length: 57 }, (_, i) => ({
  id: `V${i + 1}`,
  code: `S${String(i + 1).padStart(4, '0')}`,
  name: `示例${i < 6 ? '' : regions[Math.floor((i - 6) / 6)]!}${pick(kinds, i)}${pick(suffixes, i)}`,
  area: pick(areas, i),
  category: pick(['材料', '设备', '服务'], i),
  enabled: (i + 1) % 7 !== 0,
}))
export const SUPPLIER_COLUMNS: RefColumn[] = [
  { key: 'area', label: '地区', width: 120 },
  { key: 'category', label: '分类', width: 100 },
]
/** 样例专用：关键字填“出错”看查询失败 */
export const loadSuppliers: RefLoader = async ({ keyword, includeDisabled, page, size }) => {
  await new Promise((r) => setTimeout(r, 150))
  if (keyword === '出错') throw new ApiError('server', 500, {})
  const hits = SUPPLIERS.filter((r) => (includeDisabled || r.enabled) && `${r.code} ${r.name} ${String(r.area)}`.includes(keyword))
  return { rows: hits.slice((page - 1) * size, page * size), total: hits.length }
}

/* ---------- 物料：列表型参照，第 8 种已停用；列表样例的查询条件、单据样例的明细都用 ---------- */

const MATERIAL_NAMES = ['螺纹钢', '水泥', '电缆', '配电箱', '钢管', '防水卷材', '砂石', '旧型号阀门', '耐高温密封圈']
export const MATERIALS: RefRow[] = MATERIAL_NAMES.map((name, i) => ({
  id: `M${i + 1}`,
  code: `WL${String(i + 1).padStart(4, '0')}`,
  name,
  spec: pick(['HRB400 Φ12', 'P.O 42.5', 'YJV 3×95', 'XL-21', 'DN100', 'SBS 3mm', '中砂', 'DN50', 'FKM 80×5'], i),
  unit: pick(['吨', '吨', '米', '台', '米', '平方米', '立方米', '个', '个'], i),
  enabled: i !== 7,
}))
export const MATERIAL_COLUMNS: RefColumn[] = [
  { key: 'spec', label: '规格型号', width: 120 },
  { key: 'unit', label: '主计量单位', width: 100 },
]
export const loadMaterials: RefLoader = async ({ keyword, includeDisabled, page, size }) => {
  await new Promise((r) => setTimeout(r, 150))
  const hits = MATERIALS.filter((r) => (includeDisabled || r.enabled) && `${r.code} ${r.name}`.includes(keyword))
  return { rows: hits.slice((page - 1) * size, page * size), total: hits.length }
}

export const ORDERS: OrderRow[] = Array.from({ length: 138 }, (_, i) => {
  const qty = 10 + ((i * 37) % 190)
  const price = 85 + ((i * 53) % 900)
  const orgId = pick(['C1', 'C2', 'C3'], i)
  const date = `2026-11-${p2(25 - (i % 24))}`
  const status = pick(['draft', 'doing', 'done', 'done'] as const, i)
  return {
    id: `P${i}`,
    attach: i % 4 === 0 ? (i % 3 === 0 ? 2 : 1) : 0,
    orgId,
    orgName: names[orgId]!,
    type: pick(['普通采购', '外包采购'], i),
    no: `CD2026${p2(11)}${String(200 - i).padStart(4, '0')}`,
    date,
    supplierId: SUPPLIERS[i % 6]!.id,
    supplier: SUPPLIERS[i % 6]!.name,
    materialId: MATERIALS[i % 7]!.id,
    qty: String(qty),
    // 留一张负数的红冲单，看负数样式
    amount: `${i % 29 === 11 ? '-' : ''}${qty * price}.${p2(i % 100)}`,
    status,
    maker: pick(['林一', '周二', '陈三'], i),
    makeTime: `${date} ${p2(8 + (i % 9))}:${p2((i * 7) % 60)}:${p2((i * 13) % 60)}`,
    // 示例管理员 u1 待处理 10 张，示例查阅员 u2 另外 6 张
    handler: status === 'done' ? '' : i % 7 === 0 ? 'u1' : i % 11 === 3 ? 'u2' : '',
  }
})
