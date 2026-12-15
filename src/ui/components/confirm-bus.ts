export type Pending = { message: string; danger: boolean; resolve: (ok: boolean) => void }

let push: ((p: Pending) => void) | null = null

export function registerConfirmPush(fn: ((p: Pending) => void) | null): void {
  push = fn
}

/** بديل window.confirm: نافذة داخلية بنفس ستايل البرنامج. بترجّع true إذا وافق. */
export function askConfirm(message: string, opts?: { danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    if (!push) return resolve(window.confirm(message))
    push({ message, danger: opts?.danger ?? /تحذف|فصل|تمسح|شيل/.test(message), resolve })
  })
}
