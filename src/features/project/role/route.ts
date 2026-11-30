// 项目岗位的路由和权限码。路由表自动收集各业务目录的 route.ts，不用改公共文件。
import type { RouteRecordRaw } from 'vue-router'
import { UserFilled } from '@element-plus/icons-vue'
import { definePermissions } from '@/app/permissions'

export const PERM = definePermissions({
  view: ['project:role:view', '项目岗位-查看'],
  edit: ['project:role:edit', '项目岗位-维护'],
})

export default {
  path: '/project/roles',
  name: 'project-roles',
  component: () => import('./ProjectRolePage.vue'),
  meta: {
    title: '项目岗位',
    tab: true,
    permission: PERM.view,
    nav: ['项目管理', '基础设置', '项目人员'],
    icon: UserFilled,
    tone: 'blue',
  },
} satisfies RouteRecordRaw
