// 公共的部门、员工模拟数据，全部虚构。接口在 handlers.ts；业务目录的 mock.ts 要按 id 取，用 @/mocks/kit 的 deptOf、employeeOf。
import type { Dept, Employee } from '@/api/generated/model'

type DeptSeed = Omit<Dept, 'children' | 'managerName'> & { parent?: string }

/** 示例集团下四个部门（工程管理部有两个下级，旧规划部已停用），华东、华南项目部各一个 */
const DEPTS: DeptSeed[] = [
  { id: 'D1', code: '10', name: '工程管理部', orgId: 'G', managerId: 'E1', enabled: true },
  { id: 'D11', code: '1001', name: '工程一部', orgId: 'G', managerId: 'E5', enabled: true, parent: 'D1' },
  { id: 'D12', code: '1002', name: '工程二部', orgId: 'G', managerId: '', enabled: true, parent: 'D1' },
  { id: 'D2', code: '20', name: '技术研发部', orgId: 'G', managerId: 'E2', enabled: true },
  { id: 'D3', code: '30', name: '投资发展部', orgId: 'G', managerId: 'E3', enabled: true },
  { id: 'D4', code: '40', name: '旧规划部', orgId: 'G', managerId: 'E4', enabled: false },
  { id: 'D5', code: '50', name: '华东工程部', orgId: 'O1', managerId: 'E6', enabled: true },
  { id: 'D6', code: '60', name: '华南工程部', orgId: 'O2', managerId: 'E7', enabled: true },
]

const NAMES = ['陈志强', '林晓燕', '周建国', '吴刚', '王海', '孙丽', '钱进', '赵敏', '李娜', '张伟', '刘洋', '杨静', '黄磊', '徐婷', '马超', '朱琳']
const POSTS = ['部门经理', '项目经理', '造价工程师', '施工员', '安全员', '资料员']
/** 前 7 个是各部门的负责人；其余轮流分到各部门，第 9、18、27 个已停用 */
const HOME = ['D1', 'D2', 'D3', 'D4', 'D11', 'D5', 'D6']
const EMPLOYEES: Employee[] = Array.from({ length: 30 }, (_, i) => {
  const dept = DEPTS.find((d) => d.id === (HOME[i] ?? DEPTS[i % DEPTS.length]!.id))!
  return {
    id: `E${i + 1}`,
    code: `E${String(i + 1).padStart(4, '0')}`,
    name: i < NAMES.length ? NAMES[i]! : `示例员工${String(i + 1).padStart(2, '0')}`,
    orgId: dept.orgId,
    deptId: dept.id,
    deptName: dept.name,
    post: i < HOME.length ? '部门经理' : POSTS[i % POSTS.length]!,
    enabled: (i + 1) % 9 !== 0,
  }
})

export const employeeOf = (id: string): Employee | undefined => EMPLOYEES.find((e) => e.id === id)

function build(seed: DeptSeed): Dept {
  const { parent: _parent, ...rest } = seed
  return { ...rest, managerName: employeeOf(seed.managerId)?.name ?? '', children: DEPTS.filter((d) => d.parent === seed.id).map(build) }
}
export const deptOf = (id: string): Dept | undefined => {
  const seed = DEPTS.find((d) => d.id === id)
  return seed && build(seed)
}

/** 部门树：给了组织只取那个组织的 */
export const deptTree = (orgId: string | null): Dept[] => DEPTS.filter((d) => !d.parent && (!orgId || d.orgId === orgId)).map(build)

/** 一个部门连同全部下级的 id */
function withBelow(id: string): string[] {
  return [id, ...DEPTS.filter((d) => d.parent === id).flatMap((d) => withBelow(d.id))]
}

/** 按条件筛员工：给了 ids 就只按 id 取（停用的也给） */
export function findEmployees(q: URLSearchParams): Employee[] {
  const ids = q.get('ids')
  if (ids) return ids.split(',').flatMap((id) => employeeOf(id) ?? [])
  const orgId = q.get('orgId')
  const deptId = q.get('deptId')
  const depts = deptId ? withBelow(deptId) : null
  const keyword = (q.get('keyword') ?? '').trim()
  const all = q.get('includeDisabled') === 'true'
  return EMPLOYEES.filter(
    (e) => (all || e.enabled) && (!orgId || e.orgId === orgId) && (!depts || depts.includes(e.deptId)) && (!keyword || `${e.code} ${e.name}`.includes(keyword)),
  )
}
