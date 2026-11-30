// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { deptOf, deptTree, employeeOf, findEmployees } from './people'

const q = (params: Record<string, string>) => new URLSearchParams(params)

describe('公共的部门', () => {
  it('部门树带负责人；按组织取；下级挂在上级下面', () => {
    const all = deptTree(null)
    expect(all.map((d) => d.name)).toEqual(['工程管理部', '技术研发部', '投资发展部', '旧规划部', '华东工程部', '华南工程部'])
    expect(all[0]).toMatchObject({ managerName: '陈志强', children: [{ name: '工程一部', managerName: '王海' }, { name: '工程二部', managerName: '' }] })
    expect(deptTree('O1').map((d) => d.name)).toEqual(['华东工程部'])
    expect(deptOf('D4')).toMatchObject({ enabled: false, managerName: '吴刚' })
  })
})

describe('公共的员工', () => {
  it('默认不给停用的；按组织、部门（含下级）、关键字筛', () => {
    expect(findEmployees(q({})).some((e) => !e.enabled)).toBe(false)
    expect(findEmployees(q({ includeDisabled: 'true' })).length).toBe(30)
    expect(findEmployees(q({ orgId: 'O1' })).every((e) => e.orgId === 'O1')).toBe(true)
    const underD1 = findEmployees(q({ deptId: 'D1' })).map((e) => e.deptId)
    expect(new Set(underD1)).toEqual(new Set(['D1', 'D11', 'D12']))
    expect(findEmployees(q({ keyword: '陈志' })).map((e) => e.code)).toEqual(['E0001'])
  })
  it('给了 ids 只按 id 取，停用的也给', () => {
    const off = findEmployees(q({ includeDisabled: 'true' })).find((e) => !e.enabled)!
    expect(findEmployees(q({ ids: `E1,${off.id}` })).map((e) => e.id)).toEqual(['E1', off.id])
    expect(employeeOf('E1')).toMatchObject({ name: '陈志强', deptName: '工程管理部', post: '部门经理' })
  })
})
