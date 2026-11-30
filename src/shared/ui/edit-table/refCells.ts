// 表格里参照格的名称：格子里存 id，显示名称。按候选（列上的 ref 对象）记着见过的项，浏览、编辑、冲突对比都从这里取。
// 树型的候选取一次全记下；列表型的弹层里查到的顺手记下，没见过的用 lookup 按 id 补，补不上格子先空着、不影响保存。
import { shallowReactive } from 'vue'
import { type RefItem, type RefLoader, type RefNode } from '../refs'
import type { RefSource } from './types'

const memory = new WeakMap<RefSource, Map<string, RefItem>>()
const trees = new WeakMap<RefSource, { nodes: RefNode[]; loading: boolean }>()
const loaders = new WeakMap<RefSource, RefLoader>()
const asking = new WeakMap<RefSource, Set<string>>()

function known(source: RefSource): Map<string, RefItem> {
  let map = memory.get(source)
  if (!map) memory.set(source, (map = shallowReactive(new Map<string, RefItem>())))
  return map
}
const flatten = (nodes: RefNode[]): RefNode[] => nodes.flatMap((n) => [n, ...flatten(n.children ?? [])])
function remember(source: RefSource, items: RefItem[]) {
  const map = known(source)
  for (const item of items) map.set(item.id, item)
}

/** 见过的一项；没见过是 undefined */
export const refItemOf = (source: RefSource, id: string | null | undefined): RefItem | undefined => (id ? known(source).get(id) : undefined)

/** 树型的候选：写死的直接用，取数函数只调一次 */
export function refTree(source: RefSource): { nodes: RefNode[]; loading: boolean } {
  let state = trees.get(source)
  if (state) return state
  state = shallowReactive({ nodes: [] as RefNode[], loading: false })
  trees.set(source, state)
  const { nodes } = source
  if (Array.isArray(nodes)) {
    state.nodes = nodes
    remember(source, flatten(nodes))
  } else if (nodes) {
    const target = state
    target.loading = true
    nodes()
      .then((list) => {
        target.nodes = list
        remember(source, flatten(list))
      })
      .catch(() => trees.delete(source))
      .finally(() => (target.loading = false))
  }
  return state
}

/** 列表型的候选：弹层查到的顺手记下 */
export function refLoader(source: RefSource): RefLoader | undefined {
  const load = source.load
  if (!load) return undefined
  let wrapped = loaders.get(source)
  if (!wrapped) {
    wrapped = async (query) => {
      const result = await load(query)
      remember(source, result.rows)
      return result
    }
    loaders.set(source, wrapped)
  }
  return wrapped
}

/** 格子里有、还不知道名称的 id：树型先取树，列表型用 lookup 补 */
export function resolveRefs(source: RefSource, ids: string[]): void {
  if (source.nodes) {
    refTree(source)
    return
  }
  const lookup = source.lookup
  if (!lookup) return
  let pending = asking.get(source)
  if (!pending) asking.set(source, (pending = new Set()))
  const map = known(source)
  const missing = [...new Set(ids)].filter((id) => id && !map.has(id) && !pending.has(id))
  if (missing.length === 0) return
  const waiting = pending
  missing.forEach((id) => waiting.add(id))
  lookup(missing)
    .then((items) => remember(source, items))
    .catch(() => undefined)
    .finally(() => missing.forEach((id) => waiting.delete(id)))
}
