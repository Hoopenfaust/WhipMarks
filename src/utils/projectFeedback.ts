import type { RubricCriterion, RubricDescriptor } from '../types'
import { LEVELS } from './levels'
import { callClaudeJson } from './overall'

interface ScoredCriterion {
  criterion: RubricCriterion
  score: number
  feedback: string
}

/** The level whose score is closest to the mark given (the level buttons set exact scores). */
export function levelFor(c: RubricCriterion, score: number, descriptors: RubricDescriptor[]) {
  const fraction = c.maxMarks > 0 ? score / c.maxMarks : 0
  let best = LEVELS[0]
  let bestGap = Infinity
  for (const level of LEVELS) {
    const target = descriptors.find(d => d.criterionId === c.id && d.level === level.id)?.score ?? level.defaultScore
    const gap = Math.abs(target - fraction)
    if (gap < bestGap) { best = level; bestGap = gap }
  }
  return { level: best, descriptor: descriptors.find(d => d.criterionId === c.id && d.level === best.id)?.text.trim() }
}

/** Plain-text record of one project's marking for Claude: each marked criterion with its level,
 *  the level's rubric description and any feedback already written. */
export function projectMarkingSummary(scored: ScoredCriterion[], descriptors: RubricDescriptor[], improvement: string): string {
  const lines: string[] = []
  for (const { criterion: c, score, feedback } of scored) {
    const { level, descriptor } = levelFor(c, score, descriptors)
    const pct = c.maxMarks > 0 ? Math.round((score / c.maxMarks) * 100) : 0
    lines.push(`CRITERION: ${c.name}${c.description?.trim() ? ` (${c.description.trim()})` : ''}`)
    lines.push(`- Level given: ${level.label} (${pct}%)`)
    if (descriptor) lines.push(`- Rubric description of this level: "${descriptor}"`)
    if (feedback.trim()) lines.push(`- Feedback already written: "${feedback.trim()}"`)
  }
  if (improvement.trim()) lines.push(`\nROOM FOR IMPROVEMENT ALREADY WRITTEN: "${improvement.trim()}"`)
  return lines.join('\n')
}

export interface ProjectFeedbackRequest {
  name: string          // the student's first name, or the group's name
  isGroup: boolean
  projectName: string
  className: string
  summary: string
  criteria: { id: string; name: string }[]  // the marked criteria to write feedback for
}

/** Step 1: Claude reads the marks and asks the instructor a few questions about the work. */
export async function askProjectQuestions(req: ProjectFeedbackRequest): Promise<string[]> {
  const parsed = await callClaudeJson('/api/project-feedback', { ...req, mode: 'questions' }) as { questions?: unknown }
  const questions = Array.isArray(parsed.questions)
    ? parsed.questions.filter((q): q is string => typeof q === 'string' && q.trim() !== '')
    : []
  if (!questions.length) throw new Error('Claude didn’t return any questions')
  return questions
}

/** Step 2: feedback for each marked criterion (keyed by criterion id) and a Room for Improvement note.
 *  With `notes` (one-take dictation) only the criteria the instructor talked about get feedback. */
export async function draftProjectFeedback(
  req: ProjectFeedbackRequest & ({ answers: { question: string; answer: string }[] } | { notes: string }),
): Promise<{ feedback: Record<string, string>; improvement: string }> {
  const parsed = await callClaudeJson('/api/project-feedback', req) as { feedback?: unknown; improvement?: unknown }
  const known = new Set(req.criteria.map(c => c.id))
  const feedback: Record<string, string> = {}
  if (parsed.feedback && typeof parsed.feedback === 'object') {
    for (const [id, text] of Object.entries(parsed.feedback as Record<string, unknown>)) {
      if (known.has(id) && typeof text === 'string' && text.trim()) feedback[id] = text.trim()
    }
  }
  const improvement = typeof parsed.improvement === 'string' ? parsed.improvement.trim() : ''
  if (!Object.keys(feedback).length && !improvement) throw new Error('Claude didn’t return any feedback')
  return { feedback, improvement }
}
