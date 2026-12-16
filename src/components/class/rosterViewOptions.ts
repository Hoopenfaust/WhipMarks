export type RosterView = 'cards' | 'compact' | 'list' | 'faces' | 'standing'

export const ROSTER_VIEWS: { id: RosterView; label: string }[] = [
  { id: 'cards',    label: 'Cards' },
  { id: 'compact',  label: 'Compact' },
  { id: 'list',     label: 'List' },
  { id: 'faces',    label: 'Faces' },
  { id: 'standing', label: 'By standing' },
]
