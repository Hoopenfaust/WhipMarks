import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { Student, RubricCriterion, Mark, Group } from '../types'
import { db } from '../db/db'
import { StudentReport } from '../components/marking/StudentReportModal'
import { OverallReport, type OverallReportProps } from '../components/marking/OverallReport'
import { recordEmail, markSnapshot } from '../db/hooks/useEmailLogs'
import { currentSubmission } from '../db/hooks/useSubmissions'
import { calcProjectPercentage } from './marks'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isTauri = () => typeof (window as any).__TAURI_INTERNALS__ !== 'undefined'
const firstNameOf = (s: Student) => s.firstName || s.name.split(' ')[0]
const displayNameOf = (s: Student) => s.firstName ? `${s.firstName} ${s.name}` : s.name

/**
 * Desktop only: write a student's PDF marking sheet (and submission, if uploaded) to temp files
 * and return their paths. Returns the improvement note too, for the email log snapshot.
 */
async function buildAttachments(student: Student, projectId: string, criteria: RubricCriterion[], studentMarks: Mark[]) {
  const { invoke } = await import('@tauri-apps/api/core')
  const [project, improvement, submission] = await Promise.all([
    db.projects.get(projectId),
    db.improvementNotes.where('[studentId+projectId]').equals([student.id, projectId]).first(),
    currentSubmission(student.id, projectId),
  ])
  const displayName = displayNameOf(student)
  const paths: string[] = []

  // Marking sheet: render the same report as Project → Save as PDF into a print-only
  // portal (a direct child of <body>, see .print-portal in index.css), then print it to a temp PDF
  if (project) {
    const cls = await db.classes.get(project.classId)
    const taMarks = await db.taMarks.where('studentId').equals(student.id).filter(m => m.projectId === projectId).toArray()
    const host = document.createElement('div')
    host.className = 'print-portal'
    document.body.appendChild(host)
    const root = createRoot(host)
    try {
      flushSync(() => root.render(
        <StudentReport
          student={student} project={project} className={cls?.name ?? ''} criteria={criteria}
          marks={studentMarks} taMarks={taMarks} taName={taMarks[0]?.taName} improvementNote={improvement?.text}
        />
      ))
      await document.fonts.ready
      paths.push(await invoke<string>('page_pdf_to_temp', { filename: `${displayName}_${project.name}.pdf` }))
    } finally {
      root.unmount()
      host.remove()
    }
  }

  if (submission) {
    const safeName = `${student.name.replace(/[^a-z0-9]/gi, '_')}_submission.pdf`
    paths.push(await invoke<string>('write_temp_file', { filename: safeName, data: Array.from(new Uint8Array(submission.data)) }))
  }

  return { paths, improvementNote: improvement?.text }
}

/**
 * Email a student their mark for a project. Desktop: opens the mail client with the PDF
 * marking sheet (and submission, if uploaded) attached. PWA / iPad: mailto link, no attachments.
 * `marks` may include other students' marks; only this student's are used.
 * Records the email (see useEmailLogs) once the mail client or mailto link has been opened.
 */
export async function emailStudentMark(student: Student, projectId: string, criteria: RubricCriterion[], marks: Mark[]) {
  if (!student.email) return
  const studentMarks = marks.filter(m => m.studentId === student.id)
  const project = await db.projects.get(projectId)
  // After a resubmission the email says so and shows the original mark beside the new one.
  const resubmissions = (await db.resubmissions.where('[studentId+projectId]').equals([student.id, projectId]).toArray())
    .sort((a, b) => a.resubmittedAt - b.resubmittedAt)
  const original = resubmissions[0]
  const projectName = project?.name ?? 'project'
  const body = original
    ? `Hello ${firstNameOf(student)}\n\nThank you for resubmitting your ${projectName}. Please find your updated assessment attached to this email.\n\n` +
      `Original mark: ${calcProjectPercentage(original.originalScores, criteria).toFixed(1)}%\n` +
      `Resubmission mark: ${calcProjectPercentage(studentMarks, criteria).toFixed(1)}%`
    : `Hello ${firstNameOf(student)}\n\nPlease find your ${projectName} assessment attached to this email.`
  const subject = `${original ? 'Resubmission Feedback' : 'Assessment Feedback'}: ${displayNameOf(student)}`

  if (!isTauri()) {
    const improvement = await db.improvementNotes.where('[studentId+projectId]').equals([student.id, projectId]).first()
    window.location.href = `mailto:${student.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    await recordEmail(student.id, projectId, markSnapshot(studentMarks, improvement?.text))
    return
  }

  const { invoke } = await import('@tauri-apps/api/core')
  const { paths, improvementNote } = await buildAttachments(student, projectId, criteria, studentMarks)
  await invoke('open_outlook', { to: student.email, subject, body, attachmentPaths: paths })
  await recordEmail(student.id, projectId, markSnapshot(studentMarks, improvementNote))
}

/**
 * Email a student their overall (semester) marking sheet. Desktop: opens the mail client with the
 * PDF attached. PWA / iPad: mailto link with the comments in the body, no attachment.
 */
export async function emailOverallSheet(props: OverallReportProps) {
  const { student, className } = props
  if (!student.email) return
  const subject = `Overall Assessment: ${displayNameOf(student)}`
  const body = `Hello ${firstNameOf(student)}\n\nPlease find your overall assessment for ${className} attached to this email.`

  if (!isTauri()) {
    const projectLines = (props.projects ?? [])
      .filter(p => props.projectComments?.[p.id]?.trim())
      .map(p => `${p.name}: ${props.projectComments![p.id].trim()}`)
    const text = `${body}${projectLines.length ? `\n\nProjects:\n${projectLines.join('\n')}` : ''}\n\nWhat you did well:\n${props.wellDone}\n\nWhat to improve:\n${props.improve}\n\nPersonal & professional qualities:\n${props.qualities}`
    window.location.href = `mailto:${student.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`
    return
  }

  const { invoke } = await import('@tauri-apps/api/core')
  const host = document.createElement('div')
  host.className = 'print-portal'
  document.body.appendChild(host)
  const root = createRoot(host)
  let path: string
  try {
    flushSync(() => root.render(<OverallReport {...props} />))
    await document.fonts.ready
    path = await invoke<string>('page_pdf_to_temp', { filename: `${displayNameOf(student)}_Overall.pdf` })
  } finally {
    root.unmount()
    host.remove()
  }
  await invoke('open_outlook', { to: student.email, subject, body, attachmentPaths: [path] })
}

/**
 * Email a whole group in one message: To the first member, CC the rest, with every member's
 * own marking sheet (and submission) attached. Members without an email address are skipped.
 * Records the email against each member, so their individual mail icons turn green too.
 */
export async function emailGroupMark(group: Group, members: Student[], projectId: string, criteria: RubricCriterion[], marks: Mark[]) {
  const recipients = members.filter(s => s.email)
  if (recipients.length === 0) return
  const project = await db.projects.get(projectId)
  const names = recipients.map(firstNameOf)
  const greeting = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  const body = `Hello ${greeting}\n\nPlease find your ${project?.name ?? 'project'} assessments attached to this email.`
  const subject = `Assessment Feedback: ${group.name}`
  const [to, ...ccList] = recipients.map(s => s.email!)
  const cc = ccList.join('; ')

  if (!isTauri()) {
    window.location.href = `mailto:${to}?cc=${encodeURIComponent(ccList.join(','))}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    for (const s of recipients) {
      const improvement = await db.improvementNotes.where('[studentId+projectId]').equals([s.id, projectId]).first()
      await recordEmail(s.id, projectId, markSnapshot(marks.filter(m => m.studentId === s.id), improvement?.text))
    }
    return
  }

  const { invoke } = await import('@tauri-apps/api/core')
  const built = []
  for (const s of recipients) built.push(await buildAttachments(s, projectId, criteria, marks.filter(m => m.studentId === s.id)))
  await invoke('open_outlook', { to, cc, subject, body, attachmentPaths: built.flatMap(b => b.paths) })
  for (const [i, s] of recipients.entries()) {
    await recordEmail(s.id, projectId, markSnapshot(marks.filter(m => m.studentId === s.id), built[i].improvementNote))
  }
}
