// 档案样例的数据：照参照站“供应商-集团”（0056 列表、0033 卡片）的字段，数据虚构。只在模拟模式下用。
import type { RefNode } from '@/shared/ui/refs'

export const ORGS: RefNode[] = [{ id: 'G', code: 'G01', name: '示例集团' }]
export const CATEGORIES: RefNode[] = [
  { id: 'K1', code: '01', name: '材料类', children: [{ id: 'K11', code: '0101', name: '钢材' }, { id: 'K12', code: '0102', name: '密封件' }] },
  { id: 'K2', code: '02', name: '设备类' },
  { id: 'K3', code: '03', name: '分包类' },
  { id: 'K4', code: '04', name: '服务类' },
]
export const AREAS: RefNode[] = [
  { id: 'A1', code: '01', name: '华东' },
  { id: 'A2', code: '02', name: '华南' },
  { id: 'A3', code: '03', name: '华北' },
  { id: 'A4', code: '04', name: '西南' },
]
export const RATE_TYPES: RefNode[] = [{ id: 'R1', code: '01', name: '基准汇率' }]
export const COUNTRIES: RefNode[] = [{ id: 'CN', code: 'CN', name: '中国' }]
export const ZONES: RefNode[] = [{ id: 'BJ', code: 'UTC+8', name: '北京时间(UTC+08:00)' }]
export const FORMATS: RefNode[] = [{ id: 'ZH', code: 'zh_CN', name: '中文简体' }]
export const INDUSTRIES: RefNode[] = [{ id: 'I1', code: 'C', name: '制造业' }, { id: 'I2', code: 'E', name: '建筑业' }]
export const ECO_TYPES: RefNode[] = [{ id: 'E1', code: '1', name: '有限责任公司' }, { id: 'E2', code: '2', name: '股份有限公司' }]
export const CURRENCIES: RefNode[] = [{ id: 'CNY', code: 'CNY', name: '人民币' }]
export const TAX_TYPES: RefNode[] = [{ id: 'T1', code: '01', name: '一般纳税人' }, { id: 'T2', code: '02', name: '小规模纳税人' }]
export const FIN_ORGS: RefNode[] = [{ id: 'F1', code: 'F01', name: '示例财务公司' }]

const pick = <T>(list: T[], i: number) => list[i % list.length]!
const pad = (n: number, w: number) => String(n).padStart(w, '0')
const KINDS = ['建材', '机电', '钢构', '物流', '检测', '劳务']

export interface SupplierRow {
  id: string
  attach: number
  org: string
  code: string
  name: string
  en: string
  short: string
  mnemonic: string
  category: string
  area: string
  state: string
  customer: string
  customerName: string
  finType: string
  finOrg: string
  credit: string
  rateType: string
  parent: string
  founded: string
}

export const SUPPLIERS: SupplierRow[] = Array.from({ length: 63 }, (_, i) => ({
  id: `S${i + 1}`,
  attach: i % 5 === 0 ? 1 : 0,
  org: '示例集团',
  code: `GYS${pad(i + 1, 5)}`,
  name: `示例${pick(KINDS, i)}${pick(['有限公司', '股份有限公司', '集团有限公司'], i)}${i >= 6 ? ` ${Math.floor(i / 6)}` : ''}`,
  en: '',
  short: `示例${pick(KINDS, i)}`,
  mnemonic: pick(['SLJC', 'SLJD', 'SLGG', 'SLWL', 'SLJCE', 'SLLW'], i),
  category: pick(['材料类', '设备类', '分包类', '服务类'], i),
  area: pick(['华东', '华南', '华北', '西南'], i),
  state: pick(['已核准', '已核准', '已核准', '未核准'], i),
  customer: '否',
  customerName: '',
  finType: i % 9 === 0 ? '内部单位' : '外部单位',
  finOrg: i % 9 === 0 ? '示例财务公司' : '',
  credit: `91310000MA${pad(1000 + i, 6)}X`,
  rateType: '基准汇率',
  parent: '',
  founded: `20${pad(5 + (i % 19), 2)}-0${1 + (i % 9)}-1${i % 9}`,
}))
