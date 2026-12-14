import type { Mark, RubricCriterion, Project } from '../types'

export function calcProjectPercentage(
  marks: Pick<Mark, 'criterionId' | 'score'>[],
  criteria: RubricCriterion[]
): number {
  if (criteria.length === 0) return 0
  const totalWeight = criteria.reduce((s, c) => s + c.weight, 0)
  if (totalWeight === 0) return 0

  return criteria.reduce((sum, c) => {
    const mark = marks.find(m => m.criterionId === c.id)
    const score = mark?.score ?? 0
    return sum + (score / c.maxMarks) * (c.weight / totalWeight) * 100
  }, 0)
}

// A project's percentage over only the criteria marked so far, so a partly marked project isn't
// dragged down by zeros. Same as calcProjectPercentage once every criterion is marked; null if none are.
export function calcMarkedPercentage(
  marks: Pick<Mark, 'criterionId' | 'score'>[],
  criteria: RubricCriterion[]
): number | null {
  let earned = 0
  let possible = 0
  for (const c of criteria) {
    const mark = marks.find(m => m.criterionId === c.id)
    if (!mark) continue
    possible += c.weight
    earned += c.weight * (mark.score / c.maxMarks)
  }
  return possible > 0 ? (earned / possible) * 100 : null
}

export function calcSemesterMark(
  projectSummaries: { weight: number; percentage: number }[]
): number {
  return projectSummaries
    .filter(p => p.weight > 0)
    .reduce((sum, p) => sum + p.weight * p.percentage, 0)
}

export function isMarkingComplete(marks: Mark[], criteria: RubricCriterion[]): boolean {
  return criteria.every(c => marks.some(m => m.criterionId === c.id))
}

export function projectMarkingProgress(
  allMarks: Mark[],
  students: { id: string }[],
  projectId: string,
  criteria: RubricCriterion[]
): { marked: number; total: number } {
  if (criteria.length === 0 || students.length === 0) return { marked: 0, total: students.length }
  const marked = students.filter(s =>
    criteria.every(c => allMarks.some(m => m.studentId === s.id && m.criterionId === c.id && m.projectId === projectId))
  ).length
  return { marked, total: students.length }
}

export function gradeColor(pct: number): string {
  if (pct >= 65) return 'text-emerald-400'
  if (pct >= 50) return 'text-amber-400'
  return 'text-red-400'
}

// Carleton University undergraduate letter grades. Rounds to the nearest
// whole percent first, matching the percentage shown in the UI.
const CARLETON_GRADES: [number, string][] = [
  [90, 'A+'], [85, 'A'], [80, 'A-'],
  [77, 'B+'], [73, 'B'], [70, 'B-'],
  [67, 'C+'], [63, 'C'], [60, 'C-'],
  [57, 'D+'], [53, 'D'], [50, 'D-'],
]

export function carletonLetterGrade(pct: number): string {
  const rounded = Math.round(pct)
  for (const [min, letter] of CARLETON_GRADES) {
    if (rounded >= min) return letter
  }
  return 'F'
}

export function gradeBg(pct: number): string {
  if (pct >= 65) return 'bg-emerald-950 text-emerald-300'
  if (pct >= 50) return 'bg-amber-950 text-amber-300'
  return 'bg-red-950 text-red-300'
}

export function weightTotal(projects: Project[]): number {
  return projects.filter(p => p.semesterWeight > 0).reduce((s, p) => s + p.semesterWeight, 0)
}

// The student's standing so far: a weighted average over only the criteria that have been marked,
// so work that hasn't been marked yet doesn't drag the mark down as zero.
export function calcStudentSemesterMark(
  studentId: string,
  projects: Project[],
  allMarks: Mark[],
  allCriteria: RubricCriterion[]
): number | null {
  let earned = 0
  let possible = 0
  for (const p of projects.filter(p => p.semesterWeight > 0)) {
    const criteria = allCriteria.filter(c => c.projectId === p.id)
    const totalWeight = criteria.reduce((s, c) => s + c.weight, 0)
    if (totalWeight === 0) continue
    for (const c of criteria) {
      const mark = allMarks.find(m => m.studentId === studentId && m.criterionId === c.id)
      if (!mark) continue
      const share = p.semesterWeight * (c.weight / totalWeight)
      possible += share
      earned += share * (mark.score / c.maxMarks)
    }
  }
  return possible > 0 ? (earned / possible) * 100 : null
}
