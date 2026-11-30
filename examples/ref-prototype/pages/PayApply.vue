<script setup lang="ts">
// 付款申请：新增选“参照上游生成”，进整页的选来源单。列出原额、已用、可用；底部左边查看已选和几单几行，右边确认。
import { computed, reactive, ref, useTemplateRef } from 'vue'
import { ArrowDown, RefreshRight, Switch as SwitchIcon } from '@element-plus/icons-vue'
import { formatAmount, sumAmounts } from '@/shared/money/amount'
import { toast } from '@/shared/ui/feedback'
import { PAY_SOURCES, type Row } from '../data'
import ConfirmBox from '../parts/ConfirmBox.vue'
import Grid, { type Col } from '../parts/Grid.vue'
import GridFoot from '../parts/GridFoot.vue'
import QueryRow from '../parts/QueryRow.vue'
import RefInput from '../parts/RefInput.vue'
import StatusTabs from '../parts/StatusTabs.vue'
import TitleRow from '../parts/TitleRow.vue'

defineOptions({ inheritAttrs: false })

const mode = ref<'list' | 'pick'>('list')
const box = useTemplateRef<InstanceType<typeof ConfirmBox>>('box')
const listForm = reactive({ org: '示例公司', dates: ['2026-11-25', '2026-11-25'] as string[] | null, type: '', supplier: '' })
const tab = ref('all')
const listCols: Col[] = [
  { key: 'org', title: '付款财务组织' },
  { key: 'type', title: '交易类型' },
  { key: 'no', title: '单据号', width: 160 },
  { key: 'date', title: '申请日期' },
  { key: 'supplier', title: '供应商', width: 220 },
  { key: 'amountText', title: '申请金额', align: 'right', num: true, width: 160 },
  { key: 'status', title: '单据状态' },
]
const made = ref<Row[]>([])

/* ---------- 选来源单 ---------- */
const form = reactive({ org: '示例公司', type: '', due: null as string[] | null, supplier: '', project: '', settle: null as string[] | null, customer: '' })
const asked = ref({ supplier: '', project: '', customer: '' })
const page = ref(1)
const size = ref(50)
const grid = useTemplateRef<InstanceType<typeof Grid>>('grid')
/** 跨页跨条件都留着，按来源行记 */
const picked = ref(new Map<string, Row>())
const onlyPicked = ref(false)
const has = (a: unknown, b: string) => !b.trim() || String(a).includes(b.trim())
const matched = computed(() => PAY_SOURCES.filter((r) => has(r.supplier, asked.value.supplier) && has(r.project, asked.value.project) && has(r.customer, asked.value.customer)))
const source = computed(() => (onlyPicked.value ? [...picked.value.values()] : matched.value))
const shown = computed(() => source.value.slice((page.value - 1) * size.value, page.value * size.value))
const docs = computed(() => new Set([...picked.value.values()].map((r) => r.no)).size)
const sum = (key: string) => formatAmount(sumAmounts([...picked.value.values()].map((r) => String(r[key])), 2), 2)
const total = computed((): Record<string, string> => ({ __label: '已选', settleText: '', appliedText: '', restText: '', ...(picked.value.size > 0 ? { settleText: sum('settle'), appliedText: sum('applied'), restText: sum('rest') } : {}) }))
const cols: Col[] = [
  { key: 'type', title: '交易类型' },
  { key: 'no', title: '单据号', width: 160 },
  { key: 'lineNo', title: '行号', width: 64 },
  { key: 'currency', title: '币种', width: 80 },
  { key: 'supplier', title: '供应商', width: 200 },
  { key: 'settleText', title: '结算金额', align: 'right', num: true, width: 130 },
  { key: 'appliedText', title: '已申请金额', align: 'right', num: true, width: 130 },
  { key: 'restText', title: '未申请金额', align: 'right', num: true, width: 130 },
  { key: 'prepay', title: '预付款', width: 80 },
  { key: 'deposit', title: '质保金', width: 80 },
  { key: 'org', title: '付款财务组织' },
  { key: 'project', title: '项目', width: 160 },
  { key: 'customer', title: '客户' },
]
async function keepChecks() {
  await grid.value?.check([...picked.value.keys()])
}
function onSelection(list: Row[]) {
  for (const r of shown.value) picked.value.delete(r.id)
  for (const r of list) picked.value.set(r.id, r)
}
async function search() {
  asked.value = { supplier: form.supplier, project: form.project, customer: form.customer }
  page.value = 1
  onlyPicked.value = false
  await keepChecks()
}
function reset() {
  Object.assign(form, { type: '', due: null, supplier: '', project: '', settle: null, customer: '' })
  void search()
}
async function togglePicked() {
  onlyPicked.value = !onlyPicked.value
  page.value = 1
  await keepChecks()
}
function openPick() {
  picked.value = new Map()
  onlyPicked.value = false
  page.value = 1
  mode.value = 'pick'
}
async function back() {
  if (picked.value.size > 0 && !(await box.value!.ask({ title: '返回', message: `已选的 ${docs.value} 单 ${picked.value.size} 行不会保留。`, ok: '放弃已选', cancel: '继续选' }))) return
  mode.value = 'list'
}
function take() {
  const rows = [...picked.value.values()]
  made.value.unshift({ id: `m${made.value.length}`, org: '示例公司', type: '付款申请', no: `FKSQ202611${String(made.value.length + 1).padStart(4, '0')}`, date: '2026-11-25', supplier: String(rows[0]!.supplier), amountText: sum('rest'), status: '自由' })
  toast.success(`已按 ${docs.value} 单 ${rows.length} 行生成草稿`)
  mode.value = 'list'
}
</script>

<template>
  <div v-if="mode === 'list'" class="r-page">
    <TitleRow title="付款申请" :icon="SwitchIcon" tone="violet">
      <el-dropdown trigger="click"><el-button type="primary">新增<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button><template #dropdown><el-dropdown-menu><el-dropdown-item @click="toast.warning('原型里没有做：自制')">自制</el-dropdown-item><el-dropdown-item @click="openPick">参照上游生成</el-dropdown-item></el-dropdown-menu></template></el-dropdown>
      <el-button disabled>删除</el-button>
      <el-button class="r-icon-btn" :icon="RefreshRight" aria-label="刷新" />
    </TitleRow>
    <QueryRow>
      <RefInput v-model="listForm.org" placeholder="付款财务组织" required />
      <el-date-picker v-model="listForm.dates" class="is-wide r-dates is-req" type="daterange" value-format="YYYY-MM-DD" range-separator="~" :clearable="false" />
      <RefInput v-model="listForm.type" placeholder="交易类型" />
      <RefInput v-model="listForm.supplier" placeholder="供应商" />
    </QueryRow>
    <div class="r-body">
      <div class="r-main">
        <StatusTabs v-model="tab" :tabs="[{ key: 'draft', label: '待提交', count: made.length }, { key: 'todo', label: '待生成', count: 0 }, { key: 'all', label: '全部' }]" />
        <div class="r-fill">
          <Grid :rows="tab === 'todo' ? [] : made" :cols="listCols" empty-text="没有符合条件的付款申请" empty-note="点新增，选“参照上游生成”看选来源单">
            <template #ops><el-button link>修改</el-button><el-button link>删除</el-button></template>
          </Grid>
        </div>
        <GridFoot :total="made.length" :picked="0" />
      </div>
    </div>
  </div>

  <div v-else class="r-page">
    <TitleRow title="选择上游单据" :icon="SwitchIcon" tone="violet" back @back="back">
      <el-button class="r-icon-btn" :icon="RefreshRight" aria-label="刷新" @click="search" />
    </TitleRow>
    <QueryRow wrap scheme="默认查询" @search="search" @reset="reset">
      <RefInput v-model="form.org" placeholder="付款财务组织" required />
      <RefInput v-model="form.type" placeholder="单据类型" />
      <el-date-picker v-model="form.due" class="r-dates" type="daterange" value-format="YYYY-MM-DD" range-separator="~" start-placeholder="质保金到期日起" end-placeholder="质保金到期日止" />
      <el-input v-model="form.supplier" placeholder="供应商" />
      <el-input v-model="form.project" placeholder="项目" />
      <el-date-picker v-model="form.settle" class="r-dates" type="daterange" value-format="YYYY-MM-DD" range-separator="~" start-placeholder="结算日期起" end-placeholder="结算日期止" />
      <el-input v-model="form.customer" placeholder="客户" />
    </QueryRow>
    <div class="r-body">
      <div class="r-main r-pick">
        <div class="r-fill">
          <Grid ref="grid" gear :rows="shown" :cols="cols" :total="total" :empty-text="onlyPicked ? '还没有选' : '没有能申请的上游单据'" empty-note="换个条件，或点“…”清空条件" @selection="(l) => onSelection(l as Row[])">
            <template #cell-no="{ row }"><a class="r-a">{{ row.no }}</a></template>
          </Grid>
        </div>
        <div class="r-pick-foot">
          <el-button @click="togglePicked">{{ onlyPicked ? '继续选' : '查看已选' }}</el-button>
          <span>已选: {{ docs }} 单</span><span>合计: {{ picked.size }} 行</span>
          <i />
          <GridFoot v-model:page="page" v-model:size="size" bare :total="source.length" :picked="picked.size" @update:page="keepChecks" @update:size="keepChecks" />
          <el-button type="primary" :disabled="picked.size === 0" @click="take">确认</el-button>
        </div>
      </div>
    </div>
  </div>
  <ConfirmBox ref="box" />
</template>

<style>
.r-pick .vxe-header--column { font-weight: 400; }
.r-pick-foot { flex: none; box-sizing: border-box; height: 48px; display: flex; align-items: center; gap: 14px; padding: 0 30px; border-top: 1px solid var(--r-row-line); color: var(--r-text-2); }
.r-pick-foot > i { flex: 1; }
.r-pick-foot .el-button + .el-button { margin-left: 0; }
</style>
