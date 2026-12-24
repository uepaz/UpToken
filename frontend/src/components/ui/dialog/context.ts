import type { ComputedRef, InjectionKey } from 'vue'

export const DIALOG_CONTEXT_KEY: InjectionKey<boolean> = Symbol('dialog-context')
export const DIALOG_Z_INDEX_KEY: InjectionKey<ComputedRef<number>> = Symbol('dialog-z-index')
