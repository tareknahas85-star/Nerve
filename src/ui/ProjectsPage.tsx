import { Fragment, useCallback, useEffect, useState, type ReactElement } from 'react'
import { askConfirm } from './components/confirm-bus'
import { CheckCircle2, ChevronDown, ChevronLeft, ClipboardList, FolderOpen, GitBranch, Lock, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import type { ConversationSummary, ProjectInfo } from '../preload/index.d'
import { Chip, Empty, PageShell, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'

type ProjectBriefInfo = NonNullable<Awaited<ReturnType<typeof window.api.projects.brief>>>

const PRE_MEETING_PROMPT =
  'راجع STATE.md وآخر الملفات والإيميلات المرتبطة بالمشروع وأعطيني ملخص تنفيذي سريع قبل الاجتماع (أهم التحديثات، القرارات، والمهام العالقة)'

function ProjectBriefCard({
  project,
  onOpen,
  onOpenConv
}: {
  project: ProjectInfo
  onOpen: (p: ProjectInfo) => void
  onOpenConv: (id: string) => void
}): ReactElement {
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
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('nerve:open-chat', { detail: { prompt: PRE_MEETING_PROMPT } }))
    }, 50)
  }

  return (
    <div className={cardCls + ' mb-3 space-y-3 border-secondary/35 bg-surface2/60'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <ClipboardList size={15} className="text-secondary" /> ملخص سريع للمشروع
          </span>
          {brief?.gitBranch && (
            <Chip cls="bg-secondary/15 text-secondary border border-secondary/30">
              <GitBranch size={11} /> <span dir="ltr">{brief.gitBranch}</span>
              {brief.gitDirtyCount ? ` · ${brief.gitDirtyCount} تعديل` : ''}
            </Chip>
          )}
          {brief?.hasState && <Chip cls="bg-success/15 text-success">✓ STATE.md</Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} onClick={() => void loadBrief()} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> تحديث
          </button>
          <button type="button" className={primaryBtn + ' flex items-center gap-1 px-3 py-1 text-xs'} onClick={startMeetingBrief}>
            <Sparkles size={12} /> 🚀 جهّز ملخص قبل الاجتماع
          </button>
        </div>
      </div>

      {loading && !brief ? (
        <div className="text-xs text-muted">عم يقرأ حالة المشروع والملفات…</div>
      ) : brief ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-muted">حالة المشروع (STATE.md) والمهام العالقة</div>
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
              <p className="text-xs text-muted">ما في ملف STATE.md أو مهام معلّقة بعد.</p>
            )}
            {brief.gitLastCommit && (
              <div dir="ltr" className="truncate font-mono text-[11px] text-muted">
                commit: {brief.gitLastCommit}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-muted">أحدث الملفات والمحادثات</div>
            {brief.recentFiles.length > 0 && (
              <div dir="ltr" className="space-y-0.5 text-start font-mono text-[11px] text-muted">
                {brief.recentFiles.slice(0, 4).map((f) => (
                  <div key={f.name} className="truncate">
                    📄 {f.name} · {new Date(f.mtime).toLocaleDateString('ar')}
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
                    <span className="truncate">{c.title || 'محادثة بدون عنوان'}</span>
                    <span className="shrink-0 text-muted">{c.count} رسالة</span>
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
        subtitle="صفحة المشروع: معلوماته ومحادثاته وملفاته."
        action={
          <button className={ghostBtn} onClick={() => setView(null)}>
            ← كل المشاريع
          </button>
        }
      >
        <ProjectBriefCard project={vp} onOpen={onOpen} onOpenConv={onOpenConv} />
        <div className={cardCls + ' mb-3 space-y-2'}>
          <div dir="ltr" className="truncate text-start font-mono text-xs text-muted">{vp.path}</div>
          <div className="flex flex-wrap items-center gap-2">
            {openHere && <Chip cls="bg-primary/15 text-primary"><CheckCircle2 size={12} /> مفتوح بتبويب</Chip>}
            {vp.confidential && <Chip cls="bg-warning/20 text-warning"><Lock size={12} /> سري</Chip>}
            {(policies[vp.id] ?? 'ask') === 'free-only' && <Chip cls="bg-success/15 text-success">🆓 مجاني فقط</Chip>}
            <button className={ghostBtn} onClick={() => void togglePolicy(vp.id)}>
              {(policies[vp.id] ?? 'ask') === 'free-only' ? '💳 اسمح بالمدفوع (اسألني)' : '🆓 تقييد: مجاني فقط'}
            </button>
            <button className={primaryBtn} onClick={() => onOpen(vp)}>{openHere ? 'روح عالتبويب' : 'فتح بتبويب'}</button>
            <button className={ghostBtn} onClick={() => onNewInProject(vp)}><Plus size={14} /> محادثة جديدة</button>
          </div>
        </div>
        <div className={cardCls + ' mb-3'}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-semibold">المحادثات ({mineAll.length})</span>
            <input className={inputCls + ' max-w-xs'} placeholder="بحث بالعناوين" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="space-y-1">
            {mineShown.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{c.title || 'محادثة بدون عنوان'}</span>
                <button className={ghostBtn} onClick={() => onOpenConv(c.id)}>كمّل</button>
              </div>
            ))}
            {mineShown.length === 0 && <p className="text-xs text-muted">ما في محادثات.</p>}
          </div>
        </div>
        <div className={cardCls}>
          <div className="mb-2 font-semibold">الملفات</div>
          {vp.confidential ? (
            <p className="text-xs text-muted">🔒 مشروع سري: ما بنعرض ملفاته هون.</p>
          ) : files === null ? (
            <p className="text-xs text-muted">عم يحمّل…</p>
          ) : files.length === 0 ? (
            <p className="text-xs text-muted">المجلد فاضي.</p>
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
      title="المشاريع"
      subtitle="ضيف مجلدات مشاريعك. كبسة على 'فتح' بتفتح تبويب خاص بالمشروع: الموديل بيشوف ملفاته وبيقرأها، وباقي التبويبات مستقلة عنه."
      action={
        <button
          className={primaryBtn + ' flex items-center gap-1'}
          onClick={async () => {
            const r = await window.api.projects.pick()
            if (r.ok) changed()
            else if (r.error !== 'cancelled') setError(r.error ?? 'خطأ')
          }}
        >
          <FolderOpen size={16} /> اختار مجلد
        </button>
      }
    >
      <div className="mb-4 flex gap-2">
        <input dir="ltr" className={inputCls + ' font-mono'} placeholder="أو الصق مسار المجلد: C:\Projects\my-app" value={path} onChange={(e) => setPath(e.target.value)} />
        <button
          className={primaryBtn + ' flex items-center gap-1'}
          disabled={!path.trim()}
          onClick={async () => {
            const r = await window.api.projects.add(path.trim())
            if (!r.ok) return setError(r.error ?? 'خطأ')
            setPath('')
            setError('')
            changed()
          }}
        >
          <Plus size={16} /> ضيف
        </button>
      </div>
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}

      {data.projects.length === 0 ? (
        <Empty text="ما في مشاريع - اختار مجلد مشروعك" />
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
                    <button className="text-base font-bold hover:underline" title="صفحة المشروع" onClick={() => setView(p.id)}>{p.name}</button>
                    {active && <Chip cls="bg-secondary/15 text-secondary border border-secondary/30"><CheckCircle2 size={12} /> مفتوح بتبويب</Chip>}
                    {p.confidential && <Chip cls="border border-highlight/35 bg-highlight/15 text-highlight"><Lock size={12} /> سري — موديلات قوية</Chip>}
                    {(policies[p.id] ?? 'ask') === 'free-only' && <Chip cls="bg-success/15 text-success">🆓 مجاني فقط</Chip>}
                  </div>
                  <div dir="ltr" className="truncate text-start font-mono text-xs text-muted">{p.path}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    className={ghostBtn + ' border border-outline/80 text-xs'}
                    title="سياسة التكلفة للمشروع: مجاني فقط أو اسألني قبل أي موديل مدفوع"
                    onClick={() => void togglePolicy(p.id)}
                  >
                    {(policies[p.id] ?? 'ask') === 'free-only' ? '🆓 مجاني فقط' : '💳 اسألني قبل المدفوع'}
                  </button>
                  <button
                    className={ghostBtn + ' border border-outline/80 text-xs'}
                    title="المشروع السري بيستعمل بس موديلات مدفوعة قوية، والتحليل محلي"
                    onClick={async () => {
                      await window.api.projects.setConfidential(p.id, !p.confidential)
                      changed()
                    }}
                  >
                    {p.confidential ? 'شيل السرية' : '🔒 مشروع سري'}
                  </button>
                  <button
                    className={ghostBtn + ' border border-outline/80 text-xs'}
                    title="عرض ملخص سريع لحالة المشروع والملفات والمهام العالقة"
                    onClick={() => setBriefOpen((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n })}
                  >
                    📋 ملخص سريع
                  </button>
                  <button
                    className={primaryBtn + ' px-3.5 py-1.5 text-xs'}
                    onClick={() => onOpen(p)}
                  >
                    {active ? 'روح عالتبويب' : 'فتح'}
                  </button>
                  <button className={ghostBtn + ' border border-outline/80 text-xs'} onClick={() => setView(p.id)}>
                    صفحة المشروع
                  </button>
                  <button
                    className={ghostBtn + ' text-danger'}
                    aria-label={`شيل ${p.name}`}
                    onClick={async () => {
                      if (await askConfirm(`بدك تشيل المشروع ${p.name} من القائمة؟ (ما بينحذف من جهازك)`)) {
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
                      title={isOpen ? 'طوي المحادثات' : 'اعرض المحادثات القديمة'}
                      onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n })}
                    >
                      {isOpen ? <ChevronDown size={14} /> : <ChevronLeft size={14} />} المحادثات ({mine.length})
                    </button>
                    <button className={ghostBtn + ' flex items-center gap-1 px-2 py-1 text-xs'} onClick={() => onNewInProject(p)}>
                      <Plus size={13} /> محادثة جديدة
                    </button>
                  </div>
                  {isOpen && mine.slice(0, 30).map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate">{c.title || 'محادثة بدون عنوان'}</span>
                      <button className={ghostBtn + ' px-2 py-0.5 text-xs'} onClick={() => onOpenConv(c.id)}>كمّل</button>
                    </div>
                  ))}
                  {isOpen && mine.length === 0 && <p className="text-xs text-muted">ما في محادثات سابقة بهالمشروع</p>}
                  {isOpen && mine.length > 30 && <p className="text-xs text-muted">… و{mine.length - 30} محادثة أقدم (من صفحة المشروع)</p>}
                </div>
              </div></Fragment>
            )
          })}
        </div>
      )}
    </PageShell>
  )
}
