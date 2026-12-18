import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { askConfirm } from './components/confirm-bus'
import { Download, KeyRound, Loader2, Plug, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { MCPServerInfo } from '../preload/index.d'
import { MCP_CATEGORIES, auditMcpServers, classifyMcpCategory, type McpCategoryId } from '../core/catalog-organizer'
import { CheckBadge, CheckButton, CheckPanel } from './FullCheck'
import { useFullCheck } from './use-full-check'
import { Empty, Modal, PageShell, Toggle, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { useLang } from './language-context'

const MCP_CAT_LABEL = new Map(MCP_CATEGORIES.map((c) => [c.id, c.label]))
const MCP_CAT_EN: Record<McpCategoryId, string> = {
  accounts: '👤 Work Accounts',
  cloud: '☁️ Cloud & DevOps',
  device: '🖥️ Device & Files',
  web: '🌐 Web & Search',
  media: '🎙️ Audio & Media',
  agents: '🤖 Agents & Reasoning',
  other: '🔌 Other'
}

function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const i = line.indexOf('=')
    if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return env
}

export function MCPPage(): ReactElement {
  const { tr, isEn } = useLang()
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
    setPlMsg(
      tr(
        `سكيلز انضافت: ${r.skills.length}${r.skippedSkills.length ? ' (متخطّاة موجودة: ' + r.skippedSkills.length + ')' : ''} | MCP انضافت (مطفية): ${r.mcp.join('، ') || '—'}`,
        `Skills added: ${r.skills.length}${r.skippedSkills.length ? ' (skipped existing: ' + r.skippedSkills.length + ')' : ''} | MCP added (disabled): ${r.mcp.join(', ') || '—'}`
      )
    )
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
  const pastedSource = tr('نص ملصوق', 'Pasted text')
  const doParse = async (): Promise<void> => {
    const s = await window.api.mcp.parse(pasted)
    setImpMsg(
      s.length
        ? ''
        : tr(
            'ما لقيت سيرفرات بالنص (الصق JSON فيه mcpServers أو جزء [mcp_servers.x] من Codex).',
            'No servers found in text (paste JSON containing mcpServers or a [mcp_servers.x] section from Codex).'
          )
    )
    setFound([
      ...(found ?? []).filter((g) => g.source !== 'نص ملصوق' && g.source !== 'Pasted text'),
      ...(s.length ? [{ source: pastedSource, file: '', servers: s }] : [])
    ])
    setPicked((p) => ({ ...p, ...Object.fromEntries(s.map((x) => [keyOf(pastedSource, x.name), true])) }))
  }
  const doImport = async (): Promise<void> => {
    const chosen = (found ?? []).flatMap((g) => g.servers.filter((s) => picked[keyOf(g.source, s.name)]))
    const r = await window.api.mcp.import(chosen)
    setImpMsg(
      tr(
        `انضافت: ${r.added.join('، ') || '—'}${r.skipped.length ? ' | تخطّيت (موجودة): ' + r.skipped.join('، ') : ''}. السيرفرات المستوردة مطفية، جرّب "اختبار" وبعدين فعّلها.`,
        `Added: ${r.added.join(', ') || '—'}${r.skipped.length ? ' | Skipped (existing): ' + r.skipped.join(', ') : ''}. Imported servers start disabled — click "Test" then enable them.`
      )
    )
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
    if (!r.ok) return setError(r.error ?? tr('خطأ', 'Error'))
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
    setResults((p) => ({ ...p, [name]: { ok: true, message: tr('انفتح المتصفح — كمّل تسجيل الدخول…', 'Browser opened — complete sign-in…') } }))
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
      setCleanMsg(
        r.disabled.length
          ? tr(
              `✅ تم إيقاف ${r.disabled.length} سيرفر معطوب/مكرر: ${r.disabled.join('، ')}`,
              `✅ Disabled ${r.disabled.length} broken/duplicate server(s): ${r.disabled.join(', ')}`
            )
          : tr('✓ ما في سيرفرات معطوبة أو مفقودة حالياً.', '✓ No broken or missing servers found right now.')
      )
      await load()
    } finally {
      setCleaning(false)
    }
  }

  const overlapReason = (reason: string): string => {
    if (!isEn) return reason
    if (reason.includes('بالجهاز والملفات')) return 'Overlaps with Nerve’s built-in device & file control'
    if (reason.includes('والمتصفح الجانبي')) return 'Overlaps with Nerve’s built-in search & side browser'
    if (reason.includes('التفريغ الصوتي')) return 'Overlaps with Nerve’s built-in voice transcription (Google / Whisper)'
    return reason
  }

  const th = 'px-4 py-3 text-start font-medium text-muted'
  return (
    <PageShell
      title="MCP Servers"
      subtitle={tr(
        'ضيف سيرفرات MCP (stdio) مثل ما بتعمل في Claude Desktop: الأمر + الوسائط + متغيرات البيئة.',
        'Add MCP (stdio) servers just like in Claude Desktop: command + args + environment variables.'
      )}
      action={
        <div className="flex flex-wrap gap-2">
          <CheckButton c={chk} />
          <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} disabled={cleaning} onClick={() => void cleanupBroken()}>
            {cleaning ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {tr('إيقاف المعطوب', 'Disable Broken')}
          </button>
          <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} onClick={() => { setImp(true); void doScan() }}>
            <Download size={16} /> {tr('استيراد من Claude / ChatGPT / Google', 'Import from Claude / ChatGPT / Google')}
          </button>
          <button className={primaryBtn + ' flex items-center gap-1'} onClick={() => setAdding(true)}>
            <Plus size={16} /> {tr('ضيف سيرفر', 'Add Server')}
          </button>
        </div>
      }
    >
      {cleanMsg && <div className="mb-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">{cleanMsg}</div>}
      <CheckPanel
        c={chk}
        actionLabel={(item) => ((item.state === 'skip' || item.state === 'fail') && /OAuth|تسجيل دخول|sign.?in|login/i.test(item.message) ? tr('🔑 سجّل دخول', '🔑 Sign In') : null)}
        onItemAction={(id) => void loginServer(id)}
      />
      {servers.length > 0 && (
        <div className="mb-4 space-y-2.5">
          <input className={inputCls} placeholder={tr('دوّر على سيرفر MCP بالاسم أو الأمر…', 'Search MCP servers by name or command…')} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                ['all', tr(`الكل (${servers.length})`, `All (${servers.length})`)],
                ['on', tr(`مفعّل (${onMcpCount})`, `Enabled (${onMcpCount})`)],
                ['off', tr(`معطّل (${servers.length - onMcpCount})`, `Disabled (${servers.length - onMcpCount})`)]
              ] as const
            ).map(([id, label]) => (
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
              <Sparkles size={12} /> {tr(`كشف المكرر والمتداخل (${mcpAuditCount})`, `Find Duplicates & Overlaps (${mcpAuditCount})`)}
            </button>

            <span className="ms-auto flex items-center gap-1">
              <button
                className={ghostBtn + ' !py-1 text-xs'}
                disabled={bulkBusy}
                onClick={() =>
                  void setMcpEnabledBatch(
                    shownServers.map((s) => s.name),
                    true,
                    tr(
                      `تفعيل ${shownServers.filter((s) => s.enabled === false).length} سيرفر MCP ظاهر؟`,
                      `Enable ${shownServers.filter((s) => s.enabled === false).length} visible MCP server(s)?`
                    )
                  )
                }
              >
                {tr(`فعّل يلي ظاهر (${shownServers.length})`, `Enable visible (${shownServers.length})`)}
              </button>
              <button
                className={ghostBtn + ' !py-1 text-xs'}
                disabled={bulkBusy}
                onClick={() =>
                  void setMcpEnabledBatch(
                    shownServers.map((s) => s.name),
                    false,
                    tr(
                      `تعطيل ${shownServers.filter((s) => s.enabled !== false).length} سيرفر MCP ظاهر؟`,
                      `Disable ${shownServers.filter((s) => s.enabled !== false).length} visible MCP server(s)?`
                    )
                  )
                }
              >
                {tr(`عطّل يلي ظاهر (${shownServers.length})`, `Disable visible (${shownServers.length})`)}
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
              {tr(`كل المجموعات (${servers.length})`, `All Categories (${servers.length})`)}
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
                {tr(c.label, MCP_CAT_EN[c.id])} ({catCounts[c.id]})
              </button>
            ))}
          </div>

          {showAudit && (
            <div className="space-y-3 rounded-card border border-outline bg-surface p-4 text-xs shadow-card">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">🧹 {tr('فحص السيرفرات المكرّرة والمتداخلة مع قدرات Nerve', 'Check Duplicate & Overlapping MCP Servers')}</div>
                <button type="button" className="text-muted hover:text-fg" onClick={() => setShowAudit(false)}>
                  {tr('إخفاء', 'Hide')}
                </button>
              </div>
              {mcpAuditCount === 0 ? (
                <p className="text-success">{tr('✓ ممتاز! ما في سيرفرات مفعّلة مكرّرة أو متداخلة مع أدوات Nerve.', '✓ Great! No enabled duplicate or overlapping servers found.')}</p>
              ) : (
                <div className="space-y-2.5">
                  {enabledDupes.length > 0 && (
                    <div className="rounded-xl border border-warning/35 bg-warning/10 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-warning">
                          ♻️ {tr(`سيرفرات مكرّرة بالاسم ومفعّلة (${enabledDupes.length})`, `Enabled servers with duplicate names (${enabledDupes.length})`)}
                        </span>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() =>
                            void setMcpEnabledBatch(
                              enabledDupes.map((d) => d.name),
                              false,
                              tr(`تعطيل ${enabledDupes.length} سيرفر مكرّر؟ (بدون حذف)`, `Disable ${enabledDupes.length} duplicate server(s)? (without deleting)`)
                            )
                          }
                          className="rounded-full border border-outline bg-surface px-3 py-1 text-[11px] font-semibold hover:bg-surface2"
                        >
                          ⏸️ {tr('تعطيل المكرّر', 'Disable Duplicates')}
                        </button>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[11px] text-muted">
                        {enabledDupes.map((d) => (
                          <div key={d.name}>
                            <span dir="ltr" className="font-mono text-fg">{d.name}</span> {tr('← مكرّر لـ', '→ duplicate of')}{' '}
                            <span dir="ltr" className="font-mono">{d.duplicateOf}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {mcpAudit.overlapsWithNerve.length > 0 && (
                    <div className="rounded-xl border border-outline bg-bg/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">
                            🔀 {tr(`سيرفرات مفعّلة متداخلة مع أدوات Nerve المدمجة (${mcpAudit.overlapsWithNerve.length})`, `Enabled servers overlapping with Nerve built-in tools (${mcpAudit.overlapsWithNerve.length})`)}
                          </div>
                          <div className="text-[11px] text-muted">
                            {tr(
                              'Nerve فيه تحكّم بالجهاز ومتصفح وبحث وتفريغ صوت مدمجين؛ تعطيل المتداخل يخفف الذاكرة بدون حذف.',
                              'Nerve includes built-in computer control, browser, web search, and voice transcription; disabling overlaps saves memory without deleting.'
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() =>
                            void setMcpEnabledBatch(
                              mcpAudit.overlapsWithNerve.map((o) => o.name),
                              false,
                              tr(`تعطيل ${mcpAudit.overlapsWithNerve.length} سيرفر متداخل مع أدوات Nerve المدمجة؟`, `Disable ${mcpAudit.overlapsWithNerve.length} server(s) overlapping with Nerve built-in tools?`)
                            )
                          }
                          className={primaryBtn + ' !py-1 text-[11px]'}
                        >
                          ⏸️ {tr(`تعطيل المتداخل (${mcpAudit.overlapsWithNerve.length})`, `Disable Overlapping (${mcpAudit.overlapsWithNerve.length})`)}
                        </button>
                      </div>
                      <div className="mt-2 space-y-1 text-[11px] text-muted">
                        {mcpAudit.overlapsWithNerve.map((o) => (
                          <div key={o.name}>
                            • <span dir="ltr" className="font-mono text-fg">{o.name}</span>: {overlapReason(o.reason)}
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
        <Empty text={tr('ما في سيرفرات MCP - ضيف واحد', 'No MCP servers yet — add one')} />
      ) : shownServers.length === 0 ? (
        <Empty text={tr('ما في سيرفرات بتطابق بحثك أو هالمجموعة.', 'No servers match your search or category.')} />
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
                        {tr(MCP_CAT_LABEL.get(cat) ?? '', MCP_CAT_EN[cat])}
                      </span>
                    </td>
                    <td dir="ltr" className="truncate px-4 py-3 text-start font-mono text-xs" title={s.command}>{s.command}</td>
                    <td dir="ltr" className="truncate px-4 py-3 text-start font-mono text-xs" title={(s.args ?? []).join(' ')}>{(s.args ?? []).join(' ')}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Toggle
                          checked={s.enabled !== false}
                          label={tr(`تفعيل ${s.name}`, `Toggle ${s.name}`)}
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
                            {s.connected ? tr('✓ مسجّل', '✓ Signed in') : tr('تسجيل دخول', 'Sign In')}
                          </button>
                        )}
                        <button className={ghostBtn + ' flex items-center gap-1'} disabled={testing === s.name} onClick={() => test(s.name)}>
                          {testing === s.name ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} {tr('اختبار', 'Test')}
                        </button>
                        <button
                          className={ghostBtn + ' text-danger'}
                          aria-label={tr(`حذف ${s.name}`, `Delete ${s.name}`)}
                          onClick={async () => {
                            if (await askConfirm(tr(`بدك تحذف السيرفر ${s.name}؟`, `Delete server ${s.name}?`))) {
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
        <Modal title={tr('استيراد سيرفرات MCP', 'Import MCP Servers')} onClose={() => setImp(false)}>
          <div className="space-y-3 text-sm">
            <p className="text-xs text-muted">
              {tr(
                'بفحص ملفات الإعدادات المحلية: Claude Desktop، Claude Code، Google (Gemini CLI)، وChatGPT (Codex CLI). أو الصق JSON/TOML من أي مكان.',
                'Scans local config files: Claude Desktop, Claude Code, Google (Gemini CLI), and ChatGPT (Codex CLI). Or paste JSON/TOML from anywhere.'
              )}
            </p>
            <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} disabled={scanning} onClick={doScan}>
              {scanning ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {tr('فحص من جديد', 'Scan Again')}
            </button>
            {found && found.length === 0 && (
              <p className="text-muted">
                {tr('ما لقيت ملفات إعدادات فيها سيرفرات MCP. ممكن تلصق النص تحت.', 'No config files with MCP servers found. You can paste your config below.')}
              </p>
            )}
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
              <div className="text-xs font-semibold">{tr('Plugins (ChatGPT / Claude): سكيلز + سيرفرات MCP', 'Plugins (ChatGPT / Claude): Skills + MCP Servers')}</div>
              {plugins.length === 0 && <p className="text-xs text-muted">{tr('ما لقيت Plugins مثبّتة.', 'No installed plugins found.')}</p>}
              <div className="max-h-40 space-y-1 overflow-auto">
                {plugins.map((p) => (
                  <label key={p.id} className="flex items-center gap-2">
                    <input type="checkbox" checked={!!pickedPl[p.id]} onChange={(e) => setPickedPl({ ...pickedPl, [p.id]: e.target.checked })} />
                    <span className="font-medium">{p.name}</span>
                    <span className="text-[11px] text-muted">
                      {p.origin} · {p.skills.length} skills · {p.mcp.length} MCP
                      {p.remoteMcp ? tr(' (+' + p.remoteMcp + ' عن بعد، مو مدعومة)', ' (+' + p.remoteMcp + ' remote, unsupported)') : ''}
                    </span>
                  </label>
                ))}
              </div>
              <button className={ghostBtn + ' mt-1 border border-outline'} disabled={!plugins.some((p) => pickedPl[p.id])} onClick={doImportPlugins}>
                {tr('استيراد Plugins المحددة', 'Import Selected Plugins')}
              </button>
              {plMsg && <p className="text-xs text-success">{plMsg}</p>}
            </div>
            <textarea dir="ltr" rows={4} className={inputCls + ' font-mono text-xs'} placeholder='{"mcpServers":{"name":{"command":"npx","args":["-y","pkg"]}}}' value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <button className={ghostBtn + ' border border-outline'} disabled={!pasted.trim()} onClick={doParse}>
              {tr('أضف من النص', 'Add from Text')}
            </button>
            {impMsg && <p className="text-xs text-success">{impMsg}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setImp(false)}>{tr('سكّر', 'Close')}</button>
              <button className={primaryBtn} disabled={!found?.some((g) => g.servers.some((s) => picked[keyOf(g.source, s.name)]))} onClick={doImport}>
                {tr('استيراد المحدد', 'Import Selected')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {adding && (
        <Modal title={tr('ضيف سيرفر MCP', 'Add MCP Server')} onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <div className="rounded-lg border border-outline bg-surface2 p-3 text-xs">
              <button
                className={ghostBtn}
                onClick={() => setForm({ name: 'colab-mcp', command: 'uvx', args: 'git+https://github.com/googlecolab/colab-mcp', env: '' })}
              >
                {tr('⚡ جاهز: Colab (GPU من حسابك)', '⚡ Preset: Colab (GPU from your account)')}
              </button>
              <p className="mt-2 text-muted">
                {tr(
                  'بيخلّي الوكيل ينفّذ كود Python على GPU من Colab. بدو uv (pip install uv) وgit، وتفتح دفتر Colab بالمتصفح، والجلسة بتنقفل لحالها. بيعبّي الحقول بس، وبعدين دوس حفظ.',
                  'Lets the agent run Python code on a Colab GPU. Requires uv (pip install uv) and git, and an open Colab notebook in your browser; session closes automatically. Fills in the fields — then click Save.'
                )}
              </p>
            </div>
            <input dir="ltr" className={inputCls} placeholder="Name (e.g. filesystem)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input dir="ltr" className={inputCls} placeholder="Command (e.g. npx)" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} />
            <input dir="ltr" className={inputCls} placeholder="Args (e.g. -y @modelcontextprotocol/server-filesystem C:\\)" value={form.args} onChange={(e) => setForm({ ...form, args: e.target.value })} />
            <textarea dir="ltr" rows={3} className={inputCls + ' font-mono'} placeholder={tr('Env (KEY=value، سطر لكل متغير)', 'Env (KEY=value, one per line)')} value={form.env} onChange={(e) => setForm({ ...form, env: e.target.value })} />
            <p className="text-xs text-muted">
              {tr(
                'نفس فكرة claude_desktop_config.json: command + args + env. مثال: npx -y @modelcontextprotocol/server-memory',
                'Same format as claude_desktop_config.json: command + args + env. Example: npx -y @modelcontextprotocol/server-memory'
              )}
            </p>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setAdding(false)}>{tr('إلغاء', 'Cancel')}</button>
              <button className={primaryBtn} disabled={!form.name.trim() || !form.command.trim()} onClick={add}>{tr('حفظ', 'Save')}</button>
            </div>
          </div>
        </Modal>
      )}
    </PageShell>
  )
}
