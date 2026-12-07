import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { newId } from '../../utils/id'
import type { Mark } from '../../types'

/** Every resubmission in a project, oldest first. */
export function useProjectResubmissions(projectId: string | undefined) {
  return useLiveQuery(
    async () => projectId
      ? (await db.resubmissions.where('projectId').equals(projectId).toArray()).sort((a, b) => a.resubmittedAt - b.resubmittedAt)
      : [],
    [projectId],
    []
  )
}

/** Copies the student's current scores as the original. Their marks and feedback are left untouched. */
export async function recordResubmission(studentId: string, projectId: string, studentMarks: Pick<Mark, 'criterionId' | 'score'>[]) {
  await db.resubmissions.add({
    id: newId(),
    studentId,
    projectId,
    resubmittedAt: Date.now(),
    originalScores: studentMarks.map(m => ({ criterionId: m.criterionId, score: m.score })),
  })
}
