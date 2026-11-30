// 单元格确认时写不写回：空串和 null 都算空，没改过就不写（页面的 blank 给文字列写 '' 也是常见写法）。
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EditCell from './EditCell.vue'
import { editTableKey, type CellEditor, type EditColumn, type EditRow, type EditValue } from './types'

const column: EditColumn = { key: 'code', label: '编码', kind: 'code', editable: true }

function cell(value: EditValue) {
  const row: EditRow = { id: 'new-1', code: value }
  const writes: EditValue[] = []
  let editor: CellEditor | undefined
  const wrapper = mount(EditCell, {
    props: { column, row },
    attachTo: document.body,
    global: {
      plugins: [ElementPlus],
      provide: {
        [editTableKey as symbol]: {
          register: (e: CellEditor) => (editor = e),
          unregister: vi.fn(),
          write: (_row: EditRow, _key: string, v: EditValue) => writes.push(v),
        },
      },
    },
  })
  return { wrapper, writes, commit: () => editor!.commit() }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('EditCell 确认', () => {
  it('原值是空串、没改过：确认和卸载都不写回', async () => {
    const { wrapper, writes, commit } = cell('')
    await flushPromises()
    commit()
    wrapper.unmount()
    expect(writes).toEqual([])
  })

  it('原值是空串、打了字：只写一次打的字', async () => {
    const { wrapper, writes, commit } = cell('')
    await flushPromises()
    await wrapper.find('input').setValue('BZ-HD-09')
    commit()
    wrapper.unmount()
    expect(writes).toEqual(['BZ-HD-09'])
  })

  it('原值是 null、没改过：不写回', async () => {
    const { wrapper, writes, commit } = cell(null)
    await flushPromises()
    commit()
    wrapper.unmount()
    expect(writes).toEqual([])
  })

  it('有值清空：写回 null', async () => {
    const { wrapper, writes, commit } = cell('BZ-HD-01')
    await flushPromises()
    await wrapper.find('input').setValue('')
    commit()
    expect(writes).toEqual([null])
    wrapper.unmount()
  })
})
