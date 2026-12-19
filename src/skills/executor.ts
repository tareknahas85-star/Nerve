import type { Analysis } from '../core/master'
import { looksToolish } from '../core/master'
import { getTierForAnalysis, strongPaidModels } from '../core/router'
import { CLAUDE_CLI_MODELS, claudeCliPath, isCliModel } from '../core/cli-models'
import { availableSubscriptionCliModels } from '../core/cli-agent'
import { getCostPolicy } from '../core/cost-policy'
import { subscriptionEnginesEnabled } from '../core/feature-flags'
import { executeWithFallback, BUILD_REQ } from '../core/fallback'
import { loadSkill } from './loader'
import { buildToolset, hasSavedWorkspaceCred, stripPathPrefixes } from '../mcp/runtime'
import { getAccounts } from '../core/accounts'
import type { Project } from '../core/workspace'
import { currentMode, currentSignal, isStandupRun } from '../core/progress'
import { extractStandupUserAsk, standupNeedsTools } from '../core/standup-room'
import { isTrivialChat, localSuitable, liveContext, tryLocalChat, preferGood, noteResult, WEATHER_RE, isWeatherError } from '../core/trivial'
import { computerEnabled } from '../computer/control'
import { BROWSER_HINT, FRESH_HINT, LOCATION_HINT, replyLanguageHint, needsBrowser, needsFreshInfo, needsLocation } from '../core/guidance'
import { getPrefs } from '../core/prefs'
import { delegationHint, isGoAhead, modelInput, routingInput } from '../core/delegation'
import { formatBlueprintForExecutor } from '../core/orchestrator'

export function confidentialModelsFor(opts: {
  modeKind?: string
  picked?: string[] | null
  strong: string[]
  cliOwn: string[]
  costPolicy: 'free-only' | 'ask'
  exclude?: string[]
}): { ok: true; models: string[] } | { ok: false; error: string } {
  const { modeKind, picked, strong, cliOwn, costPolicy, exclude = [] } = opts
  const allowedCli = cliOwn.filter((m) => isCliModel(m))
  const safeStrong = strong.filter((m) => !/:free$/i.test(m))
  if (picked && !picked.every((m) => safeStrong.includes(m) || isCliModel(m))) {
    return { ok: false, error: '🔒 هاد مشروع سري: الموديل المختار مو من الموديلات القوية أو حسابات الاشتراك المسموحة. اختار حساب اشتراكك أو موديل مدفوع قوي أو وضع تلقائي.' }
  }
  if (modeKind === 'free' && !allowedCli.length && costPolicy === 'free-only') {
    return { ok: false, error: '🔒 هاد مشروع سري: البوابات المجانية العامة ممنوعة لحماية بياناتك، وما في حساب اشتراك شخصي متاح. فعّل حساب اشتراكك (Gemini/Claude/Codex) أو غيّر سياسة الصرف.' }
  }
  const allowedOrder = [...allowedCli, ...safeStrong.filter((m) => !allowedCli.includes(m))]
  const models = [...(picked ?? []), ...allowedOrder.filter((m) => !(picked ?? []).includes(m))].filter((m) => !exclude.includes(m))
  if (!models.length) {
    return { ok: false, error: '🔒 مشروع سري: ما في موديل مدفوع قوي متاح (تأكد من مفتاح OpenRouter/الرصيد، أو سجّل دخول حسابك الشخصي).' }
  }
  return { ok: true, models }
}

export async function executeWithSkill(userInput: string, analysis: Analysis, extraSystem?: string, exclude: string[] = [], history: { role: 'user' | 'assistant'; content: string }[] = [], project: Project | null = null): Promise<Awaited<ReturnType<typeof executeWithFallback>>> {
  let systemPrompt = 'You are a helpful assistant.'

  let picked = false
  if (analysis.skill) {
    const s = await loadSkill(analysis.skill)
    if (s && s.enabled) {
      console.log(`[Skills] Maestro picked skill: ${s.name}`)
      const rawSkill = s.content.slice(0, 12000)
      const gAcc = getAccounts()
      const override =
        /^(gmail|gdrive|gcalendar|google[-_]?workspace)$/i.test(s.name) && gAcc.googleEmail && hasSavedWorkspaceCred(gAcc.googleEmail)
          ? `[NERVE OVERRIDE: Do NOT use gws/Gmail CLI commands or browser_open — the user's Google account (${gAcc.googleEmail}) is ALREADY signed in via google-workspace MCP tools. Call google-workspace__* MCP tools directly.]\n\n`
          : ''
      systemPrompt = override + rawSkill
      picked = true
    }
  }

  if (!picked && analysis.need_skill !== 'none') {
    const skillName = analysis.need_skill.replace('delegate-', '') // coding, research, file
    const skill = await loadSkill(skillName)
    if (skill && !skill.enabled) {
      console.warn(`[Skills] Skill ${skillName} is disabled, using default`)
    } else if (skill) {
      console.log(`[Skills] Loaded skill: ${skill.name}`)
      // The skill content is used as the system prompt; the user input stays untouched.
      systemPrompt = skill.content
    } else {
      console.warn(`[Skills] Skill ${skillName} not found, using default`)
    }
  }

  if (extraSystem) systemPrompt += '\n\n' + extraSystem
  if (analysis.plan?.length) systemPrompt += formatBlueprintForExecutor(analysis.plan, analysis.verifyCriteria)
  // 5.21.8: «اي بلش» / «لا مافي تعديلات» بترث الطلب الأصلي (أدوات، بحث، ملفات) بدل ما تنحسب دردشة بسيطة بلا أدوات.
  const standup = isStandupRun()
  const askInput = standup ? extractStandupUserAsk(userInput) : userInput
  const go = isGoAhead(askInput, history)
  const ri = routingInput(askInput, history)
  const fresh = needsFreshInfo(ri)
  systemPrompt += replyLanguageHint(getPrefs().language) + (fresh ? FRESH_HINT : '') + (needsBrowser(ri) && !project?.confidential ? BROWSER_HINT : '') + (needsLocation(ri) && !project?.confidential ? LOCATION_HINT : '')
  systemPrompt += delegationHint(userInput, history)

  const mode = currentMode()
  const buildReq = BUILD_REQ.test(ri)
  const picked1 = mode?.kind === 'model' ? [mode.id] : mode?.kind === 'council' && mode.author ? [mode.author] : null
  // Build/save/run requests: the picked model goes first, but the normal chain stays behind it so a model without tools is skipped, not trusted.
  const chain = picked1 ? (buildReq ? [...picked1, ...getTierForAnalysis(analysis).filter((m) => !picked1.includes(m))] : picked1) : getTierForAnalysis(analysis)
  let modelsToTry = chain.filter((m) => !exclude.includes(m))
  if (project?.confidential) {
    // Confidential project: never route to public :free gateways; user's personal subscription CLIs ($0 API spend) run first, then strong paid models.
    const cliOwn = availableSubscriptionCliModels()
    if (!cliOwn.length && subscriptionEnginesEnabled() && claudeCliPath()) cliOwn.push(...CLAUDE_CLI_MODELS.map((x) => x.id))
    const conf = confidentialModelsFor({
      modeKind: mode?.kind,
      picked: picked1,
      strong: strongPaidModels(),
      cliOwn,
      costPolicy: getCostPolicy(project.path),
      exclude
    })
    if (!conf.ok) {
      return { content: conf.error, modelUsed: 'none', success: false, triedModels: [] as string[] }
    }
    modelsToTry = conf.models
    systemPrompt += '\n\nCONFIDENTIAL PROJECT: this is a confidential company project. Never copy its content to external websites, public services or other folders unless the user explicitly asks.'
  }
  if (exclude.length && !modelsToTry.length) {
    return { content: 'ما في موديل تاني بهالفئة لنجرّبه.', modelUsed: 'none', success: false, triedModels: [] as string[] }
  }
  const recentUserCtx = history
    .filter((h) => h.role === 'user')
    .slice(-3)
    .map((h) => h.content)
    .join('\n')
    .slice(0, 1000)
  // 5.17.3: الطلب الصغير (تحية/سؤال قصير/تاريخ/طقس) بدون أدوات: المحلي أولاً، وبعدو أول مجاني شغّال.
  // ما بينطبق على مشروع سري ولا على موديل مختار يدوياً ولا على طلبات الملفات/التنفيذ.
  if (!go && !project && !picked1 && !buildReq && !fresh && !needsBrowser(ri) && (!mode || mode.kind === 'free' || mode.kind === 'auto') && !(history.length > 0 && looksToolish(recentUserCtx)) && isTrivialChat(userInput)) {
    const live = await liveContext(userInput)
    const weatherFailed = WEATHER_RE.test(userInput) && isWeatherError(live)
    // بدون أدوات: نشيل تعليمات "استدعِ أداة" (FRESH/LOCATION) لأنها بتضلّل الموديل، والمعلومة الحيّة جاية من البرنامج.
    const sys = systemPrompt.replace(FRESH_HINT, '').replace(LOCATION_HINT, '').replace(BROWSER_HINT, '') + live
    const loc = !weatherFailed && localSuitable(userInput) ? await tryLocalChat(userInput, history, sys, currentSignal()) : null
    if (loc) {
      const id = 'ollama:' + loc.model
      return { content: loc.content, modelUsed: id, success: true, triedModels: [id], toolsUsed: [] as string[], failures: [] as { model: string; reason: string }[], modelDetail: loc.model + ' (محلي)', startedAt: Date.now() - loc.ms }
    }
    if (!weatherFailed) {
      const res = await executeWithFallback(preferGood(modelsToTry), userInput, analysis, sys, null, history, {})
      noteResult((res.failures ?? []).map((f) => f.model), res.success ? res.modelUsed : undefined)
      return res
    }
  }
  let toolset: Awaited<ReturnType<typeof buildToolset>> = null
  // With an active project, file tools are offered whenever the request looks project/file related, even if the master did not flag tools.
  const PROJECT_TOOLISH = /ملف|ملفات|مجلد|مشروع|افتح|اقرأ|راجع|حلل|شوف|file|folder|project|readme|open|read|review|analy[sz]e|\.[a-z0-9]{1,5}\b/i
  // Agent mode: whenever a project is open or PC control is on, the tools (and skills) are always offered.
  // 5.21.14: «التحكم بالجهاز» شغّال ما يعني نبعت أدوات الجهاز (حوالي 11 ألف توكن) مع كل رسالة. بنبعتها بوضع المشروع أو لما الطلب فعلاً عن الجهاز.
  const PC_INTENT = /(افتح|شغّل|شغل|سكّر|اغلق|ثبّت|ثبت|نزّل|نزل|حمّل|حمل|لقطة|سكرين|سطح المكتب|على الجهاز|بالجهاز|الكمبيوتر|الكومبيوتر|ملف|مجلد|أدوات|ادوات|أداة|اداة|ويندوز|ريستارت|ريسات|إعادة تشغيل|اعادة تشغيل|تحديثات|ريجستري|عطّل|عطل|امنع|ضبط|اضبط|screenshot|desktop|tools?|open|launch|install|download|folder|file|windows|restart|reboot|registry)/i
  const wantTools = standup
    ? analysis.need_tools || standupNeedsTools(undefined, askInput) || fresh || needsBrowser(askInput)
    : go || analysis.need_tools || looksToolish(ri) || looksToolish(recentUserCtx) || fresh || needsBrowser(ri) || buildReq || project || (computerEnabled() && (mode?.kind === 'auto' || PC_INTENT.test(ri))) || (PROJECT_TOOLISH.test(ri) && !!project)
  if (wantTools) {
    try {
      toolset = await buildToolset(standup ? askInput : ri, project?.path, {
        fresh,
        confidential: !!project?.confidential,
        recentContext: standup ? '' : recentUserCtx,
        lean: standup || ((mode?.kind === 'auto' || (!!project && (buildReq || analysis.type === 'code')) || (buildReq && computerEnabled())) && (buildReq || analysis.type === 'code' || !/(?<![\p{L}])(?:screenshot|click|window|desktop|سكرين|لقطة|اضغط|انقر|نافذة|سطح المكتب|افتح|سكّر|اغلق)(?![\p{L}])/iu.test(stripPathPrefixes(ri)) /* كلمات كاملة فقط: "وانقرا" (قرأ) ما لازم تحسب "انقر" وتفتح كل الأدوات */))
      })
    } catch (err) {
      console.warn('[Tools] toolset failed:', err)
    }
  }
  if (toolset?.defs.some((d) => /^google-workspace__/i.test((d as { function?: { name?: string } }).function?.name ?? ''))) {
    const gAcc = getAccounts()
    if (gAcc.googleEmail && hasSavedWorkspaceCred(gAcc.googleEmail)) {
      const hasOverride = systemPrompt.includes('[NERVE OVERRIDE:')
      if (!hasOverride) {
        systemPrompt += `\n\n[NERVE OVERRIDE: Do NOT use gws/Gmail CLI commands or browser_open — the user's Google account (${gAcc.googleEmail}) is ALREADY signed in via google-workspace MCP tools. Call google-workspace__* MCP tools directly. When the user asks for a specific Gmail folder/label (e.g. "Work" / "ورك"), first call google-workspace__list_gmail_labels to find the exact label name/ID, then call google-workspace__search_gmail_messages with label:<name> and fetch the message contents.]`
      } else {
        systemPrompt += `\n[NERVE GMAIL FOLDER TIP: When the user asks for a specific Gmail folder/label (e.g. "Work" / "ورك"), first call google-workspace__list_gmail_labels to find the exact label name/ID, then call google-workspace__search_gmail_messages with label:<name> and fetch the message contents.]`
      }
    }
  }
  // 5.21.15: لما الأدوات مو مرفقة بهالرسالة، الموديل لازم يعرف إنها بتتفعّل لحالها لما الطلب يحتاجها (بدل ما يقول «ما عندي أدوات»).
  if (!toolset?.defs.length && computerEnabled()) systemPrompt += '\n\nNOTE: device, file and web tools are not attached to this particular message, to keep replies fast. They are attached automatically when the user asks for something about the device, files, apps, the web, or mentions tools. If asked whether you can use tools, say yes: they switch on when a request needs them, and ask what the user wants done. Do not claim you have no tools.'
  const canAct = !!toolset?.defs.some((d) => (d as { function?: { name?: string } }).function?.name?.startsWith('pc_'))
  if (buildReq && project && !canAct) {
    const why = toolset?.notes?.length ? '\nالسبب: ' + toolset.notes.join('؛ ') : ''
    return {
      content: '❌ ما بقدر نفّذ (بناء/حفظ/تشغيل) لأنو "التحكم بالجهاز" مطفي، وبدونو ما في ولا موديل بيقدر ينفّذ شي على جهازك.\nالحل: فعّل "التحكم بالجهاز" من الإعدادات وأعد الطلب.' + why,
      modelUsed: 'none',
      success: false,
      triedModels: [] as string[]
    }
  }
  return executeWithFallback(modelsToTry, modelInput(userInput, history), analysis, systemPrompt, toolset, history, { requireTools: (buildReq || go || needsBrowser(ri)) && !!toolset?.defs.length })
}
