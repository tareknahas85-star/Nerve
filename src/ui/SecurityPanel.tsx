import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Toggle, cardCls } from './components/ui'
import { KeyField } from './KeyField'
import { useLang } from './language-context'

// Opt-in security tools (Pwned Passwords + VirusTotal hash lookup). Off by default; never used in confidential projects.
export function SecurityPanel() {
  const { tr } = useLang()
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => {
    void window.api.prefs.get().then((p) => setOn(p.securityToolsEnabled))
  }, [])
  if (on === null) return null
  return (
    <section className={cardCls + ' mb-6 space-y-3'}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck size={16} /> {tr('فحوصات الأمان', 'Security Checks')}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {tr(
              'أداتين بتشتغلوا بس لما الطلب بيحتاجهم. (1) فحص كلمة السر بقاعدة التسريبات Have I Been Pwned: مجاني وبدون مفتاح، وبيطلع من جهازك أول 5 خانات من الـhash بس، مش كلمة السر. (2) فحص ملف على VirusTotal بالـhash قبل ما تثبّت skill أو MCP أو برنامج: الملف ما بينرفع أبداً، وبدو مفتاح VirusTotal المجاني تبعك. ممنوعين بالمشاريع السرية.',
              'Two tools that run only when a request needs them. (1) Password check against Have I Been Pwned: free and keyless—only the first 5 characters of the hash leave your device, never the password. (2) File hash lookup on VirusTotal before installing a skill, MCP, or app: the file is never uploaded, and requires your free VirusTotal API key. Both are disabled in confidential projects.'
            )}
          </p>
        </div>
        <Toggle
          checked={on}
          label={tr('تفعيل فحوصات الأمان', 'Enable security checks')}
          onChange={async () => {
            const p = await window.api.prefs.set({ securityToolsEnabled: !on })
            setOn(p.securityToolsEnabled)
          }}
        />
      </div>
      <div>
        <div className="mb-1 text-xs text-muted">
          {tr(
            'مفتاح VirusTotal (مجاني من حسابك: 4 فحوصات بالدقيقة و500 باليوم). فحص كلمات السر ما بيحتاج مفتاح.',
            'VirusTotal key (free with your account: 4 lookups/min and 500/day). Password checks do not require a key.'
          )}
        </div>
        <KeyField name="VIRUSTOTAL_API_KEY" verifyLabel={tr('جرّب المفتاح', 'Test key')} verify={() => window.api.prefs.testVirusTotal()} />
      </div>
    </section>
  )
}