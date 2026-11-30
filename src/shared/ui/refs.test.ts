import { describe, expect, it } from 'vitest'
import { filterRefs, findRef, refDescendants, refName, refText, type RefNode } from './refs'

const TREE: RefNode[] = [
  {
    id: 'a',
    code: '01',
    name: '总部',
    children: [
      { id: 'b', code: '0101', name: '华东', children: [{ id: 'c', code: '010101', name: '上海' }] },
      { id: 'd', code: '0102', name: '华北', enabled: false, children: [{ id: 'e', code: '010201', name: '天津' }] },
    ],
  },
]
const names = (nodes: RefNode[]): string[] => nodes.flatMap((n) => [n.name, ...names(n.children ?? [])])

describe('参照', () => {
  it('弹窗里显示编码和名称，参照框里只显示名称，停用的都写明', () => {
    expect(refText(TREE[0]!)).toBe('01 总部')
    expect(refText(findRef(TREE, 'd')!)).toBe('0102 华北（已停用）')
    expect(refName(TREE[0]!)).toBe('总部')
    expect(refName(findRef(TREE, 'd')!)).toBe('华北（已停用）')
    expect(findRef(TREE, 'x')).toBeUndefined()
  })

  it('搜索：命中的连同上级留下；停用的默认不列，连同它的下级', () => {
    expect(names(filterRefs(TREE, '', false))).toEqual(['总部', '华东', '上海'])
    expect(names(filterRefs(TREE, '', true))).toEqual(['总部', '华东', '上海', '华北', '天津'])
    expect(names(filterRefs(TREE, '上海', false))).toEqual(['总部', '华东', '上海'])
    expect(names(filterRefs(TREE, '天津', false))).toEqual([])
    expect(names(filterRefs(TREE, '0102', true))).toEqual(['总部', '华北', '天津'])
  })

  it('下级：到最底层；停用的跟着显示停用走', () => {
    expect(refDescendants(TREE[0]!, false).map((n) => n.id)).toEqual(['b', 'c'])
    expect(refDescendants(TREE[0]!, true).map((n) => n.id)).toEqual(['b', 'c', 'd', 'e'])
    expect(refDescendants(findRef(TREE, 'c')!, true)).toEqual([])
  })
})
