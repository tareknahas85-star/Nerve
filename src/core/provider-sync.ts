import { readJson, writeJson } from './json-store'

const FILE = 'provider-sync.json'

/** Returns map of providerId -> epoch ms of the last successful model sync. */
export function getAllProviderSync(): Record<string, number> {
  const raw = readJson<Record<string, unknown>>(FILE, {})
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v
  }
  return out
}

export function getProviderSyncedAt(id: string): number {
  return getAllProviderSync()[id] ?? 0
}

export function noteProviderSynced(id: string, at = Date.now()): number {
  const all = getAllProviderSync()
  all[id] = at
  writeJson(FILE, all)
  return at
}
