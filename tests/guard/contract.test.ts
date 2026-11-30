// @vitest-environment node
// 模拟契约按业务目录拆开写：重名、写了不该写的要报出来是哪个文件。
import { describe, expect, it } from 'vitest'
import { mergePart, mockContract } from '../../openapi/contract'

const base = () => ({
  tags: [{ name: 'org' }],
  paths: { '/orgs/tree': {} },
  components: { schemas: { OrgNode: {} } },
})

describe('模拟契约合成', () => {
  it('现有的片段合得起来，项目岗位的接口在里面', () => {
    const doc = mockContract() as { paths: object; components: { schemas: object } }
    expect(Object.keys(doc.paths)).toContain('/project-roles')
    expect(Object.keys(doc.components.schemas)).toContain('ProjectRole')
  })

  it('路径、结构、标签重名都报错，写明文件', () => {
    const file = 'src/features/a/b/api.yaml'
    expect(() => mergePart(base(), { paths: { '/orgs/tree': {} } }, file)).toThrow(/a\/b\/api\.yaml：接口路径 \/orgs\/tree 已经有了/)
    expect(() => mergePart(base(), { components: { schemas: { OrgNode: {} } } }, file)).toThrow(/components\.schemas OrgNode 已经有了/)
    expect(() => mergePart(base(), { tags: [{ name: 'org' }] }, file)).toThrow(/标签 org 已经有了/)
  })

  it('全局的东西不能写在片段里', () => {
    expect(() => mergePart(base(), { info: {} } as never, 'x.yaml')).toThrow(/多了 info/)
    expect(() => mergePart(base(), { components: { securitySchemes: {} } }, 'x.yaml')).toThrow(/多了 securitySchemes/)
  })

  it('不重名就并进去', () => {
    const doc = base()
    mergePart(doc, { tags: [{ name: 'unit' }], paths: { '/units': {} }, components: { schemas: { Unit: {} } } }, 'x.yaml')
    expect(Object.keys(doc.paths)).toEqual(['/orgs/tree', '/units'])
    expect(doc.tags.map((t) => t.name)).toEqual(['org', 'unit'])
  })
})
