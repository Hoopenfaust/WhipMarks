import Dexie, { type Table } from 'dexie'
import dexieCloud from 'dexie-cloud-addon'
import type { Class, Student, Project, RubricCriterion, Mark, ProjectSheet, RubricDescriptor, RubricTemplate, ScheduleWeek, TaMark, TaAssignment, Competency, CriterionCompetency, Snippet, ImprovementNote, LibraryProject, LibraryProjectCriterion, LibraryDescriptor, StudentSubmission, SubmissionAnnotation, CategoryDraw, CategoryAssignment, Group, GroupMember, GroupMark, EmailLog, Resubmission } from '../types'

class AppDatabase extends Dexie {
  classes!: Table<Class>
  students!: Table<Student>
  projects!: Table<Project>
  criteria!: Table<RubricCriterion>
  marks!: Table<Mark>
  projectSheets!: Table<ProjectSheet>
  descriptors!: Table<RubricDescriptor>
  rubricTemplates!: Table<RubricTemplate>
  scheduleWeeks!: Table<ScheduleWeek>
  taMarks!: Table<TaMark>
  taAssignments!: Table<TaAssignment>
  competencies!: Table<Competency>
  criterionCompetencies!: Table<CriterionCompetency>
  snippets!: Table<Snippet>
  improvementNotes!: Table<ImprovementNote>
  libraryProjects!: Table<LibraryProject>
  libraryProjectCriteria!: Table<LibraryProjectCriterion>
  libraryDescriptors!: Table<LibraryDescriptor>
  studentSubmissions!: Table<StudentSubmission>
  submissionAnnotations!: Table<SubmissionAnnotation>
  deletedClassIds!: Table<{ id: string }>
  categoryDraws!: Table<CategoryDraw>
  categoryAssignments!: Table<CategoryAssignment>
  groups!: Table<Group>
  groupMembers!: Table<GroupMember>
  emailLogs!: Table<EmailLog>
  groupMarks!: Table<GroupMark>
  resubmissions!: Table<Resubmission>

  constructor() {
    super('GradeDesk', { addons: [dexieCloud] })
    this.version(3).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
    })
    this.version(4).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
    })
    this.version(5).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
    })
    this.version(6).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
    })
    this.version(7).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
    })
    this.version(8).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
    })
    this.version(9).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
    })
    this.version(10).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
    })
    this.version(11).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
    })
    this.version(12).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
      deletedClassIds: '&id',
    })
    this.version(13).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
      deletedClassIds: '&id',
      categoryDraws: '&id, projectId',
      categoryAssignments: '&id, projectId, studentId, createdAt',
    })
    this.version(14).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, projectId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
      deletedClassIds: '&id',
      categoryDraws: '&id, projectId',
      categoryAssignments: '&id, projectId, studentId, createdAt',
      groups: '&id, projectId, sortIndex',
      groupMembers: '&id, groupId, studentId',
    })
    this.version(15).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, classId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
      deletedClassIds: '&id',
      categoryDraws: '&id, projectId',
      categoryAssignments: '&id, projectId, studentId, createdAt',
      groups: '&id, projectId, sortIndex',
      groupMembers: '&id, groupId, studentId',
    }).upgrade(async tx => {
      // Competencies move from per-project to per-class scope. Resolve each
      // existing row's old project to that project's class rather than
      // dropping the data.
      const projects = await tx.table('projects').toArray()
      const projectToClass = new Map<string, string>(projects.map((p: { id: string; classId: string }) => [p.id, p.classId]))
      await tx.table('competencies').toCollection().modify((comp: { projectId?: string; classId?: string }) => {
        comp.classId = comp.projectId ? projectToClass.get(comp.projectId) : undefined
        delete comp.projectId
      })
    })
    this.version(16).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, classId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
      deletedClassIds: '&id',
      categoryDraws: '&id, projectId',
      categoryAssignments: '&id, projectId, studentId, createdAt',
      groups: '&id, projectId, sortIndex',
      groupMembers: '&id, groupId, studentId',
      emailLogs: '&id, [studentId+projectId], projectId',
    })
    this.version(17).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, classId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
      deletedClassIds: '&id',
      categoryDraws: '&id, projectId',
      categoryAssignments: '&id, projectId, studentId, createdAt',
      groups: '&id, projectId, sortIndex',
      groupMembers: '&id, groupId, studentId',
      emailLogs: '&id, [studentId+projectId], projectId',
      groupMarks: '&id, [groupId+criterionId], groupId, projectId',
    })
    this.version(18).stores({
      classes: '&id, createdAt',
      students: '&id, classId, sortIndex',
      projects: '&id, classId, createdAt',
      criteria: '&id, projectId, sortIndex',
      marks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      projectSheets: '&id, projectId',
      descriptors: '&id, criterionId',
      rubricTemplates: '&id, createdAt',
      scheduleWeeks: '&id, [classId+weekNumber], classId',
      taMarks: '&id, [studentId+projectId+criterionId], studentId, projectId',
      taAssignments: '&projectId',
      competencies: '&id, classId, sortIndex',
      criterionCompetencies: '&id, criterionId, competencyId',
      snippets: '&id, projectId, createdAt',
      improvementNotes: '&id, [studentId+projectId], projectId',
      libraryProjects: '&id, createdAt',
      libraryProjectCriteria: '&id, libraryProjectId, sortIndex',
      libraryDescriptors: '&id, libraryCriterionId',
      studentSubmissions: '&id, [studentId+projectId], projectId',
      submissionAnnotations: '&id, [studentId+projectId]',
      deletedClassIds: '&id',
      categoryDraws: '&id, projectId',
      categoryAssignments: '&id, projectId, studentId, createdAt',
      groups: '&id, projectId, sortIndex',
      groupMembers: '&id, groupId, studentId',
      emailLogs: '&id, [studentId+projectId], projectId',
      groupMarks: '&id, [groupId+criterionId], groupId, projectId',
      resubmissions: '&id, [studentId+projectId], projectId, studentId',
    })
  }
}

export const db = new AppDatabase()

// Enable cloud sync when a URL is configured.
// Set VITE_DEXIE_CLOUD_URL in .env.local (desktop) or as a Vercel env var (PWA).
const cloudUrl = import.meta.env.VITE_DEXIE_CLOUD_URL as string | undefined
if (cloudUrl) {
  db.cloud.configure({
    databaseUrl: cloudUrl,
    requireAuth: false,      // app works offline/locally without login; sync is opt-in
    customLoginGui: true,    // we render our own OTP login modal
    socialAuth: false,       // OTP email only — no OAuth popups (works in Tauri + PWA)
    tryUseServiceWorker: false,
    unsyncedTables: [
      'projectSheets',        // raw PDF/image binary — too large to sync
      'taAssignments',        // local TA workflow state
      'taMarks',              // local TA marks before import
      'studentSubmissions',   // raw PDF binary — too large to sync
      'deletedClassIds',      // local-only graveyard — must never be synced or overwritten
    ],
  })
}
