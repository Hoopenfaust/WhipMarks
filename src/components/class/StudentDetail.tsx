import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, Pencil, BarChart2, ChevronRight, CheckCircle2, Circle, Star, FileText } from 'lucide-react'
import { updateStudentNames, updateStudentNotes, updateStudentChecklist, updateStudentEmail } from '../../db/hooks/useStudents'
import { upsertMark } from '../../db/hooks/useMarks'
import { calcMarkedPercentage, calcStudentSemesterMark, gradeColor } from '../../utils/marks'
import { RevealButton } from '../marking/RevealButton'
import type { Student, Project, RubricCriterion, Mark, ChecklistItem } from '../../types'
import { newId } from '../../utils/id'
import { StudentAvatar } from './StudentCard'

function ProgressChart({ projects, allMarks, allCriteria }: { projects: Project[]; allMarks: Mark[]; allCriteria: RubricCriterion[] }) {
  const sorted = [...projects].sort((a, b) => a.createdAt - b.createdAt)
  const dataPoints = sorted.map((p, idx) => {
    const criteria = allCriteria.filter(c => c.projectId === p.id)
    const marks = allMarks.filter(m => m.projectId === p.id)
    if (criteria.length === 0 || marks.length === 0) return { name: p.name, idx, pct: null as number | null }
    return { name: p.name, idx, pct: calcMarkedPercentage(marks, criteria) }
  })

  const scored = dataPoints.filter(d => d.pct !== null)
  if (scored.length === 0) return null

  const W = 400, H = 140
  const pad = { top: 20, right: 20, bottom: 38, left: 40 }
  const chartW = W - pad.left - pad.right
  const chartH = H - pad.top - pad.bottom
  const n = sorted.length

  const xAt = (idx: number) => pad.left + (n <= 1 ? chartW / 2 : (idx / (n - 1)) * chartW)
  const yAt = (pct: number) => pad.top + chartH - (pct / 100) * chartH

  const linePts = scored.map(d => `${xAt(d.idx)},${yAt(d.pct!)}`).join(' ')

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700 px-3 pt-3 pb-1">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Progress</p>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="overflow-visible">
        {/* Grade zone backgrounds */}
        <rect x={pad.left} y={yAt(100)} width={chartW} height={yAt(65) - yAt(100)} fill="rgba(52,211,153,0.06)" />
        <rect x={pad.left} y={yAt(65)} width={chartW} height={yAt(50) - yAt(65)} fill="rgba(251,191,36,0.06)" />
        <rect x={pad.left} y={yAt(50)} width={chartW} height={yAt(0) - yAt(50)} fill="rgba(248,113,113,0.06)" />
        {/* Grid lines */}
        {[0, 25, 50, 75, 100].map(g => (
          <g key={g}>
            <line x1={pad.left} y1={yAt(g)} x2={W - pad.right} y2={yAt(g)} stroke="#27272a" strokeWidth={1} />
            <text x={pad.left - 6} y={yAt(g) + 4} textAnchor="end" fontSize={9} fill="#52525b">{g}</text>
          </g>
        ))}
        {/* Connect line */}
        {scored.length >= 2 && (
          <polyline points={linePts} fill="none" stroke="#6366f1" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {/* Dots */}
        {dataPoints.map(d => (
          d.pct !== null ? (
            <g key={d.idx}>
              <circle cx={xAt(d.idx)} cy={yAt(d.pct)} r={4.5}
                fill={d.pct >= 65 ? '#34d399' : d.pct >= 50 ? '#fbbf24' : '#f87171'}
                stroke="#111113" strokeWidth={1.5} />
              <text x={xAt(d.idx)} y={yAt(d.pct) - 9} textAnchor="middle" fontSize={9} fill="#a1a1aa" fontWeight="600">
                {d.pct.toFixed(0)}%
              </text>
              <text x={xAt(d.idx)} y={H - pad.bottom + 14} textAnchor="middle" fontSize={9} fill="#71717a">
                {d.name.length > 13 ? d.name.slice(0, 12) + '…' : d.name}
              </text>
            </g>
          ) : (
            <g key={d.idx}>
              <circle cx={xAt(d.idx)} cy={pad.top + chartH / 2} r={3} fill="#3f3f46" />
              <text x={xAt(d.idx)} y={H - pad.bottom + 14} textAnchor="middle" fontSize={9} fill="#3f3f46">
                {d.name.length > 13 ? d.name.slice(0, 12) + '…' : d.name}
              </text>
            </g>
          )
        ))}
      </svg>
    </div>
  )
}

interface StudentDetailProps {
  student: Student
  projects: Project[]
  allMarks: Mark[]
  allCriteria: RubricCriterion[]
  classId: string
  onOpenOverall: () => void
}

export function StudentDetail({ student, projects, allMarks, allCriteria, classId, onOpenOverall }: StudentDetailProps) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editScore, setEditScore] = useState('')
  const [editFeedback, setEditFeedback] = useState('')
  const [editingName, setEditingName] = useState(false)
  const [editFirstName, setEditFirstName] = useState('')
  const [editLastName, setEditLastName] = useState('')
  const [notes, setNotes] = useState(student.notes ?? '')
  const [notesError, setNotesError] = useState<string | null>(null)
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>(() => {
    try { return student.checklistItems ? JSON.parse(student.checklistItems) : [] }
    catch { return [] }
  })
  const [checklistError, setChecklistError] = useState<string | null>(null)
  const [newItemText, setNewItemText] = useState('')

  // Sync if student prop changes (e.g. drawer opens for different student)
  useEffect(() => {
    setNotes(student.notes ?? '') // eslint-disable-line react-hooks/set-state-in-effect
    setNotesError(null)
    setChecklistError(null)
    try { setChecklistItems(student.checklistItems ? JSON.parse(student.checklistItems) : []) }
    catch { setChecklistItems([]) }
    // Only reset when a different student opens; re-running on every notes save would wipe what's being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.id])

  async function saveNotes() {
    setNotesError(null)
    try {
      await updateStudentNotes(student.id, notes)
    } catch (err) {
      setNotes(student.notes ?? '')
      setNotesError('Failed to save notes')
      console.error('saveNotes failed:', err)
    }
  }

  async function saveChecklist(updated: ChecklistItem[]) {
    setChecklistError(null)
    try {
      await updateStudentChecklist(student.id, updated)
    } catch (err) {
      try { setChecklistItems(student.checklistItems ? JSON.parse(student.checklistItems) : []) }
      catch { setChecklistItems([]) }
      setChecklistError('Failed to save checklist')
      console.error('saveChecklist failed:', err)
    }
  }

  async function addChecklistItem() {
    const text = newItemText.trim()
    if (!text) return
    const updated = [...checklistItems, { id: newId(), text, done: false }]
    setChecklistItems(updated)
    setNewItemText('')
    await saveChecklist(updated)
  }

  async function toggleChecklistItem(id: string) {
    const updated = checklistItems.map(item => item.id === id ? { ...item, done: !item.done } : item)
    setChecklistItems(updated)
    await saveChecklist(updated)
  }

  async function deleteChecklistItem(id: string) {
    const updated = checklistItems.filter(item => item.id !== id)
    setChecklistItems(updated)
    await saveChecklist(updated)
  }

  const sorted = [...projects].sort((a, b) => a.createdAt - b.createdAt)

  const semesterMark = calcStudentSemesterMark(student.id, projects, allMarks, allCriteria)

  function openEdit(c: RubricCriterion, mark: Mark | undefined) {
    setEditingId(c.id)
    setEditScore(mark ? String(mark.score) : '')
    setEditFeedback(mark?.feedback ?? '')
  }

  async function saveEdit(projectId: string, criterionId: string, maxMarks: number) {
    const score = Math.min(maxMarks, Math.max(0, parseFloat(editScore) || 0))
    await upsertMark(student.id, projectId, criterionId, score, editFeedback)
    setEditingId(null)
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Student header */}
      <div className="flex items-center gap-4 pb-4 border-b border-gray-700">
        <StudentAvatar student={student} size={160} />
        <div className="flex-1 min-w-0">
          {editingName ? (
            <div className="flex flex-col gap-2">
              <input
                value={editFirstName}
                onChange={e => setEditFirstName(e.target.value)}
                placeholder="First name"
                autoFocus
                className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-gray-100 placeholder-chiffon-muted/50 focus:outline-none focus:border-gray-200"
                onKeyDown={async e => {
                  if (e.key === 'Enter') {
                    if (editLastName.trim()) { await updateStudentNames(student.id, editFirstName.trim(), editLastName.trim()); setEditingName(false) }
                  }
                  if (e.key === 'Escape') setEditingName(false)
                }}
              />
              <input
                value={editLastName}
                onChange={e => setEditLastName(e.target.value)}
                placeholder="Last name"
                className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-gray-100 placeholder-chiffon-muted/50 focus:outline-none focus:border-gray-200"
                onKeyDown={async e => {
                  if (e.key === 'Enter') {
                    if (editLastName.trim()) { await updateStudentNames(student.id, editFirstName.trim(), editLastName.trim()); setEditingName(false) }
                  }
                  if (e.key === 'Escape') setEditingName(false)
                }}
              />
              <div className="flex gap-2">
                <button
                  onClick={async () => { if (editLastName.trim()) { await updateStudentNames(student.id, editFirstName.trim(), editLastName.trim()); setEditingName(false) } }}
                  className="px-3 py-1 text-xs font-medium rounded-full transition-all hover:brightness-110"
                  style={{ background: '#8b5cf6', color: '#ffffff', boxShadow: '0 0 18px rgba(139,92,246,0.35)' }}
                >
                  Save
                </button>
                <button onClick={() => setEditingName(false)} className="px-3 py-1 text-gray-400 hover:text-gray-100 text-xs rounded-lg transition-colors">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 group/name">
              <p className="text-lg font-semibold text-gray-100 truncate">
                {student.firstName ? `${student.firstName} ${student.name}` : student.name}
              </p>
              <button
                onClick={() => { setEditFirstName(student.firstName ?? ''); setEditLastName(student.name); setEditingName(true) }}
                className="opacity-0 group-hover/name:opacity-100 p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-gray-100 transition-all shrink-0"
              >
                <Pencil size={13} />
              </button>
              <RevealButton student={student} />
            </div>
          )}
          <div className="flex items-center gap-3 mt-0.5">
            {semesterMark !== null && (
              <p className={`text-sm font-medium wm-private ${gradeColor(semesterMark)}`} data-wm-student={student.id}>
                Semester: {semesterMark.toFixed(1)}%
              </p>
            )}
            <button
              onClick={onOpenOverall}
              className="flex items-center gap-1 text-xs font-medium text-gray-400 hover:text-gray-100 transition-colors"
            >
              <FileText size={12} /> Overall sheet
            </button>
          </div>
          {/* Email — inline editable */}
          <input
            type="email"
            defaultValue={student.email ?? ''}
            placeholder="student@email.com"
            onBlur={e => updateStudentEmail(student.id, e.target.value.trim())}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            className="mt-1.5 w-full bg-transparent border-b border-gray-700 focus:border-gray-400 outline-none text-sm text-gray-400 placeholder-gray-600 py-0.5 transition-colors"
          />
        </div>
      </div>

      {/* Marks, notes and checklist — hidden in presentation mode */}
      <div className="flex flex-col gap-6 wm-private" data-wm-student={student.id}>
      {/* Progress Chart */}
      {projects.length > 0 && (
        <ProgressChart projects={projects} allMarks={allMarks} allCriteria={allCriteria} />
      )}

      {/* Notes */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Notes</label>
        <textarea
          value={notes}
          onChange={e => { setNotes(e.target.value); setNotesError(null) }}
          onBlur={saveNotes}
          placeholder="Add notes about this student…"
          rows={3}
          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-gray-100 placeholder-chiffon-muted/50 resize-none focus:outline-none focus:border-gray-200-muted transition-colors"
        />
        {notesError && <p className="text-xs text-red-400">{notesError}</p>}
      </div>

      {/* Improvement Checklist */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Checklist</label>
        {checklistError && <p className="text-xs text-red-400">{checklistError}</p>}

        {checklistItems.length > 0 && (
          <div className="flex flex-col gap-1 bg-gray-900 border border-gray-700 rounded-lg overflow-hidden">
            {checklistItems.map(item => (
              <div key={item.id} className="flex items-start gap-2.5 px-3 py-2.5 border-b border-gray-800 last:border-0 group/item">
                <button
                  onClick={() => toggleChecklistItem(item.id)}
                  className="mt-0.5 shrink-0 text-gray-400/70 hover:text-gray-100 transition-colors"
                >
                  {item.done
                    ? <CheckCircle2 size={16} className="text-emerald-500" />
                    : <Circle size={16} />
                  }
                </button>
                <span className={`flex-1 text-sm leading-snug select-none ${item.done ? 'line-through text-gray-400/70' : 'text-gray-100'}`}>
                  {item.text}
                </span>
                <button
                  onClick={() => deleteChecklistItem(item.id)}
                  className="opacity-0 group-hover/item:opacity-100 shrink-0 p-0.5 text-gray-400/70 hover:text-red-400 transition-all"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <input
            value={newItemText}
            onChange={e => setNewItemText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addChecklistItem() } }}
            placeholder="Add improvement item…"
            className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100 placeholder-chiffon-muted/50 focus:outline-none focus:border-gray-200-muted transition-colors"
          />
          <button
            onClick={addChecklistItem}
            disabled={!newItemText.trim()}
            className="px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-gray-400 hover:text-gray-100 hover:border-gray-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      {sorted.length === 0 && (
        <p className="text-sm text-gray-400">No projects yet.</p>
      )}

      {/* Per-project breakdown */}
      {sorted.map(project => {
        const criteria = allCriteria.filter(c => c.projectId === project.id)
        const marks = allMarks.filter(m => m.studentId === student.id && m.projectId === project.id)
        const pct = calcMarkedPercentage(marks, criteria)
        const hasAnyMark = marks.length > 0

        return (
          <div key={project.id} className="flex flex-col gap-2">
            {/* Project header */}
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                to={`/classes/${classId}/projects/${project.id}`}
                className="font-bold text-gray-100 text-lg hover:text-gray-100 transition-colors flex items-center gap-1"
              >
                {project.name}
                <ChevronRight size={16} className="text-gray-400/70" />
              </Link>
              {project.isProfessionalMark && (
                <span className="inline-flex items-center gap-1 text-xs bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded px-1.5 py-0.5">
                  <Star size={11} /> Professional
                </span>
              )}
              {project.semesterWeight > 0 && (
                <span className="text-xs bg-gray-800 text-gray-100 border border-gray-700/50 rounded px-1.5 py-0.5">
                  {Math.round(project.semesterWeight * 100)}% of semester
                </span>
              )}
              {project.dueDate && (
                <span className="text-xs text-gray-400/70">
                  Due {new Date(project.dueDate + 'T00:00:00').toLocaleDateString()}
                </span>
              )}
              <Link
                to={`/classes/${classId}/projects/${project.id}?tab=marking&student=${student.id}`}
                className="btn-accent ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all hover:brightness-110 shrink-0"
              >
                <BarChart2 size={12} />
                Mark
              </Link>
            </div>

            {criteria.length === 0 ? (
              <p className="text-xs text-gray-400/70 pl-1">No rubric set up yet.</p>
            ) : (
              <div className="bg-gray-900 rounded-lg overflow-hidden border border-gray-700">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-700">
                      <th className="text-left px-4 py-3 text-gray-400 font-medium text-sm">Criterion</th>
                      <th className="text-right px-4 py-3 text-gray-400 font-medium text-sm">Score</th>
                      <th className="text-right px-4 py-3 text-gray-400 font-medium text-sm w-16">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {criteria.map(c => {
                      const mark = marks.find(m => m.criterionId === c.id)
                      const scored = mark !== undefined
                      const pctCell = scored ? (mark.score / c.maxMarks) * 100 : null
                      const isEditing = editingId === c.id

                      return (
                        <tr key={c.id} className="border-b border-gray-800 last:border-0">
                          {isEditing ? (
                            <td colSpan={3} className="px-3 py-3">
                              <div className="flex flex-col gap-2">
                                <p className="text-gray-100 font-medium">{c.name}</p>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="number"
                                    min={0}
                                    max={c.maxMarks}
                                    value={editScore}
                                    onChange={e => setEditScore(e.target.value)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter') saveEdit(project.id, c.id, c.maxMarks)
                                      if (e.key === 'Escape') setEditingId(null)
                                    }}
                                    autoFocus
                                    placeholder="0"
                                    className="w-20 bg-gray-800 border border-gray-600 rounded-lg px-2 py-1.5 text-sm text-gray-100 focus:outline-none focus:border-gray-200"
                                  />
                                  <span className="text-gray-400">/ {c.maxMarks}</span>
                                </div>
                                <textarea
                                  value={editFeedback}
                                  onChange={e => setEditFeedback(e.target.value)}
                                  placeholder="Feedback (optional)"
                                  rows={2}
                                  className="w-full bg-gray-800 border border-gray-600 rounded-lg px-2 py-1.5 text-xs text-gray-100 placeholder-chiffon-muted/50 focus:outline-none focus:border-gray-200 resize-none"
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => saveEdit(project.id, c.id, c.maxMarks)}
                                    className="px-3 py-1 text-xs font-medium rounded-full transition-all hover:brightness-110"
                  style={{ background: '#8b5cf6', color: '#ffffff', boxShadow: '0 0 18px rgba(139,92,246,0.35)' }}
                                  >
                                    Save
                                  </button>
                                  <button
                                    onClick={() => setEditingId(null)}
                                    className="px-3 py-1 text-gray-400 hover:text-gray-100 text-xs rounded-lg transition-colors"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            </td>
                          ) : (
                            <>
                              <td className="px-4 py-3 text-gray-100 text-sm">
                                <div className="flex items-center gap-2">
                                  {scored
                                    ? <CheckCircle2 size={13} className="text-gray-400/70 shrink-0" />
                                    : <Circle size={13} className="text-gray-400/50 shrink-0" />
                                  }
                                  {c.name}
                                </div>
                              </td>
                              <td
                                className="px-4 py-3 text-right text-gray-100 text-sm cursor-pointer hover:text-gray-100 transition-colors group/score"
                                onClick={() => openEdit(c, mark)}
                                title="Click to edit"
                              >
                                <span className="group-hover/score:underline underline-offset-2 flex items-center justify-end gap-1">
                                  {scored ? `${mark.score} / ${c.maxMarks}` : <Plus size={14} className="text-gray-400/70 group-hover/score:text-gray-100" />}
                                </span>
                              </td>
                              <td className={`px-4 py-3 text-right font-medium text-sm ${pctCell !== null ? gradeColor(pctCell) : 'text-gray-400/70'}`}>
                                {pctCell !== null ? `${pctCell.toFixed(0)}%` : '—'}
                              </td>
                            </>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-700 bg-gray-850">
                      <td className="px-4 py-3 text-gray-400 font-medium text-sm">Total</td>
                      <td />
                      <td className={`px-4 py-3 text-right font-bold text-base ${pct !== null && hasAnyMark ? gradeColor(pct) : 'text-gray-400/70'}`}>
                        {pct !== null && hasAnyMark ? `${pct.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
                {/* Feedback snippets */}
                {marks.some(m => m.feedback) && (
                  <div className="border-t border-gray-700 px-4 py-3 flex flex-col gap-2">
                    {marks.filter(m => m.feedback).map(m => {
                      const c = criteria.find(cr => cr.id === m.criterionId)
                      return (
                        <div key={m.id}>
                          <span className="text-sm text-gray-400 font-medium">{c?.name}: </span>
                          <span className="text-sm text-gray-400">{m.feedback}</span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}
      </div>
    </div>
  )
}
