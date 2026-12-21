import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { invoke } from '@tauri-apps/api/core'
import { db } from '../db/db'
import { StudentReport } from '../components/marking/StudentReportModal'

/**
 * Desktop only: save every marked student's PDF marking sheet, for every project in every class,
 * to Desktop\<class>\<project>\<student>_<project>.pdf. Sheets already there are replaced.
 */
export async function exportAllSheets(onProgress: (done: number, total: number) => void) {
  const [classes, projects, students] = await Promise.all([
    db.classes.toArray(), db.projects.toArray(), db.students.toArray(),
  ])

  const jobs = (await Promise.all(projects.map(async project => {
    const cls = classes.find(c => c.id === project.classId)
    if (!cls) return []
    const [criteria, marks, taMarks, notes] = await Promise.all([
      db.criteria.where('projectId').equals(project.id).sortBy('sortIndex'),
      db.marks.where('projectId').equals(project.id).toArray(),
      db.taMarks.where('projectId').equals(project.id).toArray(),
      db.improvementNotes.filter(n => n.projectId === project.id).toArray(),
    ])
    return students
      .filter(s => s.classId === cls.id && marks.some(m => m.studentId === s.id))
      .map(student => {
        const studentTaMarks = taMarks.filter(m => m.studentId === student.id)
        return {
          student, project, className: cls.name, criteria,
          marks: marks.filter(m => m.studentId === student.id),
          taMarks: studentTaMarks,
          taName: studentTaMarks[0]?.taName,
          improvementNote: notes.find(n => n.studentId === student.id)?.text,
        }
      })
  }))).flat()

  const failed: string[] = []
  const host = document.createElement('div')
  host.className = 'print-portal'
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    for (const [i, job] of jobs.entries()) {
      const { student, project, className } = job
      const name = student.firstName ? `${student.firstName} ${student.name}` : student.name
      const filename = `${name}_${project.name}.pdf`
      onProgress(i + 1, jobs.length)
      try {
        flushSync(() => root.render(<StudentReport {...job} />))
        await document.fonts.ready
        await invoke('page_pdf_to_desktop', { folders: [className, project.name], filename })
      } catch (err) {
        failed.push(`${filename}: ${err}`)
      }
    }
  } finally {
    root.unmount()
    host.remove()
  }
  return { saved: jobs.length - failed.length, failed }
}
