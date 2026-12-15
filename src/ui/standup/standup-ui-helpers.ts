import { Mail, PenTool, Search, Users } from 'lucide-react'
import type { StandupProjectConfig } from '../../preload/index.d'
import type { StandupAgentId } from '../../core/standup-room'

export const AGENT_ICON: Record<StandupAgentId, typeof Mail> = {
  email: Mail,
  research: Search,
  meeting: Users,
  editor: PenTool
}

export const WAVE_HEIGHTS = [10, 16, 24, 14, 28, 34, 20, 38, 26, 18, 32, 40, 22, 16, 30, 36, 24, 18, 28, 34, 20, 14, 26, 18]

export type AgentLiveState = {
  latestText: string
  streamText: string
  progress: string
  tools: string[]
  updatedAt?: number
}

export type ProjectBriefView = {
  projectName: string
  confidential: boolean
  hasState: boolean
  stateSummary: string
  pendingTasks: string[]
  gitBranch?: string
  gitDirtyCount?: number
  gitLastCommit?: string
}

export const emptyTiles = (): Record<StandupAgentId, AgentLiveState> => ({
  email: { latestText: '', streamText: '', progress: '', tools: [] },
  research: { latestText: '', streamText: '', progress: '', tools: [] },
  meeting: { latestText: '', streamText: '', progress: '', tools: [] },
  editor: { latestText: '', streamText: '', progress: '', tools: [] }
})

export const defaultRoomCfg = (): StandupProjectConfig => ({
  instructions: '',
  autoPrepEnabled: false,
  autoPrepTime: '08:30',
  memories: []
})

export function agentFromTabId(tabId: string): StandupAgentId | null {
  if (!tabId.startsWith('standup-')) return null
  const id = tabId.slice('standup-'.length) as StandupAgentId
  return id === 'email' || id === 'research' || id === 'meeting' || id === 'editor' ? id : null
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
