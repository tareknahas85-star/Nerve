import { ipcMain } from 'electron'
import { clearCatalog, fetchOpenRouterModels, listCatalog, removeCatalogModel } from '../core/catalog'
import { apinexFreeIds, apinexRefreshNow, clearApinexCache, hasApinexKey, removeApinexModel } from '../core/apinex'
import { clearNvidiaCache, hasNvidiaKey, nvidiaFreeIds, nvidiaRefreshNow, removeNvidiaModel } from '../core/nvidia'
import {
  addCustomModel,
  clearDirectModels,
  fetchRemoteModels,
  hostOfBaseUrl,
  importRemoteModels,
  listAllCustomModelViews,
  removeCustomModel,
  removeCustomModelsByHost,
  removeCustomModelsByPredicate,
  setCustomHostKey
} from '../core/custom-models'
import { estimateStrength, canonicalName } from '../core/model-rank'
import { clearHfCache, hfFreeCached, hfFreeModels, removeHfModel } from './hf'
import { getApiKey, setApiKey, type KeyName } from '../store/secure-store'

// 5.18.0: صفحة المنصات الموحدة. كل المنصات بموديلاتها المحمّلة + ترتيب عام من الأقوى للأضعف بغض النظر عن المنصة.
export type PModel = { id: string; label: string; platform: string; score: number; free: boolean; tools?: boolean; image?: boolean; enabled?: boolean }
export type Platform = { id: string; name: string; hasKey: boolean; note?: string; models: PModel[] }

const BUILTIN_KEY: Record<string, KeyName> = {
  openrouter: 'OPENROUTER_API_KEY',
  apinex: 'APINEX_API_KEY',
  nvidia: 'NVIDIA_API_KEY',
  huggingface: 'HUGGINGFACE_API_KEY'
}

/** Deletes all cached/custom models belonging to an API key when that key is removed or cleared. */
export function purgeProviderModels(key: KeyName): number {
  switch (key) {
    case 'OPENROUTER_API_KEY':
      return clearCatalog() + removeCustomModelsByPredicate((m) => !m.baseURL && !m.keyRef && m.auth !== 'google')
    case 'APINEX_API_KEY':
      return clearApinexCache() + removeCustomModelsByPredicate((m) => /apinex\.bond/i.test(m.baseURL))
    case 'NVIDIA_API_KEY':
      return clearNvidiaCache() + removeCustomModelsByPredicate((m) => /integrate\.api\.nvidia\.com/i.test(m.baseURL))
    case 'HUGGINGFACE_API_KEY':
      return clearHfCache()
    case 'OPENAI_API_KEY':
      return clearDirectModels('openai') + removeCustomModelsByPredicate((m) => /api\.openai\.com/i.test(m.baseURL))
    case 'ANTHROPIC_API_KEY':
      return clearDirectModels('anthropic') + removeCustomModelsByPredicate((m) => /api\.anthropic\.com/i.test(m.baseURL))
    case 'GEMINI_API_KEY':
      return removeCustomModelsByPredicate((m) => /generativelanguage\.googleapis\.com/i.test(m.baseURL) && m.auth !== 'google')
    default:
      return 0
  }
}

export function buildPlatforms(): Platform[] {
  const out: Platform[] = []
  const hasOr = !!(getApiKey('OPENROUTER_API_KEY') || process.env.OPENROUTER_API_KEY)
  const cat = hasOr ? listCatalog().models : []
  out.push({
    id: 'openrouter',
    name: 'OpenRouter',
    hasKey: hasOr,
    models: cat.map((m) => ({ id: m.id, label: m.name || m.id, platform: 'openrouter', score: estimateStrength(m.id), free: m.tier === 'TIER_1_FREE' || /:free$/i.test(m.id), enabled: m.enabled }))
  })
  const hasApinex = hasApinexKey()
  out.push({
    id: 'apinex',
    name: 'APInex',
    hasKey: hasApinex,
    note: 'المجاني فقط وبدون اشتراك، وبيدعم الأدوات (حسب كتالوجو الحي).',
    models: (hasApinex ? apinexFreeIds() : []).map((id) => ({ id, label: id.replace(/^apinex:/, ''), platform: 'apinex', score: estimateStrength(id), free: true, tools: true, enabled: true }))
  })
  const hasNvidia = hasNvidiaKey()
  out.push({
    id: 'nvidia',
    name: 'NVIDIA',
    hasKey: hasNvidia,
    note: 'مجاني بمفتاحك (حد سرعة ~40 طلب بالدقيقة + رصيد محدود).',
    models: (hasNvidia ? nvidiaFreeIds() : []).map((id) => ({ id, label: id.replace(/^nvidia:/, ''), platform: 'nvidia', score: estimateStrength(id), free: true, tools: true, enabled: true }))
  })
  const hasHf = !!getApiKey('HUGGINGFACE_API_KEY')
  const hf = hasHf ? hfFreeCached() : []
  out.push({
    id: 'huggingface',
    name: 'Hugging Face',
    hasKey: hasHf,
    note: hf.length ? undefined : 'اضغط «جرّب المفتاح + اسحب المجاني» لتحميل القائمة.',
    models: hf.map((m) => ({ id: 'hf:' + m.id, label: m.id, platform: 'huggingface', score: estimateStrength(m.id), free: true, tools: m.tools, image: m.image, enabled: true }))
  })
  // باقي المنصات: الموديلات المخصصة مجمّعة حسب الـ host (Gemini، OpenAI، Anthropic، محلي، أي منصة ضفتها).
  const groups = new Map<string, PModel[]>()
  const keyed = new Map<string, boolean>()
  for (const m of listAllCustomModelViews()) {
    if (m.kind && m.kind !== 'chat') continue
    const g = hostOfBaseUrl(m.baseURL)
    const arr = groups.get(g) ?? []
    arr.push({ id: 'custom:' + m.id, label: m.name, platform: g, score: estimateStrength(m.model), free: m.tier === 'TIER_1_FREE', enabled: m.enabled })
    groups.set(g, arr)
    keyed.set(g, (keyed.get(g) ?? false) || m.hasKey)
  }
  for (const [g, models] of groups) out.push({ id: 'custom:' + g, name: g, hasKey: keyed.get(g) ?? false, models })
  return out
}

export type RankedRow = PModel & { platformName: string; dup: number }

export function globalRanking(platforms: Platform[], freeOnly: boolean): RankedRow[] {
  const rows: RankedRow[] = []
  for (const p of platforms) for (const m of p.models) if (!freeOnly || m.free) rows.push({ ...m, platformName: p.name, dup: 0 })
  rows.sort((a, b) => b.score - a.score || Number(!!b.tools) - Number(!!a.tools) || a.id.localeCompare(b.id))
  // نفس الموديل على أكثر من منصة: نبقي الأول بالترتيب (الأقوى/يلي بيدعم الأدوات) ونعد المكرر.
  const seen = new Map<string, RankedRow>()
  const out: RankedRow[] = []
  for (const r of rows) {
    const k = canonicalName(r.id)
    const f = seen.get(k)
    if (f) {
      f.dup++
      continue
    }
    seen.set(k, r)
    out.push(r)
  }
  return out
}

export function registerPlatformHandlers(): void {
  ipcMain.handle('platforms:overview', (_e, freeOnly: unknown) => {
    const platforms = buildPlatforms()
    return { platforms, ranking: globalRanking(platforms, freeOnly !== false).slice(0, 400) }
  })
  // «اختبر المفتاح واسحب المجاني» لمنصة محددة.
  ipcMain.handle('platforms:pull', async (_e, id: unknown) => {
    try {
      if (id === 'apinex') {
        if (!hasApinexKey()) return { ok: false, message: 'ما في مفتاح APInex' }
        const ids = await apinexRefreshNow()
        return { ok: true, message: `✅ ${ids.length} موديل مجاني`, count: ids.length }
      }
      if (id === 'nvidia') {
        if (!hasNvidiaKey()) return { ok: false, message: 'ما في مفتاح NVIDIA' }
        const r = await nvidiaRefreshNow()
        if (!r.ok) return { ok: false, message: '❌ ' + (/401|403/.test(r.error ?? '') ? 'المفتاح مرفوض (' + r.error + ')' : (r.error ?? 'فشل الاتصال بـ NVIDIA')) }
        return { ok: true, message: `✅ المفتاح شغّال: ${r.ids.length} موديل انسحب`, count: r.ids.length, models: r.ids.map((x) => x.replace(/^nvidia:/, '')) }
      }
      if (id === 'huggingface') {
        const r = await hfFreeModels(true)
        if (!r.ok) return { ok: false, message: '❌ ' + (r.error ?? 'فشل') }
        return { ok: true, message: `✅ المفتاح شغّال — ${r.models.length} موديل مجاني من ${r.total}` + (r.pricingKnown ? '' : ' (ما في بيانات أسعار: القائمة مو مفلترة)'), count: r.models.length }
      }
      if (id === 'openrouter') {
        if (!getApiKey('OPENROUTER_API_KEY') && !process.env.OPENROUTER_API_KEY) return { ok: false, message: 'ما في مفتاح OpenRouter' }
        const r = await fetchOpenRouterModels()
        return { ok: r.ok, message: (r.ok ? '✅ ' : '❌ ') + r.message, count: r.total }
      }
      if (typeof id === 'string' && id.startsWith('custom:')) {
        const host = id.slice(7)
        const src = listAllCustomModelViews().find((m) => hostOfBaseUrl(m.baseURL) === host && m.hasKey)
        if (!src) return { ok: false, message: 'ما في مفتاح محفوظ لهالمنصة' }
        const r = await fetchRemoteModels(src.id, false)
        if (!r.ok) return { ok: false, message: '❌ ' + (r.error ?? 'فشل') }
        const free = (r.models ?? []).filter((m) => m.free && !m.added)
        const n = importRemoteModels(src.id, free.map((m) => ({ id: m.id, free: true })))
        return { ok: true, message: `✅ المفتاح شغّال — ${r.models?.length ?? 0} مجاني، انضاف ${n} جديد`, count: n }
      }
      return { ok: false, message: 'منصة غير معروفة' }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message.slice(0, 160) : String(e) }
    }
  })
  // «إضافة منصة»: أي منصة متوافقة مع OpenAI (Base URL + مفتاح)، بتتختبر وبتنسحب موديلاتها المجانية.
  ipcMain.handle('platforms:add', async (_e, name: unknown, baseURL: unknown, apiKey: unknown) => {
    try {
      const n = String(name ?? '').trim()
      const base = String(baseURL ?? '').trim().replace(/\/+$/, '')
      const key = String(apiKey ?? '').trim()
      if (!n || !/^https?:\/\//i.test(base) || !key) return { ok: false, message: 'الاسم وعنوان الـ API والمفتاح مطلوبين (العنوان بيبدأ بـ https://)' }
      // موديل «مصدر» مؤقت لحمل المفتاح، بيتحول بعدها لأول موديل مجاني مسحوب أو بيتشال إذا ما لقينا.
      const { removeCustomModel } = await import('../core/custom-models')
      const seed = addCustomModel({ name: n + ' (مصدر)', model: 'seed', baseURL: base, apiKey: key, tier: 'TIER_2_CHEAP' })
      const r = await fetchRemoteModels(seed.id, true)
      if (!r.ok) {
        removeCustomModel(seed.id)
        return { ok: false, message: '❌ فشل الاتصال: ' + (r.error ?? '') }
      }
      const everything = r.models ?? []
      if (everything.length === 0) {
        removeCustomModel(seed.id)
        return { ok: false, message: '❌ المفتاح اشتغل بس المنصة ما رجّعت أي موديل. تأكد إن العنوان بيخلص بـ /v1 وإنو متوافق مع OpenAI.' }
      }
      const free = everything.filter((m) => m.free)
      // إذا المنصة ما بتعلّم موديلات مجانية، منحتفظ بالمنصة وموديلاتها (آخر خيار بالتوجيه) بدل ما يضيع المفتاح.
      const items = free.length ? free.map((m) => ({ id: m.id, free: true })) : everything.map((m) => ({ id: m.id, free: false }))
      const added = importRemoteModels(seed.id, items)
      removeCustomModel(seed.id)
      const msg = free.length
        ? `✅ انضافت المنصة ${n}: ${free.length} موديل مجاني، انضاف ${added} جديد.`
        : `✅ انضافت المنصة ${n} وانحفظ المفتاح: ما في موديلات معلّمة مجانية، فانضاف ${added} موديل (آخر خيار بالتوجيه). شيل علامة «المجاني فقط» لتشوفها.`
      return { ok: true, message: msg, count: added }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message.slice(0, 160) : String(e) }
    }
  })
  ipcMain.handle('platforms:setKey', (_e, id: unknown, apiKey: unknown) => {
    const pid = typeof id === 'string' ? id : ''
    const clean = typeof apiKey === 'string' ? apiKey.trim() : ''
    const k = BUILTIN_KEY[pid]
    if (k) {
      setApiKey(k, clean)
      if (clean) {
        process.env[k] = clean
        return { ok: true, message: '✅ تم تحديث المفتاح بنجاح' }
      }
      delete process.env[k]
      const removed = purgeProviderModels(k)
      return { ok: true, removed, message: `🗑️ تم حذف المفتاح و${removed} موديل تابع له` }
    }
    if (pid.startsWith('custom:')) {
      const host = pid.slice(7)
      if (!clean) {
        const removed = removeCustomModelsByHost(host)
        return { ok: removed > 0, removed, message: `🗑️ تم حذف المنصة و${removed} موديل تابع لها` }
      }
      const updated = setCustomHostKey(host, clean)
      return { ok: updated > 0, message: updated > 0 ? `✅ تم تحديث المفتاح لـ ${updated} موديل` : 'ما لقيت موديلات مخصصة لتحديث مفتاحها' }
    }
    return { ok: false, message: 'منصة غير معروفة' }
  })
  ipcMain.handle('platforms:deleteKey', (_e, id: unknown) => {
    const pid = typeof id === 'string' ? id : ''
    const k = BUILTIN_KEY[pid]
    if (k) {
      setApiKey(k, '')
      delete process.env[k]
      const removed = purgeProviderModels(k)
      return { ok: true, removed, message: `🗑️ تم حذف المفتاح و${removed} موديل تابع له` }
    }
    if (pid.startsWith('custom:')) {
      const removed = removeCustomModelsByHost(pid.slice(7))
      return { ok: removed > 0, removed, message: `🗑️ تم حذف المنصة و${removed} موديل تابع لها` }
    }
    return { ok: false, message: 'منصة غير معروفة' }
  })
  ipcMain.handle('platforms:removeModel', (_e, platformId: unknown, modelId: unknown) => {
    const pid = typeof platformId === 'string' ? platformId : ''
    const mid = typeof modelId === 'string' ? modelId : ''
    if (!mid) return { ok: false, message: 'معرّف الموديل ناقص' }
    let ok = false
    if (mid.startsWith('custom:')) ok = removeCustomModel(mid.slice(7))
    else if (pid === 'openrouter') ok = removeCatalogModel(mid)
    else if (pid === 'apinex') ok = removeApinexModel(mid)
    else if (pid === 'nvidia') ok = removeNvidiaModel(mid)
    else if (pid === 'huggingface') ok = removeHfModel(mid)
    return { ok, message: ok ? 'تم حذف الموديل' : 'تعذّر حذف الموديل' }
  })
}
