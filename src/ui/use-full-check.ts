import { useCallback, useEffect, useRef, useState } from 'react'
import type { CheckItemInfo } from '../preload/index.d'

export type Kind = 'mcp' | 'tools' | 'connectors' | 'models'
type Done = { ok: number; fail: number; skipped: number; cancelled: boolean }
export type FullCheck = {
  kind: Kind
  items: Record<string, CheckItemInfo>
  running: boolean
  done: Done | null
  touched: boolean
  start: () => Promise<void>
  cancel: () => void
  setItem: (id: string, item: CheckItemInfo) => void
}

// One "full check" per tab: runs only when the button is pressed (never at startup), shows each result next to its item as it arrives.
export function useFullCheck(kind: Kind): FullCheck {
  const [items, setItems] = useState<Record<string, CheckItemInfo>>({})
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const [touched, setTouched] = useState(false)
  const busy = useRef(false)
  useEffect(
    () =>
      window.api.check.onItem((k, item) => {
        if (k === kind) setItems((p) => ({ ...p, [item.id]: item }))
      }),
    [kind]
  )
  const start = useCallback(async (): Promise<void> => {
    if (busy.current) return
    busy.current = true
    setRunning(true)
    setTouched(true)
    setItems({})
    setDone(null)
    try {
      const r = await window.api.check.run(kind)
      if (r) {
        setItems(Object.fromEntries(r.items.map((i) => [i.id, i])))
        setDone({ ok: r.ok, fail: r.fail, skipped: r.skipped, cancelled: r.cancelled })
      }
    } finally {
      busy.current = false
      setRunning(false)
    }
  }, [kind])
  const cancel = useCallback((): void => {
    void window.api.check.cancel(kind)
  }, [kind])
  const setItem = useCallback((id: string, item: CheckItemInfo): void => {
    setItems((p) => ({ ...p, [id]: item }))
  }, [])
  return { kind, items, running, done, touched, start, cancel, setItem }
}
