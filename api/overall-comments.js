import { callAnthropic } from './_claude.js'

// Prompts for the overall (semester) marking sheet. The dev server (vite.config.ts) uses the
// same function. Two steps, picked by `mode`:
//  - "questions": Claude reads the student's record and asks the instructor a few questions.
//  - otherwise:   Claude drafts the sheet's comments from the record and the instructor's answers.

function projectList(projects) {
  return (projects ?? []).map(p => `- id "${p.id}": ${p.name}`).join('\n')
}

function answersBlock(firstName, answers) {
  const answered = (answers ?? []).filter(a => a && a.answer && a.answer.trim())
  if (!answered.length) return ''
  return `\n\nThe instructor answered these questions about ${firstName}. Their answers are the most important source: build the comments around them.\n\n` +
    answered.map(a => `Q: ${a.question}\nA: ${a.answer.trim()}`).join('\n\n')
}

export function overallQuestionsPrompt({ firstName, className, summary, projects }) {
  return `You are helping a university industrial design instructor write the end-of-semester overall marking sheet for ${firstName} in ${className}.

Below is everything recorded about ${firstName} this semester: each project's mark, the instructor's feedback per criterion, "room for improvement" notes, competency scores, and possibly a Professional Mark and the instructor's private notes.

${summary}

Projects on the sheet:
${projectList(projects)}

Before drafting, ask the instructor 4 to 6 short questions whose answers would make the sheet more personal and accurate. Good questions:
- Are specific to ${firstName}: refer to their actual projects, strengths and weak spots in the record
- Fill gaps the record can't answer (what stood out in person, growth over the term, how they took critique, how they worked with others)
- Include at least one about how ${firstName} works and behaves as a future professional
- Each answerable in a sentence or two, one idea per question
- Never ask for marks or percentages

Return ONLY valid JSON, no markdown, no commentary:
{"questions": ["...", "..."]}`
}

export function overallCommentsPrompt(body) {
  if (body.mode === 'questions') return overallQuestionsPrompt(body)
  const { firstName, className, summary, projects, answers } = body
  const hasProjects = (projects ?? []).length > 0
  return `You are an experienced university industrial design instructor writing the end-of-semester comments on ${firstName}'s overall marking sheet for ${className}.

Below is everything recorded about ${firstName} this semester: each project's mark, the mark and the instructor's feedback for each criterion, any "room for improvement" notes, competency scores, and possibly a Professional Mark and the instructor's private notes on the student.

${summary}${answersBlock(firstName, answers)}

Write these pieces addressed directly to ${firstName} ("you"), in the instructor's voice:
1. "wellDone": what ${firstName} did well in their design work across the semester.
2. "improve": what ${firstName} should focus on improving in their design work next.
3. "qualities": a paragraph about ${firstName} as a person and future professional, beyond design skill: how they work, communicate, collaborate, take feedback, handle pressure, show up, and come across. Say which of these qualities will serve them well in their career and life, and which one or two to grow, with practical advice.${hasProjects ? `
4. "projectComments": one short comment (1 sentence, at most about 25 words) for each project below, saying what stood out in that project. Key each comment by the project's id. Leave out a project only if nothing is recorded for it.
${projectList(projects)}` : ''}

Rules:
- 3 to 5 sentences each for wellDone, improve and qualities, plain prose, no bullet points, no headings
- Be specific: name projects, skills and patterns that show up in the feedback, marks and the instructor's answers
- Look for patterns across projects rather than repeating each project's feedback
- Warm, direct and professional; honest about weaknesses without being harsh
- For "qualities", draw ONLY on the Professional Mark, the private notes, the instructor's answers and behaviour evident in the feedback (e.g. punctuality, effort, response to critique). Never invent personality traits. Every strength and every piece of advice must trace to something recorded. If there is little evidence, write 2 modest sentences about what their work habits show and one forward-looking line of general encouragement, and never mention that evidence or records are limited (the student will read this)
- Never quote or reveal the private notes directly; they are context only. Reword the instructor's answers in your own words rather than quoting them
- Don't quote percentages or marks
- Use Canadian spelling

Return ONLY valid JSON, no markdown, no commentary:
{"wellDone": "...", "improve": "...", "qualities": "..."${hasProjects ? ', "projectComments": {"<project id>": "..."}' : ''}}`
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
    messages: [{ role: 'user', content: overallCommentsPrompt(req.body) }],
  })

  const result = await upstream.json()
  res.status(upstream.status).json(result)
}
