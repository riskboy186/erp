<script setup lang="ts">
// 项目岗位（A 级，表内编辑档案）：标题行选项目组织，左边项目基本分类，右表增行、修改、删除，整表一次保存。
// 页面只写规格，样子和交互由页面模式 TableEditPattern 给。
import { getOrgTree } from '@/api/generated/org/org'
import { deleteProjectRoles, getProjectCategoryTree, listProjectRoles, saveProjectRoles, setProjectRoleStatus } from '@/api/generated/project-role/project-role'
import type { ProjectRole } from '@/api/generated/model'
import type { RowValues } from '@/shared/entry/useEntryTable'
import { defineTableEdit } from '@/shared/patterns/table-edit/spec'
import TableEditPattern from '@/shared/patterns/table-edit/TableEditPattern.vue'
import type { EditRow } from '@/shared/ui/edit-table/types'

interface RoleRow extends EditRow {
  code: string | null
  name: string | null
  isManager: boolean
  enabled: boolean
  remark: string | null
  refCount: string | null
  updatedBy: string | null
  updatedAt: string | null
}

/** 提交给接口的值：去掉首尾空格，备注空了传 null */
const values = (r: RowValues<RoleRow>) => ({
  code: r.code?.trim() ?? '',
  name: r.name?.trim() ?? '',
  isManager: r.isManager,
  enabled: r.enabled,
  remark: r.remark?.trim() || null,
})

const spec = defineTableEdit<ProjectRole, RoleRow>({
  noun: '岗位',
  tableKey: 'project-role',
  org: { title: '项目组织', scope: '有权维护的项目组织', load: () => getOrgTree({ type: 'project' }) },
  tree: { noun: '分类', param: 'category', load: (orgId) => getProjectCategoryTree({ orgId }) },
  showDisabled: '显示停用岗位',
  columns: [
    { key: 'code', label: '岗位编码', kind: 'code', editable: true, required: true, maxLength: 20, validate: (v) => (v && !/^[A-Za-z0-9_-]{1,20}$/.test(v) ? '只能用字母、数字、下划线和短横线' : null) },
    { key: 'name', label: '岗位名称', kind: 'text', editable: true, required: true, maxLength: 30 },
    { key: 'isManager', label: '是否项目经理', kind: 'switch', editable: true },
    { key: 'enabled', label: '启用状态', kind: 'switch', editable: true, switchText: ['已启用', '已停用'] },
    { key: 'remark', label: '备注', kind: 'text', editable: true, maxLength: 200 },
    { key: 'refCount', label: '引用项目', kind: 'quantity', scale: 0, hidden: true },
    { key: 'updatedBy', label: '最后修改人', kind: 'text', hidden: true },
    { key: 'updatedAt', label: '最后修改时间', kind: 'text', width: 240, hidden: true },
  ],
  toRow: (r) => ({
    code: r.code,
    name: r.name,
    isManager: r.isManager,
    enabled: r.enabled,
    remark: r.remark ?? null,
    refCount: String(r.refCount),
    updatedBy: r.updatedBy,
    updatedAt: r.updatedAt,
  }),
  blank: () => ({ code: null, name: null, isManager: false, enabled: true, remark: null, refCount: '0', updatedBy: null, updatedAt: null }),
  list: (s) => listProjectRoles({ orgId: s.org, categoryId: s.node, includeDisabled: s.disabled }),
  save: (changes, s, key) =>
    saveProjectRoles(
      {
        orgId: s.org,
        categoryId: s.node,
        created: changes.created.map((r) => ({ ...values(r), tempId: r.tempId })),
        updated: changes.updated.map((r) => ({ ...values(r), id: r.id, version: r.version })),
        removed: changes.removed,
      },
      { 'Idempotency-Key': key },
    ),
  setEnabled: (r, enabled, key) => setProjectRoleStatus(r.id, { enabled, version: r.version }, { 'Idempotency-Key': key }),
  remove: (items, key) => deleteProjectRoles({ items }, { 'Idempotency-Key': key }),
})
</script>

<template>
  <TableEditPattern :spec="spec" />
</template>
