// 列表型参照的名称：弹层里查到过的按字段记着，没见过的用 lookup 按 id 补，补不上框里先空着、不影响查询和保存。
// 换查询方案、从地址打开（列表），打开一张已有的（卡片），框里都要显示名称。列表、卡片两种页面模式共用。
import { shallowReactive, watch } from 'vue'
import type { RefItem, RefLoader } from '@/shared/ui/refs'

export interface NamedRef {
  key: string
  load?: RefLoader
  lookup?: (ids: string[]) => Promise<RefItem[]>
}

export function useRefNames(fields: NamedRef[], values: Record<string, unknown>) {
  const refs = fields.filter((f) => f.load || f.lookup)
  const seen = Object.fromEntries(refs.map((f) => [f.key, shallowReactive(new Map<string, RefItem>())]))
  const loaders = Object.fromEntries(
    refs.flatMap((f) => {
      const load = f.load
      if (!load) return []
      const remembered: RefLoader = async (q) => {
        const result = await load(q)
        for (const row of result.rows) seen[f.key]!.set(row.id, row)
        return result
      }
      return [[f.key, remembered]]
    }),
  )
  const chosen = (key: string) => ([values[key] ?? []].flat() as string[]).filter(Boolean)
  const asking = new Set<string>()
  watch(
    () => refs.map((f) => chosen(f.key)),
    (lists) =>
      lists.forEach((wanted, i) => {
        const f = refs[i]!
        const known = seen[f.key]!
        const unknown = wanted.filter((id) => !known.has(id) && !asking.has(`${f.key}:${id}`))
        if (!f.lookup || unknown.length === 0) return
        unknown.forEach((id) => asking.add(`${f.key}:${id}`))
        f.lookup(unknown)
          .then((items) => items.forEach((item) => known.set(item.id, item)))
          .catch(() => undefined)
          .finally(() => unknown.forEach((id) => asking.delete(`${f.key}:${id}`)))
      }),
    { immediate: true },
  )

  return {
    /** 交给 RefPicker 的 load：查到的顺手记下 */
    loader: (key: string): RefLoader | undefined => loaders[key],
    /** 交给 RefPicker 的 picked：现在选中的、已知名称的 */
    picked: (key: string): RefItem[] | undefined => {
      const known = seen[key]
      return known ? chosen(key).flatMap((id) => known.get(id) ?? []) : undefined
    },
    /** 按 id 取已知的一项：冲突对比、锁住的字段显示名称用 */
    item: (key: string, id: string): RefItem | undefined => seen[key]?.get(id),
  }
}
