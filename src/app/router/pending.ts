import { shallowRef } from 'vue'
import { isNavigationFailure, NavigationFailureType, type RouteLocationNormalized, type Router } from 'vue-router'

/** 还没完成的跳转要去哪里，没有就是 null。vue-router 自己的 pendingLocation 不对外 */
export const pendingRoute = shallowRef<RouteLocationNormalized | null>(null)

/** 要赶在其他守卫之前登记：守卫里有等接口的 */
export function trackPending(router: Router) {
  router.beforeEach((to) => {
    pendingRoute.value = to
  })
  router.afterEach((to, _from, failure) => {
    // 被取代的跳转结束得晚，不能把后来那次的记录清掉。
    // 跳到当前地址不经过守卫，但会取代没完成的那次，所以也清
    if (pendingRoute.value === to || isNavigationFailure(failure, NavigationFailureType.duplicated)) pendingRoute.value = null
  })
  router.onError((error, to) => {
    if (pendingRoute.value === to) pendingRoute.value = null
    // 有人登记 onError，vue-router 就不再自己打日志
    console.error(error)
  })
}
