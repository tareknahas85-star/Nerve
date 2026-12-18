import { Fragment, useCallback, useEffect, useState, type ReactElement } from 'react'
import { askConfirm } from './components/confirm-bus'
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, FolderOpen, GitBranch, Lock, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import type { ConversationSummary, ProjectInfo } from '../preload/index.d'
import { Chip, Empty, PageShell, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { useLang } from './language-context'

type ProjectBriefInfo = NonNullable<Awaited<ReturnType<typeof window.api.projects.brief>>>

const PRE_MEETING_PROMPT_AR =
  'راجع STATE.md وآخر الملفات والإيميلات المرتبطة بالمشروع وأعطيني ملخص تنفيذي سريع قبل الاجتماع (أهم التحديثات، القرارات، والمهام العالقة)'
const PRE_MEETING_PROMPT_EN =
  'Review STATE.md and the latest project files and emails, and give me a quick executive pre-meeting summary (key updates, decisions, and pending tasks).'

function ProjectBriefCard({
  project,
  onOpen,
  onOpenConv
}: {
  project: ProjectInfo
  onOpen: (p: ProjectInfo) => void
  onOpenConv: (id: string) => void
}): ReactElement {
  const { isEn, tr } = useLang()
  const [brief, setBrief] = useState<ProjectBriefInfo | null>(null)
  const [loading, setLoading] = useState(true)

  const loadBrief = useCallback(async () => {
    setLoading(true)
    try {
      setBrief(await window.api.projects.brief(project.id))
    } finally {
      setLoading(false)
    }
  }, [project.id])

  useEffect(() => {
    void loadBrief()
  }, [loadBrief])

  const startMeetingBrief = (): void => {
    onOpen(project)
    const prompt = isEn ? PRE_MEETING_PROMPT_EN : PRE_MEETING_PROMPT_AR
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('nerve:open-chat', { detail: { prompt } }))
    }, 50)
  }

  return (
    <div className={cardCls + ' mb-3 space-y-3 border-secondary/35 bg-surface2/60'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <ClipboardList size={15} className="text-secondary" /> {tr('ملخص سريع للمشروع', 'Quick Project Brief')}
          </span>
          {brief?.gitBranch && (
            <Chip cls="bg-secondary/15 text-secondary border border-secondary/30">
              <GitBranch size={11} /> <span dir="ltr">{brief.gitBranch}</span>
              {brief.gitDirtyCount ? tr(` · ${brief.gitDirtyCount} تعديل`, ` · ${brief.gitDirtyCount} modified`) : ''}
            </Chip>
          )}
          {brief?.hasState && <Chip cls="bg-success/15 text-success">✓ STATE.md</Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} onClick={() => void loadBrief()} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> {tr('تحديث', 'Refresh')}
          </button>
          <button type="button" className={primaryBtn + ' flex items-center gap-1 px-3 py-1 text-xs'} onClick={startMeetingBrief}>
            <Sparkles size={12} /> {tr('🚀 جهّز ملخص قبل الاجتماع', '🚀 Prep Pre-Meeting Brief')}
          </button>
        </div>
      </div>

      {loading && !brief ? (
        <div className="text-xs text-muted">{tr('عم يقرأ حالة المشروع والملفات…', 'Reading project state and files…')}</div>
      ) : brief ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-muted">{tr('حالة المشروع (STATE.md) والمهام العالقة', 'Project State (STATE.md) & Pending Tasks')}</div>
            {brief.pendingTasks.length > 0 ? (
              <ul className="space-y-1 text-xs">
                {brief.pendingTasks.slice(0, 6).map((t, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="text-secondary">✓</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            ) : brief.stateSummary ? (
              <p className="line-clamp-4 whitespace-pre-wrap text-xs text-muted">{brief.stateSummary}</p>
            ) : (
              <p className="text-xs text-muted">{tr('ما في ملف STATE.md أو مهام معلّقة بعد.', 'No STATE.md or pending tasks yet.')}</p>
            )}
            {brief.gitLastCommit && (
              <div dir="ltr" className="truncate font-mono text-[11px] text-muted">
                commit: {brief.gitLastCommit}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-muted">{tr('أحدث الملفات والمحادثات', 'Latest Files & Conversations')}</div>
            {brief.recentFiles.length > 0 && (
              <div dir="ltr" className="space-y-0.5 text-start font-mono text-[11px] text-muted">
                {brief.recentFiles.slice(0, 4).map((f) => (
                  <div key={f.name} className="truncate">
                    📄 {f.name} · {new Date(f.mtime).toLocaleDateString(isEn ? 'en-US' : 'ar')}
                  </div>
                ))}
              </div>
            )}
            {brief.recentConvs.length > 0 && (
              <div className="space-y-1 pt-1">
                {brief.recentConvs.slice(0, 3).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenConv(c.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-outline bg-bg px-2 py-1 text-start text-[11px] hover:border-primary"
                  >
                    <span className="truncate">{c.title || tr('محادثة بدون عنوان', 'Untitled conversation')}</span>
                    <span className="shrink-0 text-muted">{tr(`${c.count} رسالة`, `${c.count} msgs`)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function ProjectsPage({ onChanged, onOpen, openIds, convs, onOpenConv, onNewInProject }: { onChanged: () => void; onOpen: (p: ProjectInfo) => void; openIds: string[]; convs: ConversationSummary[]; onOpenConv: (id: string) => void; onNewInProject: (p: ProjectInfo) => void }) {
  const { isEn, tr } = useLang()
  const [data, setData] = useState<{ projects: ProjectInfo[]; activeId: string | null }>({ projects: [], activeId: null })
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  const [view, setView] = useState<string | null>(null)
  const [files, setFiles] = useState<{ n: string; d: boolean; s?: number }[] | null>(null)
  const [q, setQ] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [briefOpen, setBriefOpen] = useState<Set<string>>(new Set())
  const [policies, setPolicies] = useState<Record<string, 'ask' | 'free-only'>>({})
  useEffect(() => {
    setFiles(null)
    setQ('')
    if (view) void window.api.projects.files(view).then((r) => setFiles(r.items))
  }, [view])
  const load = useCallback(() => {
    void window.api.projects.list().then(setData)
    void window.api.projects.costPolicies().then(setPolicies)
  }, [])
  useEffect(() => {
    load()
  }, [load])
  const togglePolicy = async (id: string): Promise<void> => {
    const next = (policies[id] ?? 'ask') === 'free-only' ? 'ask' : 'free-only'
    setPolicies(await window.api.projects.setCostPolicy(id, next))
  }
  const changed = (): void => {
    load()
    onChanged()
  }

  const vp = view ? data.projects.find((p) => p.id === view) : undefined
  if (vp) {
    const mineAll = convs.filter((c) => c.projectId === vp.id).sort((x, y) => (y.updatedAt ?? 0) - (x.updatedAt ?? 0))
    const mineShown = q.trim() ? mineAll.filter((c) => (c.title || '').toLowerCase().includes(q.trim().toLowerCase())) : mineAll
    const openHere = openIds.includes(vp.id)
    return (
      <PageShell
        title={vp.name}
        subtitle={tr('صفحة المشروع: معلوماته ومحادثاته وملفاته.', 'Project page: info, conversations, and files.')}
        action={
          <button className={ghostBtn} onClick={() => setView(null)}>
            {tr('← كل المشاريع', '← All Projects')}
          </button>
        }
      >
        <ProjectBriefCard project={vp} onOpen={onOpen} onOpenConv={onOpenConv} />
        <div className={cardCls + ' mb-3 space-y-2'}>
          <div dir="ltr" className="truncate text-start font-mono text-xs text-muted">{vp.path}</div>
          <div className="flex flex-wrap items-center gap-2">
            {openHere && <Chip cls="bg-primary/15 text-primary"><CheckCircle2 size={12} /> {tr('مفتوح بتبويب', 'Open in tab')}</Chip>}
            {vp.confidential && <Chip cls="bg-warning/20 text-warning"><Lock size={12} /> {tr('سري', 'Confidential')}</Chip>}
            {(policies[vp.id] ?? 'ask') === 'free-only' && <Chip cls="bg-success/15 text-success">{tr('🆓 مجاني فقط', '🆓 Free only')}</Chip>}
            <button className={ghostBtn} onClick={() => void togglePolicy(vp.id)}>
              {(policies[vp.id] ?? 'ask') === 'free-only' ? tr('💳 اسمح بالمدفوع (اسألني)', '💳 Allow paid (ask me)') : tr('🆓 تقييد: مجاني فقط', '🆓 Restrict: free only')}
            </button>
            <button className={primaryBtn} onClick={() => onOpen(vp)}>{openHere ? tr('روح عالتبويب', 'Go to tab') : tr('فتح بتبويب', 'Open in tab')}</button>
            <button className={ghostBtn} onClick={() => onNewInProject(vp)}><Plus size={14} /> {tr('محادثة جديدة', 'New Chat')}</button>
          </div>
        </div>
        <div className={cardCls + ' mb-3'}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-semibold">{tr(`المحادثات (${mineAll.length})`, `Conversations (${mineAll.length})`)}</span>
            <input className={inputCls + ' max-w-xs'} placeholder={tr('بحث بالعناوين', 'Search titles')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="space-y-1">
            {mineShown.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{c.title || tr('محادثة بدون عنوان', 'Untitled conversation')}</span>
                <button className={ghostBtn} onClick={() => onOpenConv(c.id)}>{tr('كمّل', 'Continue')}</button>
              </div>
            ))}
            {mineShown.length === 0 && <p className="text-xs text-muted">{tr('ما في محادثات.', 'No conversations.')}</p>}
          </div>
        </div>
        <div className={cardCls}>
          <div className="mb-2 font-semibold">{tr('الملفات', 'Files')}</div>
          {vp.confidential ? (
            <p className="text-xs text-muted">{tr('🔒 مشروع سري: ما بنعرض ملفاته هون.', '🔒 Confidential project: files are hidden here.')}</p>
          ) : files === null ? (
            <p className="text-xs text-muted">{tr('عم يحمّل…', 'Loading…')}</p>
          ) : files.length === 0 ? (
            <p className="text-xs text-muted">{tr('المجلد فاضي.', 'Folder is empty.')}</p>
          ) : (
            <div dir="ltr" className="max-h-96 space-y-0.5 overflow-auto text-start font-mono text-xs">
              {files.map((f) => (
                <div key={f.n} className="truncate">
                  {f.d ? '📁 ' : '📄 '}
                  {f.n}
                  {f.s != null ? ' · ' + Math.max(1, Math.round(f.s / 1024)) + ' KB' : ''}
                </div>
              ))}
            </div>
          )}
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell
      title={tr('المشاريع', 'Projects')}
      subtitle={tr(
        "ضيف مجلدات مشاريعك. كبسة على 'فتح' بتفتح تبويب خاص بالمشروع: الموديل بيشوف ملفاته وبيقرأها، وباقي التبويبات مستقلة عنه.",
        "Add your project folders. Clicking 'Open' opens a dedicated project tab: the model can see and read its files while other tabs stay separate."
      )}
      action={
        <button
          className={primaryBtn + ' flex items-center gap-1'}
          onClick={async () => {
            const r = await window.api.projects.pick()
            if (r.ok) changed()
            else if (r.error !== 'cancelled') setError(r.error ?? tr('خطأ', 'Error'))
          }}
        >
          <FolderOpen size={16} /> {tr('اختار مجلد', 'Choose Folder')}
        </button>
      }
    >
      <div className="mb-4 flex gap-2">
        <input dir="ltr" className={inputCls + ' font-mono'} placeholder={tr('أو الصق مسار المجلد: C:\\Projects\\my-app', 'Or paste folder path: C:\\Projects\\my-app')} value={path} onChange={(e) => setPath(e.target.value)} />
        <button
          className={primaryBtn + ' flex items-center gap-1'}
          disabled={!path.trim()}
          onClick={async () => {
            const r = await window.api.projects.add(path.trim())
            if (!r.ok) return setError(r.error ?? tr('خطأ', 'Error'))
            setPath('')
            setError('')
            changed()
          }}
        >
          <Plus size={16} /> {tr('ضيف', 'Add')}
        </button>
      </div>
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}

      {data.projects.length === 0 ? (
        <Empty text={tr('ما في مشاريع - اختار مجلد مشروعك', 'No projects yet — choose your project folder')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.projects.map((p) => {
            const active = openIds.includes(p.id)
            const isOpen = expanded.has(p.id)
            const mine = convs.filter((c) => c.projectId === p.id).sort((x, y) => (y.updatedAt ?? 0) - (x.updatedAt ?? 0))
            return (
              <Fragment key={p.id}><div className={cardCls + ` flex flex-col justify-between gap-3 ${active ? 'border-secondary/60 ring-2 ring-primary/40' : ''}`}>
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="text-base font-bold hover:underline" title={tr('صفحة المشروع', 'Project page')} onClick={() => setView(p.id)}>{p.name}</button>
                    {active && <Chip cls="bg-secondary/15 text-secondary border border-secondary/30"><CheckCircle2 size={12} /> {tr('مفتوح بتبويب', 'Open in tab')}</Chip>}
                    {p.confidential && <Chip cls="border border-highlight/35 bg-highlight/15 text-highlight"><Lock size={12} /> {tr('سري — موديلات قوية', 'Confidential — strong models')}</Chip>}
                    {(policies[p.id] ?? 'ask') === 'free-only' && <Chip cls="bg-success/15 text-success">{tr('🆓 مجاني فقط', '🆓 Free only')}</Chip>}
                  </div>
                  <div dir="ltr" className="truncate text-start font-mono text-xs text-muted">{p.path}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    className={ghostBtn + ' border border-outline/80 text-xs'}
                    title={tr('سياسة التكلفة للمشروع: مجاني فقط أو اسألني قبل أي موديل مدفوع', 'Project cost policy: free only or ask before any paid model')}
                    onClick={() => void togglePolicy(p.id)}
                  >
                    {(policies[p.id] ?? 'ask') === 'free-only' ? tr('🆓 مجاني فقط', '🆓 Free only') : tr('💳 اسألني قبل المدفوع', '💳 Ask before paid')}
                  </button>
                  <button
                    className={ghostBtn + ' border border-outline/80 text-xs'}
                    title={tr('المشروع السري بيستعمل بس موديلات مدفوعة قوية، والتحليل محلي', 'Confidential projects only use strong paid models, with local analysis')}
                    onClick={async () => {
                      await window.api.projects.setConfidential(p.id, !p.confidential)
                      changed()
                    }}
                  >
                    {p.confidential ? tr('شيل السرية', 'Unmark confidential') : tr('🔒 مشروع سري', '🔒 Confidential')}
                  </button>
                  <button
                    className={ghostBtn + ' border border-outline/80 text-xs'}
                    title={tr('عرض ملخص سريع لحالة المشروع والملفات والمهام العالقة', 'Show a quick summary of project state, files, and pending tasks')}
                    onClick={() => setBriefOpen((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n })}
                  >
                    {tr('📋 ملخص سريع', '📋 Quick Brief')}
                  </button>
                  <button
                    className={primaryBtn + ' px-3.5 py-1.5 text-xs'}
                    onClick={() => onOpen(p)}
                  >
                    {active ? tr('روح عالتبويب', 'Go to tab') : tr('فتح', 'Open')}
                  </button>
                  <button className={ghostBtn + ' border border-outline/80 text-xs'} onClick={() => setView(p.id)}>
                    {tr('صفحة المشروع', 'Project Page')}
                  </button>
                  <button
                    className={ghostBtn + ' text-danger'}
                    aria-label={tr(`شيل ${p.name}`, `Remove ${p.name}`)}
                    onClick={async () => {
                      if (
                        await askConfirm(
                          tr(`بدك تشيل المشروع ${p.name} من القائمة؟ (ما بينحذف من جهازك)`, `Remove project ${p.name} from the list? (Won't be deleted from disk)`),
                          { danger: true }
                        )
                      ) {
                        await window.api.projects.remove(p.id)
                        changed()
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {briefOpen.has(p.id) && (
                  <div className="pt-1">
                    <ProjectBriefCard project={p} onOpen={onOpen} onOpenConv={onOpenConv} />
                  </div>
                )}
                <div className="space-y-1 border-t border-outline/70 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      className={ghostBtn + ' flex items-center gap-1 px-2 py-1 text-xs'}
                      aria-expanded={isOpen}
                      title={isOpen ? tr('طوي المحادثات', 'Collapse conversations') : tr('اعرض المحادثات القديمة', 'Show past conversations')}
                      onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n })}
                    >
                      {isOpen ? <ChevronDown size={14} /> : isEn ? <ChevronRight size={14} /> : <ChevronLeft size={14} />} {tr(`المحادثات (${mine.length})`, `Conversations (${mine.length})`)}
                    </button>
                    <button className={ghostBtn + ' flex items-center gap-1 px-2 py-1 text-xs'} onClick={() => onNewInProject(p)}>
                      <Plus size={13} /> {tr('محادثة جديدة', 'New Chat')}
                    </button>
                  </div>
                  {isOpen && mine.slice(0, 30).map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate">{c.title || tr('محادثة بدون عنوان', 'Untitled conversation')}</span>
                      <button className={ghostBtn + ' px-2 py-0.5 text-xs'} onClick={() => onOpenConv(c.id)}>{tr('كمّل', 'Continue')}</button>
                    </div>
                  ))}
                  {isOpen && mine.length === 0 && <p className="text-xs text-muted">{tr('ما في محادثات سابقة بهالمشروع', 'No previous conversations in this project')}</p>}
                  {isOpen && mine.length > 30 && <p className="text-xs text-muted">{tr(`… و${mine.length - 30} محادثة أقدم (من صفحة المشروع)`, `… and ${mine.length - 30} older conversations (from Project Page)`)}</p>}
                </div>
              </div></Fragment>
            )
          })}
        </div>
      )}
    </PageShell>
  )
}
