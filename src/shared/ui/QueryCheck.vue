<script setup lang="ts">
// 查询行里的勾选条件，照参照站 0071 采购订单的“需要我处理的单据”：和查询框一样宽、26 高、有边框，文字在左、勾选框在右。
// 和别的条件一样，改了不立即查，点查询或回车才查。用法：放在 QueryBar 的条件插槽里，<QueryCheck v-model="form.mine" label="需要我处理的单据" />
const checked = defineModel<boolean>({ required: true })
defineProps<{ label: string }>()
</script>

<template>
  <el-checkbox v-model="checked" class="app-query-check">{{ label }}</el-checkbox>
</template>

<style>
/* 字 400 不按勾选框的 500；字色参照 0071、0072 取像素约 #615F62，比框里的值浅一档，用 --app-text-2 */
.el-checkbox.app-query-check {
  --el-checkbox-text-color: var(--app-text-2);
  --el-checkbox-font-weight: 400;
  box-sizing: border-box;
  height: var(--app-control-height);
  margin: 0;
  flex-direction: row-reverse;
  justify-content: space-between;
  padding: 0 8px;
  border: 1px solid var(--el-border-color);
  border-radius: var(--app-radius-control);
  background: var(--app-bg-container);
}
.app-query-check .el-checkbox__label {
  min-width: 0;
  padding-left: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
