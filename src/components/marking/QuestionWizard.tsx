import { useState, useEffect, useRef } from 'react'
import { Mic, Square, Sparkles, Loader2, ArrowLeft, ArrowRight } from 'lucide-react'
import { useDictation } from '../../utils/useDictation'
import { cn } from '../../utils/cn'

export interface WizardAnswer {
  question: string
  answer: string
}

interface Props {
  /** Who the questions are about, e.g. the student's first name or the group's name. */
  subject: string
  /** Student id for the privacy blur on the answer box, if any. */
  privateId?: string
  /** Step 1: Claude reads the record and returns questions for the instructor. */
  ask: () => Promise<string[]>
  /** Step 2: draft from the answers and save. Throw to stay on the questions and show the error. */
  finish: (answers: WizardAnswer[]) => Promise<void>
  onClose: () => void
  onError: (message: string) => void
  /** Shown under the questions, e.g. that writing replaces what's there. */
  note?: string
}

const errText = (err: unknown) => err instanceof Error ? err.message : String(err)

/** Claude asks the instructor a few questions one at a time (type or dictate, skip any), then
 *  writes from the answers. Used by the overall sheet and by project marking. */
export function QuestionWizard({ subject, privateId, ask, finish, onClose, onError, note }: Props) {
  const [phase, setPhase] = useState<'asking' | 'answering' | 'drafting'>('asking')
  const [questions, setQuestions] = useState<string[]>([])
  const [answers, setAnswers] = useState<string[]>([])
  const [step, setStep] = useState(0)
  const stepRef = useRef(0)
  useEffect(() => { stepRef.current = step })
  const dict = useDictation(update => setAnswers(a => a.map((t, i) => i === stepRef.current ? update(t) : t)))

  // Ask once when the wizard opens. The callbacks are read through a ref so a parent re-render doesn't ask again.
  const props = useRef({ ask, onClose, onError })
  useEffect(() => { props.current = { ask, onClose, onError } })
  // `started` stops React's development double-run of effects from asking (and paying) twice.
  const started = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    if (!started.current) {
      started.current = true
      props.current.ask()
        .then(qs => { if (mounted.current) { setQuestions(qs); setAnswers(qs.map(() => '')); setPhase('answering') } })
        .catch(err => { if (mounted.current) { props.current.onError(`Couldn’t get questions from Claude: ${errText(err)}`); props.current.onClose() } })
    }
    return () => { mounted.current = false }
  }, [])

  // The answer box's text, with any dictation still being transcribed added.
  async function currentAnswers(): Promise<string[]> {
    const text = await dict.stop(answers[step] ?? '')
    const next = answers.map((a, i) => i === step ? text : a)
    setAnswers(next)
    return next
  }

  async function goTo(to: number) {
    await currentAnswers()
    setStep(Math.max(0, Math.min(to, questions.length - 1)))
  }

  async function write() {
    const final = await currentAnswers()
    setPhase('drafting')
    try {
      await finish(questions.map((question, i) => ({ question, answer: final[i] ?? '' })))
      onClose()
    } catch (err) {
      // Keep the answers so nothing typed is lost; the button can be pressed again.
      setPhase('answering')
      onError(`Couldn’t draft it: ${errText(err)}`)
    }
  }

  async function cancel() {
    await dict.stop()
    onClose()
  }

  const last = step === questions.length - 1
  const smallBtn = 'flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-800 border border-gray-700 text-gray-300 hover:text-gray-100 disabled:opacity-30'

  return (
    <div className="bg-white/[0.025] border border-orange-500/40 rounded-2xl p-4 flex flex-col gap-3">
      {phase === 'asking' && (
        <div className="flex items-center gap-2">
          <p className="flex-1 flex items-center gap-2 text-sm text-gray-300">
            <Loader2 size={14} className="animate-spin shrink-0" /> Claude is reading {subject}’s work and writing questions for you…
          </p>
          <button onClick={cancel} className="text-xs text-gray-400 hover:text-gray-100 px-2 py-1">Cancel</button>
        </div>
      )}
      {phase === 'drafting' && (
        <p className="flex items-center gap-2 text-sm text-gray-300"><Loader2 size={14} className="animate-spin shrink-0" /> Writing it from your answers…</p>
      )}
      {phase === 'answering' && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-orange-400">Question {step + 1} of {questions.length}</p>
            <button
              onClick={dict.toggle}
              disabled={dict.finishing}
              title={dict.recording ? 'Stop recording' : 'Dictate'}
              className={cn(
                'flex items-center gap-1.5 rounded-lg font-medium transition-colors px-2.5 py-1 text-xs',
                dict.recording
                  ? 'bg-red-500/20 border border-red-500/50 text-red-400 animate-pulse'
                  : 'bg-gray-800 border border-gray-700 text-gray-400 hover:text-gray-100 hover:border-gray-600'
              )}
            >
              {dict.recording ? <Square size={12} /> : <Mic size={12} />}
              {dict.recording ? 'Stop' : dict.finishing ? 'Tidying…' : 'Dictate'}
            </button>
          </div>
          <p className="text-sm font-semibold text-gray-100">{questions[step]}</p>
          <textarea
            key={step}
            autoFocus
            value={answers[step] ?? ''}
            onChange={e => { const v = e.target.value; setAnswers(a => a.map((t, i) => i === step ? v : t)) }}
            onKeyDown={e => {
              // Keep the arrow keys for the text, not for switching student
              e.stopPropagation()
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (last) write(); else goTo(step + 1) }
            }}
            placeholder={dict.recording ? 'Listening…' : 'Type or dictate your answer, or leave it blank to skip. Ctrl+Enter for the next question.'}
            rows={4}
            className={cn(
              'w-full bg-black/20 border rounded-xl px-3 py-3 text-sm text-gray-100 placeholder-gray-600 resize-y focus:outline-none focus:border-gray-500 wm-private',
              dict.recording ? 'border-red-500/50' : 'border-gray-700'
            )}
            data-wm-student={privateId}
          />
          {note && <p className="text-xs text-gray-400/70">{note}</p>}
          <div className="flex items-center gap-2">
            <button onClick={cancel} className="text-xs text-gray-400 hover:text-gray-100 px-2 py-1">Cancel</button>
            <div className="flex-1" />
            <button onClick={() => goTo(step - 1)} disabled={step === 0 || dict.finishing} className={smallBtn}>
              <ArrowLeft size={13} /> Back
            </button>
            {!last && (
              <button onClick={write} disabled={dict.finishing} className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-400 hover:text-gray-100 disabled:opacity-30">
                Write it now
              </button>
            )}
            {last ? (
              <button onClick={write} disabled={dict.finishing} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium btn-accent disabled:opacity-50">
                <Sparkles size={13} /> Write it
              </button>
            ) : (
              <button onClick={() => goTo(step + 1)} disabled={dict.finishing} className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium btn-accent disabled:opacity-50">
                Next <ArrowRight size={13} />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
