export interface Class {
  id: string
  name: string
  createdAt: number
  startDate?: string   // ISO date string — Monday of Week 1
}

export interface ScheduleWeek {
  id: string
  classId: string
  weekNumber: number   // 1–13
  title: string
  notes: string
}

export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface Student {
  id: string
  classId: string
  name: string
  firstName?: string
  email?: string
  photo?: string       // base64 data URL, resized thumbnail
  notes?: string       // free-text teacher notes
  checklistItems?: string  // JSON: ChecklistItem[]
  overallWellDone?: string // overall marking sheet: what they did well this semester
  overallImprove?: string  // overall marking sheet: what to improve
  overallQualities?: string // overall marking sheet: personal & professional qualities paragraph
  overallProjectComments?: Record<string, string> // overall marking sheet: projectId -> short comment
  sortIndex: number
}

export interface Project {
  id: string
  classId: string
  name: string
  startDate?: string   // ISO date string — project start (optional)
  dueDate: string
  semesterWeight: number
  totalMarks: number
  createdAt: number
  isGroupProject?: boolean
  isProfessionalMark?: boolean
}

export interface RubricCriterion {
  id: string
  projectId: string
  name: string
  description: string
  maxMarks: number
  weight: number
  sortIndex: number
}

export interface Mark {
  id: string
  studentId: string
  projectId: string
  criterionId: string
  score: number
  feedback: string
  updatedAt: number
}

export interface ProjectSheet {
  id: string
  projectId: string
  data: ArrayBuffer
  mimeType: string
  filename: string
}

export type DescriptorLevel = 'excellent' | 'good' | 'satisfactory' | 'poor'

export interface RubricDescriptor {
  id: string
  criterionId: string
  level: DescriptorLevel
  text: string
  score?: number  // fraction of maxMarks (0–1); defaults to level's defaultScore if absent
}

export interface TaMark {
  id: string
  studentId: string
  projectId: string
  criterionId: string
  score: number
  feedback: string
  taName: string
  updatedAt: number
}

// Persisted on the TA's machine while they work
export interface TaAssignment {
  projectId: string          // primary key
  projectName: string
  className: string
  taName: string
  students: { id: string; name: string; firstName?: string }[]
  criteria: RubricCriterion[]
  descriptors: RubricDescriptor[]
  importedAt: number
}

// The file the teacher exports → TA opens
export interface TaAssignmentFile {
  version: 1
  projectId: string
  projectName: string
  className: string
  taName: string
  students: { id: string; name: string; firstName?: string }[]
  criteria: RubricCriterion[]
  descriptors: RubricDescriptor[]
  exportedAt: number
}

// The file the TA exports → teacher imports
export interface TaResultsFile {
  version: 1
  projectId: string
  projectName: string
  taName: string
  exportedAt: number
  marks: { studentId: string; criterionId: string; score: number; feedback: string }[]
}

export interface Competency {
  id: string
  classId: string
  name: string
  description: string
  sortIndex: number
}

export interface CriterionCompetency {
  id: string
  criterionId: string
  competencyId: string
}

export interface Snippet {
  id: string
  projectId: string
  label: string
  text: string
  usageCount: number
  createdAt: number
}

export interface ImprovementNote {
  id: string
  studentId: string
  projectId: string
  text: string
  updatedAt: number
}

/** Last time a student was emailed their mark for a project. `snapshot` fingerprints the
 *  marks, feedback and improvement note that were sent, to spot changes made afterwards. */
export interface EmailLog {
  id: string
  studentId: string
  projectId: string
  emailedAt: number
  snapshot: string
  firstSnapshot?: string   // what the first email sent; a resubmission's original marks come from here
}

/** Recorded each time a student resubmits a project. `originalScores` copies their scores at that
 *  moment; the live marks and feedback are left as they are, so the teacher only nudges scores. */
export interface Resubmission {
  id: string
  studentId: string
  projectId: string
  resubmittedAt: number
  originalScores: { criterionId: string; score: number }[]
}

// ─── Student Submissions & Annotations ──────────────────────────────────────

export interface StudentSubmission {
  id: string
  studentId: string
  projectId: string
  data: ArrayBuffer        // raw PDF bytes
  filename: string
  uploadedAt: number
  resubmissionId?: string  // set when kept from before a resubmission; the current submission has none
}

export type AnnotationTool = 'pen' | 'highlight' | 'text' | 'stamp' | 'eraser'
export type StampType = 'check' | 'cross' | 'question' | 'star'

export interface PenStroke {
  id: string
  points: number[][]       // [x, y, pressure] normalized 0–1
  color: string
  width: number
}

export interface TextPin {
  id: string
  x: number                // normalized 0–1
  y: number
  text: string
  color: string
}

export interface HighlightRect {
  id: string
  x: number
  y: number
  width: number
  height: number
  color: string
}

export interface AnnotationStamp {
  id: string
  x: number
  y: number
  type: StampType
}

export interface PageAnnotations {
  pageNumber: number
  strokes: PenStroke[]
  textPins: TextPin[]
  highlights: HighlightRect[]
  stamps: AnnotationStamp[]
}

export interface SubmissionAnnotation {
  id: string               // `${studentId}-${projectId}`
  studentId: string
  projectId: string
  pagesJson: string        // JSON.stringify(PageAnnotations[])
  updatedAt: number
}

// ─── Library ─────────────────────────────────────────────────────────────────

export interface LibraryProject {
  id: string
  name: string
  description?: string
  totalMarks: number
  createdAt: number
}

export interface LibraryProjectCriterion {
  id: string
  libraryProjectId: string
  name: string
  description: string
  maxMarks: number
  weight: number
  sortIndex: number
}

export interface LibraryDescriptor {
  id: string
  libraryCriterionId: string
  level: DescriptorLevel
  text: string
  score?: number
}

export interface RubricTemplate {
  id: string
  name: string
  criteriaJson: string   // JSON.stringify of TemplateCriterion[]
  createdAt: number
}

export interface TemplateCriterion {
  name: string
  description: string
  maxMarks: number
  weight: number   // decimal 0–1
}

// ─── Category Draw ───────────────────────────────────────────────────────────

export interface CategoryDraw {
  id: string            // == projectId, one draw config per project
  projectId: string
  categories: string[]  // full uploaded category list
  pool: string[]        // categories remaining in the current cycle
  createdAt: number
}

export interface CategoryAssignment {
  id: string
  projectId: string
  studentId: string
  category: string
  createdAt: number
}

// ─── Groups ──────────────────────────────────────────────────────────────────

export interface Group {
  id: string
  projectId: string   // groups are generated per group-project
  name: string
  color: string       // hex color, shared by the group's card and its members' chips
  sortIndex: number
  createdAt: number
}

export interface GroupMember {
  id: string
  groupId: string
  studentId: string
}

/** One mark per group per criterion. Saving it copies the score/feedback to each member's own Mark,
 *  except members whose mark was changed away from the previous group value (an individual override). */
export interface GroupMark {
  id: string
  groupId: string
  projectId: string
  criterionId: string
  score: number
  feedback: string
  updatedAt: number
}
