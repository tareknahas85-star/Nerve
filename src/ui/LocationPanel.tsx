import { useEffect, useState } from 'react'
import { Loader2, MapPin } from 'lucide-react'
import { Toggle, cardCls, ghostBtn } from './components/ui'
import { useLang } from './language-context'

// Opt-in location tools (get_location + nearby_places). Off by default; never used in confidential projects.
export function LocationPanel() {
  const { tr } = useLang()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    void window.api.prefs.get().then((p) => setOn(p.locationEnabled))
  }, [])
  if (on === null) return null
  const test = async (): Promise<void> => {
    setBusy(true)
    setMsg('')
    const r = await window.api.prefs.testLocation()
    setMsg(r.ok ? `${r.source}${r.accuracyM ? tr(' · دقة ~' + r.accuracyM + ' م', ' · accuracy ~' + r.accuracyM + ' m') : ''}${r.address ? ' · ' + r.address : ''}${r.note ? ' — ' + r.note : ''}` : r.message)
    setBusy(false)
  }
  return (
    <section className={cardCls + ' mb-6 space-y-3'}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <MapPin size={16} /> {tr('الموقع', 'Location')}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {tr(
              'بيخلّي البرنامج يعرف وين إنت لما تسأل «قريب مني» أو «الطقس عندي»، وبيبحث عن الأماكن من OpenStreetMap (مجاني). بيجرّب بالترتيب: GPS الموبايل (إذا مربوط)، بعدين خدمة الموقع بويندوز (واي فاي)، وآخر شي الـIP (دقة مدينة، وبيغلط مع الـVPN). ما بيشتغل إلا لما الطلب بيحتاجو، وما بينبعت للموديل غير الإحداثيات اللازمة، وممنوع بالمشاريع السرية.',
              'Lets the app know where you are when you ask "near me" or "my weather", and searches places via OpenStreetMap (free). Tries in order: phone GPS (if linked), then Windows Location service (Wi-Fi), and finally IP (city-level accuracy, inaccurate with VPN). Only runs when a request needs it, only sends the needed coordinates to the model, and is disabled in confidential projects.'
            )}
          </p>
        </div>
        <Toggle
          checked={on}
          label={tr('تفعيل أدوات الموقع', 'Enable location tools')}
          onChange={async () => {
            const p = await window.api.prefs.set({ locationEnabled: !on })
            setOn(p.locationEnabled)
          }}
        />
      </div>
      <div className="flex items-center gap-2">
        <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} disabled={busy} onClick={() => void test()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <MapPin size={14} />} {tr('جرّب تحديد موقعي', 'Test my location')}
        </button>
        {msg && <span className="text-xs text-muted" dir="auto">{msg}</span>}
      </div>
    </section>
  )
}
