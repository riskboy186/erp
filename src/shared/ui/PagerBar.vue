<script setup lang="ts">
// 分页，照参照站：共 N 条、首页 上一页 页码 下一页 末页、每页条数、跳至 N 页（用户 2026-11-26 定：跟参照）。
// 参照站页数少，看不到页数多时的样子；超过 7 页只列首尾和当前页前后，中间用省略号。
import { computed, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, DArrowLeft, DArrowRight } from '@element-plus/icons-vue'

const props = withDefaults(defineProps<{ total: number; sizes?: number[] }>(), { sizes: () => [20, 50, 100, 200] })
const page = defineModel<number>('page', { required: true })
const size = defineModel<number>('size', { required: true })

const last = computed(() => Math.max(1, Math.ceil(props.total / size.value)))
watch(last, (n) => {
  if (page.value > n) page.value = n
})

const span = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)
const items = computed<(number | 'gap')[]>(() => {
  const n = last.value
  if (n <= 7) return span(1, n)
  const p = Math.min(page.value, n)
  const from = Math.max(2, Math.min(p - 2, n - 5))
  const to = Math.min(n - 1, Math.max(p + 2, 6))
  return [1, ...(from > 2 ? (['gap'] as const) : []), ...span(from, to), ...(to < n - 1 ? (['gap'] as const) : []), n]
})

function go(n: number) {
  const target = Math.min(last.value, Math.max(1, n))
  if (target !== page.value) page.value = target
}
const jump = ref('')
function onJump() {
  const n = Number.parseInt(jump.value, 10)
  if (n > 0) go(n)
  jump.value = ''
}
</script>

<template>
  <span class="app-pager">
    <span>共 {{ total }} 条</span>
    <button type="button" :disabled="page <= 1" aria-label="第一页" title="第一页" @click="go(1)"><el-icon><DArrowLeft /></el-icon></button>
    <button type="button" :disabled="page <= 1" aria-label="上一页" title="上一页" @click="go(page - 1)"><el-icon><ArrowLeft /></el-icon></button>
    <template v-for="(n, i) in items" :key="i">
      <span v-if="n === 'gap'" class="app-pager-gap">…</span>
      <button v-else type="button" :class="{ 'is-on': n === page }" :aria-current="n === page ? 'page' : undefined" @click="go(n)">{{ n }}</button>
    </template>
    <button type="button" :disabled="page >= last" aria-label="下一页" title="下一页" @click="go(page + 1)"><el-icon><ArrowRight /></el-icon></button>
    <button type="button" :disabled="page >= last" aria-label="最后一页" title="最后一页" @click="go(last)"><el-icon><DArrowRight /></el-icon></button>
    <el-select v-model="size" class="app-pager-size" aria-label="每页条数">
      <el-option v-for="n in sizes" :key="n" :value="n" :label="String(n)" />
    </el-select>
    <span>条</span>
    <span>跳至</span>
    <el-input v-model="jump" class="app-pager-jump" aria-label="跳至" @keydown.enter="onJump" />
    <span>页</span>
  </span>
</template>

<style>
.app-pager {
  display: inline-flex;
  align-items: center;
  gap: var(--app-space-2);
  color: var(--el-text-color-regular);
}
.app-pager > button {
  min-width: 18px;
  height: 18px;
  padding: 0 3px;
  border: none;
  border-radius: var(--app-radius-control);
  background: none;
  font-size: 12px;
  line-height: 18px;
  color: var(--app-text-2);
  cursor: pointer;
}
.app-pager > button .el-icon {
  vertical-align: -2px;
}
.app-pager > button:disabled {
  color: var(--app-pager-off);
  cursor: default;
}
.app-pager > button.is-on {
  background: var(--app-pager-on);
  color: var(--app-bg-container);
}
.app-pager-gap {
  color: var(--app-text-2);
}
.app-pager-size {
  width: 70px;
  margin-left: 6px;
}
.app-pager-size .el-select__wrapper,
.app-pager-jump .el-input__wrapper {
  min-height: 22px;
  height: 22px;
  line-height: 20px;
}
.app-pager-jump {
  width: 50px;
}
</style>
