import type { ReactElement } from 'react'
import { Modal, ghostBtn, inputCls, primaryBtn } from '../components/ui'
import { useLang } from '../language-context'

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
  const { tr } = useLang()
  return (
    <Modal
      title={
        projectName
          ? tr(`تعليمات التحضير الصباحي — ${projectName}`, `Morning Prep Instructions — ${projectName}`)
          : tr('تعليمات التحضير الصباحي (عام)', 'Morning Prep Instructions (General)')
      }
      onClose={onClose}
    >
      <div className="space-y-3 text-xs">
        <p className="text-muted">
          {tr(
            'اكتب شو بدك الفريق يجهّزه تلقائياً كل صبح قبل ما تدخل الاجتماع. رح يتسجّل بالذاكرة المشتركة لكل الوكلاء الأربعة بهالمشروع.',
            'Write what you want the team to prepare automatically every morning before you join the meeting. It will be saved to shared memory for all four agents in this project.'
          )}
        </p>
        <textarea
          rows={5}
          value={instructions}
          onChange={(e) => onInstructionsChange(e.target.value)}
          placeholder={tr(
            'مثال: افحص إيميلات مجلد Work، قارنها بمواعيد اليوم بالتقويم، وإذا ما وصل رد من العميل خلّي المحرّر يجهّز مسودة متابعة وخطة بديلة.',
            'Example: Check emails in the Work folder, compare them with today’s calendar events, and if the client hasn’t replied, have the Editor draft a follow-up and a fallback plan.'
          )}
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
            {tr('تشغيل التحضير التلقائي يومياً بالخلفية', 'Run automatic prep daily in the background')}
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
            {tr('إلغاء', 'Cancel')}
          </button>
          <button type="button" onClick={() => void onSave()} className={primaryBtn}>
            {tr('حفظ التعليمات', 'Save Instructions')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
