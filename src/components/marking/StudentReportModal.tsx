import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer, X } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import type { Student, Project, RubricCriterion, Mark, TaMark } from '../../types'
import { calcProjectPercentage } from '../../utils/marks'
import { S, levelLabel } from './reportStyles'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isTauri = typeof (window as any).__TAURI_INTERNALS__ !== 'undefined'

// ─── Helpers ─────────────────────────────────────────────────────────────────


const MONTHS = ['January','February','March','April','May','June',
                'July','August','September','October','November','December']
function fmtDate(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
function today() {
  const d = new Date()
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// ─── Styles ───────────────────────────────────────────────────────────────────


// ─── Report document ──────────────────────────────────────────────────────────

export interface ReportProps {
  student: Student
  project: Project
  className: string
  criteria: RubricCriterion[]
  marks: Mark[]
  taMarks?: TaMark[]
  taName?: string
  improvementNote?: string
}

export function StudentReport({ student, project, className, criteria, marks, taMarks = [], taName, improvementNote }: ReportProps) {
  const displayName  = student.firstName ? `${student.firstName} ${student.name}` : student.name
  const overallPct   = calcProjectPercentage(marks, criteria)
  const taOverallPct = taMarks.length > 0 ? calcProjectPercentage(taMarks, criteria) : null
  const hasTa        = taMarks.length > 0 && !!taName

  function getTeacherMark(criterionId: string) { return marks.find(m => m.criterionId === criterionId) }
  function getTaMark(criterionId: string)      { return taMarks.find(m => m.criterionId === criterionId) }

  return (
    <div className="print-report" style={S.page}>

      {/* Header */}
      <div style={S.header}>
        <div style={S.headerRow}>
          <div>
            <p style={S.headerLabel}>Student Assessment Report</p>
            <h1 style={S.headerName}>{displayName}</h1>
          </div>
          <div style={S.headerRight}>
            <p style={S.headerBrand}>WhipMarks</p>
            <p style={S.headerDate}>{today()}</p>
          </div>
        </div>
      </div>

      {/* Meta */}
      <div style={S.meta}>
        <div><p style={S.metaLabel}>Class</p><p style={S.metaValue}>{className}</p></div>
        <div><p style={S.metaLabel}>Project</p><p style={{ ...S.metaValue, fontSize: 28, fontWeight: 800, letterSpacing: '-0.01em' }}>{project.name}</p></div>
        {project.dueDate && <div><p style={S.metaLabel}>Due Date</p><p style={S.metaValue}>{fmtDate(project.dueDate)}</p></div>}
        <div><p style={S.metaLabel}>Semester Weight</p><p style={S.metaValue}>{Math.round(project.semesterWeight * 100)}%</p></div>
      </div>

      {/* Table */}
      <div style={S.tableWrap}>
        <div style={S.tableHead}>
          <span style={{ ...S.th, flex: 1 }}>Criterion</span>
          <span style={{ ...S.th, width: 48, textAlign: 'center' }}>Score</span>
          <span style={{ ...S.th, width: 48, textAlign: 'center' }}>Max</span>
          <span style={{ ...S.th, width: 48, textAlign: 'center' }}>Pct</span>
          {hasTa && <span style={{ ...S.th, width: 80, textAlign: 'center' }}>{taName}</span>}
        </div>

        {criteria.map((c, i) => {
          const mark   = getTeacherMark(c.id)
          const taMark = getTaMark(c.id)
          const score  = mark?.score
          const taPct  = taMark !== undefined ? Math.round((taMark.score / c.maxMarks) * 100) : null
          const pct    = score !== undefined ? (score / c.maxMarks) * 100 : null

          return (
            <div key={c.id} style={i % 2 === 0 ? S.rowEven : S.rowOdd}>
              <div style={S.rowCells}>
                <div style={{ flex: 1 }}>
                  <p style={S.critName}>{c.name}</p>
                  {c.description && <p style={S.critDesc}>{c.description}</p>}
                </div>
                <span style={{ width: 48, textAlign: 'center', fontSize: 15, fontWeight: 700, color: '#111' }}>
                  {score !== undefined ? score : <span style={{ color: '#ccc' }}>—</span>}
                </span>
                <span style={{ width: 48, textAlign: 'center', fontSize: 11, color: '#aaa' }}>{c.maxMarks}</span>
                <span style={{ width: 48, textAlign: 'center', fontSize: 12, fontWeight: 600, color: '#111' }}>
                  {pct !== null ? `${pct.toFixed(0)}%` : <span style={{ color: '#ccc' }}>—</span>}
                </span>
                {hasTa && (
                  <span style={{ width: 80, textAlign: 'center', fontSize: 12, fontWeight: 600, color: '#666' }}>
                    {taPct !== null ? `${taPct}%` : <span style={{ color: '#ccc' }}>—</span>}
                  </span>
                )}
              </div>

              {/* Teacher feedback */}
              {mark?.feedback && (
                <div style={S.feedbackWrap}>
                  <p style={S.feedbackLabel}>Feedback</p>
                  <p style={S.feedbackText}>{mark.feedback}</p>
                </div>
              )}

              {/* TA feedback */}
              {hasTa && taMark?.feedback && (
                <div style={{ ...S.feedbackWrap, marginBottom: 16 }}>
                  <p style={{ ...S.feedbackLabel, color: '#777' }}>{taName}'s feedback</p>
                  <p style={S.taFeedbackText}>{taMark.feedback}</p>
                </div>
              )}
            </div>
          )
        })}

        {/* Overall */}
        <div style={S.overall}>
          <span style={{ fontSize: 9, fontWeight: 700, color: '#555', textTransform: 'uppercase', letterSpacing: '0.14em' }}>
            Overall Result
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
            <span style={{ fontSize: 28, fontWeight: 800, color: '#111', lineHeight: 1 }}>{overallPct.toFixed(1)}%</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#555', borderLeft: '1px solid #ccc', paddingLeft: 14 }}>
              {levelLabel(overallPct)}
            </span>
          </div>
        </div>
      </div>

      {/* Room for Improvement */}
      <div style={S.improvement}>
        <div style={S.improvementInner}>
          <p style={S.improvementTitle}>Room for Improvement</p>
          {improvementNote
            ? <p style={S.feedbackText}>{improvementNote}</p>
            : [0,1,2,3,4].map(i => <div key={i} style={S.improvementLine} />)
          }
        </div>
      </div>

      {/* Dual-marker attribution */}
      {hasTa && (
        <div style={S.dualMarkers}>
          <div>
            <p style={S.metaLabel}>Final mark (teacher)</p>
            <p style={{ ...S.metaValue, fontSize: 20 }}>{overallPct.toFixed(1)}%</p>
          </div>
          <div>
            <p style={{ ...S.metaLabel, color: '#aaa' }}>{taName} (TA)</p>
            <p style={{ ...S.metaValue, fontSize: 20, color: '#666' }}>{taOverallPct?.toFixed(1)}%</p>
          </div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
            <p style={{ fontSize: 10, color: '#aaa', lineHeight: 1.5, margin: 0, maxWidth: 320 }}>
              This project was independently assessed by two markers. Design assessment is inherently subjective —
              differences in marks reflect genuine professional interpretation. The teacher's mark is final.
            </p>
          </div>
        </div>
      )}

      {/* Footer */}
      <div style={S.footer}>
        <p style={S.footerText}>Generated by WhipMarks</p>
        <p style={S.footerText}>{displayName} · {project.name}</p>
      </div>

    </div>
  )
}

// ─── Modal wrapper ────────────────────────────────────────────────────────────

export interface StudentReportModalProps extends ReportProps {
  onClose: () => void
}

export function StudentReportModal({ onClose, ...reportProps }: StudentReportModalProps) {
  const displayName = reportProps.student.firstName
    ? `${reportProps.student.firstName} ${reportProps.student.name}`
    : reportProps.student.name
  const [saving, setSaving] = useState(false)

  // Desktop: write the PDF directly (no print dialog). Browser: fall back to the print dialog.
  async function savePdf() {
    if (!isTauri) { window.print(); return }
    setSaving(true)
    try {
      await invoke('save_page_pdf', { filename: `${displayName}_${reportProps.project.name}.pdf` })
    } catch (err) {
      alert(`Couldn't save the PDF: ${err}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center overflow-y-auto py-8 px-4">
      <div className="w-full max-w-3xl" onClick={e => e.stopPropagation()}>

        <div className="print:hidden flex items-center justify-between mb-3">
          <div>
            <p className="text-sm font-semibold text-gray-100">{displayName}</p>
            <p className="text-xs text-gray-400">Assessment report preview</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={savePdf}
              disabled={saving}
              className="flex items-center gap-2 bg-gray-100 hover:bg-gray-100/80 text-gray-900 text-sm font-semibold px-4 py-2 rounded-lg transition-colors shadow-lg disabled:opacity-50"
            >
              <Printer size={15} />
              {saving ? 'Saving…' : 'Save as PDF'}
            </button>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-gray-100 rounded-lg hover:bg-gray-800 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="rounded-xl overflow-hidden shadow-2xl wm-private" data-wm-student={reportProps.student.id}>
          <StudentReport {...reportProps} />
        </div>

        {!isTauri && (
          <p className="print:hidden text-center text-xs text-gray-400/70 mt-3">
            "Save as PDF" → select Microsoft Print to PDF in the dialog
          </p>
        )}
      </div>

      {/* Print/PDF copy: a direct child of <body> so it paginates (see .print-portal in index.css) */}
      {createPortal(<div className="print-portal"><StudentReport {...reportProps} /></div>, document.body)}
    </div>
  )
}
