import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { askConfirm } from './components/confirm-bus'
import { Download, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { SkillInfo } from '../preload/index.d'
import { SKILL_CATEGORIES, auditSkills, classifySkillCategory, type SkillCategoryId } from '../core/catalog-organizer'
import { Empty, Modal, PageShell, Toggle, ghostBtn, inputCls, primaryBtn } from './components/ui'

/** يطلّع الوصف والنص من سكيل مكتوب بصيغة frontmatter (---) بدل ما نعرض النص الخام. */
function parseSkill(content: string): { description: string; body: string } {
  const m = content.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) return { description: '', body: content.trim() }
  const lines = m[1].split('\n')
  const i = lines.findIndex((l) => /^description:/.test(l))
  let desc = ''
  if (i >= 0) {
    const first = lines[i].replace(/^description:\s*/, '').trim()
    if (/^[>|][+-]?$/.test(first) || first === '') {
      const parts: string[] = []
      for (let k = i + 1; k < lines.length && (/^\s/.test(lines[k]) || lines[k] === ''); k++) parts.push(lines[k].trim())
      desc = parts.join(' ').trim()
    } else desc = first.replace(/^["']|["']$/g, '')
  }
  return { description: desc, body: m[2].trim() }
}

const TEMPLATE = '# اسم السكيل\n\nاكتب هون تعليمات السكيل (System Prompt)...\n'
const CAT_LABEL = new Map(SKILL_CATEGORIES.map((c) => [c.id, c.label]))

export function SkillsPage(): ReactElement {
  const [skills, setSkills] = useState<SkillInfo[]>([])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [content, setContent] = useState(TEMPLATE)
  const [error, setError] = useState('')
  const [warn, setWarn] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'on' | 'off'>('all')
  const [category, setCategory] = useState<'all' | SkillCategoryId>('all')
  const [showAudit, setShowAudit] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [impBusy, setImpBusy] = useState<string | null>(null)
  const [impMsg, setImpMsg] = useState('')

  const load = useCallback((): Promise<void> => window.api.skills.list().then(setSkills), [])

  useEffect(() => {
    let alive = true
    void window.api.skills.list().then((list) => {
      if (alive) setSkills(list)
    })
    return () => {
      alive = false
    }
  }, [])

  const runExtImport = async (src: 'claude' | 'chatgpt' | 'gemini' | 'all', label: string): Promise<void> => {
    setImpBusy(src)
    setImpMsg('')
    try {
      const r = await window.api.skills.importExternal(src)
      setImpMsg(
        r.added.length
          ? `✅ تم استيراد ${r.added.length} سكيل جديد من ${label}${r.skipped.length ? ` (وموجود مسبقاً: ${r.skipped.length})` : ''}.`
          : r.totalFound
            ? `ℹ️ كل سكيلز ${label} (${r.totalFound}) موجودة مسبقاً.`
            : `ℹ️ ما انوجدت سكيلز إضافية بمجلدات ${label} على جهازك.`
      )
      await load()
    } finally {
      setImpBusy(null)
    }
  }

  const parsed = useMemo(() => new Map(skills.map((s) => [s.name, parseSkill(s.content)])), [skills])

  const catOf = useMemo(
    () =>
      new Map(
        skills.map((s) => {
          const desc = parsed.get(s.name)?.description || s.description
          return [s.name, classifySkillCategory(s.name, desc)]
        })
      ),
    [skills, parsed]
  )

  const catCounts = useMemo(() => {
    const counts: Record<SkillCategoryId, number> = {
      design: 0,
      coding: 0,
      office: 0,
      web: 0,
      science: 0,
      legacy: 0,
      other: 0
    }
    for (const s of skills) {
      const c = catOf.get(s.name) ?? 'other'
      counts[c] += 1
    }
    return counts
  }, [skills, catOf])

  const audit = useMemo(
    () =>
      auditSkills(
        skills.map((s) => ({
          name: s.name,
          description: parsed.get(s.name)?.description || s.description,
          content: s.content,
          enabled: s.enabled
        }))
      ),
    [skills, parsed]
  )
  const auditCount = audit.broken.length + audit.duplicates.length + audit.noisyEnabled.length

  const shown = skills.filter((s) => {
    if (filter === 'on' && !s.enabled) return false
    if (filter === 'off' && s.enabled) return false
    if (category !== 'all' && catOf.get(s.name) !== category) return false
    const n = q.trim().toLowerCase()
    if (!n) return true
    const p = parsed.get(s.name)
    return (s.name + ' ' + (p?.description || s.description || '')).toLowerCase().includes(n)
  })

  const onCount = skills.filter((s) => s.enabled).length

  const setEnabledBatch = async (names: string[], target: boolean, confirmText: string): Promise<void> => {
    const byName = new Map(skills.map((s) => [s.name, s]))
    const list = names.filter((nm) => {
      const item = byName.get(nm)
      return item && item.enabled !== target
    })
    if (!list.length) return
    if (!(await askConfirm(confirmText, { danger: false }))) return
    setBulkBusy(true)
    try {
      for (const nm of list) await window.api.skills.toggle(nm)
      await load()
    } finally {
      setBulkBusy(false)
    }
  }

  const deleteBatch = async (names: string[], confirmText: string): Promise<void> => {
    if (!names.length) return
    if (!(await askConfirm(confirmText))) return
    setBulkBusy(true)
    try {
      for (const nm of names) await window.api.skills.delete(nm)
      setImpMsg(`🗑️ تم حذف ${names.length} سكيل بنجاح.`)
      await load()
    } finally {
      setBulkBusy(false)
    }
  }

  const bulk = (target: boolean): Promise<void> =>
    setEnabledBatch(
      shown.map((s) => s.name),
      target,
      `${target ? 'تفعيل' : 'تعطيل'} ${shown.filter((s) => s.enabled !== target).length} سكيل؟`
    )

  const create = async (): Promise<void> => {
    if (warn.length === 0) {
      const f = await window.api.skills.lint(content)
      if (f.length > 0) return setWarn(f.map((x) => x.message))
    }
    const r = await window.api.skills.create(name.trim(), content)
    if (!r.ok) return setError(r.error ?? 'خطأ')
    setAdding(false)
    setName('')
    setContent(TEMPLATE)
    setError('')
    setWarn([])
    await load()
  }

  return (
    <PageShell
      title="السكيلز"
      subtitle="تعليمات ذكية متخصّصة بيستدعيها الـ Orchestrator تلقائياً حسب طلبك — مفروزة بمجموعات مع فحص المكرر والزائد."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <button className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={impBusy !== null} onClick={() => void runExtImport('claude', 'Claude')}>
            <Download size={13} /> {impBusy === 'claude' ? 'جاري الاستيراد…' : 'استيراد من Claude'}
          </button>
          <button className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={impBusy !== null} onClick={() => void runExtImport('chatgpt', 'ChatGPT')}>
            <Download size={13} /> {impBusy === 'chatgpt' ? 'جاري الاستيراد…' : 'استيراد من ChatGPT'}
          </button>
          <button className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={impBusy !== null} onClick={() => void runExtImport('gemini', 'Gemini')}>
            <Download size={13} /> {impBusy === 'gemini' ? 'جاري الاستيراد…' : 'استيراد من Gemini'}
          </button>
          <button className={ghostBtn + ' flex items-center gap-1 border border-primary/40 text-xs text-primary'} disabled={impBusy !== null} onClick={() => void runExtImport('all', 'الكل')}>
            ⚡ {impBusy === 'all' ? 'جاري الاستيراد…' : 'استيراد الكل'}
          </button>
          <button className={primaryBtn + ' flex items-center gap-1'} onClick={() => setAdding(true)}>
            <Plus size={16} /> ضيف سكيل
          </button>
        </div>
      }
    >
      {impMsg && <div className="mb-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">{impMsg}</div>}

      {skills.length > 0 && (
        <div className="mb-4 space-y-2.5">
          <input className={inputCls} placeholder="دوّر على سكيل بالاسم أو الوصف…" value={q} onChange={(e) => setQ(e.target.value)} />

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {([['all', `الكل (${skills.length})`], ['on', `مفعّل (${onCount})`], ['off', `معطّل (${skills.length - onCount})`]] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setFilter(id)}
                className={'rounded-full px-3 py-1 ' + (filter === id ? 'bg-primary text-white' : 'border border-outline hover:bg-surface2')}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowAudit((v) => !v)}
              className={
                'flex items-center gap-1 rounded-full border px-3 py-1 font-medium transition ' +
                (auditCount > 0 ? 'border-warning/50 bg-warning/15 text-warning hover:bg-warning/20' : 'border-outline text-muted hover:bg-surface2')
              }
            >
              <Sparkles size={12} /> فحص المكرر والزائد ({auditCount})
            </button>

            <span className="ms-auto flex items-center gap-1">
              <button className={ghostBtn + ' !py-1 text-xs'} disabled={bulkBusy} onClick={() => void bulk(true)}>
                فعّل يلي ظاهر ({shown.length})
              </button>
              <button className={ghostBtn + ' !py-1 text-xs'} disabled={bulkBusy} onClick={() => void bulk(false)}>
                عطّل يلي ظاهر ({shown.length})
              </button>
            </span>
          </div>

          {/* Category Group Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={'rounded-full px-2.5 py-1 transition ' + (category === 'all' ? 'bg-secondary text-white font-medium' : 'border border-outline bg-surface hover:bg-surface2')}
            >
              كل المجموعات ({skills.length})
            </button>
            {SKILL_CATEGORIES.filter((c) => catCounts[c.id] > 0).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={
                  'rounded-full px-2.5 py-1 transition ' +
                  (category === c.id ? 'bg-secondary text-white font-medium' : 'border border-outline bg-surface hover:bg-surface2')
                }
              >
                {c.label} ({catCounts[c.id]})
              </button>
            ))}
          </div>

          {/* Smart Cleaner Drawer */}
          {showAudit && (
            <div className="space-y-3 rounded-card border border-outline bg-surface p-4 text-xs shadow-card">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">🧹 فحص المكرر والزائد والمكسور</div>
                <button type="button" className="text-muted hover:text-fg" onClick={() => setShowAudit(false)}>
                  إخفاء
                </button>
              </div>
              {auditCount === 0 ? (
                <p className="text-success">✓ ممتاز! كل السكيلز عندك مرتّبة وما في مكرر أو مكسور أو ضجيج مفعّل.</p>
              ) : (
                <div className="space-y-2.5">
                  {audit.broken.length > 0 && (
                    <div className="rounded-xl border border-danger/35 bg-danger/5 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-danger">⚠️ سكيلز مكسورة / مستوردة من روابط غلط ({audit.broken.length})</span>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void deleteBatch(audit.broken.map((x) => x.name), `بدك تحذف ${audit.broken.length} سكيل مكسور نهائياً؟`)}
                          className="rounded-full bg-danger px-3 py-1 text-[11px] font-semibold text-white"
                        >
                          🗑️ حذف المكسورة ({audit.broken.length})
                        </button>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[11px] text-muted" dir="ltr">
                        {audit.broken.slice(0, 8).map((b) => (
                          <span key={b.name} className="rounded bg-surface2 px-1.5 py-0.5">{b.name}</span>
                        ))}
                        {audit.broken.length > 8 && <span>+{audit.broken.length - 8}</span>}
                      </div>
                    </div>
                  )}

                  {audit.duplicates.length > 0 && (
                    <div className="rounded-xl border border-warning/35 bg-warning/10 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-warning">♻️ سكيلز مكرّرة بنفس المحتوى ({audit.duplicates.length})</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={bulkBusy}
                            onClick={() =>
                              void setEnabledBatch(
                                audit.duplicates.map((x) => x.name),
                                false,
                                `تعطيل ${audit.duplicates.length} سكيل مكرّر؟`
                              )
                            }
                            className="rounded-full border border-outline bg-surface px-3 py-1 text-[11px] font-semibold hover:bg-surface2"
                          >
                            ⏸️ تعطيل المكرّرة
                          </button>
                          <button
                            type="button"
                            disabled={bulkBusy}
                            onClick={() => void deleteBatch(audit.duplicates.map((x) => x.name), `حذف ${audit.duplicates.length} سكيل مكرّر مع الإبقاء على النسخة الأصلية؟`)}
                            className="rounded-full bg-danger px-3 py-1 text-[11px] font-semibold text-white"
                          >
                            🗑️ حذف المكرّرة
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5 max-h-24 space-y-0.5 overflow-y-auto text-[11px] text-muted">
                        {audit.duplicates.slice(0, 10).map((d) => (
                          <div key={d.name}>
                            <span dir="ltr" className="font-mono text-fg">{d.name}</span> ← نسخة عن <span dir="ltr" className="font-mono">{d.duplicateOf}</span>
                          </div>
                        ))}
                        {audit.duplicates.length > 10 && <div>و {audit.duplicates.length - 10} غيرها…</div>}
                      </div>
                    </div>
                  )}

                  {audit.noisyEnabled.length > 0 && (
                    <div className="rounded-xl border border-outline bg-bg/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">📦 حزم أوامر مهاجرة ضخمة مفعّلة ({audit.noisyEnabled.length})</div>
                          <div className="text-[11px] text-muted">أوامر `source-command-*` وغيرها غالباً زائدة وتشتّت اختيار الموديل. تعطيلها آمن وبيخفّف التوكنز.</div>
                        </div>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() =>
                            void setEnabledBatch(
                              audit.noisyEnabled.map((x) => x.name),
                              false,
                              `تعطيل ${audit.noisyEnabled.length} سكيل من الأوامر المهاجرة لتخفيف البرنامج؟`
                            )
                          }
                          className={primaryBtn + ' !py-1 text-[11px]'}
                        >
                          ⏸️ تعطيل الكل ({audit.noisyEnabled.length})
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {skills.length === 0 ? (
        <Empty text="ما في سكيلز - ضيف واحد" />
      ) : shown.length === 0 ? (
        <Empty text="ما في سكيل بيطابق بحثك أو هالمجموعة." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((s) => {
            const cat = catOf.get(s.name) ?? 'other'
            return (
              <div key={s.name} className="flex flex-col rounded-card border border-outline bg-surface p-4 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{s.name}</div>
                    <span className="mt-1 inline-block rounded-full border border-outline bg-bg/70 px-2 py-0.5 text-[10px] text-muted">
                      {CAT_LABEL.get(cat)}
                    </span>
                    <div className="mt-1 line-clamp-2 text-xs text-muted" dir="auto">{parsed.get(s.name)?.description || s.description}</div>
                  </div>
                  <Toggle
                    checked={s.enabled}
                    label={`تفعيل ${s.name}`}
                    onChange={async () => {
                      await window.api.skills.toggle(s.name)
                      void load()
                    }}
                  />
                </div>
                <pre dir="auto" className="mt-3 line-clamp-4 flex-1 whitespace-pre-wrap text-xs text-muted">
                  {(parsed.get(s.name)?.body ?? s.content).slice(0, 220)}
                </pre>
                <button
                  className={ghostBtn + ' mt-3 flex items-center gap-1 self-end text-danger'}
                  onClick={async () => {
                    if (await askConfirm(`بدك تحذف السكيل ${s.name}؟`)) {
                      await window.api.skills.delete(s.name)
                      void load()
                    }
                  }}
                >
                  <Trash2 size={14} /> حذف
                </button>
              </div>
            )
          })}
        </div>
      )}

      {adding && (
        <Modal title="ضيف سكيل" onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <input dir="ltr" className={inputCls} placeholder="skill-name" value={name} onChange={(e) => setName(e.target.value)} />
            <textarea dir="auto" rows={10} className={inputCls + ' font-mono'} value={content} onChange={(e) => { setContent(e.target.value); setWarn([]) }} />
            {warn.length > 0 && (
              <div className="rounded-xl border border-danger p-3 text-xs">
                <div className="mb-1 font-semibold text-danger">فحص الأمان لقى {warn.length} ملاحظة. اقرا النص مرة تانية قبل ما تحفظ:</div>
                <ul className="list-disc space-y-1 ps-5">{warn.map((w) => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setAdding(false)}>إلغاء</button>
              <button className={primaryBtn} disabled={!name.trim() || !content.trim()} onClick={create}>{warn.length > 0 ? 'احفظ رغم التحذير' : 'حفظ'}</button>
            </div>
          </div>
        </Modal>
      )}
    </PageShell>
  )
}
