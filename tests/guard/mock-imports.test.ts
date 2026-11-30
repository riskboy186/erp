// @vitest-environment node
// 业务目录的模拟接口互相引用的规矩（engineering.md“加一个页面”的 mock.ts）：
// 引用方向跟着档案引用走，不许成环；引别的业务目录只能引它的 mock.ts。反过来要查“谁引用了我”用 @/mocks/kit 的 references()。
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

/** src/features 下所有 mock.ts，路径用正斜杠、相对仓库根 */
function mockFiles(dir = 'src/features'): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = posix.join(dir, name)
    if (statSync(join(root, path)).isDirectory()) return mockFiles(path)
    return name === 'mock.ts' ? [path] : []
  })
}

/** 一个文件引了哪些模块：静态 import、export from、动态 import() */
function specifiersOf(source: string): string[] {
  const found = [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm)].map((m) => m[1] ?? '')
  return [...new Set(found)]
}

/** 换成仓库里的路径；包名、@/ 以外的别名返回 null */
function resolve(from: string, spec: string): string | null {
  let path: string
  if (spec.startsWith('@/')) path = posix.join('src', spec.slice(2))
  else if (spec.startsWith('.')) path = posix.normalize(posix.join(posix.dirname(from), spec))
  else return null
  return path.endsWith('.ts') || path.endsWith('.vue') ? path : `${path}.ts`
}

/** src/features/<域>/<资源>/ */
const dirOf = (path: string) => path.split('/').slice(0, 4).join('/')

/** 查一组 mock.ts：越界的引用和成的环，各写一行 */
export function mockImportProblems(files: Record<string, string>): string[] {
  const problems: string[] = []
  const edges = new Map<string, string[]>()
  for (const [file, source] of Object.entries(files)) {
    const targets: string[] = []
    for (const spec of specifiersOf(source)) {
      const path = resolve(file, spec)
      if (!path?.startsWith('src/features/') || dirOf(path) === dirOf(file)) continue
      if (!path.endsWith('/mock.ts')) problems.push(`${file} 引了别的业务目录的 ${path}：只能引它的 mock.ts`)
      else targets.push(path)
    }
    edges.set(file, targets)
  }
  // 找环：深度优先，走到正在走的路上就是环
  const state = new Map<string, 'doing' | 'done'>()
  const seen = new Set<string>()
  const walk = (file: string, trail: string[]) => {
    state.set(file, 'doing')
    for (const next of edges.get(file) ?? []) {
      if (state.get(next) === 'doing') {
        const loop = [...trail.slice(trail.indexOf(next)), next].map(dirOf).join(' → ')
        if (!seen.has(loop)) problems.push(`模拟接口成环：${loop}。反过来的查询改用 @/mocks/kit 的 references()`)
        seen.add(loop)
      } else if (!state.has(next) && edges.has(next)) walk(next, [...trail, next])
    }
    state.set(file, 'done')
  }
  for (const file of edges.keys()) if (!state.has(file)) walk(file, [file])
  return problems
}

describe('模拟接口互相引用', () => {
  const W = 'src/features/supply/warehouse/mock.ts'
  const M = 'src/features/supply/material/mock.ts'
  const O = 'src/features/supply/onhand/mock.ts'

  it('单向引用别的目录的 mock.ts、引自己目录的、引 kit：放行', () => {
    expect(
      mockImportProblems({
        [W]: "import { references } from '@/mocks/kit'\nimport { PERM } from './route'",
        [M]: "import { warehouseRefs } from '@/features/supply/warehouse/mock'",
        [O]: "import { findMaterial } from '../material/mock'\nimport { findWarehouse } from '@/features/supply/warehouse/mock.ts'",
      }),
    ).toEqual([])
  })

  it('成环：报出环上的目录，同一个环只报一次', () => {
    const problems = mockImportProblems({
      [W]: "import { stock } from '../onhand/mock'",
      [M]: "import { warehouses } from '../warehouse/mock'",
      [O]: "import { materials } from '../material/mock'",
    })
    expect(problems).toEqual([
      '模拟接口成环：src/features/supply/warehouse → src/features/supply/onhand → src/features/supply/material → src/features/supply/warehouse。反过来的查询改用 @/mocks/kit 的 references()',
    ])
  })

  it('动态 import() 也算', () => {
    const problems = mockImportProblems({
      [W]: "import { materials } from '../material/mock'",
      [M]: "const lazy = () => import('@/features/supply/warehouse/mock')",
    })
    expect(problems).toHaveLength(1)
  })

  it('引别的目录的 route.ts、页面：报', () => {
    expect(mockImportProblems({ [W]: "import { PERM as MATERIAL } from '../material/route'" })).toEqual([
      `${W} 引了别的业务目录的 src/features/supply/material/route.ts：只能引它的 mock.ts`,
    ])
  })

  it('仓库里现有的 mock.ts 都守规矩', () => {
    const files = mockFiles()
    expect(files.length).toBeGreaterThan(0)
    expect(mockImportProblems(Object.fromEntries(files.map((f) => [f, readFileSync(join(root, f), 'utf8')])))).toEqual([])
  })
})
