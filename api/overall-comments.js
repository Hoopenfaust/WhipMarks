// Drafts the two comments on a student's overall (semester) marking sheet from their
// project marks, feedback and competencies. The dev server (vite.config.ts) uses the same prompt.
export function overallCommentsPrompt({ firstName, className, summary }) {
  return `You are an experienced university industrial design instructor writing the end-of-semester comments on ${firstName}'s overall marking sheet for ${className}.

Below is everything recorded about ${firstName} this semester: each project's mark, the mark and the instructor's feedback for each criterion, any "room for improvement" notes, and competency scores.

${summary}

Write two short comments addressed directly to ${firstName} ("you"), in the instructor's voice:
1. "wellDone": what ${firstName} did well across the semester.
2. "improve": what ${firstName} should focus on improving next.

Rules:
- 3 to 5 sentences each, plain prose, no bullet points, no headings
- Be specific: name projects, skills and patterns that show up in the feedback and marks
- Look for patterns across projects rather than repeating each project's feedback
- Warm, direct and professional; honest about weaknesses without being harsh
- Don't quote percentages or marks
- Use Canadian spelling

Return ONLY valid JSON, no markdown, no commentary:
{"wellDone": "...", "improve": "..."}`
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

  const upstream = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 1500,
      messages: [{ role: 'user', content: overallCommentsPrompt(req.body) }],
    }),
  })

  const result = await upstream.json()
  res.status(upstream.status).json(result)
}
