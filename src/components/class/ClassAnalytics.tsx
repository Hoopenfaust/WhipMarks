import type { ReactNode } from 'react'
import type { Student, Project, RubricCriterion, Mark } from '../../types'
import { calcProjectPercentage, calcStudentSemesterMark, gradeColor } from '../../utils/marks'
import { cn } from '../../utils/cn'

interface Props {
  students: Student[]
  projects: Project[]
  allMarks: Mark[]
  allCriteria: RubricCriterion[]
  onSelectStudent: (id: string) => void
}

const BINS = [
  { label: '≥ 90%',  min: 90,  max: 101, color: 'bg-emerald-500' },
  { label: '80–89%', min: 80,  max: 90,  color: 'bg-emerald-700' },
  { label: '70–79%', min: 70,  max: 80,  color: 'bg-blue-600' },
  { label: '65–69%', min: 65,  max: 70,  color: 'bg-blue-800' },
  { label: '50–64%', min: 50,  max: 65,  color: 'bg-amber-600' },
  { label: '< 50%',  min: -1,  max: 50,  color: 'bg-red-700' },
]

function mean(nums: number[]) { return nums.reduce((a, b) => a + b, 0) / nums.length }
function median(nums: number[]) {
  const s = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid]
}
function fullName(s: Student) { return s.firstName ? `${s.firstName} ${s.name}` : s.name }

function cellColor(p: number) {
  if (p >= 80) return 'bg-emerald-500/35 text-emerald-200'
  if (p >= 65) return 'bg-emerald-500/15 text-emerald-300'
  if (p >= 50) return 'bg-amber-500/20 text-amber-300'
  return 'bg-red-500/25 text-red-300'
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">{title}</p>
      <p className="text-xs text-gray-400/60 mb-3">{hint ?? ' '}</p>
      {children}
    </section>
  )
}

export function ClassAnalytics({ students, projects, allMarks, allCriteria, onSelectStudent }: Props) {
  // Projects in the order they were due; ones with no due date (e.g. Professional Mark) go last.
  const ordered = [...projects].sort((a, b) =>
    (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.createdAt - b.createdAt
  )
  const criteriaOf = (pid: string) => allCriteria.filter(c => c.projectId === pid)

  // pct[studentId][projectId] — only for students fully marked on that project.
  const pct = new Map<string, Map<string, number>>()
  for (const s of students) {
    const row = new Map<string, number>()
    for (const p of ordered) {
      const criteria = criteriaOf(p.id)
      if (criteria.length === 0) continue
      const marks = allMarks.filter(m => m.studentId === s.id && m.projectId === p.id)
      if (criteria.every(c => marks.some(m => m.criterionId === c.id))) {
        row.set(p.id, calcProjectPercentage(marks, criteria))
      }
    }
    pct.set(s.id, row)
  }

  const semester = students
    .map(s => ({ s, mark: calcStudentSemesterMark(s.id, projects, allMarks, allCriteria) }))
    .filter((x): x is { s: Student; mark: number } => x.mark !== null)

  if (semester.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
        <p className="text-sm font-medium text-gray-300">No marks yet</p>
        <p className="text-xs text-gray-500 max-w-xs leading-relaxed">
          Class analytics appear once students have been marked on at least one project.
        </p>
      </div>
    )
  }

  // 1. Semester overview
  const semMarks = semester.map(x => x.mark)
  const semMean = mean(semMarks)
  const passes = semMarks.filter(m => m >= 65).length

  // 2. Project comparison
  const projectStats = ordered.map(p => {
    const vals = students.map(s => pct.get(s.id)!.get(p.id)).filter((v): v is number => v !== undefined)
    return {
      p,
      n: vals.length,
      mean: vals.length ? mean(vals) : null,
      low: vals.length ? Math.min(...vals) : null,
      high: vals.length ? Math.max(...vals) : null,
    }
  })
  const heatProjects = projectStats.filter(x => x.n > 0).map(x => x.p)

  // 4. Biggest movers: change between each student's last two marked projects (Professional Mark isn't a step in the sequence).
  const sequenced = ordered.filter(p => !p.isProfessionalMark)
  const movers = students.flatMap(s => {
    const row = pct.get(s.id)!
    const done = sequenced.filter(p => row.has(p.id))
    if (done.length < 2) return []
    const from = done[done.length - 2], to = done[done.length - 1]
    return [{ s, from, to, delta: row.get(to.id)! - row.get(from.id)! }]
  })
  const risers = movers.filter(m => m.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5)
  const fallers = movers.filter(m => m.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5)

  // 5. Criteria with the same name, averaged across every project (fully marked students only).
  const byName = new Map<string, { name: string; pcts: number[]; projectIds: Set<string> }>()
  for (const c of allCriteria) {
    const key = c.name.trim().toLowerCase()
    if (!key || c.maxMarks <= 0) continue
    const entry = byName.get(key) ?? { name: c.name.trim(), pcts: [], projectIds: new Set<string>() }
    for (const m of allMarks) {
      if (m.criterionId === c.id && pct.get(m.studentId)?.has(c.projectId)) {
        entry.pcts.push((m.score / c.maxMarks) * 100)
        entry.projectIds.add(c.projectId)
      }
    }
    byName.set(key, entry)
  }
  const criterionStats = [...byName.values()]
    .filter(e => e.pcts.length > 0)
    .map(e => ({ name: e.name, mean: mean(e.pcts), projects: e.projectIds.size }))
    .sort((a, b) => a.mean - b.mean)
    .slice(0, 10)

  return (
    <div className="flex flex-col gap-10 pb-6">

      {/* 1. Semester overview */}
      <Section title={`Semester overview — ${semester.length} student${semester.length !== 1 ? 's' : ''}`} hint="Semester marks so far, counting only what has been marked">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
          {[
            { label: 'Mean', value: `${semMean.toFixed(1)}%` },
            { label: 'Median', value: `${median(semMarks).toFixed(1)}%` },
            { label: 'High', value: `${Math.max(...semMarks).toFixed(1)}%` },
            { label: 'Low', value: `${Math.min(...semMarks).toFixed(1)}%` },
            { label: 'Pass rate', value: `${Math.round((passes / semMarks.length) * 100)}%` },
          ].map(({ label, value }) => (
            <div key={label} className="bg-gray-800 border border-gray-700 rounded-xl px-4 py-3">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">{label}</p>
              <p className="text-xl font-bold text-gray-100">{value}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2 max-w-2xl">
          {BINS.map(bin => {
            const count = semMarks.filter(m => m >= bin.min && m < bin.max).length
            return (
              <div key={bin.label} className="flex items-center gap-3">
                <span className="w-16 text-right text-xs text-gray-400 shrink-0">{bin.label}</span>
                <div className="flex-1 h-6 bg-gray-800 rounded-lg overflow-hidden border border-gray-700">
                  <div className={cn('h-full rounded-lg', bin.color)} style={{ width: `${(count / semMarks.length) * 100}%` }} />
                </div>
                <span className="w-6 text-xs font-semibold text-gray-300 shrink-0">{count}</span>
              </div>
            )
          })}
        </div>
      </Section>

      {/* 2. Project comparison */}
      <Section title="Project comparison" hint="In due-date order. The bar runs from the lowest to the highest mark; the dot is the class mean">
        <div className="flex flex-col gap-2">
          {projectStats.map(({ p, n, mean: m, low, high }) => (
            <div key={p.id} className="flex items-center gap-4 bg-gray-800/60 border border-gray-700 rounded-xl px-4 py-3">
              <div className="w-48 shrink-0 min-w-0">
                <p className="text-sm font-medium text-gray-100 truncate">{p.name}</p>
                <p className="text-xs text-gray-400/70">{n} of {students.length} marked</p>
              </div>
              <div className="flex-1 relative h-2 bg-gray-700 rounded-full">
                {m !== null && low !== null && high !== null && (
                  <>
                    <div className="absolute h-full rounded-full bg-orange-500/40" style={{ left: `${low}%`, width: `${Math.max(high - low, 0.5)}%` }} />
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-orange-500 ring-2 ring-gray-900" style={{ left: `${m}%` }} />
                  </>
                )}
              </div>
              <div className="w-36 shrink-0 text-right">
                {m !== null ? (
                  <>
                    <span className={cn('text-lg font-bold', gradeColor(m))}>{m.toFixed(0)}%</span>
                    <span className="text-xs text-gray-400 ml-2">{low!.toFixed(0)}–{high!.toFixed(0)}</span>
                  </>
                ) : <span className="text-xs text-gray-400/60">Not marked</span>}
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* 3. Student × project heatmap */}
      {heatProjects.length > 0 && (
        <Section title="Student × project" hint="Click a student to open their details. Blank means not fully marked yet">
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-1 text-xs">
              <thead>
                <tr>
                  <th />
                  {heatProjects.map(p => (
                    <th key={p.id} className="px-1 pb-1 font-medium text-gray-400 align-bottom">
                      <div className="w-20 truncate text-center" title={p.name}>{p.name}</div>
                    </th>
                  ))}
                  <th className="px-1 pb-1 font-medium text-gray-400 align-bottom"><div className="w-20 text-center">Semester</div></th>
                </tr>
              </thead>
              <tbody>
                {students.map(s => {
                  const row = pct.get(s.id)!
                  const sem = semester.find(x => x.s.id === s.id)?.mark
                  return (
                    <tr key={s.id} className="wm-private" data-wm-student={s.id}>
                      <td className="pr-3">
                        <button onClick={() => onSelectStudent(s.id)} className="text-left text-gray-200 hover:text-orange-300 whitespace-nowrap">
                          {fullName(s)}
                        </button>
                      </td>
                      {heatProjects.map(p => {
                        const v = row.get(p.id)
                        return (
                          <td key={p.id} title={v !== undefined ? `${fullName(s)} — ${p.name}: ${v.toFixed(0)}%` : undefined}
                            className={cn('h-7 rounded-md text-center tabular-nums font-medium', v !== undefined ? cellColor(v) : 'bg-gray-800/50')}>
                            {v !== undefined ? v.toFixed(0) : ''}
                          </td>
                        )
                      })}
                      <td className={cn('h-7 rounded-md text-center tabular-nums font-bold', sem !== undefined ? cellColor(sem) : 'bg-gray-800/50')}>
                        {sem !== undefined ? sem.toFixed(0) : ''}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {/* 4. Biggest movers */}
      <Section title="Biggest movers" hint="Change between each student's last two marked projects">
        {movers.length === 0 ? (
          <p className="text-sm text-gray-400/70">Needs at least two marked projects per student.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {[{ label: 'Rising', list: risers, color: 'text-emerald-400' }, { label: 'Falling', list: fallers, color: 'text-red-400' }].map(({ label, list, color }) => (
              <div key={label} className="bg-gray-800/60 border border-gray-700 rounded-xl p-4">
                <p className={cn('text-sm font-semibold mb-3', color)}>{label}</p>
                {list.length === 0 ? <p className="text-xs text-gray-400/70">No one</p> : (
                  <div className="flex flex-col gap-2">
                    {list.map(({ s, from, to, delta }) => (
                      <button key={s.id} onClick={() => onSelectStudent(s.id)} data-wm-student={s.id}
                        className="wm-private flex items-center justify-between gap-3 text-left rounded-lg px-2 py-1.5 hover:bg-gray-750">
                        <div className="min-w-0">
                          <p className="text-sm text-gray-100 truncate">{fullName(s)}</p>
                          <p className="text-xs text-gray-400/70 truncate">{from.name} → {to.name}</p>
                        </div>
                        <span className={cn('text-sm font-bold tabular-nums shrink-0', color)}>
                          {delta > 0 ? '+' : '−'}{Math.abs(delta).toFixed(0)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* 5. Weakest criteria across the semester */}
      {criterionStats.length > 0 && (
        <Section title="Weakest criteria across the semester" hint="Criteria with the same name are combined across projects. Weakest first">
          <div className="flex flex-col gap-2 max-w-3xl">
            {criterionStats.map(c => (
              <div key={c.name} className="flex items-center gap-4">
                <div className="w-48 shrink-0 min-w-0">
                  <p className="text-sm text-gray-100 truncate">{c.name}</p>
                  <p className="text-xs text-gray-400/70">{c.projects} project{c.projects !== 1 ? 's' : ''}</p>
                </div>
                <div className="flex-1 h-2 bg-gray-700 rounded-full overflow-hidden">
                  <div className={cn('h-full rounded-full', c.mean >= 65 ? 'bg-emerald-500' : c.mean >= 50 ? 'bg-amber-500' : 'bg-red-500')} style={{ width: `${c.mean}%` }} />
                </div>
                <span className={cn('w-12 text-right text-sm font-bold', gradeColor(c.mean))}>{c.mean.toFixed(0)}%</span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}
