// Pastel accent palette — deterministic per student ID
const STUDENT_PALETTE = [
  { cardBg: 'rgba(59,130,246,0.07)',  border: 'rgba(59,130,246,0.30)',  avatarBg: 'rgba(59,130,246,0.22)',  avatarText: '#93c5fd' }, // blue
  { cardBg: 'rgba(168,85,247,0.07)', border: 'rgba(168,85,247,0.30)', avatarBg: 'rgba(168,85,247,0.22)', avatarText: '#c4b5fd' }, // purple
  { cardBg: 'rgba(16,185,129,0.07)', border: 'rgba(16,185,129,0.30)', avatarBg: 'rgba(16,185,129,0.22)', avatarText: '#6ee7b7' }, // emerald
  { cardBg: 'rgba(245,158,11,0.07)', border: 'rgba(245,158,11,0.30)', avatarBg: 'rgba(245,158,11,0.22)', avatarText: '#fcd34d' }, // amber
  { cardBg: 'rgba(236,72,153,0.07)', border: 'rgba(236,72,153,0.30)', avatarBg: 'rgba(236,72,153,0.22)', avatarText: '#f9a8d4' }, // pink
  { cardBg: 'rgba(6,182,212,0.07)',  border: 'rgba(6,182,212,0.30)',  avatarBg: 'rgba(6,182,212,0.22)',  avatarText: '#67e8f9' }, // cyan
  { cardBg: 'rgba(34,211,238,0.07)',  border: 'rgba(34,211,238,0.30)',  avatarBg: 'rgba(34,211,238,0.22)',  avatarText: '#67e8f9' }, // sky
  { cardBg: 'rgba(20,184,166,0.07)', border: 'rgba(20,184,166,0.30)', avatarBg: 'rgba(20,184,166,0.22)', avatarText: '#5eead4' }, // teal
  { cardBg: 'rgba(99,102,241,0.07)', border: 'rgba(99,102,241,0.30)', avatarBg: 'rgba(99,102,241,0.22)', avatarText: '#a5b4fc' }, // indigo
  { cardBg: 'rgba(239,68,68,0.07)',  border: 'rgba(239,68,68,0.30)',  avatarBg: 'rgba(239,68,68,0.22)',  avatarText: '#fca5a5' }, // rose
]

export function studentColor(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0
  // Cards are neutral glass; the student's own colour stays on their avatar.
  return { ...STUDENT_PALETTE[Math.abs(h) % STUDENT_PALETTE.length], cardBg: 'rgba(21,19,31,0.8)', border: 'rgba(255,255,255,0.07)' }
}
