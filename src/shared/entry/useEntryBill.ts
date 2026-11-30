// 整页卡片的录入：表头加任意张明细，一次保存，一个版本号。未保存、字段错误、行级错误、幂等、冲突都在这里。
import { nextTick, ref, type Ref } from 'vue'
import type { FieldError } from '@/api/http'
import type { ConflictGroup } from '@/shared/ui/ConflictDialog.vue'
import { useEntryForm, type FormConflict, type SaveIntent, type SubmitContext } from './useEntryForm'
import type { EntryLines } from './useEntryLines'

export interface EntryBillOptions<T extends object, R> {
  /** 新增时的默认值，或者打开的单据 */
  initial: () => T
  /** 编辑时的当前版本号，新增为 0 */
  version?: () => number
  submit: (values: T, context: SubmitContext) => Promise<R>
  savedText?: (result: R, intent: SaveIntent) => string
  conflict?: () => FormConflict<T>
}

/** 表头由 BillPage 登记进来 */
export interface BillHead {
  validate: () => Promise<boolean>
  /** 返回有没有错可以聚焦 */
  focusError: () => Promise<boolean>
  hasField: (field: string) => boolean
  /** 校验看了别的字段，别的字段改了：这几个字段的错正显示着的重算，有值的当场报，空着的等保存 */
  revalidate: (fields: string[]) => void
}

export function useEntryBill<T extends object, R>(options: EntryBillOptions<T, R>) {
  const version = options.version ?? (() => 0)
  const isNew = ref(version() === 0)
  const round = ref(0)
  const lines: EntryLines[] = []
  /** 有错要聚焦。保存途中整块不可操作，焦点进不去，等解锁了再聚焦 */
  let wantFocus = false
  let head: BillHead | undefined

  const entry = useEntryForm<T, R>({
    initial: options.initial,
    version,
    submit: options.submit,
    savedText: options.savedText ?? ((_result, intent) => (intent === 'saveSubmit' ? '已保存并提交' : '已保存')),
    conflict: options.conflict,
    snapshot(values) {
      const copy = { ...values } as Record<string, unknown>
      for (const l of lines) copy[l.key] = l.filled()
      return JSON.stringify(copy)
    },
    hasField: (field) => head?.hasField(field) ?? true,
    // 表头和明细一起校验，用户一次看到全部要改的
    async validate() {
      const headOk = (await head?.validate()) ?? true
      let linesOk = true
      for (const l of lines) if (!(await l.validate())) linesOk = false
      wantFocus = !headOk || !linesOk
      return !wantFocus
    },
    focusError: async () => {
      wantFocus = true
    },
    placeRows: (errors) => lines.reduce<FieldError[]>((rest, l) => l.place(rest), errors),
    conflictGroups: (mine, latest) =>
      lines.flatMap<ConflictGroup>((l) => l.compare((mine as Record<string, unknown>)[l.key], (latest as Record<string, unknown>)[l.key])),
  })

  async function focusError() {
    await nextTick()
    if (await head?.focusError()) return
    for (const l of lines) if (await l.focusFirst()) return
  }
  /** 正在编辑的格子还没写回，先收下来再看有没有改动 */
  async function settle() {
    for (const l of lines) l.commit()
    await nextTick()
  }

  return {
    form: entry.form,
    errors: entry.errors,
    saving: entry.saving,
    dirty: entry.dirty,
    isNew: isNew as Readonly<Ref<boolean>>,
    /** 换了一张就变，用来重建表单，清掉旧的校验状态 */
    round: round as Readonly<Ref<number>>,
    /** 开始一张新的：取初值、换幂等标识 */
    start() {
      entry.start()
      isNew.value = version() === 0
      for (const l of lines) l.reset()
      round.value++
    },
    async save(intent: SaveIntent = 'save') {
      await settle()
      // 连点的那一次直接退，不能动前一次的聚焦标记
      if (entry.saving.value) return null
      const done = await entry.save(intent)
      if (!done && wantFocus) await focusError()
      wantFocus = false
      return done
    },
    async confirmLeave(): Promise<boolean> {
      await settle()
      return entry.confirmLeave()
    },
    conflict: {
      ...entry.conflict,
      useLatest() {
        entry.conflict.useLatest()
        for (const l of lines) l.reset()
      },
    },
    attachHead(value: BillHead | undefined) {
      head = value
    },
    /** 表头这几个字段的 check 结果变了：错正显示着的重算；没显示的，有值才当场报 */
    revalidate(fields: string[]) {
      if (fields.length > 0) head?.revalidate(fields)
    },
    attachLines(value: EntryLines) {
      lines.push(value)
    },
  }
}

export type EntryBill<T extends object, R> = ReturnType<typeof useEntryBill<T, R>>
