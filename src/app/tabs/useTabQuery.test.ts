import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, watch, type Component } from 'vue'
import { createMemoryHistory, createRouter, type LocationQueryRaw, type Router } from 'vue-router'
import { pendingRoute, trackPending } from '../router/pending'
import TabPages from './TabPages.vue'
import { useTabsStore } from './tabs.store'
import { useTabQuery } from './useTabQuery'

/** 扣住的代码块，到点再放 */
function held<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => ((resolve = yes), (reject = no)))
  return { promise, resolve, reject }
}
/** 定时器和它引出的跳转都跑完 */
async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 0))
    await flushPromises()
  }
}

let pinia: Pinia
let router: Router
let app: VueWrapper
let chunk: ReturnType<typeof held<Component>>
let guard: ReturnType<typeof held<boolean>> | null
/** 每次打开甲页面，拿到它的写地址函数 */
let writes: ((query: LocationQueryRaw) => void)[]
const condition = ref('')

const PageA = defineComponent({
  setup() {
    const write = useTabQuery()
    writes.push(write)
    watch(condition, (v) => write({ no: v || undefined }))
    return () => h('p', '甲')
  },
})
const PageB = defineComponent({ setup: () => () => h('p', '乙') })

const at = () => router.currentRoute.value.fullPath
const remembered = () => useTabsStore().find('/a')?.fullPath

beforeEach(async () => {
  pinia = createPinia()
  setActivePinia(pinia)
  chunk = held<Component>()
  guard = null
  writes = []
  condition.value = ''
  pendingRoute.value = null
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/a', component: PageA },
      { path: '/b', component: PageB },
      { path: '/lazy', component: () => chunk.promise },
      { path: '/denied', component: PageB, beforeEnter: () => false },
      { path: '/back', component: PageB, beforeEnter: () => '/a' },
    ],
  })
  trackPending(router)
  router.beforeEach(async () => (guard ? await guard.promise : true))
  router.afterEach((to, _from, failure) => {
    if (!failure) useTabsStore().open(to)
  })
  await router.push('/a')
  app = mount(TabPages, { global: { plugins: [router, pinia] } })
  await settle()
})
afterEach(() => {
  app.unmount()
  vi.restoreAllMocks()
})

describe('写进地址', () => {
  it('没有跳转时写进当前地址，空的不写', async () => {
    writes[0]!({ no: '1', org: undefined })
    await settle()
    expect(at()).toBe('/a?no=1')
    expect(remembered()).toBe('/a?no=1')
    writes[0]!({})
    await settle()
    expect(at()).toBe('/a')
  })

  it('连着写两次，以后一次为准，只换一次地址', async () => {
    const replace = vi.spyOn(router, 'replace')
    writes[0]!({ no: '1' })
    writes[0]!({ no: '2' })
    await settle()
    expect(at()).toBe('/a?no=2')
    expect(replace).toHaveBeenCalledTimes(1)
  })

  it('守卫慢：只发起一次；这时又改条件，等前一次写完再写', async () => {
    const replace = vi.spyOn(router, 'replace')
    guard = held<boolean>()
    const slow = guard
    writes[0]!({ no: '1' })
    await settle()
    expect(replace).toHaveBeenCalledTimes(1)
    writes[0]!({ no: '2' })
    await settle()
    expect(replace).toHaveBeenCalledTimes(1)
    guard = null
    slow.resolve(true)
    await settle()
    expect(at()).toBe('/a?no=2')
    expect(replace).toHaveBeenCalledTimes(2)
  })

  it('守卫不放行：不反复重试，页签仍记住条件，再改条件照常写', async () => {
    const replace = vi.spyOn(router, 'replace')
    guard = held<boolean>()
    guard.resolve(false)
    writes[0]!({ no: '1' })
    await settle()
    expect(at()).toBe('/a')
    expect(remembered()).toBe('/a?no=1')
    expect(replace).toHaveBeenCalledTimes(1)
    guard = null
    writes[0]!({ no: '2' })
    await settle()
    expect(at()).toBe('/a?no=2')
  })

  it('写过以后就不管了：之后带别的条件进来，不改回去', async () => {
    writes[0]!({ no: '1' })
    await settle()
    await router.push('/b')
    await router.push('/a?no=9')
    await settle()
    expect(at()).toBe('/a?no=9')
  })
})

describe('不打断没完成的跳转', () => {
  it('去别处的代码块还没到：照样跳过去，页签记住条件', async () => {
    const jump = router.push('/lazy')
    await settle()
    writes[0]!({ no: '1' })
    await settle()
    expect(remembered()).toBe('/a?no=1')
    expect(at()).toBe('/a')
    chunk.resolve(PageB)
    expect(await jump).toBeUndefined()
    await settle()
    expect(at()).toBe('/lazy')
    expect(remembered()).toBe('/a?no=1')
  })

  it('同一段代码里先改条件再跳转', async () => {
    condition.value = '1'
    const jump = router.push('/lazy')
    await settle()
    chunk.resolve(PageB)
    expect(await jump).toBeUndefined()
    await settle()
    expect(at()).toBe('/lazy')
    expect(remembered()).toBe('/a?no=1')
  })

  it('浏览器后退也算跳转', async () => {
    chunk.resolve(PageB)
    await router.push('/b')
    await router.push('/a')
    await settle()
    guard = held<boolean>()
    router.back()
    await settle()
    writes[0]!({ no: '1' })
    await settle()
    guard.resolve(true)
    await settle()
    expect(at()).toBe('/b')
    expect(remembered()).toBe('/a?no=1')
  })

  it('正在写地址时用户跳走：条件不丢，跳转照走', async () => {
    guard = held<boolean>()
    writes[0]!({ no: '1' })
    await settle()
    const jump = router.push('/b')
    await settle()
    guard.resolve(true)
    expect(await jump).toBeUndefined()
    await settle()
    expect(at()).toBe('/b')
    expect(remembered()).toBe('/a?no=1')
  })
})

describe('没跳成，补写', () => {
  it('代码块取不到', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const jump = router.push('/lazy')
    await settle()
    writes[0]!({ no: '1' })
    await settle()
    expect(at()).toBe('/a')
    chunk.reject(new Error('代码块取不到'))
    await expect(jump).rejects.toThrow('代码块取不到')
    await settle()
    expect(at()).toBe('/a?no=1')
    // 不能因为登记了 onError 就把原来的日志吞掉
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: '代码块取不到' }))
  })

  it('守卫不放行、守卫又转回本页', async () => {
    for (const [target, no] of [['/denied', '1'], ['/back', '2']] as const) {
      guard = held<boolean>()
      const jump = router.push(target)
      await settle()
      writes[0]!({ no })
      await settle()
      const before = at()
      expect(before).not.toContain(`no=${no}`)
      guard.resolve(true)
      guard = null
      await jump
      await settle()
      expect(at()).toBe(`/a?no=${no}`)
    }
  })

  it('正在写地址时被跳转取代，跳转又没成：先结束哪个都补写，以最新的条件为准', async () => {
    for (const { first, newer } of [
      { first: '写地址', newer: undefined },
      { first: '跳转', newer: undefined },
      { first: '写地址', newer: '9' },
      { first: '跳转', newer: '9' },
    ]) {
      await router.replace('/a')
      const writing = held<boolean>()
      guard = writing
      writes[0]!({ no: '1' })
      await settle()
      const leaving = held<boolean>()
      guard = leaving
      const jump = router.push('/denied')
      await settle()
      if (newer) writes[0]!({ no: newer })
      await settle()
      guard = null
      for (const g of first === '跳转' ? [leaving, writing] : [writing, leaving]) {
        g.resolve(true)
        await settle()
      }
      await jump
      await settle()
      expect(at(), `${first}先结束`).toBe(`/a?no=${newer ?? '1'}`)
    }
  })

  it('跳去当前地址，把没完成的跳转取代了', async () => {
    void router.push('/lazy')
    await settle()
    writes[0]!({ no: '1' })
    await settle()
    expect(at()).toBe('/a')
    await router.push('/a')
    await settle()
    expect(at()).toBe('/a?no=1')
    chunk.resolve(PageB)
    await settle()
    expect(at()).toBe('/a?no=1')
  })

  it('被取代的跳转结束得晚，不会把后一次当成已经结束', async () => {
    const first = held<boolean>()
    guard = first
    void router.push('/denied')
    await settle()
    guard = held<boolean>()
    const second = guard
    const jump = router.push('/lazy')
    await settle()
    first.resolve(false)
    await settle()
    writes[0]!({ no: '1' })
    await settle()
    second.resolve(true)
    chunk.resolve(PageB)
    expect(await jump).toBeUndefined()
    await settle()
    expect(at()).toBe('/lazy')
  })
})

describe('页签在后台', () => {
  it('不写到别的页面的地址上；从别的入口回来补写', async () => {
    await router.push('/b')
    await settle()
    writes[0]!({ no: '1' })
    await settle()
    expect(at()).toBe('/b')
    expect(remembered()).toBe('/a?no=1')
    // 应用搜索、浏览器后退进来的地址不带条件
    await router.push('/a')
    await settle()
    expect(at()).toBe('/a?no=1')
    expect(remembered()).toBe('/a?no=1')
  })

  it('页签关了，没跑完的查询回来不再写，也不动重新打开的页签', async () => {
    await router.push('/b')
    useTabsStore().remove('/a')
    await nextTick()
    await settle()
    await router.push('/a')
    await settle()
    expect(writes).toHaveLength(2)
    writes[0]!({ no: '旧' })
    await settle()
    expect(at()).toBe('/a')
    expect(remembered()).toBe('/a')
    writes[1]!({ no: '1' })
    await settle()
    expect(at()).toBe('/a?no=1')
  })
})
