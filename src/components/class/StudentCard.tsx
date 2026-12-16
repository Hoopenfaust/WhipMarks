import { useState, useRef, useEffect } from 'react'
import { Trash2, Pencil, Camera, Check, Flag, Star } from 'lucide-react'
import { Spinner } from '../ui/Spinner'
import { carletonLetterGrade, gradeColor } from '../../utils/marks'
import type { Student } from '../../types'
import { cn } from '../../utils/cn'
import { studentColor } from './studentColor'

export function StudentAvatar({ student, size = 80, onPhotoClick, onPhotoDrop, uploading = false }: { student: Student; size?: number; onPhotoClick?: () => void; onPhotoDrop?: (file: File) => void; uploading?: boolean }) {
  const [dragOver, setDragOver] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const interactive = !!(onPhotoClick || onPhotoDrop)

  const initials = [student.firstName, student.name]
    .filter(Boolean)
    .map(n => n![0].toUpperCase())
    .join('')
    .slice(0, 2) || student.name[0]?.toUpperCase() || '?'

  const sizeClass = size >= 160 ? 'w-36 h-36 text-3xl' : size >= 100 ? 'w-28 h-28 text-2xl' : size >= 80 ? 'w-20 h-20 text-lg' : size >= 48 ? 'w-12 h-12 text-base' : 'w-10 h-10 text-sm'
  const iconSize  = size >= 80 ? 22 : 12

  // Flash a checkmark briefly after a successful upload
  useEffect(() => {
    if (!uploading && justSaved) {
      const t = setTimeout(() => setJustSaved(false), 1200)
      return () => clearTimeout(t)
    }
  }, [uploading, justSaved])

  // Detect transition from uploading→done so we can show the check
  const prevUploading = useRef(false)
  useEffect(() => {
    if (prevUploading.current && !uploading) setJustSaved(true)
    prevUploading.current = uploading
  }, [uploading])

  function handleDragOver(e: React.DragEvent) {
    if (!onPhotoDrop) return
    e.preventDefault(); e.stopPropagation()
    setDragOver(true)
  }
  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault(); setDragOver(false)
  }
  function handleDrop(e: React.DragEvent) {
    e.preventDefault(); e.stopPropagation(); setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file?.type.startsWith('image/')) onPhotoDrop?.(file)
  }

  return (
    <button
      onClick={onPhotoClick}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      disabled={uploading}
      className={[
        'relative flex-shrink-0', sizeClass, 'rounded-full overflow-hidden focus:outline-none',
        'transition-all duration-150',
        interactive && !uploading ? 'cursor-pointer hover:scale-105 active:scale-95 hover:ring-2 hover:ring-indigo-400/60 hover:ring-offset-2 hover:ring-offset-gray-900' : 'cursor-default',
        dragOver ? 'ring-2 ring-indigo-400 ring-offset-2 ring-offset-gray-900 scale-105' : '',
      ].join(' ')}
      title={interactive ? 'Click to upload or drag a photo here' : undefined}
    >
      {/* Photo or initials */}
      {student.photo ? (
        <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
      ) : (
        <div
          className="w-full h-full flex items-center justify-center font-semibold"
          style={{ background: studentColor(student.id).avatarBg, color: studentColor(student.id).avatarText }}
        >
          {initials}
        </div>
      )}

      {/* Uploading spinner */}
      {uploading && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
          <Spinner size={iconSize} />
        </div>
      )}

      {/* Just-saved checkmark */}
      {justSaved && !uploading && (
        <div className="absolute inset-0 bg-emerald-500/70 flex items-center justify-center animate-pulse">
          <Check size={iconSize} className="text-white" strokeWidth={3} />
        </div>
      )}

      {/* Drag-over overlay */}
      {dragOver && !uploading && (
        <div className="absolute inset-0 bg-gray-100/50 flex items-center justify-center">
          <Camera size={iconSize} className="text-white" />
        </div>
      )}

      {/* Hover overlay — always-visible hint when photo exists, fade-in otherwise */}
      {interactive && !uploading && !dragOver && !justSaved && (
        <div className={[
          'absolute inset-0 flex items-center justify-center transition-opacity duration-100',
          student.photo
            ? 'bg-black/40 opacity-0 group-hover/avatar:opacity-100'
            : 'bg-black/50 opacity-0 group-hover/avatar:opacity-100',
        ].join(' ')}>
          <Camera size={iconSize} className="text-white drop-shadow" />
        </div>
      )}
    </button>
  )
}

interface StudentCardProps {
  student: Student
  semesterMark: number | null
  uploading?: boolean
  projectMarks: { name: string; pct: number | null }[]
  onEdit: () => void
  onDelete: () => void
  onPhotoClick: () => void
  onPhotoDrop: (file: File) => void
  onSelect: () => void
}

export function StudentCard({ student, semesterMark, projectMarks, onEdit, onDelete, onPhotoClick, onPhotoDrop, onSelect, uploading = false }: StudentCardProps) {
  const color = studentColor(student.id)
  return (
    <div
      className="student-card backdrop-blur-sm rounded-xl p-8 flex flex-col items-center gap-5 group relative cursor-pointer select-none shadow-sm shadow-black/15 hover:shadow-md hover:shadow-black/20 transition-all duration-200"
      style={{ background: color.cardBg, borderWidth: 1, borderStyle: 'solid', borderColor: color.border }}
      onClick={onSelect}
    >
      {/* Reflection gradient */}
      <div className="absolute inset-x-0 top-0 h-1/2 rounded-t-xl bg-gradient-to-b from-white/[0.06] to-transparent pointer-events-none" />

      {/* At-risk flag */}
      {semesterMark !== null && semesterMark < 65 && (
        <div
          className={cn(
            'absolute top-3 left-3 z-10 p-2 rounded-lg wm-private',
            semesterMark < 50
              ? 'text-red-400 bg-gray-900/80 backdrop-blur-sm'
              : 'text-amber-400 bg-gray-900/80 backdrop-blur-sm'
          )}
          data-wm-student={student.id}
          title={semesterMark < 50 ? 'Failing' : 'Borderline'}
        >
          <Flag size={18} />
        </div>
      )}

      {/* Top student star */}
      {semesterMark !== null && semesterMark >= 85 && (
        <div
          className="absolute top-3 left-3 z-10 p-2 rounded-lg text-indigo-300 bg-gray-900/80 backdrop-blur-sm wm-private"
          data-wm-student={student.id}
          title="High achiever"
        >
          <Star size={18} className="fill-indigo-300" />
        </div>
      )}

      {/* Action buttons */}
      <div className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-10">
        <button onClick={onEdit} className="p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-gray-100">
          <Pencil size={13} />
        </button>
        <button onClick={onDelete} className="p-1 rounded hover:bg-gray-700 text-gray-400 hover:text-red-400">
          <Trash2 size={13} />
        </button>
      </div>

      {/* Photo */}
      <StudentAvatar student={student} size={192} onPhotoClick={onPhotoClick} onPhotoDrop={onPhotoDrop} uploading={uploading} />

      {/* Name */}
      <div className="text-center">
        {student.firstName && (
          <p className="text-4xl font-semibold text-gray-100 leading-tight">{student.firstName}</p>
        )}
        <p className="text-2xl text-gray-400">{student.name}</p>
      </div>

      {/* Stats grid — wraps to multiple rows when projects overflow */}
      <div className="w-full border-t border-gray-700 pt-4 flex flex-wrap gap-3 justify-center wm-private" data-wm-student={student.id}>
        {/* Semester tile */}
        <div className="flex flex-col items-center gap-0.5 px-4 py-2 min-w-[72px]">
          {semesterMark !== null ? (
            <span className={`text-3xl font-light leading-none ${gradeColor(semesterMark)}`}>
              {semesterMark.toFixed(0)}%
              <span className="text-xl font-medium ml-1.5">{carletonLetterGrade(semesterMark)}</span>
            </span>
          ) : (
            <span className="text-3xl font-light leading-none text-gray-400/70">—</span>
          )}
          <span className="text-xs text-gray-400 mt-1">sem.</span>
        </div>

        {/* Per-project tiles */}
        {projectMarks.map(({ name, pct }) => (
          <div key={name} className="flex flex-col items-center gap-0.5 px-4 py-2 min-w-[72px] max-w-[104px]">
            {pct !== null ? (
              <span className={`text-3xl font-light leading-none ${gradeColor(pct)}`}>
                {pct.toFixed(0)}%
              </span>
            ) : (
              <span className="text-3xl font-light leading-none text-gray-400/70">—</span>
            )}
            <span className="text-xs text-gray-400 text-center w-full truncate mt-1" title={name}>
              {name}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
