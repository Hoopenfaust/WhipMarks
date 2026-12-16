import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X, Mic, Square, Sparkles, Loader2, Printer, Mail, ArrowLeft, ArrowRight } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import type { Student, Project, RubricCriterion, Mark } from '../../types'
import { useCompetencies, useAllCriterionCompetenciesForProject } from '../../db/hooks/useCompetencies'
import { useImprovementNotesForProjects } from '../../db/hooks/useImprovementNotes'
import { updateStudentOverallComments } from '../../db/hooks/useStudents'
import { calcStudentSemesterMark, carletonLetterGrade, gradeColor } from '../../utils/marks'
import { competencyScores, studentSemesterSummary, overallProjects, askOverallQuestions, draftOverallComments, type CompetencyScore, type OverallProjectRow } from '../../utils/overall'
import { emailOverallSheet } from '../../utils/emailStudent'
import { useDictation } from '../../utils/useDictation'
import { OverallReport } from '../marking/OverallReport'
import { StudentAvatar } from '../marking/StudentAvatar'
import { cn } from '../../utils/cn'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isTauri = typeof (window as any).__TAURI_INTERNALS__ !== 'undefined'
const displayNameOf = (s: Student) => s.firstName ? `${s.firstName} ${s.name}` : s.name

interface Props {
  classId: string
  className: string
  students: Student[]
  projects: Project[]
  allMarks: Mark[]
  allCriteria: RubricCriterion[]
  startStudentId?: string
  onClose: () => void
}

/** Step through the class writing each student's overall marking sheet: overall mark,
 *  competencies, "What you did well" and "What to improve", then save as PDF or email it. */
export function OverallSheetModal({ classId, className, students, projects, allMarks, allCriteria, startStudentId, onClose }: Props) {
  const [idx, setIdx] = useState(() => Math.max(0, students.findIndex(s => s.id === startStudentId)))
  const competencies = useCompetencies(classId)
  const criterionComps = useAllCriterionCompetenciesForProject(allCriteria.map(c => c.id))
  const improvementNotes = useImprovementNotesForProjects(projects.map(p => p.id))
  // The editor saves its comments (finishing any dictation first) before the student changes or the window closes.
  const flushRef = useRef<() => Promise<void>>(async () => {})

  const student = students[Math.min(idx, students.length - 1)]
  const go = useCallback(async (to: number) => {
    if (to < 0 || to >= students.length) return
    await flushRef.current()
    setIdx(to)
  }, [students.length])
  const close = useCallback(async () => { await flushRef.current(); onClose() }, [onClose])

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT') { if (e.key === 'Escape') t.blur(); return }
      if (e.key === 'ArrowLeft') go(idx - 1)
      if (e.key === 'ArrowRight') go(idx + 1)
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [go, close, idx])

  if (!student) return null
  const overallPct = calcStudentSemesterMark(student.id, projects, allMarks, allCriteria)
  const scores = competencyScores(student.id, competencies, criterionComps, allCriteria, allMarks)
  const summary = () => studentSemesterSummary(student, projects, allCriteria, allMarks, improvementNotes, scores)
  const projectRows = overallProjects(student.id, projects, allCriteria, allMarks)

  const navBtn = 'p-1.5 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-gray-800 disabled:opacity-25 disabled:cursor-not-allowed transition-colors'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={close}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="relative bg-gray-900/95 backdrop-blur-xl border border-gray-700/70 rounded-3xl shadow-[0_30px_80px_rgba(0,0,0,0.6)] w-full max-w-6xl h-[90vh] z-10 flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-gray-700/60 shrink-0 px-4 py-4">
          <button onClick={() => go(idx - 1)} disabled={idx === 0} className={navBtn}><ChevronLeft size={20} /></button>
          <div className="flex-1 flex items-center justify-center gap-3 min-w-0">
            <StudentAvatar student={student} className="w-12 h-12 text-base ring-2 ring-orange-500/40" />
            <div className="min-w-0">
              <p className="font-semibold text-gray-100 truncate">{displayNameOf(student)}</p>
              <div className="flex items-center gap-2 mt-0.5 text-xs">
                <span className="text-gray-400/70">{idx + 1} of {students.length} · Overall sheet</span>
                {overallPct !== null && (
                  <span className={cn('font-semibold wm-private', gradeColor(overallPct))} data-wm-student={student.id}>
                    {overallPct.toFixed(1)}% · {carletonLetterGrade(overallPct)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button onClick={() => go(idx + 1)} disabled={idx === students.length - 1} className={navBtn}><ChevronRight size={20} /></button>
          <button onClick={close} className="p-2 text-gray-400 hover:text-gray-100 rounded-lg hover:bg-gray-800 transition-colors"><X size={16} /></button>
        </div>

        <Editor
          key={student.id}
          student={student}
          className={className}
          overallPct={overallPct}
          scores={scores}
          projectRows={projectRows}
          summary={summary}
          flushRef={flushRef}
        />
      </div>
    </div>
  )
}

interface EditorProps {
  student: Student
  className: string
  overallPct: number | null
  scores: CompetencyScore[]
  projectRows: OverallProjectRow[]
  summary: () => string
  flushRef: React.MutableRefObject<() => Promise<void>>
}

type Comments = { wellDone: string; improve: string; qualities: string; projectComments: Record<string, string> }

// Questions Claude asked and the answers so far. Lives only while the wizard is open.
interface Wizard {
  phase: 'asking' | 'answering' | 'drafting'
  questions: string[]
  answers: string[]
  step: number
}

const sameComments = (a: Record<string, string>, b: Record<string, string>) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const k of keys) if ((a[k] ?? '') !== (b[k] ?? '')) return false
  return true
}

function Editor({ student, className, overallPct, scores, projectRows, summary, flushRef }: EditorProps) {
  const [wellDone, setWellDone] = useState(student.overallWellDone ?? '')
  const [improve, setImprove] = useState(student.overallImprove ?? '')
  const [qualities, setQualities] = useState(student.overallQualities ?? '')
  const [projectComments, setProjectComments] = useState<Record<string, string>>(student.overallProjectComments ?? {})
  const [wizard, setWizard] = useState<Wizard | null>(null)
  const [busy, setBusy] = useState<'pdf' | 'email' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const wellDict = useDictation(setWellDone)
  const improveDict = useDictation(setImprove)
  const qualitiesDict = useDictation(setQualities)
  // Dictation into the wizard's current answer.
  const answerDict = useDictation(update => setWizard(w => {
    if (!w) return w
    const answers = [...w.answers]
    answers[w.step] = update(answers[w.step] ?? '')
    return { ...w, answers }
  }))
  const drafting = wizard !== null

  // Latest values for flush, which runs from the parent after this render.
  const latest = useRef<Comments>({ wellDone, improve, qualities, projectComments })
  useEffect(() => { latest.current = { wellDone, improve, qualities, projectComments } })

  async function save(c: Comments) {
    if (c.wellDone === (student.overallWellDone ?? '') && c.improve === (student.overallImprove ?? '') &&
        c.qualities === (student.overallQualities ?? '') && sameComments(c.projectComments, student.overallProjectComments ?? {})) return
    try { await updateStudentOverallComments(student.id, c.wellDone, c.improve, c.qualities, c.projectComments) }
    catch { setError('Couldn’t save the comments — please try again.') }
  }
  const saveLatest = () => save(latest.current)

  async function flush(): Promise<Comments> {
    await answerDict.stop()
    const c: Comments = {
      wellDone: await wellDict.stop(latest.current.wellDone),
      improve: await improveDict.stop(latest.current.improve),
      qualities: await qualitiesDict.stop(latest.current.qualities),
      projectComments: latest.current.projectComments,
    }
    setWellDone(c.wellDone); setImprove(c.improve); setQualities(c.qualities)
    await save(c)
    return c
  }
  useEffect(() => { flushRef.current = async () => { await flush() } })

  const request = () => ({
    firstName: student.firstName || student.name.split(' ')[0],
    className,
    summary: summary(),
    projects: projectRows.map(p => ({ id: p.id, name: p.name })),
  })

  // Step 1: Claude reads the record and asks a few questions about the student.
  async function startWizard() {
    const hasText = wellDone.trim() || improve.trim() || qualities.trim() || Object.values(projectComments).some(t => t.trim())
    if (hasText && !window.confirm('Replace this sheet’s comments with a new draft from Claude?')) return
    await flush()
    const req = request()
    if (!req.summary) { setError('Nothing marked yet for this student — there’s nothing to draft from.'); return }
    setError(null)
    setWizard({ phase: 'asking', questions: [], answers: [], step: 0 })
    try {
      const questions = await askOverallQuestions(req)
      setWizard(w => w && { phase: 'answering', questions, answers: questions.map(() => ''), step: 0 })
    } catch (err) {
      setWizard(null)
      setError(`Couldn’t get questions from Claude: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function goToQuestion(step: number) {
    if (!wizard) return
    const text = await answerDict.stop(wizard.answers[wizard.step] ?? '')
    setWizard(w => {
      if (!w) return w
      const answers = [...w.answers]
      answers[w.step] = text
      return { ...w, answers, step: Math.max(0, Math.min(step, w.questions.length - 1)) }
    })
  }

  // Step 2: draft everything from the record and the answers.
  async function finishWizard() {
    if (!wizard) return
    const current = await answerDict.stop(wizard.answers[wizard.step] ?? '')
    const answers = wizard.answers.map((a, i) => i === wizard.step ? current : a)
    setWizard({ ...wizard, answers, phase: 'drafting' })
    try {
      const d = await draftOverallComments({
        ...request(),
        answers: wizard.questions.map((question, i) => ({ question, answer: answers[i] ?? '' })),
      })
      setWellDone(d.wellDone); setImprove(d.improve); setQualities(d.qualities); setProjectComments(d.projectComments)
      await save(d)
      setWizard(null)
    } catch (err) {
      // Keep the answers so nothing typed is lost; the button can be pressed again.
      setWizard({ ...wizard, answers, phase: 'answering' })
      setError(`Couldn’t draft the comments: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function cancelWizard() {
    await answerDict.stop()
    setWizard(null)
  }

  async function savePdf() {
    await flush()
    if (!isTauri) { window.print(); return }
    setBusy('pdf')
    try { await invoke('save_page_pdf', { filename: `${displayNameOf(student)}_Overall.pdf` }) }
    catch (err) { setError(`Couldn’t save the PDF: ${err}`) }
    finally { setBusy(null) }
  }

  async function sendEmail() {
    const c = await flush()
    setBusy('email')
    try {
      await emailOverallSheet({ student, className, overallPct, competencies: scores, projects: projectRows,
        wellDone: c.wellDone, improve: c.improve, qualities: c.qualities, projectComments: c.projectComments })
    }
    catch (err) { setError(`Couldn’t open the email: ${err}`) }
    finally { setBusy(null) }
  }

  const report = { student, className, overallPct, competencies: scores, projects: projectRows, wellDone, improve, qualities, projectComments }
  const card = 'bg-white/[0.025] border border-gray-700/80 rounded-2xl p-4'
  const dictButton = (dict: typeof wellDict) => (
    <button
      onClick={dict.toggle}
      disabled={dict.finishing || (dict !== answerDict && drafting)}
      title={dict.recording ? 'Stop recording' : 'Dictate'}
      className={cn(
        'flex items-center gap-1.5 rounded-lg font-medium transition-colors px-2.5 py-1 text-xs',
        dict.recording
          ? 'bg-red-500/20 border border-red-500/50 text-red-400 animate-pulse'
          : 'bg-gray-800 border border-gray-700 text-gray-400 hover:text-gray-100 hover:border-gray-600'
      )}
    >
      {dict.recording ? <Square size={12} /> : <Mic size={12} />}
      {dict.recording ? 'Stop' : dict.finishing ? 'Tidying…' : 'Dictate'}
    </button>
  )

  const wizardPanel = wizard && (
    <div className={cn(card, 'border-orange-500/40 flex flex-col gap-3')}>
      {wizard.phase === 'asking' && (
        <div className="flex items-center gap-2">
          <p className="flex-1 flex items-center gap-2 text-sm text-gray-300"><Loader2 size={14} className="animate-spin" /> Claude is reading {student.firstName || student.name}’s semester and writing questions for you…</p>
          <button onClick={cancelWizard} className="text-xs text-gray-400 hover:text-gray-100 px-2 py-1">Cancel</button>
        </div>
      )}
      {wizard.phase === 'drafting' && (
        <p className="flex items-center gap-2 text-sm text-gray-300"><Loader2 size={14} className="animate-spin" /> Writing the sheet from your answers…</p>
      )}
      {wizard.phase === 'answering' && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-orange-400">Question {wizard.step + 1} of {wizard.questions.length}</p>
            {dictButton(answerDict)}
          </div>
          <p className="text-sm font-semibold text-gray-100">{wizard.questions[wizard.step]}</p>
          <textarea
            key={wizard.step}
            autoFocus
            value={wizard.answers[wizard.step] ?? ''}
            onChange={e => { const v = e.target.value; setWizard(w => w && { ...w, answers: w.answers.map((a, i) => i === w.step ? v : a) }) }}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                if (wizard.step < wizard.questions.length - 1) goToQuestion(wizard.step + 1)
                else finishWizard()
              }
            }}
            placeholder={answerDict.recording ? 'Listening…' : 'Type or dictate your answer, or leave it blank to skip'}
            rows={4}
            className={cn(
              'w-full bg-black/20 border rounded-xl px-3 py-3 text-sm text-gray-100 placeholder-gray-600 resize-y focus:outline-none focus:border-gray-500 wm-private',
              answerDict.recording ? 'border-red-500/50' : 'border-gray-700'
            )}
            data-wm-student={student.id}
          />
          <div className="flex items-center gap-2">
            <button onClick={cancelWizard} className="text-xs text-gray-400 hover:text-gray-100 px-2 py-1">Cancel</button>
            <div className="flex-1" />
            <button
              onClick={() => goToQuestion(wizard.step - 1)}
              disabled={wizard.step === 0 || answerDict.finishing}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-800 border border-gray-700 text-gray-300 hover:text-gray-100 disabled:opacity-30"
            >
              <ArrowLeft size={13} /> Back
            </button>
            {wizard.step < wizard.questions.length - 1 ? (
              <>
                <button onClick={finishWizard} disabled={answerDict.finishing} className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-400 hover:text-gray-100 disabled:opacity-30">
                  Write it now
                </button>
                <button
                  onClick={() => goToQuestion(wizard.step + 1)}
                  disabled={answerDict.finishing}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium btn-accent disabled:opacity-50"
                >
                  Next <ArrowRight size={13} />
                </button>
              </>
            ) : (
              <button onClick={finishWizard} disabled={answerDict.finishing} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium btn-accent disabled:opacity-50">
                <Sparkles size={13} /> Write the sheet
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )

  return (
    <>
      <div className="flex-1 min-h-0 grid grid-cols-2">
        {/* Editing */}
        <div className="overflow-y-auto p-5 flex flex-col gap-4 border-r border-gray-700/60">
          {!wizard && (
            <div className="flex items-center gap-2">
              <button
                onClick={startWizard}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium btn-accent"
              >
                <Sparkles size={13} /> Draft with Claude
              </button>
              <span className="text-xs text-gray-400/70">Claude asks you a few questions about this student, then writes the sheet</span>
            </div>
          )}

          {error && <p className="text-sm text-red-400 bg-red-950/30 border border-red-900/50 rounded-lg px-3 py-2">{error}</p>}

          {wizardPanel}

          {projectRows.length > 0 && (
            <div className={card}>
              <p className="text-sm font-semibold text-gray-100 mb-2">Project comments</p>
              <div className="flex flex-col gap-2">
                {projectRows.map(p => (
                  <div key={p.id}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-gray-300">{p.name}</span>
                      <span className={cn('font-semibold wm-private', p.pct === null ? 'text-gray-400/60' : gradeColor(p.pct))} data-wm-student={student.id}>
                        {p.pct === null ? 'Not marked' : `${p.pct.toFixed(0)}%`}
                      </span>
                    </div>
                    <textarea
                      value={projectComments[p.id] ?? ''}
                      onChange={e => { const v = e.target.value; setProjectComments(c => ({ ...c, [p.id]: v })) }}
                      onBlur={saveLatest}
                      disabled={drafting}
                      placeholder={drafting ? 'Drafting…' : 'One short comment on this project…'}
                      rows={2}
                      className="w-full bg-black/20 border border-gray-700 rounded-xl px-3 py-2 text-sm text-gray-100 placeholder-gray-600 resize-y focus:outline-none focus:border-gray-500 disabled:opacity-50 wm-private"
                      data-wm-student={student.id}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {([
            { title: 'What you did well', value: wellDone, set: setWellDone, dict: wellDict },
            { title: 'What to improve', value: improve, set: setImprove, dict: improveDict },
            { title: 'Personal & Professional Qualities', value: qualities, set: setQualities, dict: qualitiesDict,
              hint: 'Who they are beyond design: how they work, communicate and take feedback, and what will help them in their career and life. Claude drafts this from your answers, your Notes on the student and their Professional Mark.' },
          ] as { title: string; value: string; set: (v: string) => void; dict: typeof wellDict; hint?: string }[]).map(({ title, value, set, dict, hint }) => (
            <div key={title} className={card}>
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-semibold text-gray-100">{title}</p>
                {dictButton(dict)}
              </div>
              {hint && <p className="text-xs text-gray-400/70 mb-2 -mt-1">{hint}</p>}
              <textarea
                value={value}
                onChange={e => set(e.target.value)}
                onBlur={saveLatest}
                disabled={drafting}
                placeholder={dict.recording ? 'Listening…' : drafting ? 'Drafting…' : `${title}…`}
                rows={7}
                className={cn(
                  'w-full bg-black/20 border rounded-xl px-3 py-3 text-sm text-gray-100 placeholder-gray-600 resize-y focus:outline-none focus:border-gray-500 disabled:opacity-50 wm-private',
                  dict.recording ? 'border-red-500/50' : 'border-gray-700'
                )}
                data-wm-student={student.id}
              />
            </div>
          ))}

          <div className="flex items-center gap-2 mt-auto pt-2">
            <button
              onClick={savePdf}
              disabled={busy !== null || drafting}
              className="flex items-center gap-2 bg-gray-100 hover:bg-gray-100/80 text-gray-900 text-sm font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              <Printer size={15} /> {busy === 'pdf' ? 'Saving…' : 'Save as PDF'}
            </button>
            <button
              onClick={sendEmail}
              disabled={busy !== null || drafting || !student.email}
              title={student.email ? `Email ${student.email}` : 'No email address for this student'}
              className="flex items-center gap-2 bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 hover:bg-emerald-900/60 text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-40"
            >
              <Mail size={15} /> {busy === 'email' ? 'Opening…' : 'Email'}
            </button>
            {!student.email && <span className="text-xs text-gray-400/70">Add an email in the student’s panel to send it</span>}
          </div>
        </div>

        {/* Live preview of the sheet */}
        <div className="overflow-y-auto p-5 bg-black/20">
          <div className="rounded-xl overflow-hidden shadow-2xl wm-private" data-wm-student={student.id}>
            <OverallReport {...report} />
          </div>
        </div>
      </div>

      {/* Print/PDF copy: a direct child of <body> so it paginates (see .print-portal in index.css) */}
      {createPortal(<div className="print-portal"><OverallReport {...report} /></div>, document.body)}
    </>
  )
}
