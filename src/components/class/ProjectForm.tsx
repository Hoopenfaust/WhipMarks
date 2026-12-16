import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createProject } from '../../db/hooks/useProjects'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'

export function ProjectForm({ classId, onDone }: { classId: string; onDone: () => void }) {
  const [name, setName] = useState('')
  const [startDate, setStartDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [weight, setWeight] = useState('1')
  const [isGroupProject, setIsGroupProject] = useState(false)
  const navigate = useNavigate()

  async function submit() {
    if (!name.trim()) return
    const project = await createProject({
      classId,
      name: name.trim(),
      startDate: startDate || undefined,
      dueDate,
      semesterWeight: Math.max(0, Math.min(1, parseFloat(weight) / 100 || 0)),
      totalMarks: 0,
      isGroupProject,
    })
    onDone()
    navigate(`/classes/${classId}/projects/${project.id}?tab=builder`)
  }

  return (
    <div className="flex flex-col gap-4">
      <Input label="Project name" placeholder="e.g. Term 2 Assignment" value={name}
        onChange={e => setName(e.target.value)} autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <Input label="Start date" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <Input label="Due date" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-400">Semester weight (%)</label>
        <div className="flex items-center gap-2">
          <input
            type="number" min="0" max="100" step="5"
            value={weight}
            onChange={e => setWeight(e.target.value)}
            className="w-20 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100 focus:outline-none focus:border-gray-200-muted"
          />
          <span className="text-sm text-gray-400">% of final semester mark</span>
        </div>
      </div>
      <label className="flex items-center gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={isGroupProject}
          onChange={e => setIsGroupProject(e.target.checked)}
          className="accent-indigo-400"
        />
        <span className="text-sm text-gray-100">This is a group project</span>
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="primary" onClick={submit} disabled={!name.trim()}>Create Project</Button>
      </div>
    </div>
  )
}
