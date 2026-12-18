import { useState, type ReactElement } from 'react'
import type { CustomModelInfo } from '../../preload/index.d'
import { cardCls } from '../components/ui'
import { useLang } from '../language-context'

// شرح نظام الحساب المزدوج + المفاتيح: حساب اشتراك أساسي (Claude / ChatGPT / Google) + مفاتيح API إضافية.
export function KeysNotice(): ReactElement {
  const { tr, isEn } = useLang()
  return (
    <div className={`${cardCls} mb-4 space-y-2 p-4 text-[12px] leading-6`}>
      <div className="font-semibold">{tr('نظام الحساب المزدوج والمفاتيح في Nerve', 'Dual account & API keys system in Nerve')}</div>
      <ul className="list-disc space-y-1 ps-5">
        <li>
          {isEn ? (
            <>
              <b>1. Primary accounts (subscription sign-in):</b> For <b>Claude</b>, <b>ChatGPT</b>, and <b>Google Gemini</b> — use your weekly or monthly subscription quota directly without spending API credit.
            </>
          ) : (
            <>
              <b>١. الحسابات الأساسية (تسجيل دخول بالاشتراك):</b> لـ <b>Claude</b> و<b>ChatGPT</b> و<b>Google Gemini</b> — للاستفادة من رصيد اشتراكك الأسبوعي أو الشهري مباشرة بدون صرف رصيد API.
            </>
          )}
        </li>
        <li>
          {isEn ? (
            <>
              <b>2. Additional API key accounts:</b> You can add an API key alongside each provider&apos;s primary account, or use keys from OpenRouter, NVIDIA, and APInex.
            </>
          ) : (
            <>
              <b>٢. حسابات المفاتيح الإضافية (API Keys):</b> يمكنك وضع مفتاح API بجانب الحساب الأساسي لكل مزوّد، أو استخدام مفاتيح OpenRouter وNVIDIA وAPInex.
            </>
          )}
        </li>
      </ul>
    </div>
  )
}

// Manual price (USD per 1M tokens) for a custom model; empty = use the built-in table (Gemini...) or OpenRouter's price.
export function PriceRow({ m, onSaved }: { m: CustomModelInfo; onSaved: () => void }): ReactElement {
  const { tr } = useLang()
  const [pin, setPin] = useState(m.priceIn !== undefined ? String(m.priceIn) : '')
  const [pout, setPout] = useState(m.priceOut !== undefined ? String(m.priceOut) : '')
  const auto = m.autoPrice
  const cls = 'w-16 rounded-lg border border-outline bg-surface px-2 py-0.5 text-xs'
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>{tr('سعر $ لكل مليون توكن:', 'Price ($ per 1M tokens):')}</span>
      <label className="flex items-center gap-1">
        {tr('دخل', 'In')} <input dir="ltr" className={cls} value={pin} placeholder={auto ? String(auto.in) : '—'} onChange={(e) => setPin(e.target.value)} />
      </label>
      <label className="flex items-center gap-1">
        {tr('خرج', 'Out')} <input dir="ltr" className={cls} value={pout} placeholder={auto ? String(auto.out) : '—'} onChange={(e) => setPout(e.target.value)} />
      </label>
      <button
        className="rounded-full border border-outline px-2 py-0.5 text-primary hover:bg-surface2"
        onClick={async () => {
          await window.api.models.setPrice(m.id, pin, pout)
          onSaved()
        }}
      >
        {tr('حفظ', 'Save')}
      </button>
      {m.priceIn === undefined && auto && <span>{tr('(تلقائي من أسعار Google)', '(Auto from Google pricing)')}</span>}
      {m.priceIn === undefined && !auto && <span>{tr('(بدون سعر: بتظهر «غير معروفة» بالتقرير)', '(No price: shown as "Unknown" in reports)')}</span>}
    </div>
  )
}
