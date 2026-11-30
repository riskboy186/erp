// 模拟接口由基座自动加载。演示数据只存在当前页面的内存中。
import {
  QualificationTypeValuesCategory,
  type FieldError,
  type QualificationType,
  type QualificationTypeDelete,
  type QualificationTypeRow,
  type QualificationTypeSave,
  type QualificationTypeValues,
  type RowResult,
} from '@/api/generated/model'
import {
  delay, fail, forbidden, http, HttpResponse, LATENCY, notFound, now, serverError,
  takeListFailure, takeSaveFailure, unauthorized, userOf,
} from '@/mocks/kit'
import type { RequestHandler } from 'msw'
import { PERM } from './route'

type RecordWithReferences = QualificationType & { references: string[] }

function seed(
  code: string,
  name: string,
  category: QualificationTypeValues['category'],
  issuer: string,
  validity: string,
  extra: Partial<RecordWithReferences> = {},
): RecordWithReferences {
  return {
    id: code,
    code,
    name,
    category,
    issuer,
    validity,
    version: 1,
    enabled: true,
    scope: '',
    verification: '',
    references: [],
    updatedBy: '示例管理员',
    updatedAt: '2026-11-20 09:30:00',
    ...extra,
  }
}

const records = new Map<string, RecordWithReferences>([
  seed('AQ-001', '施工安全管理资质', '安全管理', '示例建设安全协会', '3 年', {
    scope: '适用于施工现场专职安全管理人员。',
    verification: '核对证书编号、持证人和有效期，保存核验记录。',
    references: ['XM2026001 科创园改造项目', 'XM2026002 综合楼建设项目'],
  }),
  seed('AQ-002', '高处作业操作资质', '安全管理', '示例安全培训中心', '6 年'),
  seed('AQ-003', '施工用电作业资质', '安全管理', '示例安全培训中心', '6 年'),
  seed('JS-001', '工程测量资质', '工程技术', '示例工程技术协会', '5 年', {
    scope: '适用于项目现场测量、放线和成果复核岗位。',
    verification: '核查原件或电子证明，录入证书编号。',
  }),
  seed('JS-002', '建筑信息模型应用资质', '工程技术', '示例数字建造中心', '3 年'),
  seed('GL-001', '工程项目管理资质', '项目管理', '示例项目管理协会', '3 年'),
  seed('GL-002', '工程造价管理资质', '项目管理', '示例工程造价协会', '4 年'),
  seed('ZL-001', '工程质量检查资质', '质量管理', '示例工程质量中心', '3 年'),
  seed('ZL-002', '工程材料检测资质', '质量管理', '示例工程质量中心', '5 年'),
  seed('ZL-003', '施工资料审核资质', '质量管理', '示例工程质量中心', '长期有效'),
  seed('ZZ-001', '旧版现场检查员资质', '质量管理', '示例工程质量中心', '3 年', { enabled: false }),
].map((record) => [record.id, record]))
const saved = new Map<string, QualificationType>()
let nextId = 1

const title = (record: QualificationType) => `${record.code} ${record.name}`
const referenced = (record: RecordWithReferences) =>
  `已被 ${record.references.length} 个项目引用，可在修改中停用。引用项目：${record.references.join('、')}`

function detail({ references: _references, ...values }: RecordWithReferences): QualificationType {
  return values
}

function toRow(record: RecordWithReferences, canEdit: boolean): QualificationTypeRow {
  const { id, version, code, name, category, issuer, validity, enabled } = record
  return {
    id, version, code, name, category, issuer, validity, enabled,
    allowedActions: canEdit
      ? [
          { action: 'edit', allowed: true },
          record.references.length === 0 ? { action: 'delete', allowed: true } : { action: 'delete', allowed: false, reason: referenced(record) },
        ]
      : [],
  }
}

function checkValues(values: QualificationTypeValues, current?: QualificationType): FieldError[] {
  const errors: FieldError[] = []
  if (!/^[A-Z0-9_-]{1,20}$/.test(values.code)) errors.push({ field: 'code', message: '编码须为 1 至 20 位大写字母、数字、下划线或短横线' })
  if (current && values.code !== current.code) errors.push({ field: 'code', message: '已保存的资质编码不能修改' })
  if ([...records.values()].some((record) => record.id !== current?.id && record.code === values.code)) {
    errors.push({ field: 'code', message: '资质编码已存在' })
  }
  if (!Object.values(QualificationTypeValuesCategory).includes(values.category)) errors.push({ field: 'category', message: '请选择有效的资质类别' })
  if (!values.name || values.name.length > 40) errors.push({ field: 'name', message: '资质名称须为 1 至 40 个字符' })
  if (!values.issuer || values.issuer.length > 60) errors.push({ field: 'issuer', message: '发证机构须为 1 至 60 个字符' })
  const limits = { validity: 20, scope: 200, verification: 200 } as const
  for (const field of Object.keys(limits) as (keyof typeof limits)[]) {
    if (values[field].length > limits[field]) errors.push({ field, message: `最多填写 ${limits[field]} 个字符` })
  }
  return errors
}

export const handlers: RequestHandler[] = [
  http.get('/api/project-qualification-types', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.view)) return forbidden(PERM.view)
    if (takeListFailure()) return serverError()
    const query = new URL(request.url).searchParams
    const code = (query.get('code') ?? '').trim().toUpperCase()
    const name = (query.get('name') ?? '').trim()
    const includeDisabled = query.get('includeDisabled') === 'true'
    const page = Math.max(1, Number.parseInt(query.get('page') ?? '', 10) || 1)
    const size = Math.min(200, Math.max(1, Number.parseInt(query.get('size') ?? '', 10) || 100))
    const offset = (page - 1) * size
    const matches = [...records.values()].reverse().filter(
      (record) => (record.enabled || includeDisabled) && record.code.includes(code) && record.name.includes(name),
    )
    const canEdit = user.permissions.includes(PERM.edit)
    return HttpResponse.json({ list: matches.slice(offset, offset + size).map((record) => toRow(record, canEdit)), total: matches.length })
  }),

  http.get('/api/project-qualification-types/:id', async ({ request, params }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.view)) return forbidden(PERM.view)
    const record = records.get(String(params.id))
    return record ? HttpResponse.json(detail(record)) : notFound()
  }),

  http.post('/api/project-qualification-types/save', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.edit)) return forbidden(PERM.edit)
    const key = request.headers.get('Idempotency-Key')
    if (!key) return fail(422, { code: 'INVALID', message: '缺少保存请求标识' })
    const { id, version, values } = (await request.json()) as QualificationTypeSave
    const saveKey = `${user.id}:${key}`
    const previous = saved.get(saveKey)
    if (previous) return HttpResponse.json(previous)
    if (takeSaveFailure()) return serverError()

    const current = id ? records.get(id) : undefined
    if (id && !current) return notFound()
    if (current && current.version !== version) {
      return fail(409, { code: 'VERSION_CONFLICT', message: `${current.updatedBy} 修改了这条资质类型`, latest: { ...detail(current) } })
    }
    const clean = {
      ...values,
      code: values.code.trim(),
      name: values.name.trim(),
      issuer: values.issuer.trim(),
      validity: values.validity.trim(),
      scope: values.scope.trim(),
      verification: values.verification.trim(),
    }
    const fieldErrors = checkValues(clean, current)
    if (fieldErrors.length > 0) return fail(422, { code: 'INVALID', message: '填写内容有误', fieldErrors })

    const record: RecordWithReferences = {
      ...clean,
      id: current?.id ?? `qualification-${nextId++}`,
      version: (current?.version ?? 0) + 1,
      references: current?.references ?? [],
      updatedBy: user.name,
      updatedAt: now(),
    }
    records.set(record.id, record)
    const result = detail(record)
    saved.set(saveKey, result)
    return HttpResponse.json(result)
  }),

  http.post('/api/project-qualification-types/batch-delete', async ({ request }) => {
    await delay(LATENCY)
    const user = userOf(request)
    if (!user) return unauthorized()
    if (!user.permissions.includes(PERM.edit)) return forbidden(PERM.edit)
    const { items } = (await request.json()) as QualificationTypeDelete
    const results: RowResult[] = items.map(({ id, version }) => {
      const record = records.get(id)
      if (!record) return { id, title: id, ok: false, message: '已被他人删除' }
      const name = title(record)
      if (record.references.length > 0) return { id, title: name, ok: false, message: referenced(record), references: record.references }
      if (record.version !== version) return { id, title: name, ok: false, message: '数据已被修改，请刷新后再删除' }
      records.delete(id)
      return { id, title: name, ok: true }
    })
    return HttpResponse.json(results)
  }),
]
