<script setup lang="ts">
// 档案参照的弹层：树型或列表型，单选或多选。由 RefPicker 打开，页面不直接用。
import { computed, nextTick, provide, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { formContextKey, formItemContextKey, type TreeInstance } from 'element-plus'
import { Close, Search } from '@element-plus/icons-vue'
import { VxeColumn, VxeTable, type VxeTableInstance } from 'vxe-table'
import { ApiError } from '@/api/http'
import { CHECK_WIDTH } from './columns'
import EmptyHint from './EmptyHint.vue'
import FolderIcon from './FolderIcon.vue'
import PagerBar from './PagerBar.vue'
import { filterRefs, findRef, refDescendants, refText, type RefColumn, type RefItem, type RefLoader, type RefNode, type RefRow } from './refs'

const props = defineProps<{
  title: string
  scope: string
  multiple: boolean
  /** 树型 */
  nodes: RefNode[]
  /** 树型多选：有“包含下级” */
  withChildren: boolean
  /** 列表型：给了它就不用 nodes */
  load?: RefLoader
  columns: RefColumn[]
  loading: boolean
  /** 打开时已经选中的 */
  picked: RefItem[]
  /** 弹层和遮罩加的 class */
  dialogClass?: string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ take: [items: RefItem[]] }>()

// 弹层里的搜索框和勾选框不归外面的表单管：不跟着置灰，也不触发那个字段的校验
provide(formContextKey, undefined as never)
provide(formItemContextKey, undefined as never)

const query = ref('')
const showOff = ref(false)
const children = ref(false)
/** 选中的，按选的先后；换页、换关键字都不丢 */
const chosen = shallowRef<RefItem[]>([])
const has = (id: string) => chosen.value.some((x) => x.id === id)

watch(open, (v) => {
  if (!v) return
  query.value = ''
  showOff.value = false
  children.value = false
  chosen.value = [...props.picked]
  if (props.load) void search()
  else void syncTree()
})

function add(items: RefItem[]) {
  chosen.value = [...chosen.value, ...items.filter((x) => !has(x.id))]
}
function drop(ids: string[]) {
  chosen.value = chosen.value.filter((x) => !ids.includes(x.id))
}
function take() {
  if (chosen.value.length === 0 && !props.multiple) return
  open.value = false
  emit('take', chosen.value)
}
/** 停用的：勾了“显示停用”才列出，灰着、不能选；已经选中的照常留在已选里（打开旧单据时） */
const isOff = (item: { enabled?: boolean }) => item.enabled === false
const OFF_HINT = '已停用，不能选'
function pickOne(item: RefItem) {
  if (isOff(item)) return
  chosen.value = [item]
}

/* ---------- 树型 ---------- */

const tree = useTemplateRef<TreeInstance>('tree')
const shown = computed(() => filterRefs(props.nodes, query.value.trim(), showOff.value))

async function syncTree() {
  await nextTick()
  const ids = chosen.value.map((x) => x.id)
  if (props.multiple) tree.value?.setCheckedKeys(ids)
  else tree.value?.setCurrentKey(ids[0])
}
// 换了候选或者从“已选”里去掉，勾选要跟上
watch([shown, chosen], () => !props.load && syncTree())

/** 连下级一起选：停用的连同它的下级不带 */
function withBelow(id: string): RefNode[] {
  const node = findRef(props.nodes, id)
  if (!node || isOff(node)) return []
  return children.value ? [node, ...refDescendants(node, false)] : [node]
}
const TREE_PROPS = { children: 'children', label: 'name', disabled: (data: { enabled?: unknown }) => data.enabled === false }
function onTreeCheck(node: RefNode) {
  if (has(node.id)) drop((isOff(node) ? [node] : withBelow(node.id)).map((x) => x.id))
  else add(withBelow(node.id))
}
/** 勾上“包含下级”，已经选的也带上下级；去掉时不动已选的 */
function onChildren(on: boolean) {
  if (on) add(chosen.value.flatMap((x) => withBelow(x.id)))
}

/* ---------- 列表型 ---------- */

const list = useTemplateRef<VxeTableInstance<RefRow>>('list')
const rows = shallowRef<RefRow[]>([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const asking = ref(false)
const failed = ref('')
/** 已经执行的关键字，决定空态 */
const asked = ref('')
let turn = 0

async function ask() {
  if (!props.load) return
  const mine = ++turn
  asking.value = true
  failed.value = ''
  try {
    const result = await props.load({ keyword: asked.value, includeDisabled: showOff.value, page: page.value, size: size.value })
    if (mine !== turn) return
    rows.value = result.rows
    total.value = result.total
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    if (mine !== turn) return
    rows.value = []
    total.value = 0
    failed.value = e.message
  } finally {
    if (mine === turn) asking.value = false
  }
  await syncList()
}
function search() {
  asked.value = query.value.trim()
  page.value = 1
  return ask()
}
async function syncList() {
  await nextTick()
  if (props.multiple) {
    await list.value?.clearCheckboxRow()
    await list.value?.setCheckboxRow(rows.value.filter((r) => has(r.id)), true)
  } else {
    const row = rows.value.find((r) => has(r.id))
    if (row) await list.value?.setCurrentRow(row)
    else await list.value?.clearCurrentRow()
  }
}
watch(chosen, () => props.load && syncList())

const plain = (r: RefRow): RefItem => ({ id: r.id, code: r.code, name: r.name, ...(r.enabled === undefined ? {} : { enabled: r.enabled }) })
function onListCheck(row: RefRow, checked: boolean) {
  if (checked) add([plain(row)])
  else drop([row.id])
}
function onListCheckAll(checked: boolean) {
  if (checked) add(rows.value.filter((r) => !isOff(r)).map(plain))
  else drop(rows.value.filter((r) => !isOff(r)).map((r) => r.id))
}
/** 停用的行勾不上；已经选中的停用项还能去掉 */
const CHECK_CONFIG = { highlight: true, trigger: 'row' as const, checkMethod: ({ row }: { row: RefRow }) => !isOff(row) || has(row.id) }
const offRow = ({ row }: { row: RefRow }) => (isOff(row) ? 'is-off' : '')
function onListClick(row: RefRow) {
  if (props.multiple) return
  if (isOff(row)) void syncList()
  else pickOne(plain(row))
}
function onListOpen(row: RefRow) {
  if (props.multiple || isOff(row)) return
  pickOne(plain(row))
  take()
}
function onTreeClick(node: RefNode) {
  if (props.multiple) return
  // 点了停用的：高亮回到原来选中的那一项
  if (isOff(node)) void syncTree()
  else pickOne(node)
}
function onTreeOpen(node: RefNode) {
  if (props.multiple || isOff(node)) return
  pickOne(node)
  take()
}
</script>

<template>
  <el-dialog
    v-model="open"
    :title="title"
    :width="load ? '860px' : '640px'"
    :class="dialogClass"
    :modal-class="dialogClass"
    align-center
    append-to-body
    :close-on-click-modal="false"
  >
    <div class="app-ref-bar">
      <el-input v-model="query" :placeholder="`搜索${title}`" :aria-label="`搜索${title}`" clearable @keydown.enter="load && search()" @clear="load && search()">
        <template #suffix>
          <button type="button" class="app-ref-search" :aria-label="`查${title}`" @click="load && search()"><el-icon><Search /></el-icon></button>
        </template>
      </el-input>
      <el-checkbox v-model="showOff" label="显示停用" @change="load && search()" />
      <el-checkbox v-if="multiple && withChildren && !load" v-model="children" label="包含下级" @change="(v) => onChildren(v === true)" />
      <span v-if="scope">候选范围：{{ scope }}</span>
    </div>

    <template v-if="load">
      <div v-loading="asking" class="app-ref-list is-table app-grid">
        <VxeTable
          ref="list"
          :data="rows"
          height="100%"
          border
          :row-config="{ keyField: 'id', isHover: true, isCurrent: !multiple }"
          :cell-config="{ height: 24 }"
          :header-cell-config="{ height: 25 }"
          :checkbox-config="CHECK_CONFIG"
          :row-class-name="offRow"
          @checkbox-change="({ row, checked }: { row: RefRow; checked: boolean }) => onListCheck(row, checked)"
          @checkbox-all="({ checked }: { checked: boolean }) => onListCheckAll(checked)"
          @cell-click="({ row }: { row: RefRow }) => onListClick(row)"
          @cell-dblclick="({ row }: { row: RefRow }) => onListOpen(row)"
        >
          <VxeColumn v-if="multiple" type="checkbox" :width="CHECK_WIDTH" align="center" />
          <VxeColumn field="code" title="编码" width="120" />
          <VxeColumn field="name" title="名称" width="200">
            <template #default="{ row }"><span :title="isOff(row) ? OFF_HINT : undefined">{{ row.name }}{{ isOff(row) ? '（已停用）' : '' }}</span></template>
          </VxeColumn>
          <VxeColumn v-for="c in columns" :key="c.key" :field="c.key" :title="c.label" :width="c.width ?? 140" />
          <VxeColumn min-width="10" />
          <template #empty>
            <EmptyHint v-if="failed" title="查询失败" :note="failed"><el-button @click="ask">重新查询</el-button></EmptyHint>
            <EmptyHint v-else-if="!asking" />
          </template>
        </VxeTable>
      </div>
      <div v-if="!failed" class="app-ref-pages"><PagerBar v-model:page="page" v-model:size="size" :total="total" @update:page="ask" @update:size="ask" /></div>
    </template>

    <div v-else v-loading="loading" class="app-ref-list">
      <el-tree
        v-if="shown.length > 0"
        ref="tree"
        class="app-tree"
        :data="shown"
        node-key="id"
        :props="TREE_PROPS"
        default-expand-all
        :show-checkbox="multiple"
        check-strictly
        :check-on-click-node="multiple"
        :check-on-click-leaf="multiple"
        :highlight-current="!multiple"
        :expand-on-click-node="false"
        :indent="26"
        @node-click="(n: RefNode) => onTreeClick(n)"
        @check="(n: RefNode) => onTreeCheck(n)"
      >
        <template #default="{ data, node }">
          <span class="app-tree-node" :class="{ 'is-off': isOff(data) }" :title="isOff(data) ? OFF_HINT : undefined" @dblclick="onTreeOpen(data as RefNode)"><FolderIcon v-if="multiple && !node.isLeaf" :open="node.expanded" />{{ refText(data as RefNode) }}</span>
        </template>
      </el-tree>
      <EmptyHint v-else-if="!loading" />
    </div>

    <template #footer>
      <div class="app-ref-foot">
        <el-popover v-if="multiple" trigger="click" placement="top-start" :width="280" :disabled="chosen.length === 0">
          <template #reference><el-button class="app-ref-count">已选: ({{ chosen.length }})</el-button></template>
          <div class="app-ref-chosen">
            <p v-for="x in chosen" :key="x.id">
              <span :title="refText(x)">{{ refText(x) }}</span>
              <button type="button" :aria-label="`去掉${refText(x)}`" @click="drop([x.id])"><el-icon><Close /></el-icon></button>
            </p>
          </div>
          <el-button link @click="chosen = []">全部去掉</el-button>
        </el-popover>
        <span class="app-ref-gap" />
        <el-button type="primary" :disabled="!multiple && chosen.length === 0" @click="take">确定</el-button>
        <el-button @click="open = false">取消</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style>
.app-ref-bar {
  display: flex;
  align-items: center;
  gap: 22px;
  color: var(--el-text-color-secondary);
}
.app-ref-bar .el-input {
  flex: none;
  width: 190px;
}
.app-ref-bar .el-checkbox {
  margin-right: 0;
}
.app-ref-search {
  display: inline-flex;
  padding: 0;
  border: none;
  background: none;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
}
.app-ref-search:hover,
.app-ref-search:focus-visible {
  color: var(--el-color-primary);
}
.app-ref-list {
  height: 280px;
  overflow: auto;
}
.app-ref-list.is-table {
  height: 300px;
  margin-top: var(--app-space-2);
  overflow: hidden;
}
.app-ref-list > .app-empty {
  height: 100%;
}
/* 停用的：灰着、不能选 */
.app-ref-list .app-tree-node.is-off,
.app-ref-list .vxe-body--row.is-off {
  color: var(--el-disabled-text-color);
  cursor: not-allowed;
}
.app-ref-pages {
  display: flex;
  justify-content: flex-end;
  padding: var(--app-space-2) 0 0;
}
.app-ref-foot {
  display: flex;
  align-items: center;
}
.app-ref-gap {
  flex: 1;
}
.app-ref-chosen {
  max-height: 220px;
  overflow: auto;
}
.app-ref-chosen p {
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
  margin: 0;
  font-size: 12px;
  line-height: 24px;
}
.app-ref-chosen p > span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.app-ref-chosen p > button {
  display: inline-flex;
  padding: 2px;
  border: none;
  background: none;
  color: var(--el-text-color-secondary);
  cursor: pointer;
}
.app-ref-chosen p > button:hover,
.app-ref-chosen p > button:focus-visible {
  color: var(--el-color-primary);
}
</style>
