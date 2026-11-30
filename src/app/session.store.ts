import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { getMe, login as loginApi, logout as logoutApi } from '@/api/generated/auth/auth'
import type { LoginBody, Me } from '@/api/generated/model'
import type { PermissionCode } from './permissions'

// 令牌放 sessionStorage：刷新还在、关窗即失效。后端若改用 HttpOnly Cookie，只改这里。
const TOKEN_KEY = 'erp.token'

/** 示例账号：只在模拟模式由 main.ts 交进来。有它就不出登录页，打开即用 `initial` 进入，右上角可以换 */
export interface DemoAccounts {
  users: { id: string; username: string; name: string }[]
  initial: string
  credentialsOf: (username: string) => LoginBody
}

export const useSessionStore = defineStore('session', () => {
  const token = ref<string | null>(sessionStorage.getItem(TOKEN_KEY))
  const me = ref<Me | null>(null)
  const demo = shallowRef<DemoAccounts | null>(null)
  const permissions = computed(() => new Set(me.value?.permissions))
  const isLoggedIn = computed(() => token.value !== null)

  function setToken(value: string | null) {
    token.value = value
    if (value === null) sessionStorage.removeItem(TOKEN_KEY)
    else sessionStorage.setItem(TOKEN_KEY, value)
  }

  async function login(body: LoginBody) {
    const result = await loginApi(body)
    setToken(result.token)
    me.value = result.me
  }

  /** 刷新页面后用令牌换回用户信息 */
  async function restore() {
    if (token.value && !me.value) me.value = await getMe()
  }

  function clear() {
    setToken(null)
    me.value = null
  }

  async function logout() {
    try {
      await logoutApi()
    } finally {
      clear()
    }
  }

  function has(code: PermissionCode) {
    return permissions.value.has(code)
  }

  function enableDemo(accounts: DemoAccounts) {
    demo.value = accounts
  }

  /** 用示例账号登录；不给账号就用打开时的那个。没有示例账号时什么都不做 */
  async function signInDemo(username?: string) {
    if (!demo.value) return
    await login(demo.value.credentialsOf(username ?? demo.value.initial))
  }

  return { token, me, demo, isLoggedIn, login, restore, logout, clear, has, enableDemo, signInDemo }
})
