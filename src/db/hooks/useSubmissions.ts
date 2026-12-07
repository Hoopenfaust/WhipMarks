import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { StudentSubmission, SubmissionAnnotation, PageAnnotations } from '../../types'
import { newId } from '../../utils/id'

// The current submission has no resubmissionId. When a student resubmits, the submission they had
// is kept (tagged with that resubmission's id) and its annotations move to a key ending in that id.
const annotationKey = (studentId: string, projectId: string, resubmissionId?: string) =>
  resubmissionId ? `${studentId}-${projectId}-${resubmissionId}` : `${studentId}-${projectId}`

/** The student's current submission (not one kept from before a resubmission). */
export function currentSubmission(studentId: string, projectId: string) {
  return db.studentSubmissions.where('[studentId+projectId]').equals([studentId, projectId]).filter(s => !s.resubmissionId).first()
}

export function useSubmission(studentId: string | undefined, projectId: string | undefined) {
  return useLiveQuery(
    () => studentId && projectId ? currentSubmission(studentId, projectId) : undefined,
    [studentId, projectId]
  )
}

/** The submission kept when `resubmissionId` was recorded, with its annotations. */
export function useKeptSubmission(studentId: string | undefined, projectId: string | undefined, resubmissionId: string | undefined) {
  return useLiveQuery(
    async () => {
      if (!studentId || !projectId || !resubmissionId) return undefined
      const submission = await db.studentSubmissions.where('[studentId+projectId]').equals([studentId, projectId])
        .filter(s => s.resubmissionId === resubmissionId).first()
      if (!submission) return undefined
      const annotation = await db.submissionAnnotations.get(annotationKey(studentId, projectId, resubmissionId))
      return { submission, annotation }
    },
    [studentId, projectId, resubmissionId]
  )
}

export function useSubmissionAnnotation(studentId: string | undefined, projectId: string | undefined) {
  return useLiveQuery(
    () => studentId && projectId ? db.submissionAnnotations.get(annotationKey(studentId, projectId)) : undefined,
    [studentId, projectId]
  )
}

export async function saveSubmission(
  studentId: string,
  projectId: string,
  data: ArrayBuffer,
  filename: string
): Promise<StudentSubmission> {
  // Replace the current submission (submissions kept from before a resubmission stay)
  await db.studentSubmissions.where('[studentId+projectId]').equals([studentId, projectId]).filter(s => !s.resubmissionId).delete()
  const s: StudentSubmission = { id: newId(), studentId, projectId, data, filename, uploadedAt: Date.now() }
  await db.studentSubmissions.add(s)
  return s
}

/** On resubmission: keep the current submission and its annotations, so the next upload doesn't replace them. */
export async function keepSubmission(studentId: string, projectId: string, resubmissionId: string) {
  await db.transaction('rw', db.studentSubmissions, db.submissionAnnotations, async () => {
    const current = await currentSubmission(studentId, projectId)
    if (current) await db.studentSubmissions.update(current.id, { resubmissionId })
    const annotation = await db.submissionAnnotations.get(annotationKey(studentId, projectId))
    if (annotation) {
      await db.submissionAnnotations.put({ ...annotation, id: annotationKey(studentId, projectId, resubmissionId) })
      await db.submissionAnnotations.delete(annotation.id)
    }
  })
}

export async function deleteSubmission(studentId: string, projectId: string) {
  await db.studentSubmissions.where('[studentId+projectId]').equals([studentId, projectId]).delete()
  await db.submissionAnnotations.where('[studentId+projectId]').equals([studentId, projectId]).delete()
}

export async function saveAnnotations(studentId: string, projectId: string, pages: PageAnnotations[], resubmissionId?: string) {
  const id = annotationKey(studentId, projectId, resubmissionId)
  const existing = await db.submissionAnnotations.get(id)
  const record: SubmissionAnnotation = {
    id,
    studentId,
    projectId,
    pagesJson: JSON.stringify(pages),
    updatedAt: Date.now(),
  }
  if (existing) await db.submissionAnnotations.put(record)
  else await db.submissionAnnotations.add(record)
}

export function parseAnnotations(annotation: SubmissionAnnotation | undefined): PageAnnotations[] {
  if (!annotation) return []
  try { return JSON.parse(annotation.pagesJson) as PageAnnotations[] } catch { return [] }
}
