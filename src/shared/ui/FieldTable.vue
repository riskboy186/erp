<script setup lang="ts">
// 卡片里的子表（联系人、税类）：照参照站 0033，上面一行页签，右边放增行；下面一张定高的表，不带勾选列（用户 2026-11-26 定：跟参照）。
// 放在 FieldSection 里和分组排在一起；间距和高度由这里给，页面不写样式。
import StatusTabs, { type StatusTab } from './StatusTabs.vue'

defineProps<{
  tabs: StatusTab[]
  /** 读屏念的名称，例如“供应商子表” */
  label: string
}>()
const tab = defineModel<string>('tab', { required: true })
</script>

<template>
  <div class="app-field-table">
    <StatusTabs v-model="tab" :tabs="tabs" :label="label"><slot name="actions" /></StatusTabs>
    <div class="app-field-table-grid"><slot /></div>
  </div>
</template>

<style>
/* 照参照站 0033 量的：上面离收起的分组 12、左右离字段区边 16，表连表头高 300 */
.app-field-table {
  margin: var(--app-space-3) var(--app-space-4) 0;
}
.app-field-table .app-status-tabs {
  padding: 0 0 0 10px;
}
.app-field-table-grid {
  height: 300px;
}
</style>
