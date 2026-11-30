// @vitest-environment node
// AI 入口（docs/maintenance.md“AI 入口”）：入口和做法里写到的文件都在；每种页面模式都有做法；给各家 AI 的指路文件只指路、不超过各家的上限。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (file: string) => readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n')
const listMd = (dir: string) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.md')).map((f) => posix.join(dir, f))

/** 入口和做法：写到的文件要在 */
const ENTRY_DOCS = ['AGENTS.md', 'docs/maintenance.md', ...listMd('docs/pages')]

/** 给各家 AI 的指路文件：只写“先读 AGENTS.md”，不写规则正文 */
const POINTERS = ['CLAUDE.md', 'GEMINI.md', '.github/copilot-instructions.md', '.trae/rules/erp.md', '.lingma/rules/erp.md']

/** 反引号里按仓库路径核对的开头；带 <、*、空格的是占位，不核对 */
const REPO_PATH = /^(src|docs|tests|lint|openapi|examples|\.github|\.trae|\.lingma)\/[^<>*\s]*$/

/** 一份文档里写到的仓库路径：链接按文档所在目录算，反引号里的按仓库根目录算 */
function mentionedPaths(file: string, text: string): string[] {
  const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => (m[1] ?? '').split('#')[0] ?? '')
    .filter((t) => t && !/^[a-z]+:/i.test(t))
    .map((t) => posix.normalize(posix.join(posix.dirname(file), t)))
  const ticks = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] ?? '').filter((t) => REPO_PATH.test(t))
  return [...new Set([...links, ...ticks])]
}

/** 去掉开头的 --- 文件头 */
const body = (text: string) => text.replace(/^---\n[\s\S]*?\n---\n/, '')

describe('AI 入口', () => {
  it('取路径：链接按文档目录算，反引号只认仓库路径，占位不算', () => {
    const text = '[a](card.md) [b](../AGENTS.md#x) [c](https://x.y) `src/a.ts` `src/features/<域>/` `pnpm check` `tests/e2e/*.ts`'
    expect(mentionedPaths('docs/pages/list.md', text)).toEqual(['docs/pages/card.md', 'docs/AGENTS.md', 'src/a.ts'])
  })

  it('入口和做法里写到的文件都在', () => {
    const missing = ENTRY_DOCS.flatMap((file) => mentionedPaths(file, read(file)).filter((p) => !existsSync(join(root, p))).map((p) => `${file}：${p}`))
    expect(missing).toEqual([])
  })

  it('每个页面模式的 define* 规格都有一份做法，AGENTS.md 连到每份做法', () => {
    const pages = listMd('docs/pages')
    const recipes = pages.map(read).join('\n')
    const specs = readdirSync(join(root, 'src/shared/patterns'))
      .map((d) => posix.join('src/shared/patterns', d, 'spec.ts'))
      .filter((f) => existsSync(join(root, f)))
    const defines = specs.flatMap((f) => [...read(f).matchAll(/export function (define\w+)/g)].map((m) => m[1] ?? ''))
    expect(defines.length).toBeGreaterThan(0)
    expect(defines.filter((d) => !recipes.includes(d))).toEqual([])
    const entry = read('AGENTS.md')
    expect(pages.filter((p) => !entry.includes(`](${p})`))).toEqual([])
  })

  it('指路文件只指路：提到 AGENTS.md，正文不超过 3 行', () => {
    for (const file of POINTERS) {
      const lines = body(read(file)).split('\n').filter((l) => l.trim())
      expect(lines.join('\n'), file).toContain('AGENTS.md')
      expect(lines.length, file).toBeLessThanOrEqual(3)
    }
  })

  it('Trae、通义灵码的规则目录里只有登记过的指路文件，不超过它们的上限', () => {
    for (const dir of ['.trae/rules', '.lingma/rules']) {
      const files = readdirSync(join(root, dir)).map((f) => posix.join(dir, f))
      expect(files.filter((f) => !POINTERS.includes(f)), dir).toEqual([])
    }
    // 通义灵码：单个规则文件不超过 10000 字符
    for (const f of listMd('.lingma/rules')) expect(read(f).length, f).toBeLessThanOrEqual(10000)
    // Trae：全部规则（含 AGENTS.md、CLAUDE.md）合计不超过 32K 字节
    const trae = ['AGENTS.md', 'CLAUDE.md', ...listMd('.trae/rules')].reduce((n, f) => n + statSync(join(root, f)).size, 0)
    expect(trae).toBeLessThanOrEqual(32 * 1000)
  })
})
