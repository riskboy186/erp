import { describe, expect, it } from 'vitest'
import { permissionTable } from '../permissions'
import { router, tabRoutes } from './index'

const duplicates = (list: unknown[]) => list.filter((v, i) => list.indexOf(v) !== i)

/** 各业务目录 route.ts 导出的 PERM */
const declared = Object.entries(import.meta.glob<Record<string, string>>('/src/features/**/route.ts', { eager: true, import: 'PERM' }))

describe('路由与权限码唯一', () => {
  // 重名路由会被 vue-router 静默覆盖，所以比对登记数和实际生效数
  it('路由名和路径不重复', () => {
    expect(duplicates(tabRoutes.map((r) => r.name))).toEqual([])
    expect(duplicates(tabRoutes.map((r) => r.path))).toEqual([])
    expect(router.getRoutes().filter((r) => r.meta.tab)).toHaveLength(tabRoutes.length)
  })

  it('每个业务目录都有 route.ts，并导出 PERM', () => {
    expect(declared.length).toBeGreaterThan(0)
    for (const [file, perm] of declared) expect(perm, `${file} 没有导出 PERM`).toBeTypeOf('object')
  })

  it('权限码不跨目录重复，名称齐全且不重复', () => {
    const codes = declared.flatMap(([, perm]) => Object.values(perm))
    expect(duplicates(codes)).toEqual([])
    const table = permissionTable()
    expect(table.map(([code]) => code).sort()).toEqual([...codes].sort())
    expect(table.filter(([, name]) => !name)).toEqual([])
    expect(duplicates(table.map(([, name]) => name))).toEqual([])
  })

  // 面包屑是“业务域 / 模块 / 分组 / 页面”，分组和页面同名会连着显示两遍（两次盲测的清单都这样写过）
  it('全部应用里的分组不和页面同名', () => {
    for (const r of tabRoutes) if (r.meta?.nav) expect(r.meta.nav.at(-1), `${r.path} 的分组和页面同名，换成分组的名字`).not.toBe(r.meta.title)
  })

  it('需要权限的路由，权限码都登记过', () => {
    const codes = new Set(permissionTable().map(([code]) => code))
    for (const r of tabRoutes) if (r.meta?.permission) expect(codes.has(r.meta.permission), `${r.path} 的权限码没登记`).toBe(true)
  })
})
