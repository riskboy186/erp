<script setup lang="ts">
// 没有左树时代替 TreeLayout，版式和它的右半边一样。
defineOptions({ inheritAttrs: false })
</script>

<template>
  <div class="app-page-body">
    <div class="app-page-main"><slot /></div>
  </div>
</template>
