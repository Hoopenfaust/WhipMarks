import { callAnthropic } from './_claude.js'

// Prompts for drafting a student's (or group's) feedback on one project in Quick Mark. The dev
// server (vite.config.ts) uses the same function. Two steps, picked by `mode`:
//  - "questions": Claude reads the marks and asks the instructor a few questions about the work.
//  - otherwise:   Claude drafts the feedback for each marked criterion and Room for Improvement.
// With `notes` (one-take dictation) it skips the questions and sorts what was said into the criteria.

function criteriaList(criteria) {
  return (criteria ?? []).map(c => `- id "${c.id}": ${c.name}`).join('\n')
}

function answersBlock(name, answers) {
  const answered = (answers ?? []).filter(a => a && a.answer && a.answer.trim())
  if (!answered.length) return ''
  return `\n\nThe instructor answered these questions about ${name}'s work. Their answers are the most important source: build the feedback around them.\n\n` +
    answered.map(a => `Q: ${a.question}\nA: ${a.answer.trim()}`).join('\n\n')
}

export function projectFeedbackPrompt(body) {
  const { name, isGroup, projectName, className, summary, criteria, answers, notes } = body
  const who = isGroup ? `the group "${name}"` : name
  const intro = `You are an experienced university industrial design instructor marking ${who} on the project "${projectName}" in ${className}.

Below is the rubric with the level and mark given on each criterion, the rubric's description of that level, and any feedback or Room for Improvement note the instructor has already written.

${summary}`

  if (body.mode === 'questions') {
    return `${intro}

Before drafting feedback, ask the instructor 3 to 5 short questions whose answers would make the feedback specific to this piece of work. Good questions:
- Refer to the actual criteria and the levels given, especially the strongest and weakest ones
- Ask what the instructor saw in the work itself (a specific sketch, model, detail, decision or presentation moment) that the marks can't show
- Ask what the single most useful next step would be
- Each answerable in a sentence or two, one idea per question
- Never ask for marks or percentages

Return ONLY valid JSON, no markdown, no commentary:
{"questions": ["...", "..."]}`
  }

  if (notes) {
    return `${intro}

While looking at the work, the instructor said this out loud, in no particular order. It was transcribed automatically, so allow for misheard words:

"""
${notes}
"""

Sort what they said into feedback addressed directly to ${isGroup ? 'the group ("you")' : `${name} ("you")`}, in the instructor's voice:
1. "feedback": for each criterion below that the instructor's comments relate to, 1 to 2 sentences. Key each by the criterion's id. Leave out any criterion they said nothing about.
${criteriaList(criteria)}
2. "improvement": a "Room for Improvement" note of 1 to 3 sentences with the next steps the instructor mentioned or clearly implied. Use "" if there were none.

Rules:
- Every observation must come from what the instructor said or already wrote. Never invent details about the work; the level descriptions only help you match comments to criteria and set the tone
- Put each comment under the criterion it fits best, and don't repeat it under others
- If a criterion or the Room for Improvement note already has text, combine it with the new comments
- Turn fragments into clear sentences but keep the instructor's own words where they work
- Leave out asides that aren't meant for the student, such as remarks to themself, marks or comparisons with other students
- Warm, direct and professional; honest without being harsh
- Plain prose, no bullet points, no headings
- Don't quote percentages, marks or level names
- Use Canadian spelling

Return ONLY valid JSON, no markdown, no commentary:
{"feedback": {"<criterion id>": "..."}, "improvement": "..."}`
  }

  return `${intro}${answersBlock(name, answers)}

Write feedback addressed directly to ${isGroup ? 'the group ("you")' : `${name} ("you")`}, in the instructor's voice:
1. "feedback": for each criterion below, 1 to 2 sentences on that criterion that match the level given: what worked and, below Mastery, what was missing. Key each by the criterion's id.
${criteriaList(criteria)}
2. "improvement": a "Room for Improvement" note of 2 to 3 sentences giving the most important next steps across the project.

Rules:
- Be specific to this work; use the instructor's answers and existing feedback, and the level descriptions only as a guide
- Keep any feedback the instructor already wrote in spirit; you may tighten its wording
- Warm, direct and professional; honest without being harsh
- Plain prose, no bullet points, no headings
- Reword the instructor's answers rather than quoting them, and never reveal private notes
- Don't quote percentages, marks or level names
- Use Canadian spelling

Return ONLY valid JSON, no markdown, no commentary:
{"feedback": {"<criterion id>": "..."}, "improvement": "..."}`
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' })
    return
  }

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: 'ANTHROPIC_API_KEY is not configured' })
    return
  }

  const upstream = await callAnthropic(apiKey, {
    max_tokens: 16000,
    messages: [{ role: 'user', content: projectFeedbackPrompt(req.body) }],
  })

  const result = await upstream.json()
  res.status(upstream.status).json(result)
}
