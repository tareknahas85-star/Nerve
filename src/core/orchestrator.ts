// Adaptive Orchestrator helpers (pure, zero Electron imports):
// turns complex or multi-step requests into a concrete step-by-step execution blueprint
// and verification criteria instead of only classifying complexity.

export type OrchestratorMode = 'auto' | 'deep' | 'off'

export function normalizeOrchestratorMode(v: unknown, fallbackMaster?: boolean): OrchestratorMode {
  if (v === 'auto' || v === 'deep' || v === 'off') return v
  if (fallbackMaster === false) return 'off'
  return 'auto'
}

const MULTI_STEP_RE =
  /ابني|صمم|خطط|حلل|قارن|برمج|طور|عدّل|انشئ|أنشئ|مشروع|خطة|build|create|design|implement|refactor|plan|analyze|compare/i

export function needsBlueprint(
  userInput: string,
  mode: OrchestratorMode,
  complexity?: string,
  needTools?: boolean
): boolean {
  if (mode === 'off') return false
  if (mode === 'deep') return true
  if (complexity === 'complex' || needTools === true) return true
  const trimmed = (userInput || '').trim()
  if (trimmed.length > 140) return true
  return MULTI_STEP_RE.test(trimmed)
}

export function parseBlueprintFields(raw: unknown): { plan?: string[]; verifyCriteria?: string } {
  if (!raw || typeof raw !== 'object') return {}
  const obj = raw as Record<string, unknown>
  const out: { plan?: string[]; verifyCriteria?: string } = {}
  if (Array.isArray(obj.plan)) {
    const clean = obj.plan
      .filter((x): x is string => typeof x === 'string')
      .map((s) => s.trim().slice(0, 220))
      .filter(Boolean)
      .slice(0, 6)
    if (clean.length) out.plan = clean
  }
  const v = typeof obj.verifyCriteria === 'string' ? obj.verifyCriteria : typeof obj.verify === 'string' ? obj.verify : ''
  if (v.trim()) out.verifyCriteria = v.trim().slice(0, 300)
  return out
}

export function formatBlueprintForExecutor(plan?: string[], verifyCriteria?: string): string {
  if (!plan?.length) return ''
  const steps = plan.map((s, i) => `${i + 1}. ${s}`).join('\n')
  return (
    '\n\n[ORCHESTRATOR EXECUTION BLUEPRINT — نفّذ الخطوات التالية بالترتيب وتحقّق من اكتمالها قبل تسليم الرد]:\n' +
    steps +
    (verifyCriteria ? `\nمعيار التحقق النهائي: ${verifyCriteria}` : '')
  )
}
