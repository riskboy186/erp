import { describe, expect, it } from 'vitest'
import type { EditColumn, EditError, EditRow } from '@/shared/ui/edit-table/types'
import { refTree } from '@/shared/ui/edit-table/refCells'
import { cellError, cellText, recheckRow, requiredIn, tableErrors } from './rows'

// 仓库：废品库不能计入成本（跨列），编码必填、只能字母数字
interface Row extends EditRow {
  code: string | null
  type: string | null
  cost: boolean
  remark: string | null
}
const columns: EditColumn<Row>[] = [
  { key: 'code', label: '编码', kind: 'code', editable: true, required: true, validate: (v) => (v && !/^[A-Z0-9-]+$/.test(v) ? '只能用字母和数字' : null) },
  { key: 'type', label: '仓库类型', kind: 'select', editable: true, required: true },
  { key: 'cost', label: '计入成本', kind: 'switch', editable: true, validate: (_v, row) => (row.type === 'scrap' && row.cost ? '废品库不能计入成本' : null) },
  { key: 'remark', label: '备注', kind: 'text', editable: (row) => row.type !== null, required: true },
]
const row = (values: Partial<Row> = {}): Row => ({ id: 'n1', code: null, type: null, cost: true, remark: null, ...values })
const keys = (list: EditError[]) => list.map((e) => `${e.rowNo}${e.label}${e.server ? '（服务端）' : ''}`)

describe('冲突对比里的一格', () => {
  it('参照格写“编码 名称”，还不知道名称的写 id', () => {
    const units = { nodes: [{ id: 'U1', code: 'KG', name: '千克', children: [{ id: 'U2', code: 'G', name: '克' }] }] }
    const unit: EditColumn<Row> = { key: 'remark', label: '单位', kind: 'ref', editable: true, ref: units }
    refTree(units)
    expect(cellText(unit, row({ remark: 'U2' }))).toBe('G 克')
    expect(cellText(unit, row({ remark: 'U9' }))).toBe('U9')
    expect(cellText(unit, row())).toBe('')
  })
})

describe('按行必填', () => {
  // 批号：开了批次管理（这里借“计入成本”）才必填
  const batch: EditColumn<Row> = { key: 'remark', label: '批号', kind: 'text', editable: true, required: (r) => r.cost }
  it('函数按行算，条件不成立不报', () => {
    expect(requiredIn(batch, row({ cost: true }))).toBe(true)
    expect(cellError(batch, row({ cost: true }))).toBe('批号不能为空')
    expect(requiredIn(batch, row({ cost: false }))).toBe(false)
    expect(cellError(batch, row({ cost: false }))).toBeNull()
  })
  it('开关列写了必填也不管', () => {
    expect(requiredIn({ key: 'cost', label: '计入成本', kind: 'switch', editable: true, required: true }, row())).toBe(false)
  })
})

describe('一格的错', () => {
  it('必填、validate；不能改的格子不查', () => {
    expect(cellError(columns[0]!, row())).toBe('编码不能为空')
    expect(cellError(columns[0]!, row({ code: 'a b' }))).toBe('只能用字母和数字')
    expect(cellError(columns[2]!, row({ type: 'scrap' }))).toBe('废品库不能计入成本')
    // 备注在没选类型时不能改：空着也不报
    expect(cellError(columns[3]!, row())).toBeNull()
    expect(cellError(columns[3]!, row({ type: 'raw' }))).toBe('备注不能为空')
  })

  it('整表：按行、再按列排，行号从 1 开始', () => {
    const list = tableErrors([row({ id: 'a', code: 'A', type: 'raw', remark: '有' }), row({ id: 'b', type: 'scrap' })], columns)
    expect(keys(list)).toEqual(['2编码', '2计入成本', '2备注'])
  })
})

describe('改了一格之后', () => {
  it('跨列：改了仓库类型，计入成本有值，当场报；改回来当场消', () => {
    const r = row({ code: 'HD-05', type: 'scrap' })
    const shown = recheckRow([], r, 3, 'type', columns)
    expect(shown).toEqual([{ rowId: 'n1', rowNo: 3, key: 'cost', label: '计入成本', message: '废品库不能计入成本' }])
    r.cost = false
    expect(recheckRow(shown, r, 3, 'cost', columns)).toEqual([])
  })

  it('空着的格子不提前报，改的这一格清空了就报', () => {
    const r = row({ code: 'A' })
    // 改编码：仓库类型空着、没显示过错，不报“不能为空”
    expect(recheckRow([], r, 1, 'code', columns)).toEqual([])
    r.code = null
    expect(keys(recheckRow([], r, 1, 'code', columns))).toEqual(['1编码'])
  })

  it('已经显示的错：改别的格子也重算，对了就消', () => {
    const r = row({ code: 'A', type: null, remark: null })
    const shown = tableErrors([r], columns)
    expect(keys(shown)).toEqual(['1仓库类型'])
    r.type = 'raw'
    // 仓库类型改了：它自己的错消掉；备注能改了，但空着、没显示过，不提前报
    expect(recheckRow(shown, r, 1, 'type', columns)).toEqual([])
  })

  it('服务端的错：改了那一格就清，改别的格子不动', () => {
    const r = row({ code: 'HD-01', type: 'raw', remark: '有' })
    const server: EditError[] = [{ rowId: 'n1', rowNo: 1, key: 'code', label: '编码', message: '编码重复', server: true }]
    expect(keys(recheckRow(server, r, 1, 'remark', columns))).toEqual(['1编码（服务端）'])
    expect(recheckRow(server, r, 1, 'code', columns)).toEqual([])
    // 改成格式不对的：换成前端的错
    r.code = 'h d'
    expect(recheckRow(server, r, 1, 'code', columns)).toMatchObject([{ key: 'code', message: '只能用字母和数字' }])
  })

  it('别的行的错不动', () => {
    const other: EditError = { rowId: 'x', rowNo: 1, key: 'code', label: '编码', message: '编码不能为空' }
    expect(recheckRow([other], row({ code: 'A', type: 'scrap' }), 2, 'type', columns)).toEqual([other, { rowId: 'n1', rowNo: 2, key: 'cost', label: '计入成本', message: '废品库不能计入成本' }])
  })
})
