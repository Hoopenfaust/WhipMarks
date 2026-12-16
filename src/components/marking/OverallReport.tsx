import type { Student } from '../../types'
import type { CompetencyScore, OverallProjectRow } from '../../utils/overall'
import { carletonLetterGrade } from '../../utils/marks'
import { S, levelLabel } from './reportStyles'

const MONTHS = ['January','February','March','April','May','June',
                'July','August','September','October','November','December']
function today() {
  const d = new Date()
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

export interface OverallReportProps {
  student: Student
  className: string
  overallPct: number | null
  competencies: CompetencyScore[]
  wellDone: string
  improve: string
  qualities: string
  projects?: OverallProjectRow[]
  projectComments?: Record<string, string>
}

function Comment({ title, text }: { title: string; text: string }) {
  return (
    <div style={S.improvement}>
      <div style={S.improvementInner}>
        <p style={S.improvementTitle}>{title}</p>
        {text.trim()
          ? <p style={{ ...S.feedbackText, whiteSpace: 'pre-wrap' }}>{text}</p>
          : [0, 1, 2, 3].map(i => <div key={i} style={S.improvementLine} />)}
      </div>
    </div>
  )
}

/** The overall (semester) marking sheet: overall mark, competencies, and the two comments.
 *  Styled to match the project marking sheet (StudentReport). */
export function OverallReport({ student, className, overallPct, competencies, wellDone, improve, qualities, projects = [], projectComments = {} }: OverallReportProps) {
  const displayName = student.firstName ? `${student.firstName} ${student.name}` : student.name
  return (
    <div className="print-report" style={S.page}>
      <div style={S.header}>
        <div style={S.headerRow}>
          <div>
            <p style={S.headerLabel}>Overall Assessment Report</p>
            <h1 style={S.headerName}>{displayName}</h1>
          </div>
          <div style={S.headerRight}>
            <p style={S.headerBrand}>WhipMarks</p>
            <p style={S.headerDate}>{today()}</p>
          </div>
        </div>
      </div>

      <div style={S.meta}>
        <div style={{ flex: 1 }}><p style={S.metaLabel}>Class</p><p style={{ ...S.metaValue, fontSize: 28, fontWeight: 800, letterSpacing: '-0.01em' }}>{className}</p></div>
        {overallPct !== null && (
          <div style={{ textAlign: 'right' }}>
            <p style={S.metaLabel}>Letter Grade</p>
            <p style={{ ...S.metaValue, fontSize: 28, fontWeight: 800, letterSpacing: '-0.01em' }}>{carletonLetterGrade(overallPct)}</p>
          </div>
        )}
      </div>

      <div style={S.tableWrap}>
        {competencies.length > 0 && (
          <>
            <div style={S.tableHead}>
              <span style={{ ...S.th, flex: 1 }}>Competency</span>
              <span style={{ ...S.th, width: 180 }}>Level</span>
              <span style={{ ...S.th, width: 48, textAlign: 'center' }}>Pct</span>
            </div>
            {competencies.map(({ competency, pct }, i) => (
              <div key={competency.id} style={i % 2 === 0 ? S.rowEven : S.rowOdd}>
                <div style={S.rowCells}>
                  <div style={{ flex: 1 }}>
                    <p style={S.critName}>{competency.name}</p>
                    {competency.description && <p style={S.critDesc}>{competency.description}</p>}
                  </div>
                  <span style={{ width: 180, fontSize: 11, color: '#555' }}>{levelLabel(pct)}</span>
                  <span style={{ width: 48, textAlign: 'center', fontSize: 12, fontWeight: 600, color: '#111' }}>{pct.toFixed(0)}%</span>
                </div>
              </div>
            ))}
          </>
        )}

        <div style={competencies.length > 0 ? S.overall : { ...S.overall, borderTop: '2px solid #333', borderRadius: 4 }}>
          <span style={{ fontSize: 9, fontWeight: 700, color: '#555', textTransform: 'uppercase', letterSpacing: '0.14em' }}>
            Overall Mark
          </span>
          {overallPct !== null ? (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
              <span style={{ fontSize: 28, fontWeight: 800, color: '#111', lineHeight: 1 }}>{overallPct.toFixed(1)}%</span>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#555', borderLeft: '1px solid #ccc', paddingLeft: 14 }}>
                {levelLabel(overallPct)}
              </span>
            </div>
          ) : <span style={{ fontSize: 14, color: '#aaa' }}>Not yet marked</span>}
        </div>
      </div>

      {projects.length > 0 && (
        <div style={{ ...S.tableWrap, paddingTop: 0 }}>
          <div style={S.tableHead}>
            <span style={{ ...S.th, width: 170 }}>Project</span>
            <span style={{ ...S.th, flex: 1 }}>Comment</span>
            <span style={{ ...S.th, width: 48, textAlign: 'center' }}>Pct</span>
          </div>
          {projects.map((p, i) => (
            <div key={p.id} style={i % 2 === 0 ? S.rowEven : S.rowOdd}>
              <div style={{ ...S.rowCells, alignItems: 'flex-start' }}>
                <p style={{ ...S.critName, width: 170, flexShrink: 0 }}>{p.name}</p>
                <p style={{ flex: 1, fontSize: 12, color: '#333', lineHeight: 1.5, margin: 0, whiteSpace: 'pre-wrap' }}>{projectComments[p.id]?.trim() || ''}</p>
                <span style={{ width: 48, textAlign: 'center', fontSize: 12, fontWeight: 600, color: '#111' }}>{p.pct === null ? '—' : `${p.pct.toFixed(0)}%`}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <Comment title="What you did well" text={wellDone} />
      <Comment title="What to improve" text={improve} />
      <Comment title="Personal & Professional Qualities" text={qualities} />

      <div style={S.footer}>
        <p style={S.footerText}>Generated by WhipMarks</p>
        <p style={S.footerText}>{displayName} · {className}</p>
      </div>
    </div>
  )
}
