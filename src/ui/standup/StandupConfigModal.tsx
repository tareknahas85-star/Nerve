import type { ReactElement } from 'react'
import { Modal, ghostBtn, inputCls, primaryBtn } from '../components/ui'

export function StandupConfigModal({
  projectName,
  instructions,
  autoPrep,
  autoTime,
  onInstructionsChange,
  onAutoPrepChange,
  onAutoTimeChange,
  onSave,
  onClose
}: {
  projectName?: string
  instructions: string
  autoPrep: boolean
  autoTime: string
  onInstructionsChange: (v: string) => void
  onAutoPrepChange: (v: boolean) => void
  onAutoTimeChange: (v: string) => void
  onSave: () => void | Promise<void>
  onClose: () => void
}): ReactElement {
  return (
    <Modal
      title={projectName ? `تعليمات التحضير الصباحي — ${projectName}` : 'تعليمات التحضير الصباحي (عام)'}
      onClose={onClose}
    >
      <div className="space-y-3 text-xs">
        <p className="text-muted">
          اكتب شو بدك الفريق يجهّزه تلقائياً كل صبح قبل ما تدخل الاجتماع. رح يتسجّل بالذاكرة المشتركة لكل الوكلاء الأربعة بهالمشروع.
        </p>
        <textarea
          rows={5}
          value={instructions}
          onChange={(e) => onInstructionsChange(e.target.value)}
          placeholder="مثال: افحص إيميلات مجلد Work، قارنها بمواعيد اليوم بالتقويم، وإذا ما وصل رد من العميل خلّي المحرّر يجهّز مسودة متابعة وخطة بديلة."
          className={inputCls}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline bg-bg/60 p-3">
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={autoPrep}
              onChange={(e) => onAutoPrepChange(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            تشغيل التحضير التلقائي يومياً بالخلفية
          </label>
          <input
            type="time"
            dir="ltr"
            disabled={!autoPrep}
            value={autoTime}
            onChange={(e) => onAutoTimeChange(e.target.value)}
            className={inputCls + ' w-auto py-1 disabled:opacity-40'}
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={ghostBtn}>
            إلغاء
          </button>
          <button type="button" onClick={() => void onSave()} className={primaryBtn}>
            حفظ التعليمات
          </button>
        </div>
      </div>
    </Modal>
  )
}
