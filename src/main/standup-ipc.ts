import { ipcMain } from 'electron'
import fsp from 'fs/promises'
import path from 'path'
import { readJson, writeJson } from '../core/json-store'
import { listProjects } from '../core/workspace'
import { addSchedule, listSchedules, updateSchedule } from '../core/scheduler'
import type { StandupMemoryFact, StandupProjectConfig } from '../preload/index.d'

const FILE = 'standup-rooms.json'
const GLOBAL_KEY = '__global__'

const keyOf = (projectId?: string | null): string => (typeof projectId === 'string' && projectId.trim() ? projectId.trim() : GLOBAL_KEY)

const defaultConfig = (): StandupProjectConfig => ({
  instructions: '',
  autoPrepEnabled: false,
  autoPrepTime: '08:30',
  memories: []
})

function cleanMemories(list: unknown): StandupMemoryFact[] {
  if (!Array.isArray(list)) return []
  return list
    .filter((m): m is StandupMemoryFact => !!m && typeof m === 'object' && typeof (m as StandupMemoryFact).key === 'string' && typeof (m as StandupMemoryFact).value === 'string')
    .map((m) => ({
      id: typeof m.id === 'string' && m.id ? m.id : 'm-' + Math.random().toString(36).slice(2, 8),
      key: m.key.trim().slice(0, 60),
      value: m.value.trim().slice(0, 240),
      by: typeof m.by === 'string' ? m.by : 'team',
      at: typeof m.at === 'number' ? m.at : Date.now()
    }))
    .filter((m) => m.key && m.value)
    .slice(-30)
}

function readAll(): Record<string, StandupProjectConfig> {
  return readJson<Record<string, StandupProjectConfig>>(FILE, {})
}

function getConfig(projectId?: string | null): StandupProjectConfig {
  const all = readAll()
  const raw = all[keyOf(projectId)]
  if (!raw) return defaultConfig()
  return {
    instructions: typeof raw.instructions === 'string' ? raw.instructions : '',
    autoPrepEnabled: !!raw.autoPrepEnabled,
    autoPrepTime: /^\d{1,2}:\d{2}$/.test(String(raw.autoPrepTime ?? '')) ? String(raw.autoPrepTime).padStart(5, '0') : '08:30',
    scheduleId: typeof raw.scheduleId === 'string' ? raw.scheduleId : undefined,
    memories: cleanMemories(raw.memories),
    lastBrief: typeof raw.lastBrief === 'string' ? raw.lastBrief : undefined,
    lastBriefAt: typeof raw.lastBriefAt === 'number' ? raw.lastBriefAt : undefined
  }
}

function syncMorningSchedule(projectId: string | null, cfg: StandupProjectConfig): string | undefined {
  const proj = projectId ? listProjects().projects.find((p) => p.id === projectId) : null
  const label = proj ? `تحضير اجتماع الصباح — ${proj.name}` : 'تحضير اجتماع الصباح — عام'
  const basePrompt =
    'حضّر إحاطة اجتماع الصباح للفريق قبل ما يبدأ المستخدم الاجتماع:\n' +
    '1) افحص أحدث الإيميلات المهمة وربطها بمواعيد اليوم بالتقويم والمهام العالقة.\n' +
    '2) حضّر ملخص مختصر ومسودات الردود وخطة البديل (Fallback) إذا في عوائق.\n' +
    (cfg.instructions.trim() ? `\nتعليمات المشروع المعتمدة:\n${cfg.instructions.trim()}` : '')

  const existing = cfg.scheduleId ? listSchedules().find((s) => s.id === cfg.scheduleId) : undefined
  if (existing) {
    updateSchedule(existing.id, {
      name: label,
      prompt: basePrompt,
      projectId,
      mode: 'auto',
      kind: 'daily',
      time: cfg.autoPrepTime,
      enabled: cfg.autoPrepEnabled
    })
    return existing.id
  }
  if (!cfg.autoPrepEnabled) return undefined
  const created = addSchedule({
    name: label,
    prompt: basePrompt,
    projectId,
    mode: 'auto',
    kind: 'daily',
    time: cfg.autoPrepTime,
    enabled: true
  })
  return created.id
}

export function registerStandupHandlers(): void {
  ipcMain.handle('standup:getConfig', (_e, projectId: unknown) => {
    const pid = typeof projectId === 'string' && projectId ? projectId : null
    return getConfig(pid)
  })

  ipcMain.handle('standup:saveConfig', (_e, projectId: unknown, rawPatch: unknown) => {
    const pid = typeof projectId === 'string' && projectId ? projectId : null
    const k = keyOf(pid)
    const cur = getConfig(pid)
    const p = (rawPatch && typeof rawPatch === 'object' ? rawPatch : {}) as Partial<StandupProjectConfig>

    const next: StandupProjectConfig = {
      instructions: typeof p.instructions === 'string' ? p.instructions.slice(0, 4000) : cur.instructions,
      autoPrepEnabled: typeof p.autoPrepEnabled === 'boolean' ? p.autoPrepEnabled : cur.autoPrepEnabled,
      autoPrepTime:
        typeof p.autoPrepTime === 'string' && /^\d{1,2}:\d{2}$/.test(p.autoPrepTime.trim())
          ? p.autoPrepTime.trim().padStart(5, '0')
          : cur.autoPrepTime,
      scheduleId: cur.scheduleId,
      memories: p.memories !== undefined ? cleanMemories(p.memories) : cur.memories,
      lastBrief: typeof p.lastBrief === 'string' ? p.lastBrief.slice(0, 8000) : cur.lastBrief,
      lastBriefAt: typeof p.lastBriefAt === 'number' ? p.lastBriefAt : cur.lastBriefAt
    }

    if (p.autoPrepEnabled !== undefined || p.autoPrepTime !== undefined || (p.instructions !== undefined && next.autoPrepEnabled)) {
      try {
        next.scheduleId = syncMorningSchedule(pid, next)
      } catch {
        /* scheduler validation is non-fatal */
      }
    }

    const all = readAll()
    all[k] = next
    writeJson(FILE, all)
    return next
  })

  ipcMain.handle('standup:appendState', async (_e, projectId: unknown, rawSection: unknown) => {
    const pid = typeof projectId === 'string' ? projectId.trim() : ''
    const section = typeof rawSection === 'string' ? rawSection.trim() : ''
    if (!pid || !section) return { ok: false, error: 'المشروع أو المحتوى فاضي' }
    const proj = listProjects().projects.find((p) => p.id === pid)
    if (!proj) return { ok: false, error: 'المشروع غير موجود' }
    const statePath = path.join(proj.path, 'STATE.md')
    try {
      const prev = await fsp.readFile(statePath, 'utf8').catch(() => `# حالة مشروع ${proj.name}\n`)
      const stamp = new Date().toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' })
      const block = `\n\n## ملخص اجتماع الفريق (${stamp})\n${section}\n`
      await fsp.writeFile(statePath, prev.trimEnd() + block, 'utf8')
      return { ok: true, path: statePath }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
}
