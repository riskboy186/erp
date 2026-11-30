// 项目档案的路由和权限码。路由表自动收集各业务目录的 route.ts，不用改公共文件。
import type { RouteRecordRaw } from 'vue-router'
import { Files } from '@element-plus/icons-vue'
import { definePermissions } from '@/app/permissions'

export const PERM = definePermissions({
  view: ['project:archive:view', '项目档案-查看'],
  edit: ['project:archive:edit', '项目档案-维护'],
})

export default {
  path: '/project/archives',
  name: 'project-archives',
  component: () => import('./ProjectArchivePage.vue'),
  meta: {
    title: '项目档案（Claude）',
    tab: true,
    permission: PERM.view,
    nav: ['项目管理', 'Claude', '基础档案'],
    icon: Files,
    tone: 'blue',
  },
} satisfies RouteRecordRaw
