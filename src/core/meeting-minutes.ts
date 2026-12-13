import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from 'docx'

export type MeetingAction = { owner: string; task: string; due: string }

export type MeetingMinutes = {
  title: string
  date: string
  summary: string
  participants: string[]
  decisions: string[]
  actions: MeetingAction[]
  transcript?: string
}

const stripNoise = (raw: string): string =>
  (raw ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json|markdown|md)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 40) : []

/** Parses structured meeting minutes from LLM JSON output or gracefully falls back to plain text / markdown. */
export function parseMeetingMinutes(raw: string, fallbackTitle = 'محضر اجتماع', transcript?: string): MeetingMinutes {
  const cleaned = stripNoise(raw)
  const today = new Date().toISOString().slice(0, 10)
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
  if (jsonMatch) {
    try {
      const o = JSON.parse(jsonMatch[0]) as Record<string, unknown>
      const summary = typeof o.summary === 'string' ? o.summary.trim() : ''
      const participants = strArr(o.participants)
      const decisions = strArr(o.decisions)
      const actions: MeetingAction[] = Array.isArray(o.actions)
        ? o.actions
            .map((a) => {
              const r = (a ?? {}) as Record<string, unknown>
              return {
                owner: String(r.owner ?? 'غير محدد').trim() || 'غير محدد',
                task: String(r.task ?? '').trim(),
                due: String(r.due ?? 'غير محدد').trim() || 'غير محدد'
              }
            })
            .filter((a) => a.task.length > 0)
            .slice(0, 40)
        : []
      if (summary || decisions.length || actions.length) {
        return {
          title: (typeof o.title === 'string' && o.title.trim()) || fallbackTitle,
          date: (typeof o.date === 'string' && o.date.trim()) || today,
          summary: summary || cleaned.slice(0, 600),
          participants,
          decisions,
          actions,
          transcript: transcript?.trim() || undefined
        }
      }
    } catch {
      /* fall back to plain text extraction */
    }
  }

  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const heading = lines.find((l) => /^#{1,3}\s+/.test(l))?.replace(/^#+\s*/, '').trim()
  const bullets = lines
    .filter((l) => /^[-*•]\s+/.test(l) || /^\d+[.)]\s+/.test(l))
    .map((l) => l.replace(/^(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
  const bodyLines = lines.filter((l) => !/^#{1,3}\s+/.test(l) && !/^[-*•]\s+/.test(l) && !/^\d+[.)]\s+/.test(l))
  const summary = (bodyLines.slice(0, 6).join('\n') || cleaned.slice(0, 1200)).trim()

  return {
    title: heading || fallbackTitle,
    date: today,
    summary: summary || 'محضر مفرّغ تلقائياً من المحادثة أو التسجيل الصوتي.',
    participants: [],
    decisions: bullets.slice(0, 15),
    actions: [],
    transcript: transcript?.trim() || undefined
  }
}

export function minutesToMarkdown(m: MeetingMinutes): string {
  const out: string[] = [`# ${m.title}`, '', `**التاريخ:** ${m.date}`, '', '## الملخص التنفيذي', m.summary || '—', '']
  if (m.participants.length) {
    out.push('## المشاركون', ...m.participants.map((p) => `- ${p}`), '')
  }
  out.push('## القرارات الرئيسية')
  if (m.decisions.length) out.push(...m.decisions.map((d) => `- ${d}`), '')
  else out.push('- لا توجد قرارات مسجّلة بشكل صريح.', '')

  out.push('## جدول المهام والمتابعة', '| المسؤول | المهمة | الموعد |', '| --- | --- | --- |')
  if (m.actions.length) {
    const esc = (s: string): string => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
    out.push(...m.actions.map((a) => `| ${esc(a.owner)} | ${esc(a.task)} | ${esc(a.due)} |`), '')
  } else {
    out.push('| — | لا توجد مهام محددة بعد | — |', '')
  }

  if (m.transcript) {
    out.push('## النص المفرّغ الكامل', m.transcript, '')
  }
  return out.join('\n')
}

const rtlPara = (text: string, opts: { bold?: boolean; heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]; spacingAfter?: number; color?: string; size?: number } = {}): Paragraph =>
  new Paragraph({
    heading: opts.heading,
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    spacing: { after: opts.spacingAfter ?? 140 },
    children: [
      new TextRun({
        text,
        bold: opts.bold,
        color: opts.color,
        size: opts.size ?? 24,
        rightToLeft: /[\u0600-\u06FF]/.test(text)
      })
    ]
  })

const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: 'D1D5DB' }

const tableCell = (text: string, header = false): TableCell =>
  new TableCell({
    shading: header ? { type: ShadingType.SOLID, color: '1F4E79', fill: '1F4E79' } : undefined,
    borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
    width: { size: 33, type: WidthType.PERCENTAGE },
    children: [rtlPara(text, { bold: header, color: header ? 'FFFFFF' : '111827', size: header ? 22 : 21, spacingAfter: 40 })]
  })

export async function minutesToDocxBuffer(m: MeetingMinutes): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [
    rtlPara(m.title, { heading: HeadingLevel.HEADING_1, bold: true, size: 34, color: '1F4E79', spacingAfter: 100 }),
    rtlPara(`التاريخ: ${m.date}`, { color: '4B5563', size: 22, spacingAfter: 200 }),
    rtlPara('الملخص التنفيذي', { heading: HeadingLevel.HEADING_2, bold: true, size: 28, color: '1F4E79', spacingAfter: 100 }),
    ...m.summary.split(/\r?\n/).filter(Boolean).map((l) => rtlPara(l, { spacingAfter: 100 }))
  ]

  if (m.participants.length) {
    children.push(rtlPara('المشاركون', { heading: HeadingLevel.HEADING_2, bold: true, size: 28, color: '1F4E79', spacingAfter: 80 }))
    for (const p of m.participants) children.push(rtlPara(`• ${p}`, { spacingAfter: 60 }))
  }

  children.push(rtlPara('القرارات الرئيسية', { heading: HeadingLevel.HEADING_2, bold: true, size: 28, color: '1F4E79', spacingAfter: 80 }))
  if (m.decisions.length) {
    for (const d of m.decisions) children.push(rtlPara(`• ${d}`, { spacingAfter: 60 }))
  } else {
    children.push(rtlPara('• لا توجد قرارات مسجّلة بشكل صريح.', { spacingAfter: 60 }))
  }

  children.push(rtlPara('جدول المهام والمتابعة', { heading: HeadingLevel.HEADING_2, bold: true, size: 28, color: '1F4E79', spacingAfter: 100 }))
  const rows: TableRow[] = [
    new TableRow({
      children: [tableCell('الموعد', true), tableCell('المهمة', true), tableCell('المسؤول', true)]
    }),
    ...(m.actions.length ? m.actions : [{ owner: '—', task: 'لا توجد مهام محددة بعد', due: '—' }]).map(
      (a) =>
        new TableRow({
          children: [tableCell(a.due), tableCell(a.task), tableCell(a.owner)]
        })
    )
  ]
  children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: true, rows }))

  if (m.transcript) {
    children.push(rtlPara('النص المفرّغ الكامل', { heading: HeadingLevel.HEADING_2, bold: true, size: 28, color: '1F4E79', spacingAfter: 100 }))
    for (const line of m.transcript.split(/\r?\n/).filter(Boolean).slice(0, 400)) {
      children.push(rtlPara(line, { size: 20, color: '374151', spacingAfter: 80 }))
    }
  }

  const doc = new Document({ sections: [{ children }] })
  return Packer.toBuffer(doc)
}
