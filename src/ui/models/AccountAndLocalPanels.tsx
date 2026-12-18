import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Trash2 } from 'lucide-react'
import { askConfirm } from '../components/confirm-bus'
import { Chip, Modal, cardCls, ghostBtn, inputCls, primaryBtn } from '../components/ui'
import { curateModels } from '../../core/model-curator'
import { useLang } from '../language-context'
import { CuratedChecklist } from './ProviderPanels'

export type OllamaInfo = {
  state: 'missing' | 'stopped' | 'running'
  models: string[]
  suggested: string[]
  downloadUrl: string
  chatModel: string | null
}

// 5.21.27: دخول بحساب غوغل لـ Gemini (OAuth). المفتاح فوق ما بينلمس؛ هاد طريق تاني بجنبو.
export function GoogleAccountPanel({ onChanged }: { onChanged: () => void }): ReactElement {
  const { tr } = useLang()
  const [st, setSt] = useState<{ client: boolean; connected: boolean; project: string; wide: boolean } | null>(null)
  const [id, setId] = useState('')
  const [secret, setSecret] = useState('')
  const [wide, setWide] = useState(false)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [list, setList] = useState<{ list: { id: string; added: boolean }[]; sel: Set<string> } | null>(null)
  const refresh = useCallback(() => void window.api.gauth.status().then(setSt), [])
  useEffect(() => {
    refresh()
  }, [refresh])
  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, okText: string): Promise<void> => {
    setBusy(key)
    setMsg(null)
    const r = await fn()
    setBusy('')
    setMsg({ ok: r.ok, text: r.ok ? (r.message ?? okText) : '✗ ' + (r.error ?? r.message ?? tr('فشل', 'Failed')) })
    refresh()
    if (r.ok && (key === 'login' || key === 'test')) onChanged()
  }
  return (
    <div className={cardCls + ' mb-4 space-y-3 p-4'}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{tr('الدخول بحساب غوغل (بدون مفتاح)', 'Sign in with Google account (no API key)')}</h3>
        <Chip>{st?.client ? tr('العميل محفوظ', 'Client saved') : tr('ما في عميل', 'No client')}</Chip>
        <Chip>{st?.connected ? tr('متصل ✓', 'Connected ✓') : tr('مش متصل', 'Not connected')}</Chip>
      </div>
      <p className="text-xs text-muted">
        {tr(
          'بتسجّل دخول بحسابك وبتستعمل Gemini من حصة حسابك. بتحتاج Desktop client من مشروعك على Google Cloud (مرة وحدة). المفتاح اللي فوق بيضل شغّال متل ما هو.',
          'Sign in with your Google account and use Gemini from your account quota. Requires a Desktop OAuth client from your Google Cloud project (one-time setup). Your API key above stays active as-is.'
        )}
      </p>
      {!st?.client ? (
        <div className="space-y-2">
          <input dir="ltr" className={inputCls} placeholder="Client ID (…apps.googleusercontent.com)" value={id} onChange={(e) => setId(e.target.value)} />
          <input dir="ltr" type="password" className={inputCls} placeholder="Client Secret" value={secret} onChange={(e) => setSecret(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button
              className={primaryBtn}
              disabled={!id.trim() || !secret.trim() || !!busy}
              onClick={() =>
                void run(
                  'save',
                  () =>
                    window.api.gauth.saveClient(id, secret).then((r) => {
                      if (r.ok) {
                        setId('')
                        setSecret('')
                      }
                      return r
                    }),
                  tr('انحفظ العميل', 'Client saved')
                )
              }
            >
              {tr('احفظ', 'Save')}
            </button>
            <button
              className={ghostBtn + ' border border-outline'}
              disabled={!!busy}
              onClick={() => void run('file', () => window.api.gauth.importFile(), tr('انحفظ العميل من الملف', 'Client imported from file'))}
            >
              {tr('استورد ملف client_secret.json', 'Import client_secret.json')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className={primaryBtn}
              disabled={!!busy}
              onClick={() => void run('login', () => window.api.gauth.login(wide), tr('تمام، انربط الحساب', 'Account connected'))}
            >
              {busy === 'login'
                ? tr('بانتظار موافقتك بالمتصفح…', 'Waiting for browser approval…')
                : st.connected
                  ? tr('سجّل دخول من جديد', 'Sign in again')
                  : tr('سجّل دخول بحساب غوغل', 'Sign in with Google')}
            </button>
            <button
              className={ghostBtn + ' border border-outline'}
              disabled={!!busy || !st.connected}
              onClick={() => void run('test', () => window.api.gauth.test(), tr('اشتغل', 'Working'))}
            >
              {busy === 'test' ? tr('عم أجرّب…', 'Testing…') : tr('اختبار', 'Test')}
            </button>
            <button
              className={ghostBtn + ' border border-outline'}
              disabled={!!busy || !st.connected}
              onClick={async () => {
                setBusy('list')
                const r = await window.api.gauth.list()
                setBusy('')
                if (!r.ok) return setMsg({ ok: false, text: '✗ ' + (r.error ?? tr('فشل', 'Failed')) })
                const rec = curateModels(r.models).recommended.filter((x) => !x.added).map((x) => x.id)
                setList({ list: r.models, sel: new Set(rec) })
              }}
            >
              {busy === 'list' ? tr('عم أجلب…', 'Fetching…') : tr('اسحب الموديلات', 'Pull models')}
            </button>
            {st.connected && (
              <button
                className={ghostBtn + ' border border-outline'}
                disabled={!!busy}
                onClick={() => void run('out', () => window.api.gauth.logout().then((r) => ({ ok: r.ok })), tr('انفصل', 'Disconnected'))}
              >
                {tr('قطع', 'Disconnect')}
              </button>
            )}
            <button
              className={ghostBtn + ' border border-outline'}
              disabled={!!busy}
              onClick={() => void run('reset', () => window.api.gauth.saveClient('', ''), tr('انمسح العميل، حط الجديد', 'Client cleared, enter a new one'))}
              title={tr('غيّر الـ Client ID والـ Secret', 'Change Client ID & Secret')}
            >
              {tr('غيّر العميل', 'Change client')}
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} />
            {tr('صلاحية أوسع (cloud-platform): فعّلها بس إذا الاختبار قال إنو الصلاحية ما كفت', 'Broader scope (cloud-platform): enable only if testing says permissions are insufficient')}
          </label>
          {st.project && (
            <p className="text-xs text-muted" dir="ltr">
              project number: {st.project}
            </p>
          )}
        </div>
      )}
      {msg && <p className={'text-xs ' + (msg.ok ? 'text-success' : 'text-danger')}>{msg.text}</p>}
      {list && (
        <Modal title={tr('موديلات Gemini (حساب غوغل)', 'Gemini models (Google account)')} onClose={() => setList(null)}>
          <div className="space-y-3">
            <p className="text-xs text-muted">{tr(`النخبة مقترحة تلقائياً بالأعلى (${list.list.length} متوفر).`, `Top picks are pre-selected above (${list.list.length} available).`)}</p>
            <CuratedChecklist
              items={list.list}
              sel={list.sel}
              onToggle={(itemId, checked) => {
                const s2 = new Set(list.sel)
                if (checked) s2.add(itemId)
                else s2.delete(itemId)
                setList({ ...list, sel: s2 })
              }}
            />
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setList(null)}>
                {tr('إلغاء', 'Cancel')}
              </button>
              <button
                className={primaryBtn}
                disabled={!list.sel.size}
                onClick={async () => {
                  await window.api.gauth.import([...list.sel])
                  setList(null)
                  onChanged()
                }}
              >
                {tr(`ضيف المحدد (${list.sel.size})`, `Add selected (${list.sel.size})`)}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

// Manages Ollama from inside the app: detect, start, download and delete models.
export function OllamaPanel({ onChanged }: { onChanged: () => void }): ReactElement | null {
  const { tr, dir } = useLang()
  const [st, setSt] = useState<OllamaInfo | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [prog, setProg] = useState<{ model: string; status: string; percent: number } | null>(null)
  const [custom, setCustom] = useState('')
  const refresh = useCallback(async (): Promise<void> => {
    setSt(await window.api.models.ollama.status())
  }, [])
  useEffect(() => {
    let alive = true
    void window.api.models.ollama.status().then((s) => {
      if (alive) setSt(s)
    })
    const off = window.api.models.ollama.onProgress((p) => setProg(p))
    return () => {
      alive = false
      off()
    }
  }, [])

  const run = async (key: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(key)
    setMsg('')
    try {
      await fn()
    } finally {
      setBusy(null)
      setProg(null)
    }
    await refresh()
    onChanged()
  }
  const start = (): Promise<void> =>
    run('start', async () => {
      const ok = await window.api.models.ollama.start()
      setMsg(ok ? tr('✓ Ollama اشتغل', '✓ Ollama started') : tr('✗ ما قدرت شغّله، تأكد إنه مثبّت', '✗ Could not start Ollama, make sure it is installed'))
    })
  const pull = (name: string): Promise<void> =>
    run('pull:' + name, async () => {
      const r = await window.api.models.ollama.pull(name)
      setMsg(r.ok ? tr('✓ تم تحميل ' + name, '✓ Downloaded ' + name) : '✗ ' + (r.error ?? tr('فشل التحميل', 'Download failed')))
    })
  const del = (name: string): Promise<void> =>
    run('del:' + name, async () => {
      if (!(await askConfirm(tr(`بدك تحذف ${name} من الجهاز؟`, `Delete ${name} from this device?`)))) return
      const r = await window.api.models.ollama.delete(name)
      setMsg(r.ok ? tr('✓ تم حذف ' + name, '✓ Deleted ' + name) : '✗ ' + (r.error ?? tr('فشل الحذف', 'Delete failed')))
    })

  if (!st) return null
  const notice = msg && <p className={'text-xs ' + (msg.startsWith('✗') ? 'text-danger' : 'text-success')}>{msg}</p>

  // Case 1: Ollama is not installed. Open the official page, never download silently.
  if (st.state === 'missing') {
    return (
      <div className={cardCls + ' mb-4 space-y-2'}>
        <p className="text-sm">{tr('Ollama مش مثبّت على جهازك.', 'Ollama is not installed on your device.')}</p>
        <div className="flex flex-wrap gap-2">
          <button className={ghostBtn} onClick={() => void window.api.models.ollama.openDownload()}>
            {tr('تنزيل Ollama', 'Download Ollama')}
          </button>
          <button className={ghostBtn} onClick={() => void refresh()}>
            {tr('ثبّته، افحص الآن', 'Installed it, check now')}
          </button>
        </div>
        {notice}
      </div>
    )
  }

  // Case 2: installed but not running.
  if (st.state === 'stopped') {
    return (
      <div className={cardCls + ' mb-4 space-y-2'}>
        <p className="text-sm">{tr('Ollama مثبّت بس مش شغّال.', 'Ollama is installed but not running.')}</p>
        <div className="flex flex-wrap gap-2">
          <button className={ghostBtn} disabled={busy !== null} onClick={() => void start()}>
            {busy === 'start' ? tr('عم شغّل…', 'Starting…') : tr('شغّل Ollama', 'Start Ollama')}
          </button>
        </div>
        {notice}
      </div>
    )
  }

  // Case 3: running. Download, delete, and list installed models.
  const installed = new Set(st.models)
  return (
    <div className={cardCls + ' mb-4 space-y-4'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-success">{tr('Ollama شغّال', 'Ollama is running')}</span>
        <button className={ghostBtn} disabled={busy !== null} onClick={() => void refresh()}>
          {tr('فحص', 'Check')}
        </button>
      </div>

      <div className="space-y-1">
        <div className="text-xs text-muted">{tr('موديل المحادثة الخفيفة (تحية، تاريخ، طقس)', 'Light chat model (greetings, dates, weather)')}</div>
        <select
          dir={dir}
          className="w-full rounded-md border border-border bg-transparent px-2 py-1 font-mono text-xs"
          value={st.chatModel === 'auto' || (st.chatModel && st.models.includes(st.chatModel)) ? st.chatModel! : ''}
          disabled={busy !== null}
          onChange={(e) => void window.api.models.ollama.setChatModel(e.target.value || null).then(() => refresh())}
        >
          <option value="">{tr('بدون محلي: أول موديل مجاني شغّال (الافتراضي)', 'No local: first working free model (default)')}</option>
          <option value="auto">{tr('تلقائي: البرنامج بيقيس وبيختار الأسرع من موديلاتك', 'Auto: benchmark and pick the fastest of your models')}</option>
          {st.models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted">
          {tr(
            'الموديلات المحلية الصغيرة (1–2B) أضعف بالعربي وبتغلط بالمعلومات، وممكن تتأخر على كرت صغير. إذا فعّلت محلي وكان بطيء أو رد غلط، البرنامج بيكمل لأول موديل مجاني تلقائياً.',
            'Small local models (1–2B) are weaker in Arabic, prone to factual mistakes, and can be slow on low-VRAM GPUs. If enabled and slow or inaccurate, Nerve automatically falls back to the first free cloud model.'
          )}
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-xs text-muted">{tr('تحميل موديل', 'Download model')}</div>
        <div className="flex flex-wrap gap-2">
          <input
            dir="ltr"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={tr('مثال: qwen3:1.7b', 'e.g. qwen3:1.7b')}
            className="min-w-[12rem] flex-1 rounded-md border border-border bg-transparent px-2 py-1 font-mono text-xs"
          />
          <button className={ghostBtn} disabled={busy !== null || !custom.trim()} onClick={() => void pull(custom.trim())}>
            {tr('تحميل', 'Download')}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {st.suggested.map((s) => (
            <button key={s} dir="ltr" className={ghostBtn + ' font-mono text-xs'} disabled={busy !== null || installed.has(s)} onClick={() => void pull(s)}>
              {installed.has(s) ? s + ' ✓' : s}
            </button>
          ))}
        </div>
      </div>

      {prog && (
        <div className="space-y-1">
          <div dir="ltr" className="text-xs text-muted">
            {prog.model} · {prog.status} · {prog.percent}%
          </div>
          <div className="h-2 w-full overflow-hidden rounded bg-surface-2">
            <div className="h-full bg-success transition-all" style={{ width: prog.percent + '%' }} />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="text-xs text-muted">{tr('الموديلات المحمّلة على جهازك', 'Models downloaded on your device')}</div>
        {st.models.length === 0 ? (
          <p className="text-xs text-muted">{tr('ما في موديلات محمّلة بعد.', 'No models downloaded yet.')}</p>
        ) : (
          <ul className="space-y-1">
            {st.models.map((name) => (
              <li key={name} className="flex items-center gap-3">
                <button className={ghostBtn + ' text-danger'} aria-label={tr(`حذف ${name}`, `Delete ${name}`)} disabled={busy !== null} onClick={() => void del(name)}>
                  <Trash2 size={14} />
                </button>
                <span dir="ltr" className="truncate font-mono text-xs text-success">
                  {name}
                </span>
                <Chip cls="bg-success/15 text-success">{tr('محلي', 'Local')}</Chip>
              </li>
            ))}
          </ul>
        )}
      </div>
      {notice}
    </div>
  )
}
