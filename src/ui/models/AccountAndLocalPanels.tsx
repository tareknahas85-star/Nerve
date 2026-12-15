import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Trash2 } from 'lucide-react'
import { askConfirm } from '../components/confirm-bus'
import { Chip, Modal, cardCls, ghostBtn, inputCls, primaryBtn } from '../components/ui'
import { curateModels } from '../../core/model-curator'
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
    setMsg({ ok: r.ok, text: r.ok ? (r.message ?? okText) : '✗ ' + (r.error ?? r.message ?? 'فشل') })
    refresh()
    if (r.ok && (key === 'login' || key === 'test')) onChanged()
  }
  return (
    <div className={cardCls + ' mb-4 space-y-3 p-4'}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">الدخول بحساب غوغل (بدون مفتاح)</h3>
        <Chip>{st?.client ? 'العميل محفوظ' : 'ما في عميل'}</Chip>
        <Chip>{st?.connected ? 'متصل ✓' : 'مش متصل'}</Chip>
      </div>
      <p className="text-xs text-muted">
        بتسجّل دخول بحسابك وبتستعمل Gemini من حصة حسابك. بتحتاج Desktop client من مشروعك على Google Cloud (مرة وحدة). المفتاح اللي فوق بيضل شغّال متل ما هو.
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
                  'انحفظ العميل'
                )
              }
            >
              احفظ
            </button>
            <button className={ghostBtn + ' border border-outline'} disabled={!!busy} onClick={() => void run('file', () => window.api.gauth.importFile(), 'انحفظ العميل من الملف')}>
              استورد ملف client_secret.json
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button className={primaryBtn} disabled={!!busy} onClick={() => void run('login', () => window.api.gauth.login(wide), 'تمام، انربط الحساب')}>
              {busy === 'login' ? 'بانتظار موافقتك بالمتصفح…' : st.connected ? 'سجّل دخول من جديد' : 'سجّل دخول بحساب غوغل'}
            </button>
            <button className={ghostBtn + ' border border-outline'} disabled={!!busy || !st.connected} onClick={() => void run('test', () => window.api.gauth.test(), 'اشتغل')}>
              {busy === 'test' ? 'عم أجرّب…' : 'اختبار'}
            </button>
            <button
              className={ghostBtn + ' border border-outline'}
              disabled={!!busy || !st.connected}
              onClick={async () => {
                setBusy('list')
                const r = await window.api.gauth.list()
                setBusy('')
                if (!r.ok) return setMsg({ ok: false, text: '✗ ' + (r.error ?? 'فشل') })
                const rec = curateModels(r.models).recommended.filter((x) => !x.added).map((x) => x.id)
                setList({ list: r.models, sel: new Set(rec) })
              }}
            >
              {busy === 'list' ? 'عم أجلب…' : 'اسحب الموديلات'}
            </button>
            {st.connected && (
              <button className={ghostBtn + ' border border-outline'} disabled={!!busy} onClick={() => void run('out', () => window.api.gauth.logout().then((r) => ({ ok: r.ok })), 'انفصل')}>
                قطع
              </button>
            )}
            <button
              className={ghostBtn + ' border border-outline'}
              disabled={!!busy}
              onClick={() => void run('reset', () => window.api.gauth.saveClient('', ''), 'انمسح العميل، حط الجديد')}
              title="غيّر الـ Client ID والـ Secret"
            >
              غيّر العميل
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} />
            صلاحية أوسع (cloud-platform): فعّلها بس إذا الاختبار قال إنو الصلاحية ما كفت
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
        <Modal title="موديلات Gemini (حساب غوغل)" onClose={() => setList(null)}>
          <div className="space-y-3">
            <p className="text-xs text-muted">النخبة مقترحة تلقائياً بالأعلى ({list.list.length} متوفر).</p>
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
                إلغاء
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
                ضيف المحدد ({list.sel.size})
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
      setMsg(ok ? '✓ Ollama اشتغل' : '✗ ما قدرت شغّله، تأكد إنه مثبّت')
    })
  const pull = (name: string): Promise<void> =>
    run('pull:' + name, async () => {
      const r = await window.api.models.ollama.pull(name)
      setMsg(r.ok ? '✓ تم تحميل ' + name : '✗ ' + (r.error ?? 'فشل التحميل'))
    })
  const del = (name: string): Promise<void> =>
    run('del:' + name, async () => {
      if (!(await askConfirm(`بدك تحذف ${name} من الجهاز؟`))) return
      const r = await window.api.models.ollama.delete(name)
      setMsg(r.ok ? '✓ تم حذف ' + name : '✗ ' + (r.error ?? 'فشل الحذف'))
    })

  if (!st) return null
  const notice = msg && <p className={'text-xs ' + (msg.startsWith('✗') ? 'text-danger' : 'text-success')}>{msg}</p>

  // Case 1: Ollama is not installed. Open the official page, never download silently.
  if (st.state === 'missing') {
    return (
      <div className={cardCls + ' mb-4 space-y-2'}>
        <p className="text-sm">Ollama مش مثبّت على جهازك.</p>
        <div className="flex flex-wrap gap-2">
          <button className={ghostBtn} onClick={() => void window.api.models.ollama.openDownload()}>
            تنزيل Ollama
          </button>
          <button className={ghostBtn} onClick={() => void refresh()}>
            ثبّته، افحص الآن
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
        <p className="text-sm">Ollama مثبّت بس مش شغّال.</p>
        <div className="flex flex-wrap gap-2">
          <button className={ghostBtn} disabled={busy !== null} onClick={() => void start()}>
            {busy === 'start' ? 'عم شغّل…' : 'شغّل Ollama'}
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
        <span className="text-sm font-semibold text-success">Ollama شغّال</span>
        <button className={ghostBtn} disabled={busy !== null} onClick={() => void refresh()}>
          فحص
        </button>
      </div>

      <div className="space-y-1">
        <div className="text-xs text-muted">موديل المحادثة الخفيفة (تحية، تاريخ، طقس)</div>
        <select
          dir="ltr"
          className="w-full rounded-md border border-border bg-transparent px-2 py-1 font-mono text-xs"
          value={st.chatModel === 'auto' || (st.chatModel && st.models.includes(st.chatModel)) ? st.chatModel! : ''}
          disabled={busy !== null}
          onChange={(e) => void window.api.models.ollama.setChatModel(e.target.value || null).then(() => refresh())}
        >
          <option value="">بدون محلي: أول موديل مجاني شغّال (الافتراضي)</option>
          <option value="auto">تلقائي: البرنامج بيقيس وبيختار الأسرع من موديلاتك</option>
          {st.models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted">
          الموديلات المحلية الصغيرة (1–2B) أضعف بالعربي وبتغلط بالمعلومات، وممكن تتأخر على كرت صغير. إذا فعّلت محلي وكان بطيء أو رد غلط، البرنامج بيكمل لأول موديل مجاني تلقائياً.
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-xs text-muted">تحميل موديل</div>
        <div className="flex flex-wrap gap-2">
          <input
            dir="ltr"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="مثال: qwen3:1.7b"
            className="min-w-[12rem] flex-1 rounded-md border border-border bg-transparent px-2 py-1 font-mono text-xs"
          />
          <button className={ghostBtn} disabled={busy !== null || !custom.trim()} onClick={() => void pull(custom.trim())}>
            تحميل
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
        <div className="text-xs text-muted">الموديلات المحمّلة على جهازك</div>
        {st.models.length === 0 ? (
          <p className="text-xs text-muted">ما في موديلات محمّلة بعد.</p>
        ) : (
          <ul className="space-y-1">
            {st.models.map((name) => (
              <li key={name} className="flex items-center gap-3">
                <button className={ghostBtn + ' text-danger'} aria-label={`حذف ${name}`} disabled={busy !== null} onClick={() => void del(name)}>
                  <Trash2 size={14} />
                </button>
                <span dir="ltr" className="truncate font-mono text-xs text-success">
                  {name}
                </span>
                <Chip cls="bg-success/15 text-success">محلي</Chip>
              </li>
            ))}
          </ul>
        )}
      </div>
      {notice}
    </div>
  )
}
