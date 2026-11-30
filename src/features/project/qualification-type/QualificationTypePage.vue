<script setup lang="ts">
import type { QualificationType, QualificationTypeRow, QualificationTypeValues } from '@/api/generated/model'
import { QualificationTypeValuesCategory } from '@/api/generated/model'
import {
  deleteQualificationTypes,
  getQualificationType,
  listQualificationTypes,
  saveQualificationType,
} from '@/api/generated/project-qualification-type/project-qualification-type'
import { defineCard } from '@/shared/patterns/card/spec'
import ListPattern from '@/shared/patterns/list/ListPattern.vue'
import { defineList } from '@/shared/patterns/list/spec'
import { PERM } from './route'

const title = (record: { code: string; name: string }) => `${record.code} ${record.name}`
const status = (record: { enabled: boolean }) =>
  record.enabled ? { tone: 'done' as const, text: '已启用' } : { tone: 'draft' as const, text: '已停用' }
const categories = Object.values(QualificationTypeValuesCategory).map((value) => ({ value, label: value }))

const card = defineCard<QualificationType, QualificationTypeValues>({
  kind: 'archive',
  blank: () => ({
    code: '', name: '', category: QualificationTypeValuesCategory.工程技术, issuer: '', validity: '',
    scope: '', verification: '', enabled: true,
  }),
  load: getQualificationType,
  toForm: ({ id: _id, version: _version, updatedBy: _updatedBy, updatedAt: _updatedAt, ...values }) => values,
  title,
  status,
  head: [
    {
      kind: 'text', key: 'code', label: '资质编码', required: true, locked: true, maxLength: 20,
      check: ({ code }) => (code.trim() && !/^[A-Z0-9_-]{1,20}$/.test(code.trim()) ? '只能用大写字母、数字、下划线和短横线' : undefined),
    },
    { kind: 'text', key: 'name', label: '资质名称', required: true, maxLength: 40 },
    { kind: 'select', key: 'category', label: '资质类别', required: true, options: categories },
  ],
  groups: [
    {
      fields: [
        { kind: 'text', key: 'issuer', label: '发证机构', required: true, maxLength: 60 },
        { kind: 'text', key: 'validity', label: '有效期', maxLength: 20 },
        { kind: 'switch', key: 'enabled', label: '启用状态' },
        { kind: 'textarea', key: 'scope', label: '适用范围', maxLength: 200 },
        { kind: 'textarea', key: 'verification', label: '核验要求', maxLength: 200 },
      ],
    },
    {
      title: '修改记录',
      open: false,
      fields: [
        { kind: 'show', label: '最后修改人', value: (_form, record) => record?.updatedBy ?? '' },
        { kind: 'show', label: '最后修改时间', value: (_form, record) => record?.updatedAt ?? '' },
      ],
    },
  ],
  save: (values, { id, version, idempotencyKey }) =>
    saveQualificationType({ id, version, values }, { 'Idempotency-Key': idempotencyKey }),
})

const spec = defineList<QualificationTypeRow, { code: string; name: string }>({
  tableKey: 'project-qualification-type',
  query: {
    blank: () => ({ code: '', name: '' }),
    fields: [
      { kind: 'text', key: 'code', label: '资质编码', url: 'code' },
      { kind: 'text', key: 'name', label: '资质名称', url: 'name' },
    ],
  },
  showDisabled: '显示停用',
  columns: [
    { key: 'code', label: '资质编码', kind: 'code', link: 'open' },
    { key: 'name', label: '资质名称', kind: 'name' },
    { key: 'category', label: '资质类别', kind: 'enum' },
    { key: 'issuer', label: '发证机构', kind: 'org' },
    { key: 'validity', label: '有效期', kind: 'enum' },
    { key: 'enabled', label: '启用状态', kind: 'status', tag: status },
  ],
  card,
  create: { permission: PERM.edit },
  remove: {
    noun: '资质类型',
    title,
    permission: PERM.edit,
    run: (rows, key) => deleteQualificationTypes({ items: rows.map(({ id, version }) => ({ id, version })) }, { 'Idempotency-Key': key }),
  },
  rowActions: [
    { action: 'edit', label: '修改' },
    { action: 'delete', label: '删除', danger: true },
  ],
  list: ({ code, name }, { page, size, disabled }) =>
    listQualificationTypes({ code: code.trim(), name: name.trim(), includeDisabled: disabled, page, size }),
  run: () => undefined,
})
</script>

<template>
  <ListPattern :spec="spec" />
</template>
