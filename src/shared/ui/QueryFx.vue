<script setup lang="ts">
// 查询条件后面的“fx”（按公式取值），照参照站放在主组织条件后面；功能还没有做，点了提示（用户 2026-11-26 定：跟参照）。
// 和条件合占查询行的一格（参照站：框 263 + 间隔 5 + fx 28），后面的条件位置不变。用法：<QueryFx><RefPicker … /></QueryFx>
import { toast } from './feedback'
</script>

<template>
  <span class="app-query-fx">
    <slot />
    <button type="button" class="app-query-fx-btn" aria-label="按公式取值" title="按公式取值" @click="toast.warning('按公式取值还没有做')">fx</button>
  </span>
</template>

<style>
.app-query-fx {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.app-query-fx > :first-child {
  flex: 1;
  min-width: 0;
}
.app-query-fx-btn {
  flex: none;
  box-sizing: border-box;
  width: 28px;
  height: var(--app-control-height);
  padding: 0;
  border: 1px solid var(--el-border-color);
  border-radius: var(--app-radius-control);
  background: var(--app-bg-container);
  font-size: 12px;
  color: var(--el-text-color-regular);
  cursor: pointer;
}
.app-query-fx-btn:hover {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
}
</style>
