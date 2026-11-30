// 权限码：每个业务目录在自己的 route.ts 里用 definePermissions 登记，页面、菜单、按钮只引用返回的常量，不写字符串。
// 行级能不能编辑、删除看接口返回的 allowedActions，分类能不能维护看 canMaintain，不在前端按状态推断。

declare const brand: unique symbol
/** 只能由 definePermissions 得到：页面里写的字符串过不了类型检查 */
export type PermissionCode = string & { readonly [brand]: true }

const names = new Map<string, string>()

/**
 * 登记一组权限码，返回常量给路由和页面用：
 * `export const PERM = definePermissions({ view: ['project:role:view', '项目岗位-查看'] })`
 * 码和名称全局唯一，重复的由 router.test.ts 查出来。
 */
export function definePermissions<K extends string>(table: Record<K, readonly [code: string, name: string]>): Record<K, PermissionCode> {
  const codes = {} as Record<K, PermissionCode>
  for (const key of Object.keys(table) as K[]) {
    const [code, name] = table[key]
    if (names.has(code) && names.get(code) !== name) throw new Error(`权限码 ${code} 登记了两个名称：${names.get(code)}、${name}`)
    names.set(code, name)
    codes[key] = code as PermissionCode
  }
  return codes
}

/** 权限码的名称，没登记的给空串 */
export const permissionName = (code: string) => names.get(code) ?? ''
/** 已登记的全部权限码和名称 */
export const permissionTable = () => [...names]
