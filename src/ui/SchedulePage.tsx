import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { askConfirm } from './components/confirm-bus'
import { Clock, Loader2, Play, Plus, Trash2 } from 'lucide-react'
import type { ProjectInfo, ScheduleInfo } from '../preload/index.d'
import { Chip, Empty, Modal, PageShell, Toggle, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { Markdown } from './Markdown'
import { FileChips } from './FileChips'
import { useLang } from './language-context'

const DAYS_AR = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const blank = { name: '', prompt: '', projectId: '', mode: 'auto' as 'auto' | 'free', kind: 'daily' as ScheduleInfo['kind'], time: '12:00', days: [] as number[], everyMin: 60, tz: '', runAt: '' }

function when(t: ScheduleInfo, isEn: boolean): string {
  const zone = t.tz ? ` (${t.tz})` : ''
  if (t.kind === 'once') {
    return isEn
      ? `Once: ${t.runAt ? new Date(t.runAt).toLocaleString('en-US') : '-'}`
      : `مرة وحدة: ${t.runAt ? new Date(t.runAt).toLocaleString('ar') : '-'}`
  }
  if (t.kind === 'interval') {
    return isEn
      ? `Every ${t.everyMin >= 60 && t.everyMin % 60 === 0 ? t.everyMin / 60 + ' h' : t.everyMin + ' min'}`
      : `كل ${t.everyMin >= 60 && t.everyMin % 60 === 0 ? t.everyMin / 60 + ' ساعة' : t.everyMin + ' دقيقة'}`
  }
  if (t.kind === 'weekly') {
    return isEn
      ? `Every ${t.days.map((d) => DAYS_EN[d]).join(', ')} at ${t.time}${zone}`
      : `كل ${t.days.map((d) => DAYS_AR[d]).join('، ')} الساعة ${t.time}${zone}`
  }
  return isEn ? `Daily at ${t.time}${zone}` : `كل يوم الساعة ${t.time}${zone}`
}

export function SchedulePage({ onOpenConv }: { onOpenConv?: (id: string) => void } = {}): ReactElement {
  const { isEn, tr } = useLang()
  const daysList = isEn ? DAYS_EN : DAYS_AR
  const [tasks, setTasks] = useState<ScheduleInfo[]>([])
  const [running, setRunning] = useState<string[]>([])
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(blank)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const r = await window.api.schedules.list()
    setTasks(r.tasks)
    setRunning(r.running)
  }, [])
  useEffect(() => {
    let alive = true
    const sync = (): void => {
      void window.api.schedules.list().then((r) => {
        if (!alive) return
        setTasks(r.tasks)
        setRunning(r.running)
      })
    }
    sync()
    void window.api.projects.list().then((d) => {
      if (alive) setProjects(d.projects)
    })
    const t = setInterval(sync, 4000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const save = async (): Promise<void> => {
    if (form.kind === 'once' && !form.runAt) return setError(tr('اختار التاريخ والوقت', 'Choose date and time'))
    const runAt = form.kind === 'once' ? new Date(form.runAt).getTime() : undefined
    const r = await window.api.schedules.add({ ...form, projectId: form.projectId || null, runAt })
    if (!r.ok) return setError(r.error ?? tr('خطأ', 'Error'))
    setAdding(false)
    setForm(blank)
    setError('')
    void load()
  }

  return (
    <PageShell
      title={tr('المهام المجدولة', 'Scheduled Tasks')}
      subtitle={tr(
        'اعطيه أمر مرة وحدة وهو بينفذو بالوقت اللي بتحدده (مثلاً كل يوم 12 الضهر). البرنامج لازم يكون شغّال (حتى لو مصغّر بجنب الساعة)؛ إذا كان مسكّر وقت الموعد بينفذ المهمة أول ما ينفتح (خلال 12 ساعة).',
        'Give it a prompt once and it runs at the time you set (e.g., daily at 12 PM). The app must be running (even minimized to tray); if closed at the scheduled time, it runs as soon as it opens (within 12 hours).'
      )}
      action={
        <button className={primaryBtn + ' flex items-center gap-1'} onClick={() => setAdding(true)}>
          <Plus size={16} /> {tr('مهمة جديدة', 'New Task')}
        </button>
      }
    >
      {tasks.length === 0 ? (
        <Empty text={tr('ما في مهام مجدولة - ضيف أول مهمة', 'No scheduled tasks — add your first task')} />
      ) : (
        <div className="space-y-2">
          {tasks.map((t) => {
            const isRun = running.includes(t.id) || t.lastStatus === 'running'
            const proj = projects.find((p) => p.id === t.projectId)
            return (
              <div key={t.id} className={cardCls}>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Clock size={14} className="text-muted" />
                      <span className="font-semibold">{t.name}</span>
                      <Chip cls="bg-primary/15 text-primary">{when(t, isEn)}</Chip>
                      {proj && <Chip cls="bg-surface2 text-fg">{proj.name}</Chip>}
                      <Chip cls="bg-surface2 text-fg">{t.mode === 'free' ? tr('مجاني', 'Free') : tr('تلقائي', 'Auto')}</Chip>
                      {isRun && (
                        <Chip cls="bg-warning/20 text-warning">
                          <Loader2 size={12} className="animate-spin" /> {tr('عم ينفّذ', 'Running')}
                        </Chip>
                      )}
                      {!isRun && t.lastStatus === 'ok' && <Chip cls="bg-success/15 text-success">{tr('آخر تنفيذ نجح', 'Last run succeeded')}</Chip>}
                      {!isRun && t.lastStatus === 'failed' && <Chip cls="bg-danger/15 text-danger">{tr('آخر تنفيذ فشل', 'Last run failed')}</Chip>}
                    </div>
                    <div className="mt-1 truncate text-xs text-muted">{t.prompt}</div>
                    {t.lastRun && <div className="text-[11px] text-muted">{tr('آخر تشغيل:', 'Last run:')} {new Date(t.lastRun).toLocaleString(isEn ? 'en-US' : 'ar')}</div>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Toggle
                      checked={t.enabled}
                      label={tr(`تفعيل ${t.name}`, `Enable ${t.name}`)}
                      onChange={async () => {
                        await window.api.schedules.update(t.id, { enabled: !t.enabled })
                        void load()
                      }}
                    />
                    <button className={ghostBtn + ' flex items-center gap-1'} disabled={isRun} onClick={async () => { await window.api.schedules.run(t.id); setTimeout(() => void load(), 500) }}>
                      <Play size={14} /> {tr('نفّذ هلأ', 'Run Now')}
                    </button>
                    <button className={ghostBtn} onClick={() => setOpen(open === t.id ? null : t.id)}>
                      {tr('النتيجة', 'Result')}
                    </button>
                    <button
                      className={ghostBtn + ' text-danger'}
                      aria-label={tr(`حذف ${t.name}`, `Delete ${t.name}`)}
                      onClick={async () => {
                        if (await askConfirm(tr(`بدك تحذف المهمة ${t.name}؟`, `Delete task ${t.name}?`), { danger: true })) {
                          await window.api.schedules.remove(t.id)
                          void load()
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                {open === t.id && (
                  <div className="mt-3 rounded-2xl border border-outline/70 bg-bg/70 p-4">
                    {t.lastResult ? (
                      <>
                        <div className="max-h-96 overflow-auto text-sm leading-relaxed text-fg">
                          <Markdown text={t.lastResult} />
                        </div>
                        <FileChips text={t.lastResult} />
                      </>
                    ) : (
                      <p className="text-xs text-muted">{tr('ما في نتيجة بعد. (النتائج كمان بتنحفظ كمحادثة بقائمة المحادثات)', 'No result yet. (Results are also saved as a conversation in the Chats list)')}</p>
                    )}
                    {t.lastConversationId && onOpenConv && (
                      <div className="mt-3 flex justify-end border-t border-outline/60 pt-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenConv(t.lastConversationId!)}
                          className="rounded-full border border-primary/35 bg-primary/15 px-3.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white"
                        >
                          {tr('💬 فتح المحادثة الكاملة', '💬 Open Full Conversation')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {adding && (
        <Modal title={tr('مهمة مجدولة جديدة', 'New Scheduled Task')} onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <input className={inputCls} placeholder={tr('اسم المهمة (مثلاً: ملخص الإيميلات)', 'Task name (e.g., Email Summary)')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <textarea rows={4} className={inputCls} placeholder={tr('شو بدك ينفّذ؟ اكتبها متل ما بتكتب بالمحادثة', 'What should it run? Write it just like a chat prompt')} value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <select className={inputCls + ' w-auto'} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as ScheduleInfo['kind'] })}>
                <option value="once">{tr('مرة وحدة', 'Once')}</option>
                <option value="daily">{tr('كل يوم', 'Daily')}</option>
                <option value="weekly">{tr('أيام محددة', 'Specific days')}</option>
                <option value="interval">{tr('كل فترة', 'Interval')}</option>
              </select>
              {form.kind === 'once' ? (
                <input type="datetime-local" dir="ltr" className={inputCls + ' w-auto'} value={form.runAt} onChange={(e) => setForm({ ...form, runAt: e.target.value })} />
              ) : form.kind !== 'interval' ? (
                <input type="time" dir="ltr" className={inputCls + ' w-auto'} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
              ) : (
                <>
                  <span>{tr('كل', 'Every')}</span>
                  <input type="number" min={5} dir="ltr" className={inputCls + ' w-24'} value={form.everyMin} onChange={(e) => setForm({ ...form, everyMin: Number(e.target.value) })} />
                  <span>{tr('دقيقة', 'minutes')}</span>
                </>
              )}
            </div>
            {form.kind !== 'interval' && (
              <input dir="ltr" className={inputCls} placeholder={tr('المنطقة الزمنية، مثلاً Asia/Riyadh (فاضي = منطقة الجهاز)', 'Timezone, e.g. Asia/Riyadh (empty = system timezone)')} value={form.tz} onChange={(e) => setForm({ ...form, tz: e.target.value })} />
            )}
            {form.kind === 'weekly' && (
              <div className="flex flex-wrap gap-1">
                {daysList.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setForm({ ...form, days: form.days.includes(i) ? form.days.filter((x) => x !== i) : [...form.days, i] })}
                    className={`rounded-full border px-3 py-1 text-xs ${form.days.includes(i) ? 'border-primary bg-primary/15 text-primary' : 'border-outline'}`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <select className={inputCls + ' w-auto'} value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">{tr('بدون مشروع', 'No project')}</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.confidential ? ' 🔒' : ''}
                  </option>
                ))}
              </select>
              <select className={inputCls + ' w-auto'} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as 'auto' | 'free' })}>
                <option value="auto">{tr('تلقائي (مع المدفوع)', 'Auto (with paid)')}</option>
                <option value="free">{tr('مجاني بس (أقوى مجاني متوفر)', 'Free only (strongest free available)')}</option>
              </select>
            </div>
            <p className="text-xs text-muted">{tr('المهمة بتشتغل بدون ما حدا يكون قدام الشاشة، فبتنفّذ مباشرة بالصلاحيات المفعّلة (التحكم بالجهاز + الموافقة التلقائية). النتيجة بتوصلك إشعار وبتنحفظ كمحادثة.', 'The task runs unattended using enabled permissions (device control + auto-approve). You get a notification and the result is saved as a conversation.')}</p>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setAdding(false)}>{tr('إلغاء', 'Cancel')}</button>
              <button className={primaryBtn} disabled={!form.name.trim() || !form.prompt.trim()} onClick={save}>{tr('حفظ', 'Save')}</button>
            </div>
          </div>
        </Modal>
      )}
    </PageShell>
  )
}
