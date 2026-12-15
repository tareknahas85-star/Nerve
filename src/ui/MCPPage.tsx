import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { askConfirm } from './components/confirm-bus'
import { Download, KeyRound, Loader2, Plug, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { MCPServerInfo } from '../preload/index.d'
import { MCP_CATEGORIES, auditMcpServers, classifyMcpCategory, type McpCategoryId } from '../core/catalog-organizer'
import { CheckBadge, CheckButton, CheckPanel } from './FullCheck'
import { useFullCheck } from './use-full-check'
import { Empty, Modal, PageShell, Toggle, ghostBtn, inputCls, primaryBtn } from './components/ui'

const MCP_CAT_LABEL = new Map(MCP_CATEGORIES.map((c) => [c.id, c.label]))

function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const i = line.indexOf('=')
    if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return env
}

export function MCPPage(): ReactElement {
  const chk = useFullCheck('mcp')
  const [servers, setServers] = useState<MCPServerInfo[]>([])
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'on' | 'off'>('all')
  const [category, setCategory] = useState<'all' | McpCategoryId>('all')
  const [showAudit, setShowAudit] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: '', command: '', args: '', env: '' })
  const [error, setError] = useState('')
  const [testing, setTesting] = useState<string | null>(null)
  const [loggingIn, setLoggingIn] = useState<string | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [cleanMsg, setCleanMsg] = useState('')
  const [imp, setImp] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [found, setFound] = useState<{ source: string; file: string; servers: MCPServerInfo[] }[] | null>(null)
  const [pasted, setPasted] = useState('')
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [impMsg, setImpMsg] = useState('')
  const [plugins, setPlugins] = useState<{ id: string; name: string; origin: string; version: string; skills: string[]; mcp: string[]; remoteMcp: number }[]>([])
  const [pickedPl, setPickedPl] = useState<Record<string, boolean>>({})
  const [plMsg, setPlMsg] = useState('')
  const doImportPlugins = async (): Promise<void> => {
    const ids = plugins.filter((p) => pickedPl[p.id]).map((p) => p.id)
    const r = await window.api.mcp.importPlugins(ids)
    setPlMsg(`سكيلز انضافت: ${r.skills.length}${r.skippedSkills.length ? ' (متخطّاة موجودة: ' + r.skippedSkills.length + ')' : ''} | MCP انضافت (مطفية): ${r.mcp.join('، ') || '—'}`)
    load()
  }
  const keyOf = (src: string, n: string): string => src + '::' + n
  const doScan = async (): Promise<void> => {
    setScanning(true)
    setImpMsg('')
    void window.api.mcp.scanPlugins().then(setPlugins)
    const r = await window.api.mcp.scan()
    setFound(r)
    setPicked(Object.fromEntries(r.flatMap((g) => g.servers.map((s) => [keyOf(g.source, s.name), true]))))
    setScanning(false)
  }
  const doParse = async (): Promise<void> => {
    const s = await window.api.mcp.parse(pasted)
    setImpMsg(s.length ? '' : 'ما لقيت سيرفرات بالنص (الصق JSON فيه mcpServers أو جزء [mcp_servers.x] من Codex).')
    setFound([...(found ?? []).filter((g) => g.source !== 'نص ملصوق'), ...(s.length ? [{ source: 'نص ملصوق', file: '', servers: s }] : [])])
    setPicked((p) => ({ ...p, ...Object.fromEntries(s.map((x) => [keyOf('نص ملصوق', x.name), true])) }))
  }
  const doImport = async (): Promise<void> => {
    const chosen = (found ?? []).flatMap((g) => g.servers.filter((s) => picked[keyOf(g.source, s.name)]))
    const r = await window.api.mcp.import(chosen)
    setImpMsg(`انضافت: ${r.added.join('، ') || '—'}${r.skipped.length ? ' | تخطّيت (موجودة): ' + r.skipped.join('، ') : ''}. السيرفرات المستوردة مطفية، جرّب "اختبار" وبعدين فعّلها.`)
    load()
  }
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string }>>({})

  const load = useCallback((): Promise<void> => window.api.mcp.list().then(setServers), [])
  useEffect(() => {
    let alive = true
    void window.api.mcp.list().then((list) => {
      if (alive) setServers(list)
    })
    return () => {
      alive = false
    }
  }, [])

  const catOf = useMemo(
    () => new Map(servers.map((s) => [s.name, classifyMcpCategory(s.name, s.command, s.args ?? [])])),
    [servers]
  )

  const catCounts = useMemo(() => {
    const counts: Record<McpCategoryId, number> = {
      accounts: 0,
      cloud: 0,
      device: 0,
      web: 0,
      media: 0,
      agents: 0,
      other: 0
    }
    for (const s of servers) {
      counts[catOf.get(s.name) ?? 'other'] += 1
    }
    return counts
  }, [servers, catOf])

  const mcpAudit = useMemo(() => auditMcpServers(servers), [servers])
  const enabledDupes = mcpAudit.nameDuplicates.filter((d) => d.enabled)
  const mcpAuditCount = enabledDupes.length + mcpAudit.overlapsWithNerve.length

  const shownServers = useMemo(
    () =>
      servers.filter((s) => {
        const isOn = s.enabled !== false
        if (statusFilter === 'on' && !isOn) return false
        if (statusFilter === 'off' && isOn) return false
        if (category !== 'all' && catOf.get(s.name) !== category) return false
        const n = q.trim().toLowerCase()
        if (!n) return true
        return `${s.name} ${s.command} ${(s.args ?? []).join(' ')}`.toLowerCase().includes(n)
      }),
    [servers, statusFilter, category, catOf, q]
  )

  const onMcpCount = servers.filter((s) => s.enabled !== false).length

  const setMcpEnabledBatch = async (names: string[], target: boolean, confirmText: string): Promise<void> => {
    const byName = new Map(servers.map((s) => [s.name, s]))
    const list = names.filter((nm) => {
      const item = byName.get(nm)
      return item && (item.enabled !== false) !== target
    })
    if (!list.length) return
    if (!(await askConfirm(confirmText, { danger: false }))) return
    setBulkBusy(true)
    try {
      for (const nm of list) await window.api.mcp.toggle(nm)
      await load()
    } finally {
      setBulkBusy(false)
    }
  }

  const add = async (): Promise<void> => {
    const r = await window.api.mcp.add({
      name: form.name.trim(),
      command: form.command.trim(),
      args: form.args.split(/\s+/).filter(Boolean),
      env: parseEnv(form.env)
    })
    if (!r.ok) return setError(r.error ?? 'خطأ')
    setAdding(false)
    setForm({ name: '', command: '', args: '', env: '' })
    setError('')
    load()
  }

  const test = async (name: string): Promise<void> => {
    setTesting(name)
    const r = await window.api.mcp.test(name)
    setResults((p) => ({ ...p, [name]: r }))
    if (chk.touched) chk.setItem(name, { id: name, label: name, state: r.ok ? 'ok' : 'fail', message: r.message, ms: 0 })
    setTesting(null)
  }

  const loginServer = async (name: string): Promise<void> => {
    setLoggingIn(name)
    setResults((p) => ({ ...p, [name]: { ok: true, message: 'انفتح المتصفح — كمّل تسجيل الدخول…' } }))
    try {
      const r = await window.api.mcp.login(name)
      setResults((p) => ({ ...p, [name]: r }))
      if (r.ok && chk.touched) chk.setItem(name, { id: name, label: name, state: 'ok', message: r.message, ms: 0 })
      await load()
    } finally {
      setLoggingIn(null)
    }
  }

  const cleanupBroken = async (): Promise<void> => {
    setCleaning(true)
    setCleanMsg('')
    try {
      const failed = Object.values(chk.items).filter((i) => i.state === 'fail').map((i) => i.id)
      const r = await window.api.mcp.cleanup(failed)
      setCleanMsg(r.disabled.length ? `✅ تم إيقاف ${r.disabled.length} سيرفر معطوب/مكرر: ${r.disabled.join('، ')}` : '✓ ما في سيرفرات معطوبة أو مفقودة حالياً.')
      await load()
    } finally {
      setCleaning(false)
    }
  }

  const th = 'px-4 py-3 text-start font-medium text-muted'
  return (
    <PageShell
      title="MCP Servers"
      subtitle="ضيف سيرفرات MCP (stdio) مثل ما بتعمل في Claude Desktop: الأمر + الوسائط + متغيرات البيئة."
      action={
        <div className="flex flex-wrap gap-2">
          <CheckButton c={chk} />
          <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} disabled={cleaning} onClick={() => void cleanupBroken()}>
            {cleaning ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} إيقاف المعطوب
          </button>
          <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} onClick={() => { setImp(true); void doScan() }}>
            <Download size={16} /> استيراد من Claude / ChatGPT / Google
          </button>
          <button className={primaryBtn + ' flex items-center gap-1'} onClick={() => setAdding(true)}>
            <Plus size={16} /> ضيف سيرفر
          </button>
        </div>
      }
    >
      {cleanMsg && <div className="mb-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">{cleanMsg}</div>}
      <CheckPanel
        c={chk}
        actionLabel={(item) => ((item.state === 'skip' || item.state === 'fail') && /OAuth|تسجيل دخول/.test(item.message) ? '🔑 سجّل دخول' : null)}
        onItemAction={(id) => void loginServer(id)}
      />
      {servers.length > 0 && (
        <div className="mb-4 space-y-2.5">
          <input className={inputCls} placeholder="دوّر على سيرفر MCP بالاسم أو الأمر…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {([['all', `الكل (${servers.length})`], ['on', `مفعّل (${onMcpCount})`], ['off', `معطّل (${servers.length - onMcpCount})`]] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setStatusFilter(id)}
                className={'rounded-full px-3 py-1 ' + (statusFilter === id ? 'bg-primary text-white' : 'border border-outline hover:bg-surface2')}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowAudit((v) => !v)}
              className={
                'flex items-center gap-1 rounded-full border px-3 py-1 font-medium transition ' +
                (mcpAuditCount > 0 ? 'border-warning/50 bg-warning/15 text-warning hover:bg-warning/20' : 'border-outline text-muted hover:bg-surface2')
              }
            >
              <Sparkles size={12} /> كشف المكرر والمتداخل ({mcpAuditCount})
            </button>

            <span className="ms-auto flex items-center gap-1">
              <button
                className={ghostBtn + ' !py-1 text-xs'}
                disabled={bulkBusy}
                onClick={() =>
                  void setMcpEnabledBatch(
                    shownServers.map((s) => s.name),
                    true,
                    `تفعيل ${shownServers.filter((s) => s.enabled === false).length} سيرفر MCP ظاهر؟`
                  )
                }
              >
                فعّل يلي ظاهر ({shownServers.length})
              </button>
              <button
                className={ghostBtn + ' !py-1 text-xs'}
                disabled={bulkBusy}
                onClick={() =>
                  void setMcpEnabledBatch(
                    shownServers.map((s) => s.name),
                    false,
                    `تعطيل ${shownServers.filter((s) => s.enabled !== false).length} سيرفر MCP ظاهر؟`
                  )
                }
              >
                عطّل يلي ظاهر ({shownServers.length})
              </button>
            </span>
          </div>

          {/* MCP Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={'rounded-full px-2.5 py-1 transition ' + (category === 'all' ? 'bg-secondary text-white font-medium' : 'border border-outline bg-surface hover:bg-surface2')}
            >
              كل المجموعات ({servers.length})
            </button>
            {MCP_CATEGORIES.filter((c) => catCounts[c.id] > 0).map((c) => (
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

          {showAudit && (
            <div className="space-y-3 rounded-card border border-outline bg-surface p-4 text-xs shadow-card">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">🧹 فحص السيرفرات المكرّرة والمتداخلة مع قدرات Nerve</div>
                <button type="button" className="text-muted hover:text-fg" onClick={() => setShowAudit(false)}>
                  إخفاء
                </button>
              </div>
              {mcpAuditCount === 0 ? (
                <p className="text-success">✓ ممتاز! ما في سيرفرات مفعّلة مكرّرة أو متداخلة مع أدوات Nerve.</p>
              ) : (
                <div className="space-y-2.5">
                  {enabledDupes.length > 0 && (
                    <div className="rounded-xl border border-warning/35 bg-warning/10 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-warning">♻️ سيرفرات مكرّرة بالاسم ومفعّلة ({enabledDupes.length})</span>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() =>
                            void setMcpEnabledBatch(
                              enabledDupes.map((d) => d.name),
                              false,
                              `تعطيل ${enabledDupes.length} سيرفر مكرّر؟ (بدون حذف)`
                            )
                          }
                          className="rounded-full border border-outline bg-surface px-3 py-1 text-[11px] font-semibold hover:bg-surface2"
                        >
                          ⏸️ تعطيل المكرّر
                        </button>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[11px] text-muted">
                        {enabledDupes.map((d) => (
                          <div key={d.name}>
                            <span dir="ltr" className="font-mono text-fg">{d.name}</span> ← مكرّر لـ <span dir="ltr" className="font-mono">{d.duplicateOf}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {mcpAudit.overlapsWithNerve.length > 0 && (
                    <div className="rounded-xl border border-outline bg-bg/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">🔀 سيرفرات مفعّلة متداخلة مع أدوات Nerve المدمجة ({mcpAudit.overlapsWithNerve.length})</div>
                          <div className="text-[11px] text-muted">Nerve فيه تحكّم بالجهاز ومتصفح وبحث وتفريغ صوت مدمجين؛ تعطيل المتداخل يخفف الذاكرة بدون حذف.</div>
                        </div>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() =>
                            void setMcpEnabledBatch(
                              mcpAudit.overlapsWithNerve.map((o) => o.name),
                              false,
                              `تعطيل ${mcpAudit.overlapsWithNerve.length} سيرفر متداخل مع أدوات Nerve المدمجة؟`
                            )
                          }
                          className={primaryBtn + ' !py-1 text-[11px]'}
                        >
                          ⏸️ تعطيل المتداخل ({mcpAudit.overlapsWithNerve.length})
                        </button>
                      </div>
                      <div className="mt-2 space-y-1 text-[11px] text-muted">
                        {mcpAudit.overlapsWithNerve.map((o) => (
                          <div key={o.name}>
                            • <span dir="ltr" className="font-mono text-fg">{o.name}</span>: {o.reason}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {servers.length === 0 ? (
        <Empty text="ما في سيرفرات MCP - ضيف واحد" />
      ) : shownServers.length === 0 ? (
        <Empty text="ما في سيرفرات بتطابق بحثك أو هالمجموعة." />
      ) : (
        <div className="rounded-card border border-outline">
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col style={{ width: '15%' }} />
              <col style={{ width: '22%' }} />
              <col style={{ width: '22%' }} />
              <col style={{ width: '21%' }} />
              <col style={{ width: '20%' }} />
            </colgroup>
            <thead className="bg-surface2">
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Command</th>
                <th className={th}>Args</th>
                <th className={th}>Status</th>
                <th className={th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shownServers.map((s) => {
                const r = results[s.name]
                const cat = catOf.get(s.name) ?? 'other'
                return (
                  <tr key={s.name} className="border-t border-outline">
                    <td className="break-words px-4 py-3 font-medium">
                      <div>{s.name}</div>
                      <span className="mt-1 inline-block rounded-full border border-outline bg-bg/70 px-2 py-0.5 text-[10px] font-normal text-muted">
                        {MCP_CAT_LABEL.get(cat)}
                      </span>
                    </td>
                    <td dir="ltr" className="truncate px-4 py-3 text-start font-mono text-xs" title={s.command}>{s.command}</td>
                    <td dir="ltr" className="truncate px-4 py-3 text-start font-mono text-xs" title={(s.args ?? []).join(' ')}>{(s.args ?? []).join(' ')}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Toggle
                          checked={s.enabled !== false}
                          label={`تفعيل ${s.name}`}
                          onChange={async () => {
                            await window.api.mcp.toggle(s.name)
                            load()
                          }}
                        />
                        <CheckBadge item={chk.items[s.name]} />
                        {r && (
                          <span className={`text-xs ${r.ok ? 'text-success' : 'text-danger'}`} title={r.message}>
                            {r.ok ? '✓ ' : '✗ '}
                            {r.message.slice(0, 40)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {s.needsLogin && (
                          <button
                            className={
                              ghostBtn +
                              ' flex items-center gap-1 border text-xs ' +
                              (s.connected ? 'border-success/40 text-success' : 'border-primary/40 text-primary')
                            }
                            disabled={loggingIn === s.name}
                            onClick={() => void loginServer(s.name)}
                          >
                            {loggingIn === s.name ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}
                            {s.connected ? '✓ مسجّل' : 'تسجيل دخول'}
                          </button>
                        )}
                        <button className={ghostBtn + ' flex items-center gap-1'} disabled={testing === s.name} onClick={() => test(s.name)}>
                          {testing === s.name ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} اختبار
                        </button>
                        <button
                          className={ghostBtn + ' text-danger'}
                          aria-label={`حذف ${s.name}`}
                          onClick={async () => {
                            if (await askConfirm(`بدك تحذف السيرفر ${s.name}؟`)) {
                              await window.api.mcp.remove(s.name)
                              load()
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {imp && (
        <Modal title="استيراد سيرفرات MCP" onClose={() => setImp(false)}>
          <div className="space-y-3 text-sm">
            <p className="text-xs text-muted">بفحص ملفات الإعدادات المحلية: Claude Desktop، Claude Code، Google (Gemini CLI)، وChatGPT (Codex CLI). أو الصق JSON/TOML من أي مكان.</p>
            <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} disabled={scanning} onClick={doScan}>
              {scanning ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} فحص من جديد
            </button>
            {found && found.length === 0 && <p className="text-muted">ما لقيت ملفات إعدادات فيها سيرفرات MCP. ممكن تلصق النص تحت.</p>}
            <div className="max-h-56 space-y-2 overflow-auto">
              {(found ?? []).map((g) => (
                <div key={g.source} className="rounded-xl border border-outline p-2">
                  <div className="text-xs font-semibold">{g.source}</div>
                  {g.file && <div dir="ltr" className="truncate text-start font-mono text-[10px] text-muted">{g.file}</div>}
                  {g.servers.map((s) => (
                    <label key={s.name} className="mt-1 flex items-center gap-2">
                      <input type="checkbox" checked={!!picked[keyOf(g.source, s.name)]} onChange={(e) => setPicked({ ...picked, [keyOf(g.source, s.name)]: e.target.checked })} />
                      <span className="font-medium">{s.name}</span>
                      <span dir="ltr" className="truncate font-mono text-[11px] text-muted">{s.command} {(s.args ?? []).join(' ')}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-outline p-2">
              <div className="text-xs font-semibold">Plugins (ChatGPT / Claude): سكيلز + سيرفرات MCP</div>
              {plugins.length === 0 && <p className="text-xs text-muted">ما لقيت Plugins مثبّتة.</p>}
              <div className="max-h-40 space-y-1 overflow-auto">
                {plugins.map((p) => (
                  <label key={p.id} className="flex items-center gap-2">
                    <input type="checkbox" checked={!!pickedPl[p.id]} onChange={(e) => setPickedPl({ ...pickedPl, [p.id]: e.target.checked })} />
                    <span className="font-medium">{p.name}</span>
                    <span className="text-[11px] text-muted">{p.origin} · {p.skills.length} skills · {p.mcp.length} MCP{p.remoteMcp ? ' (+' + p.remoteMcp + ' عن بعد، مو مدعومة)' : ''}</span>
                  </label>
                ))}
              </div>
              <button className={ghostBtn + ' mt-1 border border-outline'} disabled={!plugins.some((p) => pickedPl[p.id])} onClick={doImportPlugins}>استيراد Plugins المحددة</button>
              {plMsg && <p className="text-xs text-success">{plMsg}</p>}
            </div>
            <textarea dir="ltr" rows={4} className={inputCls + ' font-mono text-xs'} placeholder='{"mcpServers":{"name":{"command":"npx","args":["-y","pkg"]}}}' value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <button className={ghostBtn + ' border border-outline'} disabled={!pasted.trim()} onClick={doParse}>أضف من النص</button>
            {impMsg && <p className="text-xs text-success">{impMsg}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setImp(false)}>سكّر</button>
              <button className={primaryBtn} disabled={!found?.some((g) => g.servers.some((s) => picked[keyOf(g.source, s.name)]))} onClick={doImport}>استيراد المحدد</button>
            </div>
          </div>
        </Modal>
      )}

      {adding && (
        <Modal title="ضيف سيرفر MCP" onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <div className="rounded-lg border border-outline bg-surface2 p-3 text-xs">
              <button
                className={ghostBtn}
                onClick={() => setForm({ name: 'colab-mcp', command: 'uvx', args: 'git+https://github.com/googlecolab/colab-mcp', env: '' })}
              >
                ⚡ جاهز: Colab (GPU من حسابك)
              </button>
              <p className="mt-2 text-muted">
                بيخلّي الوكيل ينفّذ كود Python على GPU من Colab. بدو uv (pip install uv) وgit، وتفتح دفتر Colab بالمتصفح، والجلسة بتنقفل لحالها. بيعبّي الحقول بس، وبعدين دوس حفظ.
              </p>
            </div>
            <input dir="ltr" className={inputCls} placeholder="Name (e.g. filesystem)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input dir="ltr" className={inputCls} placeholder="Command (e.g. npx)" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} />
            <input dir="ltr" className={inputCls} placeholder="Args (e.g. -y @modelcontextprotocol/server-filesystem C:\\)" value={form.args} onChange={(e) => setForm({ ...form, args: e.target.value })} />
            <textarea dir="ltr" rows={3} className={inputCls + ' font-mono'} placeholder={'Env (KEY=value، سطر لكل متغير)'} value={form.env} onChange={(e) => setForm({ ...form, env: e.target.value })} />
            <p className="text-xs text-muted">
              نفس فكرة claude_desktop_config.json: command + args + env. مثال: npx -y @modelcontextprotocol/server-memory
            </p>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setAdding(false)}>إلغاء</button>
              <button className={primaryBtn} disabled={!form.name.trim() || !form.command.trim()} onClick={add}>حفظ</button>
            </div>
          </div>
        </Modal>
      )}
    </PageShell>
  )
}
