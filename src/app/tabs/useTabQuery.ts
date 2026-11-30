import { onScopeDispose, watch } from 'vue'
import { isNavigationFailure, NavigationFailureType, useRouter, type LocationQueryRaw } from 'vue-router'
import { pendingRoute } from '../router/pending'
import { useTab } from './tabHost'
import { tabKeyOf, useTabsStore } from './tabs.store'

/**
 * 页面条件写进地址，值是 undefined 的不写。页面不直接调 router.replace：
 * 有跳转没完成时 replace 会让 vue-router 取消那次跳转；页签在后台时 replace 改的是别的页面的地址。
 *
 * 条件先记到页签上，切回来就还在。地址要等本页签在前台、又没有跳转没完成才写；
 * 跳转没成、人还留在本页，或者从别的入口回到本页，再补写。
 */
export function useTabQuery(): (query: LocationQueryRaw) => void {
  const router = useRouter()
  const tabs = useTabsStore()
  const { key } = useTab()
  /** 最近一次要写的 */
  let latest = ''
  /** 它还没写进地址 */
  let waiting = false
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  // 晚一拍：同一段代码里先改条件再跳转时，跳转要过几个微任务才进守卫
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(() => void write(), 0)
  }

  async function write() {
    if (!waiting || closed || pendingRoute.value) return
    if (tabKeyOf(router.currentRoute.value) !== key) return
    waiting = false
    const failure = await router.replace(latest)
    // 只有被别的跳转取代才等着重写；守卫不放行、出错都不重试，免得反复发起
    if (isNavigationFailure(failure, NavigationFailureType.cancelled)) {
      waiting = true
      schedule()
    }
  }

  watch([router.currentRoute, pendingRoute], () => {
    if (waiting) schedule()
  })
  onScopeDispose(() => {
    closed = true
    clearTimeout(timer)
  })

  return (query) => {
    // 页签关了，之前没跑完的查询才回来
    if (closed) return
    latest = router.resolve({ path: key, query }).fullPath
    waiting = true
    tabs.setAddress(key, latest)
    schedule()
  }
}
