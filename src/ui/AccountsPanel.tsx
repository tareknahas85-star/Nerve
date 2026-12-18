import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { askConfirm } from './components/confirm-bus'
import { FolderOpen, Loader2, Plug, PlugZap, Plus, RefreshCw, Settings2 } from 'lucide-react'
import { CheckButton, CheckPanel } from './FullCheck'
import { useFullCheck } from './use-full-check'
import { InterestsModal } from './InterestsModal'
import { INTEREST_CATS } from './interests-data'
import { Chip, Modal, Toggle, cardCls, inputCls, primaryBtn, ghostBtn } from './components/ui'
import { useLang } from './language-context'

const GOOGLE = 'google-workspace'
type Status = 'checking' | 'connected' | 'disconnected' | 'needs-setup'

const STATUS_META: Record<Status, { ar: string; en: string; cls: string }> = {
  checking: { ar: 'عم يتحقق…', en: 'Checking…', cls: 'bg-surface2 text-muted' },
  connected: { ar: 'متصل ✓', en: 'Connected ✓', cls: 'bg-success/15 text-success' },
  disconnected: { ar: 'مش متصل', en: 'Disconnected', cls: 'bg-warning/20 text-warning' },
  'needs-setup': { ar: 'بدو إعداد (مرة وحدة)', en: 'Needs setup (one-time)', cls: 'bg-surface2 text-muted' }
}

function Card({ title, subtitle, status, children }: { title: string; subtitle: string; status?: Status; children?: ReactNode }) {
  const { tr } = useLang()
  return (
    <div className={cardCls + ' space-y-3'}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-semibold">{title}</div>
          <div className="text-xs text-muted">{subtitle}</div>
        </div>
        {status && <Chip cls={STATUS_META[status].cls}>{tr(STATUS_META[status].ar, STATUS_META[status].en)}</Chip>}
      </div>
      {children}
    </div>
  )
}

function GoogleCard() {
  const { tr } = useLang()
  const [email, setEmail] = useState('')
  const [saved, setSaved] = useState('')
  const [write, setWrite] = useState(false)
  const [hasCreds, setHasCreds] = useState(false)
  const [tail, setTail] = useState('')
  const [status, setStatus] = useState<Status>('checking')
  const [editing, setEditing] = useState(false)
  const [cid, setCid] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState<'connect' | 'test' | 'setup' | 'disconnect' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const poll = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopPoll = (): void => {
    if (poll.current) clearInterval(poll.current)
    poll.current = null
  }

  const check = useCallback(async (): Promise<boolean> => {
    const r = await window.api.accounts.google('test')
    setStatus(r.ok ? 'connected' : 'disconnected')
    return r.ok
  }, [])

  useEffect(() => {
    void (async () => {
      const [a, c] = await Promise.all([window.api.accounts.get(), window.api.accounts.googleCreds()])
      setEmail(a.googleEmail)
      setSaved(a.googleEmail)
      setWrite(a.writeServers.includes(GOOGLE))
      setHasCreds(c.hasCreds)
      setTail(c.clientTail)
      if (c.staleDeleted) {
        setEditing(true)
        setStatus('needs-setup')
        setMsg({
          ok: false,
          text: tr(
            'الـ Client ID الحالي محذوف في Google Cloud (401 deleted_client). استورد ملف client_secret.json جديد.',
            'The current Client ID was deleted in Google Cloud (401 deleted_client). Import a new client_secret.json file.'
          )
        })
      } else if (!c.hasCreds) setStatus('needs-setup')
      else if (!a.googleEmail) setStatus('disconnected')
      else if (c.hasToken) setStatus('connected')
      else await check()
    })()
    return stopPoll
  }, [check, tr])

  const saveSetup = async (): Promise<void> => {
    setBusy('setup')
    setMsg(null)
    const r = await window.api.accounts.googleSetup(cid, secret)
    setBusy(null)
    if (!r.ok) return setMsg({ ok: false, text: r.error ?? tr('خطأ', 'Error') })
    setCid('')
    setSecret('')
    setEditing(false)
    setHasCreds(true)
    const c = await window.api.accounts.googleCreds()
    setTail(c.clientTail)
    setStatus('disconnected')
    setMsg({ ok: true, text: tr('انحفظ الإعداد. هلأ اكتب إيميلك ودوس اتصل.', 'Setup saved. Now enter your email and click Connect.') })
  }

  const importClientFile = async (): Promise<void> => {
    setBusy('setup')
    setMsg(null)
    const r = await window.api.accounts.googleImportFile()
    setBusy(null)
    if (r.cancelled) return
    if (!r.ok) return setMsg({ ok: false, text: r.error ?? tr('فشل استيراد الملف', 'Failed to import file') })
    setCid('')
    setSecret('')
    setEditing(false)
    setHasCreds(true)
    const c = await window.api.accounts.googleCreds()
    setTail(c.clientTail)
    setStatus(c.hasToken ? 'connected' : 'disconnected')
    setMsg({ ok: true, text: tr('انحفظ ملف الاعتماد الجديد. جرّب «اتصل» أو «اختبار».', 'New credentials file saved. Try "Connect" or "Test".') })
  }

  const saveEmail = async (): Promise<string | null> => {
    const v = email.trim()
    if (v === saved) return v
    const r = await window.api.accounts.setEmail(v)
    if (!r.ok) {
      setMsg({ ok: false, text: r.error ?? tr('خطأ', 'Error') })
      return null
    }
    setSaved(v)
    return v
  }

  const connect = async (): Promise<void> => {
    setMsg(null)
    const v = await saveEmail()
    if (!v) return
    setBusy('connect')
    const r = await window.api.accounts.google('connect')
    setMsg({ ok: r.ok, text: r.message })
    setBusy(null)
    if (!r.ok) return
    // Wait for the user to finish signing in on the browser page, then flip the status by itself.
    stopPoll()
    setStatus('checking')
    let tries = 0
    poll.current = setInterval(async () => {
      tries++
      if (await check()) {
        stopPoll()
        setMsg({ ok: true, text: tr('اتصلنا.', 'Connected.') })
      } else if (tries >= 40) {
        stopPoll()
        setStatus('disconnected')
        setMsg({ ok: false, text: tr('ما انتهى تسجيل الدخول. دوس اتصل وجرّب مرة تانية.', 'Sign-in did not finish. Click Connect and try again.') })
      }
    }, 3000)
  }

  const test = async (): Promise<void> => {
    setBusy('test')
    setMsg(null)
    const r = await window.api.accounts.google('test')
    setStatus(r.ok ? 'connected' : 'disconnected')
    setMsg({ ok: r.ok, text: r.message })
    setBusy(null)
  }

  const disconnect = async (): Promise<void> => {
    if (!await askConfirm(tr('فصل حساب Google؟ بتحتاج تسجل الدخول من جديد لتربطه مرة تانية.', 'Disconnect Google account? You will need to sign in again to reconnect.'))) return
    setBusy('disconnect')
    stopPoll()
    await window.api.accounts.googleDisconnect()
    setStatus('disconnected')
    setMsg({ ok: true, text: tr('انفصل الحساب.', 'Account disconnected.') })
    setBusy(null)
  }

  const showSetup = !hasCreds || editing

  return (
    <Card title="Google" subtitle="Gmail • Calendar • Drive • Docs • Sheets • Slides • Tasks • Contacts" status={status}>
      {showSetup ? (
        <div className="space-y-2 rounded-card border border-outline p-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Settings2 size={14} /> {tr('إعداد لمرة وحدة', 'One-time setup')}
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            {tr(
              'من Google Cloud Console وبعدين Google Auth Platform وبعدين Clients، افتح الـ Client (Desktop app) والصق Client ID و Client secret. أو الصق محتوى ملف JSON كامل بالخانة الأولى والتطبيق بيقرأ الاتنين. المفاتيح بتنخزّن بالجهاز بس.',
              'From Google Cloud Console → Google Auth Platform → Clients, open your Desktop app Client and paste the Client ID and Client secret. Or paste the entire JSON file into the first field and the app will parse both. Keys are stored locally only.'
            )}
          </p>
          <textarea
            dir="ltr"
            rows={cid.trim().startsWith('{') ? 4 : 1}
            className={inputCls + ' font-mono text-xs'}
            placeholder={tr('Client ID  (أو محتوى ملف JSON)', 'Client ID (or JSON file contents)')}
            value={cid}
            onChange={(e) => setCid(e.target.value)}
          />
          {!cid.trim().startsWith('{') && (
            <input
              dir="ltr"
              type="password"
              className={inputCls + ' font-mono text-xs'}
              placeholder="Client secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="off"
            />
          )}
          <div className="flex flex-wrap gap-2">
            <button className={primaryBtn} disabled={busy !== null || !cid.trim()} onClick={saveSetup}>
              {busy === 'setup' ? <Loader2 size={14} className="animate-spin" /> : tr('حفظ الإعداد', 'Save Setup')}
            </button>
            <button className={ghostBtn + ' border border-outline'} disabled={busy !== null} onClick={() => void importClientFile()}>
              <FolderOpen size={14} /> {tr('استيراد client_secret.json', 'Import client_secret.json')}
            </button>
            {hasCreds && (
              <button className={ghostBtn + ' border border-outline'} onClick={() => setEditing(false)}>
                {tr('إلغاء', 'Cancel')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <input dir="ltr" className={inputCls} placeholder="you@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {status === 'connected' ? (
              <button className={ghostBtn + ' border border-outline'} disabled={busy !== null} onClick={connect}>
                <RefreshCw size={13} className="me-1 inline" /> {tr('اتصل من جديد', 'Reconnect')}
              </button>
            ) : (
              <button className={primaryBtn} disabled={busy !== null || !email.trim() || status === 'checking'} onClick={connect}>
                {busy === 'connect' ? <Loader2 size={14} className="animate-spin" /> : (
                  <>
                    <Plug size={14} className="me-1 inline" /> {tr('اتصل', 'Connect')}
                  </>
                )}
              </button>
            )}
            <button className={ghostBtn + ' border border-outline'} disabled={busy !== null || !saved} onClick={test}>
              {busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : tr('اختبار', 'Test')}
            </button>
            {status === 'connected' && (
              <button className={ghostBtn + ' border border-outline'} disabled={busy !== null} onClick={disconnect}>
                <PlugZap size={13} className="me-1 inline" /> {tr('فصل', 'Disconnect')}
              </button>
            )}
            <button className={ghostBtn} onClick={() => setEditing(true)} title={tail}>
              {tr('تغيير الإعداد', 'Edit Setup')}
            </button>
          </div>
          <Toggle
            checked={write}
            label={tr(
              'السماح بالكتابة: إرسال إيميل، إنشاء مواعيد ومهام، تعديل ملفات… (بيطلب موافقتك قبل كل إجراء)',
              'Allow writing: send emails, create events & tasks, edit files… (asks your approval before every action)'
            )}
            onChange={async () => {
              const next = !write
              if (
                next &&
                !await askConfirm(
                  tr(
                    'تفعيل الكتابة بيخلي الموديل يقترح إجراءات تغيّر بحسابك (دايماً بعد موافقتك بنافذة). تكمل؟',
                    'Enabling write access lets the model propose changes to your account (always after your approval dialog). Continue?'
                  )
                )
              )
                return
              const list = await window.api.accounts.setWrite(GOOGLE, next)
              setWrite(list.includes(GOOGLE))
            }}
          />
        </>
      )}
      {msg && <p className={`text-xs ${msg.ok ? 'text-success' : 'text-warning'}`}>{msg.text}</p>}
      <p className="text-[11px] text-muted">
        {tr(
          'الحذف النهائي ممنوع دايماً. Google Keep ما إله واجهة رسمية، فالملاحظات بتنعمل عبر Tasks أو Docs. لما تنتهي الجلسة بيفتح التطبيق صفحة الدخول لحاله.',
          'Permanent deletion is always blocked. Google Keep has no official API, so notes are saved via Tasks or Docs. When the session expires, the app opens the sign-in page automatically.'
        )}
      </p>
    </Card>
  )
}

type Def = { id: string; title: string; subtitle: string; group: 'accounts' | 'device'; kind: 'remote' | 'local' | 'special' | 'token'; hint: string; fields?: string[]; connected: boolean; write: boolean; unavailable: string | null; cat: string; needs: string }

const CAT_LABEL: Record<string, { ar: string; en: string }> = {
  office: { ar: 'شغل ومكتب', en: 'Work & Office' },
  dev: { ar: 'تطوير', en: 'Development' },
  cloud: { ar: 'سحابة وبنية تحتية', en: 'Cloud & Infra' },
  media: { ar: 'تصميم ووسائط', en: 'Design & Media' },
  research: { ar: 'بحث ومعلومات', en: 'Research & Info' },
  local: { ar: 'أدوات الجهاز', en: 'Device Tools' }
}

function ServiceCard({ def, suggested = false, onState }: { def: Def; suggested?: boolean; onState?: (id: string, connected: boolean) => void }) {
  const { tr } = useLang()
  const id = def.id
  const [connected, setConnected] = useState(def.connected)
  useEffect(() => {
    onState?.(id, connected)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, connected])
  const [write, setWrite] = useState(def.write)
  const [busy, setBusy] = useState<'connect' | 'test' | 'disconnect' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [code, setCode] = useState('')
  const [vals, setVals] = useState<string[]>(() => (def.fields ?? []).map(() => ''))

  const saveToken = async (): Promise<void> => {
    setBusy('connect')
    setMsg(null)
    const r = await window.api.connectors.setup(id, vals)
    setMsg({ ok: r.ok, text: r.message })
    setConnected(r.ok)
    if (r.ok) setVals((def.fields ?? []).map(() => ''))
    setBusy(null)
  }

  useEffect(
    () =>
      window.api.connectors.onCode((who, c) => {
        if (who === id) setCode(c)
      }),
    [id]
  )

  const run = async (kind: 'connect' | 'test' | 'disconnect'): Promise<void> => {
    if (kind === 'disconnect' && !await askConfirm(tr('فصل ' + def.title + '؟', 'Disconnect ' + def.title + '?'))) return
    setBusy(kind)
    setMsg(null)
    setCode('')
    const r = await window.api.connectors[kind](id)
    setMsg({ ok: r.ok, text: r.message })
    if (kind === 'disconnect') {
      setConnected(false)
      setWrite(false)
    } else setConnected(r.ok)
    setBusy(null)
    setCode('')
  }

  const verb = def.kind === 'local' ? tr('تفعيل', 'Enable') : tr('اتصل', 'Connect')
  const catItem = CAT_LABEL[def.cat]
  const catText = catItem ? tr(catItem.ar, catItem.en) : ''
  return (
    <Card title={def.title} subtitle={def.subtitle} status={connected ? 'connected' : 'disconnected'}>
      {def.unavailable && <p className="text-xs text-warning">{tr('مش جاهز:', 'Unavailable:')} {def.unavailable}</p>}
      <p className="text-[11px] text-muted">
        {catText}
        {def.needs ? tr(' · بيحتاج: ', ' · Requires: ') + def.needs : ''}
        {suggested ? tr(' · ⭐ مقترح لاهتماماتك', ' · ⭐ Suggested for your interests') : ''}
      </p>
      {def.kind === 'token' && !connected && (
        <div className="space-y-2 rounded-card border border-outline p-3">
          <p className="text-[11px] leading-relaxed text-muted">{def.hint}</p>
          {(def.fields ?? []).map((label, i) => (
            <input
              key={label}
              dir="ltr"
              type="password"
              autoComplete="off"
              className={inputCls + ' font-mono text-xs'}
              placeholder={label}
              value={vals[i]}
              onChange={(e) => setVals((p) => p.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
          <button className={primaryBtn} disabled={busy !== null || vals.some((v) => v.trim().length < 4)} onClick={saveToken}>
            {busy === 'connect' ? <Loader2 size={14} className="animate-spin" /> : tr('حفظ واتصال', 'Save & Connect')}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {connected ? (
          <button className={ghostBtn + ' border border-outline'} disabled={busy !== null} onClick={() => run('connect')}>
            <RefreshCw size={13} className="me-1 inline" /> {tr('اتصل من جديد', 'Reconnect')}
          </button>
        ) : def.kind === 'token' ? null : (
          <button className={primaryBtn} disabled={busy !== null || !!def.unavailable} onClick={() => run('connect')}>
            {busy === 'connect' ? <Loader2 size={14} className="animate-spin" /> : (
              <>
                <Plug size={14} className="me-1 inline" /> {verb}
              </>
            )}
          </button>
        )}
        <button className={ghostBtn + ' border border-outline'} disabled={busy !== null} onClick={() => run('test')}>
          {busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : tr('اختبار', 'Test')}
        </button>
        {connected && (
          <button className={ghostBtn + ' border border-outline'} disabled={busy !== null} onClick={() => run('disconnect')}>
            <PlugZap size={13} className="me-1 inline" /> {tr('فصل', 'Disconnect')}
          </button>
        )}
      </div>
      {busy === 'connect' && def.kind !== 'token' && <p className="text-xs text-muted">{def.hint}</p>}
      {code && (
        <p className="text-sm">
          {tr('الكود:', 'Code:')} <span dir="ltr" className="select-all font-mono text-base font-bold">{code}</span>{' '}
          {tr('(الصقه بصفحة تسجيل الدخول اللي انفتحت)', '(paste it into the sign-in page that opened)')}
        </p>
      )}
      {connected && (
        <Toggle
          checked={write}
          label={tr('السماح بالكتابة (بيطلب موافقتك قبل كل إجراء)', 'Allow writing (asks your approval before every action)')}
          onChange={async () => {
            const next = !write
            if (
              next &&
              !await askConfirm(
                tr(
                  'تفعيل الكتابة بيخلي الموديل يقترح إجراءات تغيّر ببياناتك (دايماً بعد موافقتك بنافذة). تكمل؟',
                  'Enabling write access lets the model propose changes to your data (always after your approval dialog). Continue?'
                )
              )
            )
              return
            const list = await window.api.accounts.setWrite(id, next)
            setWrite(list.includes(id))
          }}
        />
      )}
      {msg && <p className={`text-xs ${msg.ok ? 'text-success' : 'text-warning'}`}>{msg.text}</p>}
    </Card>
  )
}

// Adds a custom connector = a local MCP server (command + args + env). It shows up under Extensions > MCP Servers.
function AddConnectorModal({ onClose }: { onClose: () => void }) {
  const { tr } = useLang()
  const [form, setForm] = useState({ name: '', command: '', args: '', env: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const parseEnv = (t: string): Record<string, string> => {
    const env: Record<string, string> = {}
    for (const line of t.split('\n')) {
      const i = line.indexOf('=')
      if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1).trim()
    }
    return env
  }
  const add = async (): Promise<void> => {
    const r = await window.api.mcp.add({
      name: form.name.trim(),
      command: form.command.trim(),
      args: form.args.split(/\s+/).filter(Boolean),
      env: parseEnv(form.env)
    })
    if (!r.ok) return setError(r.error ?? tr('خطأ', 'Error'))
    setDone(true)
  }
  return (
    <Modal title={tr('إضافة موصّل', 'Add Connector')} onClose={onClose}>
      {done ? (
        <div className="space-y-3">
          <p className="text-sm text-success">{tr(`انضاف الموصّل «${form.name.trim()}».`, `Added connector "${form.name.trim()}".`)}</p>
          <p className="text-xs text-muted">
            {tr('بتلاقيه بالإضافات ← MCP Servers، من هناك بتفعّله وبتختبره.', 'You will find it under Plugins → MCP Servers, where you can enable and test it.')}
          </p>
          <div className="flex justify-end">
            <button className={primaryBtn} onClick={onClose}>{tr('تمام', 'Done')}</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted">
            {tr(
              'موصّل محلي (سيرفر MCP): الأمر + الوسائط + متغيرات البيئة، مثل claude_desktop_config.json. الموصّلات يلي بتتطلب رابط عن بعد (URL) ما بتنضاف من هون لسا.',
              'Local connector (MCP server): command + args + env, like claude_desktop_config.json. Remote URL connectors cannot be added here yet.'
            )}
          </p>
          <input dir="ltr" className={inputCls} placeholder="Name (e.g. notion)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input dir="ltr" className={inputCls} placeholder="Command (e.g. npx)" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} />
          <input dir="ltr" className={inputCls} placeholder="Args (e.g. -y @modelcontextprotocol/server-memory)" value={form.args} onChange={(e) => setForm({ ...form, args: e.target.value })} />
          <textarea dir="ltr" rows={3} className={inputCls + ' font-mono'} placeholder={tr('Env (KEY=value، سطر لكل متغير)', 'Env (KEY=value, one per line)')} value={form.env} onChange={(e) => setForm({ ...form, env: e.target.value })} />
          {error && <p className="text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className={ghostBtn} onClick={onClose}>{tr('إلغاء', 'Cancel')}</button>
            <button className={primaryBtn} disabled={!form.name.trim() || !form.command.trim()} onClick={() => void add()}>{tr('حفظ', 'Save')}</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

export function AccountsPanel() {
  const { tr } = useLang()
  const [defs, setDefs] = useState<Def[] | null>(null)
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [cat, setCat] = useState('all')
  const [live, setLive] = useState<Record<string, boolean>>({})
  const onState = useCallback((id: string, c: boolean): void => setLive((p) => (p[id] === c ? p : { ...p, [id]: c })), [])
  const [interests, setInterests] = useState<string[]>([])
  const [editInterests, setEditInterests] = useState(false)
  const chk = useFullCheck('connectors')
  const loadPrefs = (): void => void window.api.prefs.get().then((p) => setInterests(p.interests))
  useEffect(() => {
    void window.api.connectors.list().then(setDefs)
    loadPrefs()
  }, [])
  const sug = new Set(interests.flatMap((i) => INTEREST_CATS[i] ?? []))
  const catOk = (c: string): boolean => cat === 'all' || (cat === 'suggested' ? sug.has(c) : cat === c)
  const match = (d: Def): boolean => !q.trim() || (d.title + ' ' + d.subtitle + ' ' + d.id).toLowerCase().includes(q.trim().toLowerCase())
  const showGoogle = (!q.trim() || 'google gmail calendar drive'.includes(q.trim().toLowerCase())) && catOk('office')
  const bySug = (a: Def, b: Def): number => Number(sug.has(b.cat)) - Number(sug.has(a.cat))
  const accounts = (defs ?? []).filter((d) => d.group === 'accounts' && match(d) && catOk(d.cat)).sort(bySug)
  const device = (defs ?? []).filter((d) => d.group === 'device' && match(d) && catOk(d.cat)).sort(bySug)
  return (
    <section className="mb-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{tr('الموصلات', 'Connectors')}</h3>
        <div className="flex gap-2">
          <CheckButton c={chk} />
          <button className={primaryBtn + ' flex items-center gap-1'} onClick={() => setAdding(true)}>
            <Plus size={16} /> {tr('إضافة موصّل', 'Add Connector')}
          </button>
        </div>
      </div>
      <CheckPanel c={chk} />
      {editInterests && <InterestsModal initial={interests} onDone={() => { setEditInterests(false); loadPrefs() }} />}
      {adding && <AddConnectorModal onClose={() => setAdding(false)} />}
      <p className="mb-3 text-xs text-muted">
        {tr(
          'دوس «اتصل» على أي خدمة، سجّل الدخول بالمتصفح، وخلص. التطبيق ما بيشوف كلمة السر، وأي إجراء بيغيّر ببياناتك بيطلب موافقتك أول.',
          'Click "Connect" on any service, sign in through the browser, and you are set. The app never sees your password, and any action modifying your data asks for your approval first.'
        )}
      </p>
      {defs && (() => {
        const total = defs.length
        const on = defs.filter((d) => (live[d.id] ?? d.connected)).length
        return (
          <div className="mb-3 flex items-center gap-3 rounded-card border border-outline bg-surface2 px-3 py-2 text-xs">
            <span className="font-medium">{tr(`${on} من ${total} موصّل متصل`, `${on} of ${total} connectors connected`)}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-outline">
              <span className="block h-full rounded-full bg-success" style={{ width: `${total ? Math.round((on / total) * 100) : 0}%` }} />
            </span>
            <span className="text-muted">{tr('زر «فحص كامل» فوق بيختبرهم كلهم مرة وحدة', '"Full Check" above tests them all at once')}</span>
          </div>
        )
      })()}
      <input className={inputCls + ' mb-3'} placeholder={tr('دوّر على موصّل…', 'Search connectors…')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[
          ['all', tr('الكل', 'All')],
          ...(interests.length ? [['suggested', tr('⭐ مقترحة لك', '⭐ Suggested for you')]] : []),
          ...Object.entries(CAT_LABEL).map(([id, lbl]) => [id, tr(lbl.ar, lbl.en)])
        ].map(([id, label]) => (
          <button key={id} onClick={() => setCat(id)} className={'rounded-full px-3 py-1 text-xs ' + (cat === id ? 'bg-primary text-white' : 'border border-outline hover:bg-surface2')}>
            {label}
          </button>
        ))}
        <button className="ms-auto text-xs text-primary hover:underline" onClick={() => setEditInterests(true)}>
          {tr('غيّر اهتماماتي', 'Change my interests')}
        </button>
      </div>
      {(showGoogle || accounts.length > 0) && (
        <>
          <h4 className="mb-2 text-sm font-semibold text-muted">{tr('حسابات (تسجيل دخول)', 'Accounts (Sign-in)')}</h4>
          <div className="mb-5 grid gap-3">
            {showGoogle && <GoogleCard />}
            {accounts.map((d) => (
              <ServiceCard key={d.id} def={d} suggested={sug.has(d.cat)} onState={onState} />
            ))}
          </div>
        </>
      )}
      {device.length > 0 && (
        <>
          <h4 className="mb-2 text-sm font-semibold text-muted">{tr('أدوات الجهاز', 'Device Tools')}</h4>
          <div className="grid gap-3">
            {device.map((d) => (
              <ServiceCard key={d.id} def={d} suggested={sug.has(d.cat)} onState={onState} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
