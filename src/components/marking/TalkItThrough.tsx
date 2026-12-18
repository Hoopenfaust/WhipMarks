import { useEffect, useState } from 'react'
import { Loader2, Mic, Sparkles, Square } from 'lucide-react'
import { useDictation, type TextUpdate } from '../../utils/useDictation'
import { cn } from '../../utils/cn'

interface Props {
  subject: string
  privateId?: string  // blurs the text in presentation mode
  /** What's been said so far. Held by the parent so moving to another student doesn't lose it. */
  text: string
  onText: (update: TextUpdate) => void
  /** Sorts what was said into feedback and saves it. */
  finish: (notes: string) => Promise<void>
  onClose: () => void
  onError: (message: string) => void
  /** Names of criteria with no level yet: feedback can't be saved on those. */
  unmarked: string[]
  canWrite: boolean
  note?: string
}

const PROMPTS = ['What did you notice first?', 'What’s holding it back?', 'What should they do next?']

/** One-take feedback: the instructor talks about the work in any order, then Claude sorts it into
 *  the right criteria and Room for Improvement. Recording starts as soon as it opens. */
export function TalkItThrough({ subject, privateId, text, onText, finish, onClose, onError, unmarked, canWrite, note }: Props) {
  const [writing, setWriting] = useState(false)
  const { recording, finishing, toggle, stop } = useDictation(onText)

  // Coming back to notes already spoken doesn't turn the mic on. The timeout lets React's
  // development double-run of effects cancel the first start.
  const [autoStart] = useState(text === '')
  useEffect(() => {
    if (!autoStart) return
    const t = setTimeout(toggle, 0)
    return () => clearTimeout(t)
  }, [autoStart, toggle])

  async function write() {
    if (!canWrite || writing || finishing) return
    setWriting(true)
    try {
      const notes = await stop(text)
      if (!notes.trim()) throw new Error('nothing was said yet')
      await finish(notes)
      onClose()
    } catch (err) {
      // What was said stays in the box; the button can be pressed again.
      onError(`Couldn’t write the feedback: ${err instanceof Error ? err.message : String(err)}`)
      setWriting(false)
    }
  }

  return (
    <div className="bg-white/[0.025] border border-orange-500/40 rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-100">Talk about {subject}’s work, in any order</p>
        <button
          onClick={toggle}
          disabled={finishing || writing}
          title={recording ? 'Stop recording' : 'Dictate'}
          className={cn(
            'flex items-center gap-1.5 rounded-lg font-medium transition-colors px-2.5 py-1 text-xs shrink-0',
            recording
              ? 'bg-red-500/20 border border-red-500/50 text-red-400 animate-pulse'
              : 'bg-gray-800 border border-gray-700 text-gray-400 hover:text-gray-100 hover:border-gray-600'
          )}
        >
          {recording ? <Square size={12} /> : <Mic size={12} />}
          {recording ? 'Stop' : finishing ? 'Tidying…' : 'Dictate'}
        </button>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1">
        {PROMPTS.map(p => <li key={p} className="text-sm text-orange-400">{p}</li>)}
      </ul>
      <textarea
        value={text}
        onChange={e => { const v = e.target.value; onText(() => v) }}
        onKeyDown={e => {
          e.stopPropagation()
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); write() }
        }}
        disabled={writing}
        placeholder={recording ? 'Listening… fragments are fine' : 'Dictate or type. Fragments are fine.'}
        rows={4}
        className={cn(
          'w-full bg-black/20 border rounded-xl px-3 py-3 text-sm text-gray-100 placeholder-gray-600 resize-y focus:outline-none focus:border-gray-500 wm-private',
          recording ? 'border-red-500/50' : 'border-gray-700'
        )}
        data-wm-student={privateId}
      />
      {unmarked.length > 0 && (
        <p className="text-xs text-gray-400">No level yet, so no feedback will be written for: {unmarked.join(', ')}. You can set levels below while you talk.</p>
      )}
      {note && <p className="text-xs text-gray-400/70">{note}</p>}
      <div className="flex items-center justify-between gap-2">
        <button onClick={onClose} disabled={writing} className="text-xs text-gray-400 hover:text-gray-100 px-2 py-1 disabled:opacity-30">Cancel</button>
        <button
          onClick={write}
          disabled={!canWrite || writing || finishing || (!recording && !text.trim())}
          title={canWrite ? 'Ctrl+Enter' : 'Give at least one criterion a level first'}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium btn-accent disabled:opacity-50"
        >
          {writing ? <><Loader2 size={13} className="animate-spin" /> Writing…</> : <><Sparkles size={13} /> Write the feedback</>}
        </button>
      </div>
    </div>
  )
}
