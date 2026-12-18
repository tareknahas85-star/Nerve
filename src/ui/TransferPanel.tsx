import { useState } from 'react'
import { useLang } from './language-context'

type Sel = { keys: boolean; skills: boolean; memory: boolean; mcp: boolean; conversations: boolean }
const LABELS: [keyof Sel, string, string][] = [
  ['keys', 'المفاتيح والموديلات المخصصة والإعدادات (OpenRouter، Gemini، API host...)', 'Keys, custom models, and settings (OpenRouter, Gemini, API host...)'],
  ['skills', 'السكيلز', 'Skills'],
  ['memory', 'الذاكرة (العامة وذاكرة الماستر)', 'Memory (General and Master memory)'],
  ['mcp', 'سيرفرات MCP (مسارات ويندوز ما بتنفع على لينكس)', 'MCP servers (Windows paths will not work on Linux)'],
  ['conversations', 'المحادثات (كبيرة وممكن فيها محتوى مشاريع)', 'Conversations (large and may contain project content)']
]

export function TransferPanel() {
  const { tr } = useLang()
  const [sel, setSel] = useState<Sel>({ keys: true, skills: true, memory: true, mcp: false, conversations: false })
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<string>): Promise<void> => {
    setBusy(true)
    try {
      setMsg(await fn())
    } catch (e) {
      setMsg(tr('خطأ: ', 'Error: ') + (e instanceof Error ? e.message : String(e)))
    }
    setBusy(false)
  }

  return (
    <section className="mt-4 space-y-4">
      <div className="rounded-card border border-outline bg-surface p-4 shadow-card">
        <h3 className="text-base font-semibold">{tr('نقل الإعدادات بين الأجهزة (يدوي)', 'Transfer settings between devices (manual)')}</h3>
        <p className="mt-1 text-xs text-muted">
          {tr(
            'بتصدّر الإعدادات لملف واحد مشفّر بكلمة سر بتختارها (فيه مفاتيح API)، وبتفتحو على جهاز تاني (ويندوز ← Ubuntu مثلاً). ما في أي نسخ تلقائي ولا جدولة، وما بينرفع شي لأي مكان. عند الاستيراد بيتعمل نسخة .bak من الملفات اللي بتنكتب فوقها، والسكيلز الموجودة ما بتتغيّر. بعد الاستيراد سكّر البرنامج وافتحو.',
            'Exports settings to a single password-encrypted file (including API keys) that you can open on another device (e.g. Windows to Ubuntu). There is no automatic backup or scheduling, and nothing is uploaded anywhere. On import, a .bak copy is created for overwritten files, and existing skills are preserved. Restart the app after importing.'
          )}
        </p>
        <div className="mt-3 grid gap-1 text-xs">
          {LABELS.map(([k, ar, en]) => (
            <label key={k} className="flex items-center gap-2">
              <input type="checkbox" checked={sel[k]} onChange={(e) => setSel({ ...sel, [k]: e.target.checked })} />
              {tr(ar, en)}
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="password"
            dir="ltr"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder={tr('كلمة السر (6 أحرف+)', 'Password (6+ chars)')}
            className="w-52 rounded-lg border border-outline bg-bg px-3 py-1.5 outline-none focus:border-primary"
          />
          <button
            disabled={busy || pw.length < 6}
            onClick={() =>
              void run(async () => {
                const r = await window.api.transfer.export(sel, pw)
                return r.ok
                  ? tr(`انحفظ: ${r.path} (${r.files} ملف إعدادات، ${r.skills} ملف سكيل)`, `Saved: ${r.path} (${r.files} config files, ${r.skills} skill files)`)
                  : (r.error ?? tr('فشل', 'Failed'))
              })
            }
            className="rounded-full bg-primary px-3 py-1.5 text-white disabled:opacity-50"
          >
            {tr('تصدير', 'Export')}
          </button>
          <button
            disabled={busy || !pw}
            onClick={() =>
              void run(async () => {
                const r = await window.api.transfer.import(pw)
                return r.ok
                  ? tr(`تم الاستيراد: ${r.files} ملف إعدادات، ${r.skills} ملف سكيل جديد. سكّر البرنامج وافتحو.`, `Imported: ${r.files} config files, ${r.skills} new skill files. Restart the app.`)
                  : (r.error ?? tr('فشل', 'Failed'))
              })
            }
            className="rounded-full border border-outline px-3 py-1.5 hover:bg-surface2 disabled:opacity-50"
          >
            {tr('استيراد', 'Import')}
          </button>
        </div>
      </div>
      {msg && <div className="mt-2 break-all text-xs text-muted" dir="auto">{msg}</div>}
    </section>
  )
}
