import type { RouteRecordRaw } from 'vue-router'
import { Postcard } from '@element-plus/icons-vue'
import { definePermissions } from '@/app/permissions'

export const PERM = definePermissions({
  view: ['project:qualification-type:view', '人员资质类型-查看'],
  edit: ['project:qualification-type:edit', '人员资质类型-维护'],
})

export default {
  path: '/project/qualification-types',
  name: 'project-qualification-types',
  component: () => import('./QualificationTypePage.vue'),
  meta: {
    title: '人员资质类型（Codex）',
    tab: true,
    permission: PERM.view,
    nav: ['项目管理', 'Codex', '基础档案'],
    icon: Postcard,
    tone: 'blue',
  },
} satisfies RouteRecordRaw
