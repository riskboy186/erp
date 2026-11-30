import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/http'
import type { EditColumn, EditError, EditRow } from '@/shared/ui/edit-table/types'
import { useEntryBill } from './useEntryBill'
import type { SubmitContext } from './useEntryForm'
import { useEntryLines } from './useEntryLines'

const feedback = vi.hoisted(() => ({ confirm: vi.fn(), alertError: vi.fn(), success: vi.fn(), warning: vi.fn() }))
vi.mock('@/shared/ui/feedback', () => ({
  confirm: feedback.confirm,
  alertError: feedback.alertError,
  toast: { success: feedback.success, warning: feedback.warning, error: vi.fn() },
}))

interface Line extends EditRow {
  name: string | null
  amount: string | null
  used: string | null
}
interface Bill {
  org: string
  hidden: string
  lines: Line[]
}
const columns: EditColumn<Line>[] = [
  { key: 'name', label: '名称', kind: 'text', editable: true, required: true },
  { key: 'amount', label: '金额', kind: 'amount', editable: true },
  { key: 'used', label: '占用', kind: 'text' },
]
const SAVED: Bill = { org: 'A', hidden: '', lines: [{ id: 'r1', name: '甲', amount: '1.00', used: 'X1' }, { id: 'r2', name: '乙', amount: null, used: null }] }

function setup(
  options: {
    initial?: Bill
    version?: number
    min?: number
    submit?: (values: Bill, context: SubmitContext) => Promise<string>
    headOk?: () => boolean
    lineErrors?: () => EditError[]
  } = {},
) {
  const initial = options.initial ?? SAVED
  const send = vi.fn(options.submit ?? (async () => 'ok'))
  const calls: string[] = []
  const table = {
    validate: vi.fn(async () => options.lineErrors?.() ?? []),
    focusCell: vi.fn(async (rowId: string, key: string) => void calls.push(`cell ${rowId}:${key}`)),
    clearSelection: async () => {},
    commit: vi.fn(),
  }
  const bill = useEntryBill<Bill, string>({
    initial: () => JSON.parse(JSON.stringify(initial)) as Bill,
    version: () => options.version ?? 3,
    submit: send,
    conflict: () => ({ toValues: (latest) => latest as unknown as Bill, fields: [{ key: 'org', label: '组织' }] }),
  })
  const reveal = vi.fn()
  const lines = useEntryLines<Line, Bill>(bill, 'lines', {
    label: '明细',
    columns: () => columns,
    blank: (rows) => ({ name: null, amount: null, used: `新${rows.length}` }),
    onCopy: () => ({ used: null }),
    table: () => table,
    min: options.min,
    reveal,
  })
  bill.attachHead({
    validate: async () => options.headOk?.() ?? true,
    focusError: async () => {
      if (options.headOk?.() ?? true) return Object.keys(bill.errors).length > 0 && (calls.push('head'), true)
      calls.push('head')
      return true
    },
    hasField: (f) => f === 'org',
    revalidate: () => undefined,
  })
  return { bill, lines, table, send, calls, reveal }
}
const fail = (kind: 'invalid' | 'conflict' | 'server', body: Record<string, unknown>) => new ApiError(kind, 400, body)

beforeEach(() => {
  for (const f of Object.values(feedback)) f.mockReset()
  feedback.confirm.mockResolvedValue(true)
  feedback.alertError.mockResolvedValue(undefined)
})

describe('改动', () => {
  it('增了行没填不算，填了才算；改回来又不算', async () => {
    const { bill, lines } = setup()
    expect(bill.dirty.value).toBe(false)
    const row = await lines.add()
    expect(bill.dirty.value).toBe(false)
    row.name = '丙'
    expect(bill.dirty.value).toBe(true)
    row.name = null
    expect(bill.dirty.value).toBe(false)
  })

  it('复制、删行、改表头都算改动', () => {
    const a = setup()
    a.lines.copy([a.bill.form.lines[0]!])
    expect(a.bill.dirty.value).toBe(true)
    const b = setup()
    b.lines.remove(['r1'])
    expect(b.bill.dirty.value).toBe(true)
    const c = setup()
    c.bill.form.org = 'B'
    expect(c.bill.dirty.value).toBe(true)
  })

  it('复制出来的是新行：换行号、清掉来源占用，原行不动', () => {
    const { bill, lines } = setup()
    lines.copy([bill.form.lines[0]!])
    const copied = bill.form.lines[2]!
    expect(copied.id).not.toBe('r1')
    expect({ ...copied, id: '' }).toEqual({ id: '', name: '甲', amount: '1.00', used: null })
    expect(bill.form.lines[0]!.used).toBe('X1')
    expect(lines.isNew(copied.id)).toBe(true)
  })

  it('默认值能用到已有的行；增行聚焦第一个能填的格，先露出来', async () => {
    const { lines, calls, reveal } = setup()
    const row = await lines.add()
    expect(row.used).toBe('新2')
    expect(reveal).toHaveBeenCalled()
    expect(calls).toEqual([`cell ${row.id}:name`])
  })
})

describe('离开', () => {
  it('先收下正在编辑的格子，再看有没有改动', async () => {
    const { bill, table } = setup()
    table.commit.mockImplementation(() => {
      bill.form.lines[0]!.name = '刚打的'
    })
    feedback.confirm.mockResolvedValue(false)
    expect(await bill.confirmLeave()).toBe(false)
    expect(feedback.confirm).toHaveBeenCalledTimes(1)
  })

  it('没改不问；只增了空行也不问', async () => {
    const { bill, lines } = setup()
    await lines.add()
    expect(await bill.confirmLeave()).toBe(true)
    expect(feedback.confirm).not.toHaveBeenCalled()
  })
})

describe('保存', () => {
  it('带版本号、幂等标识和动作；失败重试沿用同一个标识，成功后换新的', async () => {
    let times = 0
    const { bill, send } = setup({
      submit: async () => {
        if (++times === 1) throw fail('server', {})
        return 'ok'
      },
    })
    expect(await bill.save('saveSubmit')).toBeNull()
    expect(feedback.alertError).toHaveBeenCalledTimes(1)
    expect(await bill.save('saveSubmit')).toEqual({ result: 'ok' })
    expect(feedback.success).toHaveBeenCalledWith('已保存并提交')
    await bill.save()
    const [a, b, c] = send.mock.calls.map((x) => x[1])
    expect(a).toMatchObject({ version: 3, intent: 'saveSubmit' })
    expect(b!.idempotencyKey).toBe(a!.idempotencyKey)
    expect(c!.idempotencyKey).not.toBe(a!.idempotencyKey)
    expect(c!.intent).toBe('save')
  })

  it('表头和明细一起校验；聚焦先表头后明细；有错不提交', async () => {
    let headOk = false
    const { bill, send, calls, lines } = setup({
      headOk: () => headOk,
      lineErrors: () => [{ rowId: 'r2', rowNo: 2, key: 'name', label: '名称', message: '不能为空' }],
    })
    await bill.save()
    expect(lines.errors.value).toHaveLength(1)
    expect(calls).toEqual(['head'])
    headOk = true
    await bill.save()
    expect(calls).toEqual(['head', 'cell r2:name'])
    expect(send).not.toHaveBeenCalled()
  })

  it('行数不够：写在明细上，增行后消失', async () => {
    const { bill, lines, send } = setup({ initial: { org: 'A', hidden: '', lines: [] }, min: 1 })
    await bill.save()
    expect(lines.notice.value).toBe('明细至少要有 1 行')
    expect(send).not.toHaveBeenCalled()
    await lines.add()
    expect(lines.notice.value).toBe('')
  })

  it('提交途中又改的，保存完仍算没保存', async () => {
    let release = () => {}
    const { bill } = setup({ submit: () => new Promise((r) => (release = () => r('ok'))) })
    bill.form.org = 'B'
    const saving = bill.save()
    await vi.waitFor(() => expect(bill.saving.value).toBe(true))
    await Promise.resolve()
    await new Promise((r) => setTimeout(r))
    bill.form.org = 'C'
    release()
    await saving
    expect(bill.dirty.value).toBe(true)
  })

  it('连点只提交一次', async () => {
    const { bill, send } = setup({ submit: () => new Promise((r) => setTimeout(() => r('ok'), 10)) })
    await Promise.all([bill.save(), bill.save(), bill.save('saveSubmit')])
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('开始新的一张：回到初值，错误清空', async () => {
    const { bill, lines } = setup({ lineErrors: () => [{ rowId: 'r2', rowNo: 2, key: 'name', label: '名称', message: '不能为空' }] })
    bill.form.org = 'B'
    await bill.save()
    const round = bill.round.value
    bill.start()
    expect(bill.form.org).toBe('A')
    expect(bill.dirty.value).toBe(false)
    expect(lines.errors.value).toEqual([])
    expect(bill.round.value).toBe(round + 1)
  })
})

describe('服务端错误', () => {
  it('能指到字段和格子的落到位置，其余弹框，不丢', async () => {
    const { bill, lines, calls } = setup({
      submit: async () => {
        throw fail('invalid', {
          message: '填写内容有误',
          fieldErrors: [
            { field: 'org', message: '组织停用' },
            { rowId: 'r2', field: 'amount', message: '超预算' },
            { rowId: 'r1', field: 'name', message: '重名' },
            { rowId: 'r1', field: 'nope', message: '行上没这列' },
            { rowId: 'gone', field: 'name', message: '没这行' },
            { field: 'hidden', message: '页面上没有这个字段' },
            { field: 'lines', message: '行数太多' },
          ],
        })
      },
    })
    await bill.save()
    expect(bill.errors.org).toBe('组织停用')
    // 按行、再按列排
    expect(lines.errors.value.map((e) => `${e.rowNo}${e.label}`)).toEqual(['1名称', '2金额'])
    expect(lines.notice.value).toBe('行数太多')
    expect(calls).toEqual(['head'])
    const [, message] = feedback.alertError.mock.calls[0]!
    expect(message).toContain('明细第 1 行：行上没这列')
    expect(message).toContain('没这行')
    expect(message).toContain('页面上没有这个字段')
    expect(message).not.toContain('超预算')
  })

  it('只有行错时聚焦第一格；改了哪格清哪格；删行后行号跟着变', async () => {
    const { bill, lines, calls } = setup({
      submit: async () => {
        throw fail('invalid', { fieldErrors: [{ rowId: 'r1', field: 'name', message: '重名' }, { rowId: 'r2', field: 'amount', message: '超预算' }] })
      },
    })
    await bill.save()
    expect(calls).toEqual(['cell r1:name'])
    expect(feedback.alertError).not.toHaveBeenCalled()
    lines.remove(['r1'])
    expect(lines.errors.value).toMatchObject([{ rowId: 'r2', rowNo: 1 }])
    lines.onChange('r2', 'amount')
    expect(lines.errors.value).toEqual([])
  })
})

describe('版本冲突', () => {
  const LATEST = { version: 9, org: 'Z', hidden: '', lines: [{ id: 'r1', name: '别人改的', amount: '1.00', used: 'X1' }, { id: 'r9', name: '别人加的', amount: null, used: null }] }
  const conflicted = () => {
    let times = 0
    return setup({
      submit: async () => {
        if (++times === 1) throw fail('conflict', { message: '刚改过', latest: LATEST })
        return 'ok'
      },
    })
  }

  it('表头和明细都列出来：改过的、我新增的、被删的、别人新增的', async () => {
    const { bill, lines } = conflicted()
    const added = await lines.add()
    added.name = '我加的'
    await bill.save()
    const groups = bill.conflict.groups.value
    expect(groups[0]!.fields).toEqual([{ label: '组织', mine: 'A', latest: 'Z' }])
    expect(groups.slice(1).map((g) => [g.title, g.note ?? g.fields.find((f) => f.mine !== f.latest)])).toEqual([
      ['明细第 1 行', { label: '名称', mine: '甲', latest: '别人改的' }],
      ['明细第 2 行', '已被别人删除'],
      ['明细第 3 行', '你新增的，最新数据里没有'],
      ['明细最新数据第 2 行，你这边没有', { label: '名称', mine: '', latest: '别人加的' }],
    ])
  })

  it('保留我的：用最新版本号再存', async () => {
    const { bill, send } = conflicted()
    bill.form.org = 'B'
    await bill.save()
    bill.conflict.keepMine()
    await bill.save()
    expect(send.mock.calls[1]![1].version).toBe(9)
    expect(send.mock.calls[1]![0].org).toBe('B')
  })

  it('改用最新：整张换成最新的，不算改动', async () => {
    const { bill, send } = conflicted()
    bill.form.org = 'B'
    await bill.save()
    bill.conflict.useLatest()
    expect(bill.form.org).toBe('Z')
    expect(bill.form.lines.map((l) => l.id)).toEqual(['r1', 'r9'])
    expect(bill.dirty.value).toBe(false)
    await bill.save()
    expect(send.mock.calls[1]![1].version).toBe(9)
  })
})

describe('显示着的错重算', () => {
  it('列的校验看表头：表头改了显示着的错跟着变，没显示的不当场报，服务端报的不动', () => {
    const bill = useEntryBill<Bill, string>({
      initial: () => ({ org: 'A', hidden: '', lines: [{ id: 'r1', name: '甲', amount: null, used: null }, { id: 'r2', name: '甲', amount: null, used: null }] }),
      version: () => 1,
      submit: async () => 'ok',
      conflict: () => ({ toValues: (latest) => latest as unknown as Bill, fields: [] }),
    })
    const byOrg: EditColumn<Line>[] = [
      { key: 'name', label: '名称', kind: 'text', editable: true, validate: (v) => (v === '甲' && bill.form.org === 'A' ? '组织 A 不能用甲' : null) },
      { key: 'amount', label: '金额', kind: 'amount', editable: true },
    ]
    const lines = useEntryLines<Line, Bill>(bill, 'lines', { label: '明细', columns: () => byOrg, blank: () => ({ name: null, amount: null, used: null }), table: () => null })
    const server: EditError = { rowId: 'r2', rowNo: 2, key: 'amount', label: '金额', message: '超预算', server: true }
    lines.errors.value = [{ rowId: 'r1', rowNo: 1, key: 'name', label: '名称', message: '组织 A 不能用甲' }, server]
    bill.form.org = 'B'
    lines.recheckShown()
    expect(lines.errors.value).toEqual([server])
    // 改回来：r1 的错已经消了，不当场再报；r2 从没显示过，也等保存
    bill.form.org = 'A'
    lines.recheckShown()
    expect(lines.errors.value).toEqual([server])
  })
})
