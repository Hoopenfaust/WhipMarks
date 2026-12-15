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

/** Ask Claude for a first draft of "What you did well", "What to improve" and the
 *  personal & professional qualities paragraph. */
export async function draftOverallComments(firstName: string, className: string, summary: string): Promise<{ wellDone: string; improve: string; qualities: string }> {
  const res = await fetch('/api/overall-comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName, className, summary }),
  })
  const result = await res.json() as { content?: { type: string; text: string }[]; error?: string }
  if (!res.ok) throw new Error(result.error ?? `Server error ${res.status}`)
  const text = result.content?.find(b => b.type === 'text')?.text ?? ''
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) throw new Error('No JSON found in response')
  const parsed = JSON.parse(match[0]) as { wellDone?: string; improve?: string; qualities?: string }
  return { wellDone: parsed.wellDone ?? '', improve: parsed.improve ?? '', qualities: parsed.qualities ?? '' }
}
