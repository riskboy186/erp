// 档案参照的数据形状。
export interface RefItem {
  id: string
  code: string
  name: string
  /** 已停用：默认不列出；已选中的停用项照常显示，标“已停用” */
  enabled?: boolean
}

/** 树型候选 */
export interface RefNode extends RefItem {
  children?: RefNode[]
}

/** 列表型候选：除了编码和名称还要看的列 */
export interface RefColumn {
  key: string
  label: string
  width?: number
}
export type RefRow = RefItem & { [key: string]: unknown }

export interface RefQuery {
  keyword: string
  includeDisabled: boolean
  /** 从 1 开始 */
  page: number
  size: number
}
export type RefLoader = (query: RefQuery) => Promise<{ rows: RefRow[]; total: number }>

/** 弹窗的树和列表里：编码 + 名称 */
export const refText = (item: RefItem) => `${item.code} ${item.name}${item.enabled === false ? '（已停用）' : ''}`.trim()
/** 参照框里只显示名称，照参照站（用户 2026-11-26 定）；编码在悬停提示里 */
export const refName = (item: RefItem) => `${item.name}${item.enabled === false ? '（已停用）' : ''}`

export function findRef(nodes: RefNode[], id: string): RefNode | undefined {
  for (const n of nodes) {
    const hit = n.id === id ? n : findRef(n.children ?? [], id)
    if (hit) return hit
  }
  return undefined
}

/** 一个节点下面的全部下级；停用的连同它的下级一起跳过，除非要看停用 */
export function refDescendants(node: RefNode, includeDisabled: boolean): RefNode[] {
  return (node.children ?? []).flatMap((c) => (c.enabled === false && !includeDisabled ? [] : [c, ...refDescendants(c, includeDisabled)]))
}

/** 命中的节点连同它的上级一起留下 */
export function filterRefs(nodes: RefNode[], keyword: string, includeDisabled: boolean): RefNode[] {
  return nodes.flatMap((n) => {
    if (n.enabled === false && !includeDisabled) return []
    const children = filterRefs(n.children ?? [], keyword, includeDisabled)
    if (children.length === 0 && keyword !== '' && !refText(n).includes(keyword)) return []
    return [{ ...n, children }]
  })
}
