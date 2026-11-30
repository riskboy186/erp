// 项目立项申请的路由和权限码。路由表自动收集各业务目录的 route.ts，不用改公共文件。
import type { RouteRecordRaw } from 'vue-router'
import { Document } from '@element-plus/icons-vue'
import { definePermissions } from '@/app/permissions'

export const PERM = definePermissions({
  view: ['project:proposal:view', '项目立项申请-查看'],
  edit: ['project:proposal:edit', '项目立项申请-维护'],
})

export default {
  path: '/project/proposals',
  name: 'project-proposals',
  component: () => import('./ProjectProposalPage.vue'),
  meta: {
    title: '项目立项申请（Gemini）',
    tab: true,
    permission: PERM.view,
    nav: ['项目管理', 'Gemini', '项目单据'],
    icon: Document,
    tone: 'orange',
  },
} satisfies RouteRecordRaw
