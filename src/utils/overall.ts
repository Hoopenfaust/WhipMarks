import type { Student, Project, RubricCriterion, Mark, Competency, CriterionCompetency, ImprovementNote } from '../types'
import { calcMarkedPercentage } from './marks'

export interface CompetencyScore {
  competency: Competency
  pct: number
}

/** A student's mark on each competency: the mean of their marked criteria tagged with it.
 *  Competencies with no tagged criteria, or none marked yet, are left out. */
export function competencyScores(
  studentId: string,
  competencies: Competency[],
  criterionComps: CriterionCompetency[],
  allCriteria: RubricCriterion[],
  allMarks: Mark[],
): CompetencyScore[] {
  return competencies.flatMap(competency => {
    const criterionIds = new Set(criterionComps.filter(r => r.competencyId === competency.id).map(r => r.criterionId))
    const pcts = allCriteria
      .filter(c => criterionIds.has(c.id) && c.maxMarks > 0)
      .flatMap(c => {
        const m = allMarks.find(m => m.studentId === studentId && m.criterionId === c.id)
        return m ? [(m.score / c.maxMarks) * 100] : []
      })
    return pcts.length ? [{ competency, pct: pcts.reduce((a, b) => a + b, 0) / pcts.length }] : []
  })
}

/** Plain-text record of a student's semester (project marks, per-criterion feedback, improvement
 *  notes, competencies) for Claude to draft the overall comments from. */
export function studentSemesterSummary(
  student: Student,
  projects: Project[],
  allCriteria: RubricCriterion[],
  allMarks: Mark[],
  improvementNotes: ImprovementNote[],
  competencies: CompetencyScore[],
): string {
  const lines: string[] = []
  for (const p of projects) {
    const criteria = allCriteria.filter(c => c.projectId === p.id).sort((a, b) => a.sortIndex - b.sortIndex)
    const marks = allMarks.filter(m => m.studentId === student.id && m.projectId === p.id)
    const pct = calcMarkedPercentage(marks, criteria)
    if (pct === null) continue
    lines.push(p.isProfessionalMark
      ? `\nPROFESSIONAL MARK (participation, attitude, timeliness and similar) — ${pct.toFixed(0)}%`
      : `\nPROJECT: ${p.name} — ${pct.toFixed(0)}%`)
    for (const c of criteria) {
      const m = marks.find(m => m.criterionId === c.id)
      if (!m) continue
      lines.push(`- ${c.name}: ${Math.round((m.score / c.maxMarks) * 100)}%${m.feedback.trim() ? ` — feedback: "${m.feedback.trim()}"` : ''}`)
    }
    const note = improvementNotes.find(n => n.studentId === student.id && n.projectId === p.id)?.text.trim()
    if (note) lines.push(`- Room for improvement: "${note}"`)
  }
  if (competencies.length) {
    lines.push('\nCOMPETENCIES:')
    for (const { competency, pct } of competencies) lines.push(`- ${competency.name}: ${pct.toFixed(0)}%`)
  }
  if (student.notes?.trim()) lines.push(`\nINSTRUCTOR'S PRIVATE NOTES ON THE STUDENT:\n${student.notes.trim()}`)
  return lines.join('\n').trim()
}

export interface OverallProjectRow {
  id: string
  name: string
  pct: number | null  // the student's mark on the project so far; null if nothing marked
}

/** The projects listed on the overall sheet, in the order they were set (the Professional Mark is left out). */
export function overallProjects(studentId: string, projects: Project[], allCriteria: RubricCriterion[], allMarks: Mark[]): OverallProjectRow[] {
  return [...projects]
    .filter(p => !p.isProfessionalMark)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(p => ({
      id: p.id,
      name: p.name,
      pct: calcMarkedPercentage(
        allMarks.filter(m => m.studentId === studentId && m.projectId === p.id),
        allCriteria.filter(c => c.projectId === p.id),
      ),
    }))
}

/** POST to one of the api/ Claude routes and parse the JSON object in Claude's reply. */
export async function callClaudeJson(path: string, body: object): Promise<unknown> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await res.json() as { content?: { type: string; text: string }[]; error?: string | { message?: string } }
  if (!res.ok) {
    const e = result.error
    throw new Error((typeof e === 'string' ? e : e?.message) ?? `Server error ${res.status}`)
  }
  const text = result.content?.find(b => b.type === 'text')?.text ?? ''
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) throw new Error('No JSON found in response')
  return JSON.parse(match[0])
}

interface OverallRequest {
  firstName: string
  className: string
  summary: string
  projects: { id: string; name: string }[]
}

/** Step 1 of the wizard: Claude reads the student's record and asks the instructor a few questions. */
export async function askOverallQuestions(req: OverallRequest): Promise<string[]> {
  const parsed = await callClaudeJson('/api/overall-comments', { ...req, mode: 'questions' }) as { questions?: unknown }
  const questions = Array.isArray(parsed.questions)
    ? parsed.questions.filter((q): q is string => typeof q === 'string' && q.trim() !== '')
    : []
  if (!questions.length) throw new Error('Claude didn’t return any questions')
  return questions
}

export interface OverallDraft {
  wellDone: string
  improve: string
  qualities: string
  projectComments: Record<string, string>
}

/** Step 2: draft "What you did well", "What to improve", the personal & professional qualities
 *  paragraph and a short comment per project, from the record and the instructor's answers. */
export async function draftOverallComments(req: OverallRequest & { answers: { question: string; answer: string }[] }): Promise<OverallDraft> {
  const parsed = await callClaudeJson('/api/overall-comments', req) as { wellDone?: unknown; improve?: unknown; qualities?: unknown; projectComments?: unknown }
  const str = (v: unknown) => typeof v === 'string' ? v : ''
  const projectComments: Record<string, string> = {}
  if (parsed.projectComments && typeof parsed.projectComments === 'object') {
    const known = new Set(req.projects.map(p => p.id))
    for (const [id, text] of Object.entries(parsed.projectComments as Record<string, unknown>)) {
      if (known.has(id) && typeof text === 'string' && text.trim()) projectComments[id] = text.trim()
    }
  }
  return { wellDone: str(parsed.wellDone), improve: str(parsed.improve), qualities: str(parsed.qualities), projectComments }
}
