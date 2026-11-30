<script setup lang="ts">
// 明细条：表的名称和行数、已选数、动作、全屏，左边可整块收起；多张明细用页签。单据明细和树右边的表都用它。
import { CaretBottom, FullScreen } from '@element-plus/icons-vue'

export interface DetailTab {
  key: string
  label: string
  count: number
}

defineProps<{
  title: string
  count: number
  /** 多张明细才传，代替名称和行数 */
  tabs?: DetailTab[]
  selected?: number
  /** 动作不能用的原因：悬停在动作上时提示，不写在条上（照参照站，用户 2026-11-26 定） */
  reason?: string
  /** 整张明细的错误，例如至少要一行 */
  error?: string
  /** 没有全屏：档案卡片里的子表 */
  noFull?: boolean
}>()
const tab = defineModel<string>('tab', { default: '' })
const open = defineModel<boolean>('open', { default: true })
const full = defineModel<boolean>('full', { default: false })
</script>

<template>
  <div class="app-detail-bar">
    <button type="button" class="app-detail-caret" :aria-label="open ? `收起${title}` : `展开${title}`" :aria-expanded="open" @click="open = !open">
      <el-icon :class="{ 'is-closed': !open }"><CaretBottom /></el-icon>
    </button>
    <div v-if="tabs" class="app-detail-tabs" role="tablist" :aria-label="title">
      <button v-for="t in tabs" :key="t.key" type="button" role="tab" :class="{ 'is-on': tab === t.key }" :aria-selected="tab === t.key" @click="tab = t.key">
        {{ t.label }} ({{ t.count }})
      </button>
    </div>
    <span v-else class="app-detail-name">{{ title }} ({{ count }})</span>
    <span v-if="selected !== undefined">已选 {{ selected }} 条</span>
    <span class="app-detail-gap" />
    <span v-if="error" class="app-detail-error" role="alert">{{ error }}</span>
    <span class="app-detail-acts" :title="(!error && reason) || undefined"><slot /></span>
    <el-button v-if="!noFull" class="app-icon-btn" :class="{ 'is-on': full }" :icon="FullScreen" :aria-label="full ? '退出全屏' : `全屏看${title}`" :title="full ? '退出全屏' : '全屏'" @click="full = !full" />
  </div>
</template>

<style>
.app-detail-bar {
  flex: none;
  height: var(--app-toolbar-height);
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
  padding: 0 20px 0 12px;
}
.app-detail-bar .el-button + .el-button {
  margin-left: 0;
}
.app-detail-caret {
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 2px;
  background: var(--app-caret-bg);
  font-size: 12px;
  line-height: 1;
  color: var(--app-caret-fg);
  cursor: pointer;
}
.app-detail-caret .is-closed {
  transform: rotate(-90deg);
}
.app-detail-name {
  margin: 0 28px 0 10px;
  color: var(--app-detail-name);
}
.app-detail-tabs {
  align-self: stretch;
  display: flex;
  margin: 0 20px 0 2px;
}
.app-detail-tabs > button {
  position: relative;
  padding: 0 14px;
  border: none;
  background: none;
  font-size: 12px;
  color: var(--app-detail-name);
  white-space: nowrap;
  cursor: pointer;
}
.app-detail-tabs > button:first-child {
  padding-left: 8px;
}
.app-detail-tabs > button + button::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  height: 10px;
  margin-top: -5px;
  border-left: 1px solid var(--el-border-color);
}
.app-detail-tabs > button:hover,
.app-detail-tabs > button.is-on {
  color: var(--app-tab-active-fg);
}
.app-detail-tabs > button.is-on::after {
  content: '';
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 0;
  height: 2px;
  background: var(--app-check);
}
.app-detail-tabs > button:focus-visible {
  outline: 1px solid var(--app-focus);
  outline-offset: -2px;
}
.app-detail-error {
  color: var(--el-color-danger);
}
.app-detail-gap {
  flex: 1;
}
.app-detail-acts {
  display: contents;
}
.app-detail-bar .app-icon-btn.is-on {
  color: var(--el-color-primary);
}
</style>
