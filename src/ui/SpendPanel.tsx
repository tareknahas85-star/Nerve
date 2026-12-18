import { useEffect, useState } from 'react'
import { useLang } from './language-context'

export function SpendPanel() {
  const { dir, tr } = useLang()
  const [on, setOn] = useState(true)
  useEffect(() => {
    void window.api.spend.get().then(setOn)
  }, [])
  const toggle = async (): Promise<void> => setOn(await window.api.spend.set(!on))
  return (
    <div className="mb-6 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900" dir={dir}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">{tr('مجاني بس', 'Free only')}</h3>
          <p className="mt-1 text-sm text-gray-500">
            {tr(
              'وهو مفعّل، الراوتر بيجرّب موديلات الطبقة المجانية بس، ومستحيل يمر على موديل مدفوع (رخيص أو قوي). طفّيه بس لما بدك تسمح بالمدفوع.',
              'While enabled, the router only tries free-tier models and never routes to a paid model (cheap or strong). Turn it off only when you want to allow paid models.'
            )}
          </p>
        </div>
        <button
          onClick={toggle}
          className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium text-white ${on ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}
        >
          {on ? tr('مجاني بس', 'Free only') : tr('المدفوع مسموح', 'Paid allowed')}
        </button>
      </div>
    </div>
  )
}
