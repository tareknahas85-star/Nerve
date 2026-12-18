import { useState } from 'react'
import { Modal, primaryBtn, ghostBtn } from './components/ui'
import { useLang } from './language-context'

const OPTIONS: { id: string; label: string; labelEn: string; hint: string; hintEn: string }[] = [
  { id: 'dev', label: 'برمجة وتطوير', labelEn: 'Coding & Development', hint: 'GitHub، Linear، تعديل ملفات', hintEn: 'GitHub, Linear, file editing' },
  { id: 'cloud', label: 'سحابة وDevOps', labelEn: 'Cloud & DevOps', hint: 'Google Cloud، Kubernetes، Terraform، Cloudflare', hintEn: 'Google Cloud, Kubernetes, Terraform, Cloudflare' },
  { id: 'office', label: 'مكتب وإدارة', labelEn: 'Office & Productivity', hint: 'Google، Microsoft 365، Notion، Dropbox', hintEn: 'Google, Microsoft 365, Notion, Dropbox' },
  { id: 'media', label: 'تصميم ووسائط', labelEn: 'Design & Media', hint: 'Canva، Miro، تفريغ صوت', hintEn: 'Canva, Miro, audio transcription' },
  { id: 'research', label: 'بحث ومعلومات', labelEn: 'Research & Info', hint: 'بحث بالنت، أتمتة متصفح', hintEn: 'Web search, browser automation' },
  { id: 'daily', label: 'حياة يومية', labelEn: 'Daily Life', hint: 'أماكن قريبة، طقس، ملفات الجهاز', hintEn: 'Nearby places, weather, local files' },
  { id: 'mail', label: 'إيميل وتواصل', labelEn: 'Email & Communication', hint: 'Gmail، Outlook، Slack', hintEn: 'Gmail, Outlook, Slack' }
]

// First-run (and "change my interests") screen. It only picks which connectors are suggested; nothing is switched on by itself
// because connecting needs the user's own sign-in or key.
export function InterestsModal({ initial = [], onDone }: { initial?: string[]; onDone: () => void }) {
  const { isEn, tr } = useLang()
  const [sel, setSel] = useState<string[]>(initial)
  const [loc, setLoc] = useState(false)
  const toggle = (id: string): void => setSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const save = async (): Promise<void> => {
    await window.api.prefs.set({ interests: sel, onboardingDone: true, ...(sel.includes('daily') && loc ? { locationEnabled: true } : {}) })
    onDone()
  }
  const skip = async (): Promise<void> => {
    await window.api.prefs.set({ onboardingDone: true })
    onDone()
  }
  return (
    <Modal title={tr('شو اللي بيهمّك؟', 'What are you interested in?')} onClose={() => void skip()}>
      <div className="space-y-3 text-sm">
        <p className="text-xs leading-relaxed text-muted">
          {tr(
            'اختار اهتماماتك ليقترح البرنامج الموصلات المناسبة بصفحة «الموصلات» (بعلامة «مقترح»). ما بيتفعّل ولا موصّل لحاله: كل واحد بدو تسجيل دخول أو مفتاح منك. وبتقدر تغيّرها بأي وقت.',
            'Choose your interests so Nerve can suggest matching connectors on the Connectors page (marked "Suggested"). No connector is enabled automatically—each requires your own sign-in or key, and you can change these anytime.'
          )}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {OPTIONS.map((o) => (
            <button
              key={o.id}
              onClick={() => toggle(o.id)}
              className={'rounded-xl border p-3 text-start ' + (sel.includes(o.id) ? 'border-primary bg-primary/10' : 'border-outline hover:bg-surface2')}
            >
              <div className="font-medium">{isEn ? o.labelEn : o.label}</div>
              <div className="text-[11px] text-muted">{isEn ? o.hintEn : o.hint}</div>
            </button>
          ))}
        </div>
        {sel.includes('daily') && (
          <label className="flex cursor-pointer items-start gap-2 text-xs">
            <input type="checkbox" className="mt-0.5" checked={loc} onChange={(e) => setLoc(e.target.checked)} />
            <span>{tr('فعّل أدوات الموقع (قريب مني / الطقس). بتقدر تطفيها من الإعدادات ← عام ← الموقع.', 'Enable location tools (Nearby / Weather). You can turn them off in Settings → General → Location.')}</span>
          </label>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button className={ghostBtn} onClick={() => void skip()}>
            {tr('تخطي', 'Skip')}
          </button>
          <button className={primaryBtn} onClick={() => void save()}>
            {tr('حفظ', 'Save')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
