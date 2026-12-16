import { useState, useRef, useEffect } from 'react'
import { useParams, useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom'
import { Plus, Trash2, Pencil, BarChart2, ChevronRight, Star, ArrowUpDown, Calendar, FileText } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useClass, updateClass, deleteClass } from '../db/hooks/useClasses'
import { useStudents, addStudent, deleteStudent, updateStudentName, updateStudentPhoto } from '../db/hooks/useStudents'
import { useProjects, createProject, updateProject, deleteProject } from '../db/hooks/useProjects'
import { bulkAddCriteria } from '../db/hooks/useCriteria'
import { useAllMarksForClass } from '../db/hooks/useMarks'
import { db } from '../db/db'
import { calcMarkedPercentage, calcStudentSemesterMark } from '../utils/marks'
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
import { CompactCards, RosterList, FaceWall, StandingBoard } from '../components/class/RosterViews'
import { ROSTER_VIEWS, type RosterView } from '../components/class/rosterViewOptions'
import type { Student, Project } from '../types'
import { cn } from '../utils/cn'
import { studentColor } from '../components/class/studentColor'
import { StudentAvatar, StudentCard } from '../components/class/StudentCard'
import { StudentDetail } from '../components/class/StudentDetail'
import { ProjectForm } from '../components/class/ProjectForm'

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
