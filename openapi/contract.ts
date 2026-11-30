// 模拟契约 = openapi/base.yaml + 各业务目录的 api.yaml。加一个页面只在自己目录里写 api.yaml，不改公共文件。
// 正式 OpenAPI 到位后，orval.config.ts 的 input 换成那份文件，这里和各目录的 api.yaml 一起删掉。
import { globSync, readFileSync } from 'node:fs'
import { parse } from 'yaml'

type Section = Record<string, unknown>
interface Doc {
  tags?: { name: string }[]
  paths?: Section
  components?: Record<string, Section>
}

/** 业务目录的 api.yaml 只能写这几样；info、servers 这类全局的在 base.yaml */
const PART_KEYS = ['tags', 'paths', 'components']
const COMPONENT_KEYS = ['schemas', 'parameters', 'responses', 'requestBodies']

/** 把一份片段并进契约；路径、结构、标签重名就报错，写明是哪个文件 */
export function mergePart(doc: Doc, part: Doc, file: string): void {
  const extra = Object.keys(part).filter((k) => !PART_KEYS.includes(k))
  if (extra.length > 0) throw new Error(`${file}：只能写 ${PART_KEYS.join('、')}，多了 ${extra.join('、')}`)
  const into = (target: Section, source: Section | undefined, what: string) => {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (key in target) throw new Error(`${file}：${what} ${key} 已经有了，换个名字`)
      target[key] = value
    }
  }
  for (const tag of part.tags ?? []) {
    doc.tags ??= []
    if (doc.tags.some((t) => t.name === tag.name)) throw new Error(`${file}：标签 ${tag.name} 已经有了，换个名字`)
    doc.tags.push(tag)
  }
  doc.paths ??= {}
  into(doc.paths, part.paths, '接口路径')
  for (const [kind, section] of Object.entries(part.components ?? {})) {
    if (!COMPONENT_KEYS.includes(kind)) throw new Error(`${file}：components 下只能写 ${COMPONENT_KEYS.join('、')}，多了 ${kind}`)
    doc.components ??= {}
    doc.components[kind] ??= {}
    into(doc.components[kind], section, `components.${kind}`)
  }
}

export function mockContract(root = '.'): Record<string, unknown> {
  const doc = parse(readFileSync(`${root}/openapi/base.yaml`, 'utf8')) as Doc
  const parts = globSync('src/features/**/api.yaml', { cwd: root }).map((f) => f.replaceAll('\\', '/')).sort()
  for (const file of parts) mergePart(doc, parse(readFileSync(`${root}/${file}`, 'utf8')) as Doc, file)
  return doc as Record<string, unknown>
}
