// 动作做完的提示：删除的逐行结果、删除被拦时的“改为停用”、动作出错。表内编辑和列表两个模式共用，样子只在这里写一处（ux.md“删除与纠正”）。
import type { RowResult } from '@/api/generated/model'
import type { ApiError } from '@/api/http'
import { alertError, confirm, toast } from '@/shared/ui/feedback'

/** 引用方逐行列在原因下面，多了对话框里滚动 */
export const withReferences = (reason: string, references: string[] = []) => (references.length > 0 ? `${reason}\n${references.join('\n')}` : reason)

/** 不能删的那一行：给原因和引用方；给了 disable（这一行能停用）就给“改为停用”，确认了调它。返回是否停用了 */
export async function explainBlocked(title: string, reason: string, references: string[] = [], disable?: () => Promise<unknown>): Promise<boolean> {
  if (!disable) {
    await alertError(`不能删除 ${title}`, withReferences(reason, references))
    return false
  }
  const ok = await confirm({
    title: `不能删除 ${title}`,
    message: withReferences(`${reason}。停用后新单据选不到，历史单据仍显示原值。`, references),
    confirmText: '改为停用',
  })
  if (ok) await disable()
  return ok
}

/**
 * 删除接口的逐行结果：全删了提示“已删除”；只删一行（only）被拦时按 explainBlocked 说明，被引用（有引用方）才给“改为停用”，
 * 状态不让删的（如“只有草稿能删”）不给；多行时列出删了几条、没删的每条原因和引用方。unit 是量词，例如“条”“个”。
 */
export async function reportRemoved(results: RowResult[], unit: string, only?: { title: string; disable?: () => Promise<unknown> }) {
  const failed = results.filter((r) => !r.ok)
  if (failed.length === 0) {
    toast.success('已删除')
    return
  }
  const first = failed[0]!
  if (only && results.length === 1) {
    await explainBlocked(only.title, first.message ?? '没有删除', first.references, first.references?.length ? only.disable : undefined)
    return
  }
  await alertError(
    `${results.length - failed.length} ${unit}已删除，${failed.length} ${unit}没删`,
    failed.map((r) => withReferences(`${r.title}：${r.message ?? '没有删除'}`, r.references)).join('\n'),
  )
}

/** 动作出错：标题写“没有××成功”（××是按钮名），原因下列出引用方；不知道按钮名时写“操作未完成” */
export async function alertFailed(label: string | undefined, e: ApiError) {
  await alertError(label ? `没有${label}成功` : '操作未完成', withReferences(e.message, e.references))
}
