// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { pageOf, references, withUser } from './kit'
import { users } from './seed'

const as = (id: string | null) => new Request('http://x/api/a', { headers: id ? { Authorization: `Bearer mock-token-${id}` } : {} })
const ok = () => Response.json({ ok: true })

describe('withUser', () => {
  const viewer = users.find((u) => u.id !== 'admin' && u.permissions.length > 0)!
  const view = viewer.permissions[0]!

  it('没登录 401；没权限 403 并写明要哪个；有一个就行', async () => {
    expect((await withUser(as(null), null, ok)).status).toBe(401)
    const denied = await withUser(as(viewer.id), 'zz:zz:edit', ok)
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ permission: 'zz:zz:edit' })
    expect((await withUser(as(viewer.id), ['zz:zz:edit', view], ok)).status).toBe(200)
  })

  it('给 null 只要登录', async () => {
    expect((await withUser(as(viewer.id), null, ok)).status).toBe(200)
  })
})

describe('pageOf', () => {
  const list = Array.from({ length: 250 }, (_, i) => i)
  it('page 从 1 开始，size 默认 100，参数不对按默认', () => {
    expect(pageOf(list, new URLSearchParams('page=3&size=100'))).toEqual({ list: list.slice(200), total: 250 })
    expect(pageOf(list, new URLSearchParams('')).list).toHaveLength(100)
    expect(pageOf(list, new URLSearchParams('page=x&size=0')).list[0]).toBe(0)
  })
})

describe('references', () => {
  it('各引用方的合在一起；同一个引用方再登记是覆盖', () => {
    const refs = references()
    expect(refs.of('W1')).toEqual([])
    refs.add('物料', (id) => (id === 'W1' ? ['WL0001 示例物料01'] : []))
    refs.add('现存量', (id) => (id === 'W1' ? ['现存量 12 条'] : []))
    refs.add('物料', (id) => (id === 'W1' ? ['WL0002 示例物料02'] : []))
    expect(refs.of('W1')).toEqual(['WL0002 示例物料02', '现存量 12 条'])
    expect(refs.of('W2')).toEqual([])
  })
})
