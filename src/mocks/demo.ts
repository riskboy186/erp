import type { DemoAccounts } from '@/app/session.store'
import { users } from './seed'

/**
 * 模拟模式不用登录：打开就是示例管理员，右上角菜单里换示例账号。
 * 端到端在页面脚本之前写 `globalThis.__erpMockLogin`：写账号就用它开局；写 `form` 就照常出登录页，用来测登录页、退出和会话失效。
 */
export function demoAccounts(): DemoAccounts | null {
  const choice = (globalThis as { __erpMockLogin?: string }).__erpMockLogin
  if (choice === 'form') return null
  return {
    users: users.map(({ id, username, name }) => ({ id, username, name })),
    initial: users.some((u) => u.username === choice) ? choice! : 'admin',
    credentialsOf(username) {
      const user = users.find((u) => u.username === username)
      if (!user) throw new Error(`没有示例账号 ${username}`)
      return { username: user.username, password: user.password }
    },
  }
}
