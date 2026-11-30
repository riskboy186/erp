<script setup lang="ts">
// 整页档案卡片里的一块，例如“基本信息”：标题下面放字段组和子表。
// 照参照站：标题在白底上、通栏、不带分隔线；下面的字段区左右各缩进一个间距。
defineProps<{ title: string }>()
</script>

<template>
  <section class="app-field-section">
    <h2>{{ title }}</h2>
    <div class="app-field-section-body"><slot /></div>
  </section>
</template>

<style>
.app-field-section {
  display: flex;
  flex-direction: column;
}
.app-field-section + .app-field-section {
  margin-top: var(--app-space-1);
}
.app-field-section:last-child {
  min-height: 100%;
}
/* 标题行高 37，字的中线在表头下边框往下 20.5（参照站 0033 逐行扫像素量的，2026-11-26 重量） */
.app-field-section > h2 {
  flex: none;
  margin: 0;
  padding: 2px calc(var(--app-gutter) + 9px) 0;
  background: var(--app-bg-container);
  font-size: 12px;
  line-height: 35px;
}
.app-field-section-body {
  flex: 1;
  box-sizing: border-box;
  margin: 0 var(--app-gutter);
  /* 第一行字段的字在标题字下面 35（参照站 0033） */
  padding: 2px 0 var(--app-space-3);
  border: 1px solid var(--app-panel-border);
  border-top: none;
  border-bottom: none;
  background: var(--app-bg-container);
}
/* 和表头同一组列线：输入框 188 起、列距 485（2559 宽时） */
.app-field-section .app-field-grid {
  padding: 0 85px 0 31px;
}
</style>
