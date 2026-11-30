// 整页卡片和它里面的字段、分组之间的约定。
import type { InjectionKey, Ref } from 'vue'

export interface BillContext {
  /** 主组织还没选：除了主组织，其余字段置灰 */
  blocked: Readonly<Ref<boolean>>
  readonly: Readonly<Ref<boolean>>
  isNew: Readonly<Ref<boolean>>
  /** 服务端的字段错误 */
  errors: Record<string, string>
  addField(prop: string): void
  removeField(prop: string): void
}
export const billKey: InjectionKey<BillContext> = Symbol('app-bill')

/** 分组收起时，里面的字段出错要展开 */
export const fieldGroupKey: InjectionKey<{ reveal(): void }> = Symbol('app-field-group')
