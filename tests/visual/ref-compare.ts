// 和参照比对齐：原型 / 参照截图 / 我们的页面，量位置、字号、颜色。不进 pnpm check，手动跑。
// 两次手量都靠临时脚本，量法没留下；这里收成一个。用法见 docs/standards/engineering.md 的“和参照比”。
//
//   node tests/visual/ref-compare.ts pages [页面键…]   原型和我们的同一页按 2559×1215 截图，按文字配对列出差（要先起 5273 我们的、5184 原型）
//   node tests/visual/ref-compare.ts rows <图> <y0> <y1> <线x0> <线x1> <字x0> <字x1>   逐行扫一张图：横线所在行、文字所在行段
//
// 截图和数据写到 test-results/ref-compare/。参照截图是 JPEG，“rows”量出来有 ±1～2px 的模糊误差。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { chromium, type Page } from '@playwright/test'

const OURS = process.env.OURS_URL ?? 'http://127.0.0.1:5273'
const PROTO = process.env.PROTO_URL ?? 'http://127.0.0.1:5184'
const OUT = resolve('test-results/ref-compare')
const VIEWPORT = { width: 2559, height: 1215 }

const clickButton = (name: string) => async (page: Page) => {
  await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
  await page.waitForTimeout(800)
}
/** 页面键：原型的地址（#页面名）和我们的路由 */
const PAGES: Record<string, { proto: string; ours: string; then?: (page: Page) => Promise<void> }> = {
  home: { proto: '/#home', ours: '/home' },
  role: { proto: '/#project-role', ours: '/project/roles' },
  list: { proto: '/#purchase', ours: '/samples/list' },
  bill: { proto: '/#change-order', ours: '/samples/bill' },
  billcard: { proto: '/#change-order', ours: '/samples/bill', then: clickButton('新增') },
  archive: { proto: '/#supplier', ours: '/samples/archive' },
  archivecard: { proto: '/#supplier', ours: '/samples/archive', then: clickButton('新增') },
}

interface Text { t: string; x: number; y: number; w: number; fs: string; fw: string; color: string }
interface Box { key: string; x: number; y: number; w: number; h: number; textX: number }

/** 在页面里取：每段文字的位置和样式，每个输入框外框和文字起点 */
function collect() {
  const shown = (el: Element) => {
    const cs = getComputedStyle(el)
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number.parseFloat(cs.opacity) > 0
  }
  const r1 = (n: number) => Math.round(n * 10) / 10
  const inView = (r: DOMRect) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
  const texts: Text[] = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const t = (walker.currentNode.textContent ?? '').replace(/\s+/g, ' ').trim()
    const el = walker.currentNode.parentElement
    if (!t || !el || !shown(el) || el.closest('[aria-hidden="true"]')) continue
    const range = document.createRange()
    range.selectNodeContents(walker.currentNode)
    const r = range.getBoundingClientRect()
    if (!inView(r)) continue
    const cs = getComputedStyle(el)
    texts.push({ t, x: r1(r.x), y: r1(r.y), w: r1(r.width), fs: cs.fontSize, fw: cs.fontWeight, color: cs.color })
  }
  const boxes: Box[] = []
  for (const input of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=checkbox]):not([type=radio]), textarea')) {
    if (!shown(input)) continue
    let frame: Element = input
    for (let el: Element | null = input, i = 0; el && i < 5; el = el.parentElement, i++) {
      const cs = getComputedStyle(el)
      if (Number.parseFloat(cs.borderTopWidth) > 0 || (cs.boxShadow && cs.boxShadow !== 'none')) {
        frame = el
        break
      }
    }
    const r = frame.getBoundingClientRect()
    if (!inView(r)) continue
    const ir = input.getBoundingClientRect()
    const key = input.placeholder || input.value || input.getAttribute('aria-label') || ''
    boxes.push({ key, x: r1(r.x), y: r1(r.y), w: r1(r.width), h: r1(r.height), textX: r1(ir.x + Number.parseFloat(getComputedStyle(input).paddingLeft)) })
  }
  return { texts, boxes }
}

async function pages(keys: string[]) {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome' })
  for (const key of keys.length > 0 ? keys : Object.keys(PAGES)) {
    const spec = PAGES[key]
    if (!spec) throw new Error(`没有页面键 ${key}，可用：${Object.keys(PAGES).join(' ')}`)
    const got: Record<string, ReturnType<typeof collect>> = {}
    for (const side of ['proto', 'ours'] as const) {
      const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 })
      const page = await context.newPage()
      await page.goto((side === 'proto' ? PROTO : OURS) + spec[side])
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1200)
      if (spec.then) await spec.then(page)
      await page.mouse.move(VIEWPORT.width - 5, VIEWPORT.height - 5)
      await page.screenshot({ path: `${OUT}/${key}-${side}.png` })
      got[side] = await page.evaluate(collect)
      await context.close()
    }
    writeFileSync(`${OUT}/${key}.json`, JSON.stringify(got, null, 1))
    report(key, got.proto!, got.ours!)
  }
  await browser.close()
}

/** 按文字配对：位置差 1px 以上、字号字重颜色不同的列出来；原型有我们没有的、我们多出来的也列 */
function report(key: string, proto: ReturnType<typeof collect>, ours: ReturnType<typeof collect>) {
  const d = (a: number, b: number) => Math.round((b - a) * 10) / 10
  console.log(`== ${key}：文字（原型 x,y | 差 dx,dy,dw）`)
  const used = new Set<number>()
  for (const p of proto.texts) {
    const i = ours.texts.findIndex((o, j) => !used.has(j) && o.t === p.t)
    if (i < 0) {
      console.log(`  缺 "${p.t}" @${Math.round(p.x)},${Math.round(p.y)}`)
      continue
    }
    used.add(i)
    const o = ours.texts[i]!
    const style = [p.fs !== o.fs || p.fw !== o.fw ? `字 ${p.fs}/${p.fw}→${o.fs}/${o.fw}` : '', p.color !== o.color ? `色 ${p.color}→${o.color}` : ''].filter(Boolean).join(' ')
    if ([o.x - p.x, o.y - p.y, o.w - p.w].some((v) => Math.abs(v) >= 1) || style)
      console.log(`  "${p.t}" ${Math.round(p.x)},${Math.round(p.y)} | ${d(p.x, o.x)},${d(p.y, o.y)},${d(p.w, o.w)} ${style}`)
  }
  const extra = ours.texts.filter((_, j) => !used.has(j)).map((o) => `"${o.t}"@${Math.round(o.x)},${Math.round(o.y)}`)
  if (extra.length > 0) console.log(`  我们多的：${extra.slice(0, 40).join(' ')}`)
  console.log(`== ${key}：输入框（按行再按列配对：x,y,w,h 字起）`)
  const sort = (l: Box[]) => [...l].sort((a, b) => Math.round(a.y / 10) - Math.round(b.y / 10) || a.x - b.x)
  const ps = sort(proto.boxes)
  const os = sort(ours.boxes)
  const s = (b?: Box) => (b ? `"${b.key.slice(0, 8)}" ${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)},${Math.round(b.h)} 字起${Math.round(b.textX)}` : '—')
  for (let i = 0; i < Math.max(ps.length, os.length); i++) console.log(`  ${s(ps[i])}  |  ${s(os[i])}`)
}

/** 逐行扫：某段 x 里九成以上像素不是白的算横线；某段 x 里有深色像素（灰度 < 150）算文字行 */
async function rows(file: string, args: number[]) {
  const [y0, y1, lx0, lx1, tx0, tx1] = args
  if ([y0, y1, lx0, lx1, tx0, tx1].some((n) => n === undefined || Number.isNaN(n))) throw new Error('rows <图> <y0> <y1> <线x0> <线x1> <字x0> <字x1>')
  const type = extname(file).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg'
  const url = `data:${type};base64,${readFileSync(file).toString('base64')}`
  const browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  const result = await page.evaluate(
    async ({ url, y0, y1, lx0, lx1, tx0, tx1 }) => {
      const img = new Image()
      img.src = url
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      const gray = (x: number, y: number) => {
        const [r, g, b] = ctx.getImageData(x, y, 1, 1).data
        return Math.round(0.299 * r! + 0.587 * g! + 0.114 * b!)
      }
      const lines: string[] = []
      const textRows: number[] = []
      for (let y = y0; y < y1; y++) {
        let dark = 0
        let sum = 0
        for (let x = lx0; x < lx1; x++) {
          const v = gray(x, y)
          sum += v
          if (v < 245) dark++
        }
        if (dark > 0.9 * (lx1 - lx0)) lines.push(`${y}(${Math.round(sum / (lx1 - lx0))})`)
        let min = 255
        for (let x = tx0; x < tx1; x++) min = Math.min(min, gray(x, y))
        if (min < 150) textRows.push(y)
      }
      const segs: string[] = []
      for (let i = 0; i < textRows.length; ) {
        let j = i
        while (j + 1 < textRows.length && textRows[j + 1] === textRows[j]! + 1) j++
        segs.push(`${textRows[i]}-${textRows[j]}`)
        i = j + 1
      }
      return { lines, segs }
    },
    { url, y0: y0!, y1: y1!, lx0: lx0!, lx1: lx1!, tx0: tx0!, tx1: tx1! },
  )
  await browser.close()
  console.log('横线（行号(平均灰度)）', result.lines.join(' '))
  console.log('文字行段', result.segs.join(' '))
}

const [command, ...rest] = process.argv.slice(2)
if (command === 'pages') await pages(rest)
else if (command === 'rows') await rows(rest[0] ?? '', rest.slice(1).map((n) => Number.parseInt(n, 10)))
else console.log('用法：node tests/visual/ref-compare.ts pages [页面键…] | rows <图> <y0> <y1> <线x0> <线x1> <字x0> <字x1>')
