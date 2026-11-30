<script setup lang="ts">
// 主表显示 / 主子表显示：放在状态页签右边（StatusTabs 的插槽）。照参照站占位，主子表显示还没有做，点了提示（用户 2026-11-26 定：跟参照）。
import { Expand, Switch } from '@element-plus/icons-vue'
import { toast } from './feedback'
</script>

<template>
  <el-button-group class="app-view-switch">
    <el-button class="is-on" :icon="Expand" aria-pressed="true">主表显示</el-button>
    <el-button :icon="Switch" aria-pressed="false" @click="toast.warning('主子表显示还没有做')">主子表显示</el-button>
  </el-button-group>
</template>

<style>
.app-view-switch .el-button.is-on {
  background: var(--app-tree-on);
  color: var(--app-accent-deep);
}
</style>
