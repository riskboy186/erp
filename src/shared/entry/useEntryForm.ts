// 一张表单的录入：未保存、字段错误、幂等、版本冲突。对话框和整页卡片共用。
import { computed, reactive, ref, watch } from 'vue'
import type { FieldError } from '@/api/http'
import { confirm, toast } from '@/shared/ui/feedback'
import type { ConflictGroup } from '@/shared/ui/ConflictDialog.vue'
import { useSubmit } from './useSubmit'

/** 保存、保存新增、保存提交 */
export type SaveIntent = 'save' | 'saveNew' | 'saveSubmit'

export interface SubmitContext {
  /** 新增时为 0；409 选“保留我的值”后是最新版本 */
  version: number
  idempotencyKey: string
  intent: SaveIntent
}

/** 会遇到版本冲突的表单必传：最新数据怎么变成表单值、每个字段怎么显示 */
export interface FormConflict<T> {
  toValues: (latest: Record<string, unknown>) => T
  fields: { key: Extract<keyof T, string>; label: string; text?: (values: T) => string }[]
}

export interface EntryFormOptions<T extends object, R> {
  /** 开始录入时取初值 */
  initial: () => T
  /** 编辑时的当前版本号，新增为 0 */
  version: () => number
  submit: (values: T, context: SubmitContext) => Promise<R>
  savedText: (result: R, intent: SaveIntent) => string
  validate: () => Promise<boolean>
  /** 服务端字段错误落到字段旁之后，聚焦第一个 */
  focusError: () => Promise<void>
  conflict?: () => FormConflict<T> | undefined
  /** 怎么算改过：默认整张表单。单据用它排除没填过的明细行 */
  snapshot?: (values: T) => string
  /** 页面上有没有这个字段：默认看表单里有没有。没有的错误弹框，不悄悄丢掉 */
  hasField?: (field: string) => boolean
  /** 明细行的服务端错误：能指到格子的收下，指不到的还回来 */
  placeRows?: (errors: FieldError[]) => FieldError[]
  /** 明细行的冲突对比 */
  conflictGroups?: (mine: T, latest: T) => ConflictGroup[]
}

export function useEntryForm<T extends object, R>(options: EntryFormOptions<T, R>) {
  const { saving, renew, run } = useSubmit()
  const form = reactive({ ...options.initial() }) as T
  const errors = reactive<Record<string, string>>({})
  const snapshot = () => (options.snapshot ?? JSON.stringify)(form)
  const saved = ref(snapshot())
  const dirty = computed(() => snapshot() !== saved.value)
  let baseVersion = options.version()

  const conflictOpen = ref(false)
  const conflictMessage = ref('')
  const conflictGroups = ref<ConflictGroup[]>([])
  let latest: { values: T; version: number } | null = null

  function load(values: T) {
    Object.assign(form, values)
    saved.value = snapshot()
    for (const k of Object.keys(errors)) delete errors[k]
  }
  /** 开始一次新的录入：取初值、换幂等标识 */
  function start() {
    load(options.initial())
    baseVersion = options.version()
    conflictOpen.value = false
    renew()
  }

  // 改了哪个字段，就清掉它的服务端错误
  watch(
    () => ({ ...form }),
    (now, before) => {
      for (const k of Object.keys(errors)) if (now[k as keyof T] !== before[k as keyof T]) delete errors[k]
    },
  )

  /** 返回保存结果；没成功返回 null */
  async function save(intent: SaveIntent = 'save'): Promise<{ result: R } | null> {
    let result: R | undefined
    const ok = await run({
      validate: options.validate,
      submit: async (idempotencyKey) => {
        // 以交出去的那一份为准：提交途中又改的，保存完仍算没保存
        const sent = snapshot()
        result = await options.submit({ ...form }, { version: baseVersion, idempotencyKey, intent })
        saved.value = sent
      },
      onInvalid: async (list) => {
        const rest = options.placeRows?.(list) ?? list
        const onForm = (f: FieldError) => !f.rowId && f.field in form && (options.hasField?.(f.field) ?? true)
        for (const f of rest) if (onForm(f)) errors[f.field] = f.message
        await options.focusError()
        return rest.filter((f) => !onForm(f))
      },
      onConflict: (message, data) => {
        const how = options.conflict?.()
        if (!how) return false
        const theirs = how.toValues(data)
        // 用户选定以哪份为准之前不动版本号，直接关掉对比框时下次保存还会再提示
        latest = { values: theirs, version: Number(data.version) }
        conflictMessage.value = message
        conflictGroups.value = [
          {
            fields: how.fields.map((f) => {
              const text = f.text ?? ((v: T) => String(v[f.key] ?? ''))
              return { label: f.label, mine: text(form), latest: text(theirs) }
            }),
          },
          ...(options.conflictGroups?.(form, theirs) ?? []),
        ]
        conflictOpen.value = true
        return true
      },
    })
    if (!ok) return null
    toast.success(options.savedText(result as R, intent))
    return { result: result as R }
  }

  function useLatest() {
    if (!latest) return
    load(latest.values)
    baseVersion = latest.version
    conflictOpen.value = false
  }
  /** 以我的值为准：版本号换成最新的，由调用方再存一次 */
  function keepMine() {
    if (!latest) return
    baseVersion = latest.version
    conflictOpen.value = false
  }

  /** 有改动才问；返回能不能离开 */
  async function confirmLeave(): Promise<boolean> {
    if (saving.value) return false
    if (!dirty.value) return true
    return confirm({
      title: '放弃修改',
      message: '有未保存的内容，离开后会丢失。',
      confirmText: '放弃修改',
      cancelText: '继续填写',
      danger: true,
    })
  }

  return {
    form,
    errors,
    saving,
    dirty,
    start,
    save,
    confirmLeave,
    conflict: { open: conflictOpen, message: conflictMessage, groups: conflictGroups, useLatest, keepMine },
  }
}
