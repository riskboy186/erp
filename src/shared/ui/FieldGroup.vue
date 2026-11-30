<script setup lang="ts">
// 整页卡片里的一组字段：1366 宽 3 列，1600 起 4 列，2200 起 5 列。给了标题就能收起；收起时里面有字段出错会自己展开。
import { provide } from 'vue'
import { fieldGroupKey } from './bill'

defineProps<{ title?: string }>()
const open = defineModel<boolean>('open', { default: true })
provide(fieldGroupKey, {
  reveal: () => {
    open.value = true
  },
})
</script>

<template>
  <div class="app-field-group">
    <button v-if="title" type="button" class="app-field-group-head" :aria-expanded="open" @click="open = !open">{{ open ? '-' : '+' }}{{ title }}</button>
    <!-- 收起的字段也要校验，只藏不卸 -->
    <div v-show="open" class="app-field-grid"><slot /></div>
  </div>
</template>

<style>
.app-field-group-head {
  width: calc(100% - 46px);
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
  /* 收起的几组一行 18（参照站 0033） */
  margin: 2px 20px 0 26px;
  padding: 0;
  border: none;
  background: none;
  font-size: 12px;
  /* 原型是按钮默认行高，12px 字是 16 */
  line-height: 16px;
  color: var(--el-text-color-secondary);
  text-align: left;
  cursor: pointer;
}
.app-field-group-head::after {
  content: '';
  flex: 1;
  border-top: 1px dashed var(--app-divider);
}
.app-field-group-head:hover {
  color: var(--el-text-color-primary);
}
.app-field-group-head:focus-visible {
  outline: 1px solid var(--app-focus);
}
.app-field-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
  padding: 0 84px 0 32px;
}
@media (min-width: 1600px) {
  .app-field-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (min-width: 2200px) {
  .app-field-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
</style>
