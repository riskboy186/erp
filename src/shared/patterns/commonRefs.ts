// 公共参照的候选：组织、部门、员工，接口在 openapi/base.yaml。页面的参照字段一行接上，列表的查询条件和卡片字段都能用：
//   { kind: 'ref', key: 'orgId', label: '项目组织', nodes: orgTree('project') }
//   { kind: 'ref', key: 'deptId', label: '申请部门', nodes: deptTree() }，带出负责人用 picked<Dept>('deptId')[0]?.managerName
//   { kind: 'ref', key: 'applicantId', label: '申请人', ...employeeRef() }
import type { Employee } from '@/api/generated/model'
import { getDeptTree, getOrgTree, listEmployees } from '@/api/generated/org/org'
import type { RefColumn, RefItem, RefLoader, RefRow } from '@/shared/ui/refs'

/** 组织树：每个页面用自己的组织类型 */
export const orgTree = (type: 'project') => () => getOrgTree({ type })

/** 部门树，带负责人（managerId、managerName）；给了组织只取那个组织的 */
export const deptTree = (orgId?: string) => () => getDeptTree(orgId ? { orgId } : undefined)

/** 员工参照弹层里除了编码、姓名还看的列 */
export const EMPLOYEE_COLUMNS: RefColumn[] = [
  { key: 'deptName', label: '所属部门', width: 120 },
  { key: 'post', label: '岗位', width: 100 },
]

const row = (e: Employee): RefRow => ({ ...e })

/** 员工：列表型参照，分页取、按 id 补名称；给了组织、部门只在那里面选（部门含下级） */
export function employeeRef(scope: { orgId?: string; deptId?: string } = {}): { load: RefLoader; lookup: (ids: string[]) => Promise<RefItem[]>; columns: RefColumn[] } {
  return {
    load: async ({ keyword, includeDisabled, page, size }) => {
      const result = await listEmployees({ ...scope, keyword: keyword || undefined, includeDisabled, page, size })
      return { rows: result.list.map(row), total: result.total }
    },
    lookup: async (ids) => (ids.length === 0 ? [] : (await listEmployees({ ids: ids.join(','), page: 1, size: ids.length })).list.map(row)),
    columns: EMPLOYEE_COLUMNS,
  }
}
