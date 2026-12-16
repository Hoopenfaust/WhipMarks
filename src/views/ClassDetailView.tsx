import { useState, useRef, useEffect } from 'react'
import { useParams, useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom'
import { Plus, Trash2, Pencil, BarChart2, ChevronRight, Camera, CheckCircle2, Circle, Check, Flag, Star, ArrowUpDown, Calendar, FileText } from 'lucide-react'
import { Spinner } from '../components/ui/Spinner'
import { useLiveQuery } from 'dexie-react-hooks'
import { useClass, updateClass, deleteClass } from '../db/hooks/useClasses'
import { useStudents, addStudent, deleteStudent, updateStudentName, updateStudentPhoto, updateStudentNames, updateStudentNotes, updateStudentChecklist, updateStudentEmail } from '../db/hooks/useStudents'
import { useProjects, createProject, updateProject, deleteProject } from '../db/hooks/useProjects'
import { bulkAddCriteria } from '../db/hooks/useCriteria'
import { useAllMarksForClass, upsertMark } from '../db/hooks/useMarks'
import { db } from '../db/db'
import { calcMarkedPercentage, calcStudentSemesterMark, carletonLetterGrade, gradeColor } from '../utils/marks'
import { TabBar } from '../components/ui/TabBar'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { SlideOver } from '../components/ui/SlideOver'

import { resizeImageToDataUrl } from '../utils/photo'
import { ClassSchedule } from '../components/schedule/ClassSchedule'
import { GanttChart } from '../components/schedule/GanttChart'
import { CalendarView } from '../components/schedule/CalendarView'
import { CategoryDrawPanel } from '../components/categories/CategoryDrawPanel'
import { CompetencyTab } from '../components/class/CompetencyTab'
import { ClassAnalytics } from '../components/class/ClassAnalytics'
import { OverallSheetModal } from '../components/class/OverallSheetModal'
import { ClassDashboard } from '../components/class/ClassDashboard'
import { usePresenting } from '../utils/presentation'
import { RevealButton } from '../components/marking/RevealButton'
import { CompactCards, RosterList, FaceWall, StandingBoard } from '../components/class/RosterViews'
import { ROSTER_VIEWS, type RosterView } from '../components/class/rosterViewOptions'
import type { Student, Project, RubricCriterion, Mark, ChecklistItem } from '../types'
import { newId } from '../utils/id'
import { cn } from '../utils/cn'

type SortMode = 'default' | 'name' | 'name-last' | 'mark-high' | 'mark-low'

const TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'roster', label: 'Roster' },
  { id: 'projects', label: 'Projects' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'categories', label: 'Categories' },
  { id: 'competencies', label: 'Competencies' },
  { id: 'analytics', label: 'Analytics' },
]

const PROFESSIONAL_MARK_CRITERIA = [
  { name: 'Participation', description: 'Attends class and participates.', maxMarks: 10, weight: 0.2 },
  { name: 'Openness to Feedback', description: 'Is open to criticism and open to changing ideas.', maxMarks: 10, weight: 0.2 },
  { name: 'Attitude', description: "Student's attitude towards the professor and classmates.", maxMarks: 10, weight: 0.2 },
  { name: 'Timeliness', description: 'Hands work in on time.', maxMarks: 10, weight: 0.2 },
  { name: 'Improvement', description: 'Shows improvement over the semester.', maxMarks: 10, weight: 0.2 },
]

// Pastel accent palette — deterministic per student ID
const STUDENT_PALETTE = [
  { cardBg: 'rgba(59,130,246,0.07)',  border: 'rgba(59,130,246,0.30)',  avatarBg: 'rgba(59,130,246,0.22)',  avatarText: '#93c5fd' }, // blue
  { cardBg: 'rgba(168,85,247,0.07)', border: 'rgba(168,85,247,0.30)', avatarBg: 'rgba(168,85,247,0.22)', avatarText: '#c4b5fd' }, // purple
  { cardBg: 'rgba(16,185,129,0.07)', border: 'rgba(16,185,129,0.30)', avatarBg: 'rgba(16,185,129,0.22)', avatarText: '#6ee7b7' }, // emerald
  { cardBg: 'rgba(245,158,11,0.07)', border: 'rgba(245,158,11,0.30)', avatarBg: 'rgba(245,158,11,0.22)', avatarText: '#fcd34d' }, // amber
  { cardBg: 'rgba(236,72,153,0.07)', border: 'rgba(236,72,153,0.30)', avatarBg: 'rgba(236,72,153,0.22)', avatarText: '#f9a8d4' }, // pink
  { cardBg: 'rgba(6,182,212,0.07)',  border: 'rgba(6,182,212,0.30)',  avatarBg: 'rgba(6,182,212,0.22)',  avatarText: '#67e8f9' }, // cyan
  { cardBg: 'rgba(34,211,238,0.07)',  border: 'rgba(34,211,238,0.30)',  avatarBg: 'rgba(34,211,238,0.22)',  avatarText: '#67e8f9' }, // sky
  { cardBg: 'rgba(20,184,166,0.07)', border: 'rgba(20,184,166,0.30)', avatarBg: 'rgba(20,184,166,0.22)', avatarText: '#5eead4' }, // teal
  { cardBg: 'rgba(99,102,241,0.07)', border: 'rgba(99,102,241,0.30)', avatarBg: 'rgba(99,102,241,0.22)', avatarText: '#a5b4fc' }, // indigo
  { cardBg: 'rgba(239,68,68,0.07)',  border: 'rgba(239,68,68,0.30)',  avatarBg: 'rgba(239,68,68,0.22)',  avatarText: '#fca5a5' }, // rose
]

// How many Monday–Sunday weeks a project runs across (start → due), matching its rows in the
// schedule calendar, plus the semester weeks it covers when the class has a start date.
function projectWeekSpan(p: Project, classStartDate: string | undefined) {
  if (!p.startDate || !p.dueDate) return null
  const day = 86_400_000
  const mondayOf = (iso: string) => {
    const d = new Date(iso + 'T00:00:00')
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    return d
  }
  const startMon = mondayOf(p.startDate), dueMon = mondayOf(p.dueDate)
  if (dueMon < startMon) return null
  const weeks = Math.round((dueMon.getTime() - startMon.getTime()) / day / 7) + 1
  let semesterWeeks: [number, number] | null = null
  if (classStartDate) {
    const semMon = mondayOf(classStartDate)
    const weekNum = (d: Date) => Math.round((d.getTime() - semMon.getTime()) / day / 7) + 1
    if (weekNum(startMon) >= 1) semesterWeeks = [weekNum(startMon), weekNum(dueMon)]
  }
  return { weeks, semesterWeeks }
}

function studentColor(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0
  // Cards are neutral glass; the student's own colour stays on their avatar.
  return { ...STUDENT_PALETTE[Math.abs(h) % STUDENT_PALETTE.length], cardBg: 'rgba(21,19,31,0.8)', border: 'rgba(255,255,255,0.07)' }
}

function StudentAvatar({ student, size = 80, onPhotoClick, onPhotoDrop, uploading = false }: { student: Student; size?: number; onPhotoClick?: () => void; onPhotoDrop?: (file: File) => void; uploading?: boolean }) {
  const [dragOver, setDragOver] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const interactive = !!(onPhotoClick || onPhotoDrop)

  const initials = [student.firstName, student.name]
    .filter(Boolean)
    .map(n => n![0].toUpperCase())
    .join('')
    .slice(0, 2) || student.name[0]?.toUpperCase() || '?'

  const sizeClass = size >= 160 ? 'w-36 h-36 text-3xl' : size >= 100 ? 'w-28 h-28 text-2xl' : size >= 80 ? 'w-20 h-20 text-lg' : size >= 48 ? 'w-12 h-12 text-base' : 'w-10 h-10 text-sm'
  const iconSize  = size >= 80 ? 22 : 12

  // Flash a checkmark briefly after a successful upload
  useEffect(() => {
    if (!uploading && justSaved) {
      const t = setTimeout(() => setJustSaved(false), 1200)
      return () => clearTimeout(t)
    }
  }, [uploading, justSaved])

  // Detect transition from uploading→done so we can show the check
  const prevUploading = useRef(false)
  useEffect(() => {
    if (prevUploading.current && !uploading) setJustSaved(true)
    prevUploading.current = uploading
  }, [uploading])

  function handleDragOver(e: React.DragEvent) {
    if (!onPhotoDrop) return
    e.preventDefault(); e.stopPropagation()
    setDragOver(true)
  }
  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault(); setDragOver(false)
  }
  function handleDrop(e: React.DragEvent) {
    e.preventDefault(); e.stopPropagation(); setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file?.type.startsWith('image/')) onPhotoDrop?.(file)
  }

  return (
    <button
      onClick={onPhotoClick}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      disabled={uploading}
      className={[
        'relative flex-shrink-0', sizeClass, 'rounded-full overflow-hidden focus:outline-none',
        'transition-all duration-150',
        interactive && !uploading ? 'cursor-pointer hover:scale-105 active:scale-95 hover:ring-2 hover:ring-indigo-400/60 hover:ring-offset-2 hover:ring-offset-gray-900' : 'cursor-default',
        dragOver ? 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-gray-900 scale-105' : '',
      ].join(' ')}
      title={interactive ? 'Click to upload or drag a photo here' : undefined}
    >
      {/* Photo or initials */}
      {student.photo ? (
        <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
      ) : (
        <div
          className="w-full h-full flex items-center justify-center font-semibold"
          style={{ background: studentColor(student.id).avatarBg, color: studentColor(student.id).avatarText }}
        >
          {initials}
        </div>
      )}

      {/* Uploading spinner */}
      {uploading && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
          <Spinner size={iconSize} />
        </div>
      )}

      {/* Just-saved checkmark */}
      {justSaved && !uploading && (
        <div className="absolute inset-0 bg-emerald-500/70 flex items-center justify-center animate-pulse">
          <Check size={iconSize} className="text-white" strokeWidth={3} />
        </div>
      )}

      {/* Drag-over overlay */}
      {dragOver && !uploading && (
        <div className="absolute inset-0 bg-gray-100/50 flex items-center justify-center">
          <Camera size={iconSize} className="text-white" />
        </div>
      )}

      {/* Hover overlay — always-visible hint when photo exists, fade-in otherwise */}
      {interactive && !uploading && !dragOver && !justSaved && (
        <div className={[
          'absolute inset-0 flex items-center justify-center transition-opacity duration-100',
          student.photo
            ? 'bg-black/40 opacity-0 group-hover/avatar:opacity-100'
            : 'bg-black/50 opacity-0 group-hover/avatar:opacity-100',
        ].join(' ')}>
          <Camera size={iconSize} className="text-white drop-shadow" />
        </div>
      )}
    </button>
  )
}

interface StudentCardProps {
  student: Student
  semesterMark: number | null
  uploading?: boolean
  projectMarks: { name: string; pct: number | null }[]
  onEdit: () => void
  onDelete: () => void
  onPhotoClick: () => void
  onPhotoDrop: (file: File) => void
  onSelect: () => void
}

function StudentCard({ student, semesterMark, projectMarks, onEdit, onDelete, onPhotoClick, onPhotoDrop, onSelect, uploading = false }: StudentCardProps) {
  const color = studentColor(student.id)
  return (
    <div
      className="student-card backdrop-blur-sm rounded-xl p-8 flex flex-col items-center gap-5 group relative cursor-pointer select-none shadow-sm shadow-black/15 hover:shadow-md hover:shadow-black/20 transition-all duration-200"
      style={{ background: color.cardBg, borderWidth: 1, borderStyle: 'solid', borderColor: color.border }}
      onClick={onSelect}
    >
      {/* Reflection gradient */}
      <div className="absolute inset-x-0 top-0 h-1/2 rounded-t-xl bg-gradient-to-b from-white/[0.06] to-transparent pointer-events-none" />

      {/* At-risk flag */}
      {semesterMark !== null && semesterMark < 65 && (
        <div
          className={cn(
            'absolute top-3 left-3 z-10 p-2 rounded-lg wm-private',
            semesterMark < 50
              ? 'text-red-400 bg-gray-900/80 backdrop-blur-sm'
              : 'text-amber-400 bg-gray-900/80 backdrop-blur-sm'
          )}
          data-wm-student={student.id}
          title={semesterMark < 50 ? 'Failing' : 'Borderline'}
        >
          <Flag size={18} />
        </div>
      )}

      {/* Top student star */}
      {semesterMark !== null && semesterMark >= 85 && (
        <div
          className="absolute top-3 left-3 z-10 p-2 rounded-lg text-indigo-300 bg-gray-900/80 backdrop-blur-sm wm-private"
          data-wm-student={student.id}
          title="High achiever"
        >
          <Star size={18} className="fill-indigo-300" />
        </div>
      )}

      {/* Action buttons */}
      <div className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-10">
        <button onClick={onEdit} className="p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-gray-100">
          <Pencil size={13} />
        </button>
        <button onClick={onDelete} className="p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-red-400">
          <Trash2 size={13} />
        </button>
      </div>

      {/* Photo */}
      <StudentAvatar student={student} size={192} onPhotoClick={onPhotoClick} onPhotoDrop={onPhotoDrop} uploading={uploading} />

      {/* Name */}
      <div className="text-center">
        {student.firstName && (
          <p className="text-4xl font-semibold text-gray-100 leading-tight">{student.firstName}</p>
        )}
        <p className="text-2xl text-gray-400">{student.name}</p>
      </div>

      {/* Stats grid — wraps to multiple rows when projects overflow */}
      <div className="w-full border-t border-gray-700 pt-4 flex flex-wrap gap-3 justify-center wm-private" data-wm-student={student.id}>
        {/* Semester tile */}
        <div className="flex flex-col items-center gap-0.5 px-4 py-2 min-w-[72px]">
          {semesterMark !== null ? (
            <span className={`text-3xl font-light leading-none ${gradeColor(semesterMark)}`}>
              {semesterMark.toFixed(0)}%
              <span className="text-xl font-medium ml-1.5">{carletonLetterGrade(semesterMark)}</span>
            </span>
          ) : (
            <span className="text-3xl font-light leading-none text-gray-400/70">—</span>
          )}
          <span className="text-xs text-gray-400 mt-1">sem.</span>
        </div>

        {/* Per-project tiles */}
        {projectMarks.map(({ name, pct }) => (
          <div key={name} className="flex flex-col items-center gap-0.5 px-4 py-2 min-w-[72px] max-w-[104px]">
            {pct !== null ? (
              <span className={`text-3xl font-light leading-none ${gradeColor(pct)}`}>
                {pct.toFixed(0)}%
              </span>
            ) : (
              <span className="text-3xl font-light leading-none text-gray-400/70">—</span>
            )}
            <span className="text-xs text-gray-400 text-center w-full truncate mt-1" title={name}>
              {name}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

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

function StudentDetail({ student, projects, allMarks, allCriteria, classId, onOpenOverall }: StudentDetailProps) {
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

function ProjectForm({ classId, onDone }: { classId: string; onDone: () => void }) {
  const [name, setName] = useState('')
  const [startDate, setStartDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [weight, setWeight] = useState('1')
  const [isGroupProject, setIsGroupProject] = useState(false)
  const navigate = useNavigate()

  async function submit() {
    if (!name.trim()) return
    const project = await createProject({
      classId,
      name: name.trim(),
      startDate: startDate || undefined,
      dueDate,
      semesterWeight: Math.max(0, Math.min(1, parseFloat(weight) / 100 || 0)),
      totalMarks: 0,
      isGroupProject,
    })
    onDone()
    navigate(`/classes/${classId}/projects/${project.id}?tab=builder`)
  }

  return (
    <div className="flex flex-col gap-4">
      <Input label="Project name" placeholder="e.g. Term 2 Assignment" value={name}
        onChange={e => setName(e.target.value)} autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <Input label="Start date" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <Input label="Due date" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-400">Semester weight (%)</label>
        <div className="flex items-center gap-2">
          <input
            type="number" min="0" max="100" step="5"
            value={weight}
            onChange={e => setWeight(e.target.value)}
            className="w-20 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100 focus:outline-none focus:border-gray-200-muted"
          />
          <span className="text-sm text-gray-400">% of final semester mark</span>
        </div>
      </div>
      <label className="flex items-center gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={isGroupProject}
          onChange={e => setIsGroupProject(e.target.checked)}
          className="accent-indigo-400"
        />
        <span className="text-sm text-gray-100">This is a group project</span>
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="primary" onClick={submit} disabled={!name.trim()}>Create Project</Button>
      </div>
    </div>
  )
}

export function ClassDetailView() {
  const { classId } = useParams<{ classId: string }>()
  const classObj = useClass(classId)
  const students = useStudents(classId)
  const projects = useProjects(classId)
  const navigate = useNavigate()
  const location = useLocation()

  const projectIds = projects.map(p => p.id)
  const allMarks = useAllMarksForClass(projectIds)
  const allCriteria = useLiveQuery(
    () => projectIds.length > 0 ? db.criteria.where('projectId').anyOf(projectIds).toArray() : [],
    [projectIds.join(',')]
  ) ?? []

  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState(searchParams.get('tab') ?? 'dashboard')
  const [sortMode, setSortMode] = useState<SortMode>('default')
  // Sorting by mark would give away the ranking, so presentation mode falls back to the default order.
  const presenting = usePresenting()
  const activeSort: SortMode = presenting && sortMode.startsWith('mark') ? 'default' : sortMode
  // Remembered per device, so the roster reopens in the view last used.
  const [rosterView, setRosterViewState] = useState<RosterView>(() => {
    try {
      const saved = localStorage.getItem('whipmarks-roster-view')
      return ROSTER_VIEWS.some(v => v.id === saved) ? saved as RosterView : 'cards'
    } catch { return 'cards' }
  })
  function setRosterView(v: RosterView) {
    setRosterViewState(v)
    try { localStorage.setItem('whipmarks-roster-view', v) } catch { /* not remembered */ }
  }
  const [scheduleView, setScheduleView] = useState<'weekly' | 'calendar' | 'gantt'>('weekly')
  const [addStudentName, setAddStudentName] = useState('')
  const [addProjectOpen, setAddProjectOpen] = useState(false)
  const [editingClass, setEditingClass] = useState(false)
  const [className, setClassName] = useState('')
  const [deletingClass, setDeletingClass] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteStudentId, setDeleteStudentId] = useState<string | null>(null)
  const [deleteProjectId, setDeleteProjectId] = useState<string | null>(null)
  const [editStudentId, setEditStudentId] = useState<string | null>(null)
  const [editStudentName, setEditStudentName] = useState('')
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null)
  const [overallStart, setOverallStart] = useState<string | null>(null) // student the overall-sheet window opens on
  const [uploadingStudentId, setUploadingStudentId] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const photoTargetId = useRef<string | null>(null)

  useEffect(() => {
    const id = (location.state as { openStudentId?: string } | null)?.openStudentId
    if (id) {
      setDetailStudentId(id) // eslint-disable-line react-hooks/set-state-in-effect
      navigate(location.pathname, { replace: true, state: {} })
    }
    // Runs once per navigation that carries openStudentId; navigate and pathname don't need to retrigger it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  if (!classObj) return <div className="p-8 text-gray-400 text-sm">Class not found.</div>

  function getProjectMarks(studentId: string): { name: string; pct: number | null }[] {
    return projects.map(p => {
      const criteria = allCriteria.filter(c => c.projectId === p.id)
      const marks = allMarks.filter(m => m.studentId === studentId && m.projectId === p.id)
      if (criteria.length === 0 || marks.length === 0) return { name: p.name, pct: null }
      return { name: p.name, pct: calcMarkedPercentage(marks, criteria) }
    })
  }

  function getSemesterMark(studentId: string): number | null {
    return calcStudentSemesterMark(studentId, projects, allMarks, allCriteria)
  }

  async function addProfessionalMark() {
    if (!classId) return
    const project = await createProject({
      classId,
      name: 'Professional Mark',
      dueDate: '',
      semesterWeight: 0.1,
      totalMarks: PROFESSIONAL_MARK_CRITERIA.reduce((s, c) => s + c.maxMarks, 0),
      isProfessionalMark: true,
    })
    await bulkAddCriteria(project.id, PROFESSIONAL_MARK_CRITERIA)
    navigate(`/classes/${classId}/projects/${project.id}?tab=marking`)
  }


  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault()
    const name = addStudentName.trim()
    if (!name || !classId) return
    setAddStudentName('')
    await addStudent(classId, name, students.length)
  }

  async function handleEditClass() {
    if (!classId || !className.trim()) return
    await updateClass(classId, className.trim())
    setEditingClass(false)
  }

  function handlePhotoClick(studentId: string) {
    photoTargetId.current = studentId
    photoInputRef.current?.click()
  }

  async function savePhoto(id: string, file: File) {
    setUploadingStudentId(id)
    setPhotoError(null)
    try {
      const dataUrl = await resizeImageToDataUrl(file)
      await updateStudentPhoto(id, dataUrl)
    } catch (err) {
      setPhotoError('Photo upload failed — please try again.')
      console.error('Photo upload failed:', err)
    } finally {
      setUploadingStudentId(null)
    }
  }

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const id = photoTargetId.current
    if (!file || !id) return
    e.target.value = ''
    await savePhoto(id, file)
  }

  async function handlePhotoDrop(studentId: string, file: File) {
    await savePhoto(studentId, file)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b border-gray-700 px-8 py-6">
        <div className="flex items-center gap-1.5 text-sm text-gray-400 mb-2.5">
          <Link to="/classes" className="hover:text-gray-100">Classes</Link>
          <ChevronRight size={14} />
          <span className="text-gray-100">{classObj.name}</span>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-normal text-gray-100">{classObj.name}</h1>
            <button
              onClick={() => { setClassName(classObj.name); setEditingClass(true) }}
              className="p-1 text-gray-400/70 hover:text-gray-400 rounded"
            >
              <Pencil size={14} />
            </button>
            <button
              onClick={() => setDeletingClass(true)}
              className="p-1 text-gray-400/40 hover:text-red-400 rounded transition-colors"
              title="Delete class"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <div className="flex items-center gap-5">
            {students.length > 0 && (
              <button
                onClick={() => setOverallStart(students[0].id)}
                className="flex items-center gap-1.5 text-sm text-gray-100 hover:text-gray-100 font-medium"
              >
                <FileText size={15} /> Overall Sheets
              </button>
            )}
            <Link
              to={`/classes/${classId}/semester`}
              className="flex items-center gap-1.5 text-sm text-gray-100 hover:text-gray-100 font-medium"
            >
              <BarChart2 size={15} /> Semester Summary
            </Link>
          </div>
        </div>
      </div>

      <div data-tutorial="projects-tab">
        <TabBar tabs={TABS} active={tab} onChange={setTab} />
      </div>

      <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />

      <div className="flex-1 overflow-y-auto p-6 px-8">
        {/* DASHBOARD TAB */}
        {tab === 'dashboard' && (
          <ClassDashboard classObj={classObj} students={students} projects={projects} allMarks={allMarks} allCriteria={allCriteria} />
        )}

        {/* ROSTER TAB */}
        {tab === 'roster' && (
          <div>
            {photoError && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-900/50 bg-red-950/30 px-4 py-3 text-sm text-red-400">
                {photoError}
                <button onClick={() => setPhotoError(null)} className="shrink-0 text-red-400/70 hover:text-red-300">✕</button>
              </div>
            )}
            <form onSubmit={handleAddStudent} className="flex gap-2 mb-6 max-w-sm">
              <Input
                placeholder="Student name"
                value={addStudentName}
                onChange={e => setAddStudentName(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" variant="primary" disabled={!addStudentName.trim()}>
                <Plus size={15} /> Add
              </Button>
            </form>

            {students.length === 0 ? (
              <p className="text-sm text-gray-400/70">No students yet. Add one above or import a CSV from the Classes page.</p>
            ) : (
              <>
                {/* Sort controls — pinned under the tabs while the roster scrolls */}
                <div className="sticky -top-6 z-10 -mx-8 px-8 py-3 mb-2 flex items-center gap-2 bg-gray-950/85 backdrop-blur-md">
                  <ArrowUpDown size={13} className="text-gray-400/60 shrink-0" />
                  {([
                    { id: 'default', label: 'Default' },
                    { id: 'name',    label: 'A → Z' },
                    { id: 'name-last', label: 'Last Name' },
                    { id: 'mark-high', label: 'Mark ↓' },
                    { id: 'mark-low',  label: 'Mark ↑' },
                  ] as { id: SortMode; label: string }[]).map(opt => (
                    <button
                      key={opt.id}
                      onClick={() => setSortMode(opt.id)}
                      disabled={presenting && opt.id.startsWith('mark')}
                      title={presenting && opt.id.startsWith('mark') ? 'Sorting by mark is off in presentation mode' : undefined}
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-medium transition-all disabled:opacity-30 disabled:cursor-not-allowed',
                        activeSort === opt.id
                          ? 'btn-accent'
                          : 'bg-gray-800 text-gray-400 hover:text-gray-100 hover:bg-gray-750'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <span className="ml-auto text-xs text-gray-400/50 mr-2">{students.length} students</span>
                  <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-gray-800">
                    {ROSTER_VIEWS.map(v => (
                      <button
                        key={v.id}
                        onClick={() => setRosterView(v.id)}
                        className={cn(
                          'px-3 py-1 rounded-full text-xs font-medium transition-all',
                          rosterView === v.id ? 'btn-accent' : 'text-gray-400 hover:text-gray-100'
                        )}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>

              {(() => {
                  const sorted = (() => {
                    if (sortMode === 'name') {
                      return [...students].sort((a, b) => {
                        const na = a.firstName ? `${a.firstName} ${a.name}` : a.name
                        const nb = b.firstName ? `${b.firstName} ${b.name}` : b.name
                        return na.localeCompare(nb)
                      })
                    }
                    if (sortMode === 'name-last') {
                      const lastNameOf = (s: typeof students[number]) =>
                        s.firstName ? s.name : (s.name.trim().split(/\s+/).pop() ?? s.name)
                      return [...students].sort((a, b) => lastNameOf(a).localeCompare(lastNameOf(b)))
                    }
                    if (activeSort === 'mark-high' || activeSort === 'mark-low') {
                      return [...students].sort((a, b) => {
                        const ma = getSemesterMark(a.id)
                        const mb = getSemesterMark(b.id)
                        if (ma === null && mb === null) return 0
                        if (ma === null) return 1
                        if (mb === null) return -1
                        return sortMode === 'mark-high' ? mb - ma : ma - mb
                      })
                    }
                    return students
                  })()

                  if (rosterView !== 'cards') {
                    const viewProps = {
                      students: sorted,
                      semesterMark: getSemesterMark,
                      projectMarks: getProjectMarks,
                      avatar: (st: Student, size: number) => (
                        <StudentAvatar
                          student={st} size={size} uploading={uploadingStudentId === st.id}
                          onPhotoClick={() => handlePhotoClick(st.id)} onPhotoDrop={file => handlePhotoDrop(st.id, file)}
                        />
                      ),
                      cardColor: studentColor,
                      onSelect: setDetailStudentId,
                      onDelete: setDeleteStudentId,
                    }
                    if (rosterView === 'compact') return <CompactCards {...viewProps} />
                    if (rosterView === 'list') return <RosterList {...viewProps} />
                    if (rosterView === 'faces') return <FaceWall {...viewProps} />
                    return <StandingBoard {...viewProps} />
                  }

                  return (
              <div className="roster-grid grid grid-cols-2 xl:grid-cols-5 2xl:grid-cols-6 gap-4">
                {sorted.map(s => (
                  editStudentId === s.id ? (
                    <div key={s.id} className="bg-gray-800 border border-gray-200/40 rounded-xl p-4 flex flex-col gap-2">
                      <input
                        className="bg-gray-750 border border-gray-600 rounded px-2 py-1 text-sm text-gray-100 focus:outline-none w-full"
                        value={editStudentName}
                        autoFocus
                        onChange={e => setEditStudentName(e.target.value)}
                        onBlur={async () => {
                          if (editStudentName.trim()) await updateStudentName(s.id, editStudentName.trim())
                          setEditStudentId(null)
                        }}
                        onKeyDown={async e => {
                          if (e.key === 'Enter') {
                            if (editStudentName.trim()) await updateStudentName(s.id, editStudentName.trim())
                            setEditStudentId(null)
                          }
                          if (e.key === 'Escape') setEditStudentId(null)
                        }}
                      />
                      <p className="text-xs text-gray-400">Enter to save, Esc to cancel</p>
                    </div>
                  ) : (
                    <StudentCard
                      key={s.id}
                      student={s}
                      semesterMark={getSemesterMark(s.id)}
                      projectMarks={getProjectMarks(s.id)}
                      onEdit={() => { setEditStudentId(s.id); setEditStudentName(s.name) }}
                      onDelete={() => setDeleteStudentId(s.id)}
                      onPhotoClick={() => handlePhotoClick(s.id)}
                      onPhotoDrop={(file) => handlePhotoDrop(s.id, file)}
                      onSelect={() => setDetailStudentId(s.id)}
                      uploading={uploadingStudentId === s.id}
                    />
                  )
                ))}
              </div>
                  )
              })()}
              </>
            )}
          </div>
        )}

        {/* PROJECTS TAB */}
        {tab === 'projects' && (() => {
          const professionalMarkProject = projects.find(p => p.isProfessionalMark)
          const regularProjects = projects.filter(p => !p.isProfessionalMark)

          return (
          <div>
            <div className="flex justify-end gap-2 mb-4">
              {!professionalMarkProject && (
                <Button variant="secondary" size="sm" onClick={addProfessionalMark}>
                  <Star size={15} /> Add Professional Mark
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={() => setAddProjectOpen(true)} data-tutorial="new-project-btn">
                <Plus size={15} /> New Project
              </Button>
            </div>

            {professionalMarkProject && (() => {
              const p = professionalMarkProject
              const pCriteria = allCriteria.filter(c => c.projectId === p.id)
              const pMarks = allMarks.filter(m => m.projectId === p.id)
              const markedStudents = students.filter(s =>
                pCriteria.some(c => pMarks.some(m => m.studentId === s.id && m.criterionId === c.id))
              ).length
              const totalStudents = students.length
              const progressPct = totalStudents > 0 ? (markedStudents / totalStudents) * 100 : 0
              const allDone = markedStudents === totalStudents && totalStudents > 0

              return (
                <div
                  className="bg-gray-850 border border-amber-500/30 rounded-2xl p-7 mb-4 group relative cursor-pointer select-none hover:border-amber-500/50 hover:bg-gray-800 transition-all duration-200 shadow-sm shadow-black/20"
                  onClick={() => navigate(`/classes/${classId}/projects/${p.id}`)}
                >
                  <div className="flex items-start justify-between mb-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                      <Star size={13} /> Professional Mark
                    </span>
                    <button
                      onClick={e => { e.stopPropagation(); setDeleteProjectId(p.id) }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-red-400 transition-all relative z-10"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <h3 className="text-3xl font-bold text-gray-100 mb-3 leading-tight">{p.name}</h3>

                  {/* Weight — inline editable */}
                  <div className="flex flex-wrap gap-3 mt-1" onClick={e => e.stopPropagation()}>
                    <label className="flex items-center gap-2.5 px-5 py-2.5 bg-gray-900 border border-gray-700 rounded-lg cursor-text hover:border-gray-600 transition-colors">
                      <span className="text-xs font-semibold uppercase tracking-wider shrink-0 text-amber-400">Worth</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={Math.round(p.semesterWeight * 100)}
                        onBlur={async e => {
                          const pct = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                          await updateProject(p.id, { semesterWeight: pct / 100 })
                        }}
                        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                        className="w-14 bg-transparent text-sm text-gray-300 focus:text-gray-100 focus:outline-none"
                      />
                      <span className="text-sm text-gray-400">% of semester</span>
                    </label>
                  </div>
                  {/* Marking progress */}
                  <div className="mt-4 pt-3 border-t border-gray-700/60">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs text-gray-400/70">
                        {markedStudents === 0 ? 'Not started' : allDone ? 'All marked ✓' : `${markedStudents} / ${totalStudents} marked`}
                      </span>
                      {markedStudents > 0 && (
                        <span className={`text-xs font-medium ${allDone ? 'text-emerald-500' : 'text-gray-400'}`}>
                          {Math.round(progressPct)}%
                        </span>
                      )}
                    </div>
                    <div className="h-1 bg-gray-900 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${allDone ? 'bg-emerald-500' : 'bg-amber-400'}`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              )
            })()}

            {regularProjects.length === 0 ? (
              <p className="text-sm text-gray-400/70">No projects yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {regularProjects.map(p => {
                  const pCriteria = allCriteria.filter(c => c.projectId === p.id)
                  const pMarks = allMarks.filter(m => m.projectId === p.id)
                  const markedStudents = students.filter(s =>
                    pCriteria.some(c => pMarks.some(m => m.studentId === s.id && m.criterionId === c.id))
                  ).length
                  const totalStudents = students.length
                  const progressPct = totalStudents > 0 ? (markedStudents / totalStudents) * 100 : 0
                  const allDone = markedStudents === totalStudents && totalStudents > 0

                  return (
                    <div
                      key={p.id}
                      className="bg-gray-850 border border-gray-700 rounded-2xl p-7 group relative cursor-pointer select-none hover:border-indigo-500/30 hover:bg-gray-800 transition-all duration-200 shadow-sm shadow-black/20 hover:shadow-md hover:shadow-black/25"
                      onClick={() => navigate(`/classes/${classId}/projects/${p.id}`)}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <span className="text-base font-bold text-gray-100">{Math.round(p.semesterWeight * 100)}% of semester</span>
                        <button
                          onClick={e => { e.stopPropagation(); setDeleteProjectId(p.id) }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-red-400 transition-all relative z-10"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <h3 className="text-3xl font-bold text-gray-100 mb-3 leading-tight">{p.name}</h3>
                      {(() => {
                        const span = projectWeekSpan(p, classObj.startDate)
                        return (
                          <p className="text-sm text-gray-400 mb-3">
                            {span
                              ? <><span className="font-semibold text-gray-100">{span.weeks} {span.weeks === 1 ? 'week' : 'weeks'}</span>
                                  {span.semesterWeeks && ` · ${span.semesterWeeks[0] === span.semesterWeeks[1] ? `Week ${span.semesterWeeks[0]}` : `Weeks ${span.semesterWeeks[0]}–${span.semesterWeeks[1]}`}`}</>
                              : `Add ${p.startDate ? 'a due date' : p.dueDate ? 'a start date' : 'start and due dates'} to see how many weeks it runs`}
                          </p>
                        )
                      })()}

                      {/* Date fields — always visible, inline editable */}
                      <div className="flex flex-wrap gap-3 mt-1" onClick={e => e.stopPropagation()}>
                        <label className="flex items-center gap-5 px-5 py-2.5 bg-gray-900 border border-gray-700 rounded-lg cursor-pointer hover:border-gray-600 transition-colors group/date">
                          <Calendar size={13} className="shrink-0 text-indigo-500" />
                          <span className="text-xs font-semibold uppercase tracking-wider shrink-0 text-indigo-500">Start</span>
                          <input
                            type="date"
                            value={p.startDate ?? ''}
                            onChange={async e => {
                              await updateProject(p.id, { startDate: e.target.value || undefined })
                            }}
                            className="bg-transparent text-sm text-gray-300 focus:text-gray-100 focus:outline-none cursor-pointer w-[6.5rem]"
                          />
                        </label>
                        <label className="flex items-center gap-5 px-5 py-2.5 bg-gray-900 border border-gray-700 rounded-lg cursor-pointer hover:border-gray-600 transition-colors group/date">
                          <Calendar size={13} className="shrink-0 text-indigo-500" />
                          <span className="text-xs font-semibold uppercase tracking-wider shrink-0 text-indigo-500">Due</span>
                          <input
                            type="date"
                            value={p.dueDate ?? ''}
                            onChange={async e => {
                              await updateProject(p.id, { dueDate: e.target.value })
                            }}
                            className="bg-transparent text-sm text-gray-300 focus:text-gray-100 focus:outline-none cursor-pointer w-[6.5rem]"
                          />
                        </label>
                      </div>
                      {/* Marking progress */}
                      <div className="mt-4 pt-3 border-t border-gray-700/60">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs text-gray-400/70">
                            {markedStudents === 0 ? 'Not started' : allDone ? 'All marked ✓' : `${markedStudents} / ${totalStudents} marked`}
                          </span>
                          {markedStudents > 0 && (
                            <span className={`text-xs font-medium ${allDone ? 'text-emerald-500' : 'text-gray-400'}`}>
                              {Math.round(progressPct)}%
                            </span>
                          )}
                        </div>
                        <div className="h-1 bg-gray-900 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${allDone ? 'bg-emerald-500' : 'bg-indigo-400'}`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          )
        })()}

        {/* SCHEDULE TAB */}
        {tab === 'schedule' && classId && (
          <div className="flex flex-col gap-5">
            {/* Sub-view toggle */}
            <div className="flex items-center gap-2">
              {(['weekly', 'calendar', 'gantt'] as const).map(v => (
                <button
                  key={v}
                  onClick={() => setScheduleView(v)}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs font-medium transition-all',
                    scheduleView === v
                      ? 'btn-accent'
                      : 'bg-gray-800 text-gray-400 hover:text-gray-100 hover:bg-gray-750'
                  )}
                >
                  {v === 'weekly' ? 'Weekly Schedule' : v === 'calendar' ? 'Calendar' : 'Gantt Chart'}
                </button>
              ))}
            </div>

            {scheduleView === 'weekly' && (
              <ClassSchedule
                classId={classId}
                startDate={classObj.startDate}
                projects={projects}
              />
            )}

            {scheduleView === 'calendar' && (
              <CalendarView
                classId={classId}
                startDate={classObj.startDate}
                projects={projects}
              />
            )}

            {scheduleView === 'gantt' && (
              <GanttChart
                projects={projects}
                classStartDate={classObj.startDate}
                className={classObj.name}
              />
            )}
          </div>
        )}

        {/* CATEGORIES TAB */}
        {tab === 'categories' && (
          <CategoryDrawPanel projects={projects} students={students} />
        )}

        {/* COMPETENCIES TAB */}
        {tab === 'competencies' && classId && (
          <CompetencyTab classId={classId} projects={projects} allCriteria={allCriteria} />
        )}

        {/* ANALYTICS TAB */}
        {tab === 'analytics' && (
          <ClassAnalytics students={students} projects={projects} allMarks={allMarks} allCriteria={allCriteria} onSelectStudent={setDetailStudentId} />
        )}
      </div>

      {/* Student detail panel */}
      {(() => {
        const s = students.find(st => st.id === detailStudentId)
        return (
          <SlideOver
            open={!!detailStudentId}
            onClose={() => setDetailStudentId(null)}
            title={s ? (s.firstName ? `${s.firstName} ${s.name}` : s.name) : ''}
            size="lg"
          >
            {s && (
              <StudentDetail
                student={s}
                projects={projects}
                allMarks={allMarks.filter(m => m.studentId === s.id)}
                allCriteria={allCriteria}
                classId={classId!}
                onOpenOverall={() => { setDetailStudentId(null); setOverallStart(s.id) }}
              />
            )}
          </SlideOver>
        )
      })()}

      {overallStart && classId && (
        <OverallSheetModal
          classId={classId}
          className={classObj.name}
          students={students}
          projects={projects}
          allMarks={allMarks}
          allCriteria={allCriteria}
          startStudentId={overallStart}
          onClose={() => setOverallStart(null)}
        />
      )}

      <SlideOver open={addProjectOpen} onClose={() => setAddProjectOpen(false)} title="New Project">
        {classId && <ProjectForm classId={classId} onDone={() => setAddProjectOpen(false)} />}
      </SlideOver>

      <Modal open={deletingClass} onClose={() => { setDeletingClass(false); setDeleteError(null) }} title="Delete Class">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-400">
            This will permanently delete <span className="text-gray-100 font-medium">{classObj.name}</span>, all its students, projects, and marks. This cannot be undone.
          </p>
          {deleteError && <p className="text-sm text-red-400 bg-red-950/30 border border-red-900/50 rounded-lg px-3 py-2">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setDeletingClass(false); setDeleteError(null) }}>Cancel</Button>
            <Button variant="danger" onClick={async () => {
              try {
                await deleteClass(classId!)
                navigate('/classes')
              } catch (err) {
                setDeleteError(err instanceof Error ? err.message : 'Delete failed — please try again')
              }
            }}>Delete Class</Button>
          </div>
        </div>
      </Modal>

      <Modal open={editingClass} onClose={() => setEditingClass(false)} title="Rename Class">
        <div className="flex flex-col gap-4">
          <Input value={className} onChange={e => setClassName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleEditClass()} autoFocus />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditingClass(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleEditClass}>Save</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!deleteStudentId} onClose={() => setDeleteStudentId(null)} title="Remove Student">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-400">Remove this student and all their marks? This cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteStudentId(null)}>Cancel</Button>
            <Button variant="danger" onClick={async () => { await deleteStudent(deleteStudentId!); setDeleteStudentId(null) }}>Remove</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!deleteProjectId} onClose={() => setDeleteProjectId(null)} title="Delete Project">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-400">Delete this project and all associated marks and rubrics? This cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteProjectId(null)}>Cancel</Button>
            <Button variant="danger" onClick={async () => { await deleteProject(deleteProjectId!); setDeleteProjectId(null) }}>Delete</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
