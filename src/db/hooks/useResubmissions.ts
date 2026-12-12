import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { newId } from '../../utils/id'
import { keepSubmission } from './useSubmissions'
import { snapshotScores } from './useEmailLogs'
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

/** Records a resubmission. The original is the marks the student was first emailed, so it's right even
 *  if the scores were nudged before Resubmit was clicked; if they were never emailed, their current scores.
 *  Keeps their current PDF and annotations so the next upload doesn't replace them. Marks and feedback are untouched. */
export async function recordResubmission(studentId: string, projectId: string, studentMarks: Pick<Mark, 'criterionId' | 'score'>[]) {
  const id = newId()
  const log = await db.emailLogs.where('[studentId+projectId]').equals([studentId, projectId]).first()
  const emailed = log ? snapshotScores(log.firstSnapshot ?? log.snapshot) : []
  await keepSubmission(studentId, projectId, id)
  await db.resubmissions.add({
    id,
    studentId,
    projectId,
    resubmittedAt: Date.now(),
    originalScores: emailed.length > 0 ? emailed : studentMarks.map(m => ({ criterionId: m.criterionId, score: m.score })),
  })
}
