import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
// @ts-expect-error -- plain JS module shared with the Vercel function
import { overallCommentsPrompt } from './api/overall-comments.js'
// @ts-expect-error -- plain JS module shared with the Vercel function
import { projectFeedbackPrompt } from './api/project-feedback.js'
// @ts-expect-error -- plain JS module shared with the Vercel functions
import { callAnthropic } from './api/_claude.js'

function loadEnvLocal(): Record<string, string> {
  try {
    const text = readFileSync(resolve(process.cwd(), '.env.local'), 'utf8')
    const vars: Record<string, string> = {}
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/)
      if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, '').trim()
    }
    return vars
  } catch {
    return {}
  }
}

async function callClaude(
  apiKey: string,
  data: string,
  mimeType: string,
  prompt: string,
): Promise<Response> {
  const isPdf = mimeType === 'application/pdf'
  const contentSource = isPdf
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
    : { type: 'image',    source: { type: 'base64', media_type: mimeType, data } }

  return callAnthropic(apiKey, {
    max_tokens: 16000,
    messages: [{ role: 'user', content: [contentSource, { type: 'text', text: prompt }] }],
  }, loadEnvLocal().CLAUDE_MODEL)
}

async function callClaudeText(apiKey: string, prompt: string): Promise<Response> {
  return callAnthropic(apiKey, {
    max_tokens: 16000,
    messages: [{ role: 'user', content: prompt }],
  }, loadEnvLocal().CLAUDE_MODEL)
}

function anthropicProxyPlugin(): Plugin {
  return {
    name: 'anthropic-proxy',
    configureServer(server) {

      // ── /api/generate-rubric ───────────────────────────────────────────────
      server.middlewares.use('/api/generate-rubric', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end('Method Not Allowed'); return }

        const envLocal = loadEnvLocal()
        const apiKey = envLocal.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY
        if (!apiKey) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'ANTHROPIC_API_KEY is not set in the environment' }))
          return
        }

        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const { data, mimeType } = JSON.parse(Buffer.concat(chunks).toString()) as { data: string; mimeType: string }

        const prompt = `You are helping a design educator extract a marking scheme from a project brief.

The marking/assessment scheme is typically at the bottom of the document. Extract every criterion from it.

Return ONLY a valid JSON array — no markdown, no commentary:
[
  {
    "name": "Criterion name (2–5 words)",
    "description": "One sentence describing what this criterion assesses.",
    "maxMarks": <integer>,
    "weight": <decimal 0–1, proportional to maxMarks>,
    "descriptors": {
      "excellent":    { "text": "Observable description of mastery-level work for this criterion.", "score": 1.0 },
      "good":         { "text": "Observable description of proficient but not exceptional work.", "score": 0.75 },
      "satisfactory": { "text": "Observable description of work that meets minimum expectations.", "score": 0.5 },
      "poor":         { "text": "Observable description of work that does not meet expectations.", "score": 0.25 }
    }
  }
]

Rules:
- Extract criteria exactly as written — do not invent or omit any
- maxMarks must match what is written in the document exactly
- weights must be proportional to maxMarks and sum to exactly 1.0
- If the document already has descriptors or grade descriptions, use them for the descriptor text
- If the document has no descriptors, write plausible ones based on the criterion name, description, and discipline context
- Write descriptors starting with "The student..." using assessable, observable language`

        try {
          const upstream = await callClaude(apiKey, data, mimeType, prompt)
          const result = await upstream.json()
          res.statusCode = upstream.status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(result))
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: String(err) }))
        }
      })

      // ── /api/overall-comments ──────────────────────────────────────────────
      server.middlewares.use('/api/overall-comments', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end('Method Not Allowed'); return }

        const envLocal = loadEnvLocal()
        const apiKey = envLocal.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY
        if (!apiKey) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'ANTHROPIC_API_KEY is not set in .env.local' }))
          return
        }

        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const body = JSON.parse(Buffer.concat(chunks).toString()) as { firstName: string; className: string; summary: string }

        try {
          const upstream = await callClaudeText(apiKey, overallCommentsPrompt(body))
          const result = await upstream.json()
          res.statusCode = upstream.status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(result))
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: String(err) }))
        }
      })

      // ── /api/project-feedback ──────────────────────────────────────────────
      server.middlewares.use('/api/project-feedback', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end('Method Not Allowed'); return }

        const envLocal = loadEnvLocal()
        const apiKey = envLocal.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY
        if (!apiKey) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'ANTHROPIC_API_KEY is not set in .env.local' }))
          return
        }

        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const body = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>

        try {
          const upstream = await callClaudeText(apiKey, projectFeedbackPrompt(body))
          const result = await upstream.json()
          res.statusCode = upstream.status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(result))
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: String(err) }))
        }
      })

      // ── /api/guided-rubric ────────────────────────────────────────────────────
      server.middlewares.use('/api/guided-rubric', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end('Method Not Allowed'); return }

        const envLocal = loadEnvLocal()
        const apiKey = envLocal.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY
        if (!apiKey) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'ANTHROPIC_API_KEY is not set in .env.local' }))
          return
        }

        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const answers = JSON.parse(Buffer.concat(chunks).toString()) as {
          projectName: string
          discipline: string
          deliverables: string[]
          focusAreas: string[]
          excellenceDescription: string
          failureDescription: string
          criteriaCount: number
          outcomeWeight: number
          briefData?: string
          briefMimeType?: string
        }

        const hasBrief = !!answers.briefData && !!answers.briefMimeType

        const prompt = `You are an experienced university design educator helping a new teacher create an assessment rubric.
${hasBrief ? '\nThe project brief document is attached. Read it carefully and use the assessment criteria, marking scheme, and project requirements it describes to inform the rubric.\n' : ''}
Based on the teacher's answers below, generate a complete marking rubric with detailed level descriptors for each criterion.

PROJECT INFORMATION:
- Project name: ${answers.projectName}
- Discipline: ${answers.discipline}
- What students produce: ${answers.deliverables.join(', ')}
- Key focus areas the teacher cares about: ${answers.focusAreas.join(', ')}
- What full-marks work looks like: ${answers.excellenceDescription || 'not specified'}
- Common failure modes: ${answers.failureDescription || 'not specified'}
- Number of criteria to generate: ${answers.criteriaCount}
- Emphasis: ${answers.outcomeWeight}% on final outcome, ${100 - answers.outcomeWeight}% on process

Generate exactly ${answers.criteriaCount} criteria. Return ONLY a valid JSON array — no markdown, no commentary:
[
  {
    "name": "Criterion Name (2-4 words)",
    "description": "One sentence explaining what this criterion assesses and what earns full marks.",
    "maxMarks": <integer>,
    "weight": <decimal 0-1>,
    "descriptors": {
      "excellent":    { "text": "Specific, observable description of mastery-level work for this criterion.", "score": 1.0 },
      "good":         { "text": "Specific description of proficient but not exceptional work.", "score": 0.75 },
      "satisfactory": { "text": "Specific description of adequate work that meets minimum expectations.", "score": 0.5 },
      "poor":         { "text": "Specific description of work that does not meet expectations.", "score": 0.25 }
    }
  }
]

Rules:
- All weights must sum to exactly 1.0
${hasBrief
  ? '- Extract maxMarks exactly as written in the brief — do not change or normalise them\n- weights must be proportional to maxMarks (weight = criterionMarks / totalMarks)'
  : '- All maxMarks must sum to 100\n- Distribute weight according to the outcome/process emphasis'}
- Each descriptor must be specific to THIS criterion and project — no generic phrases
- Write descriptors starting with "The student..." using observable, assessable language
- Reflect the teacher's own words about excellence and failure where possible
${hasBrief ? '- Use the marking scheme and criteria from the brief document as the primary source for criterion names and marks allocation\n' : ''}- Use vocabulary appropriate for ${answers.discipline} education`

        try {
          const upstream = hasBrief
            ? await callClaude(apiKey, answers.briefData!, answers.briefMimeType!, prompt)
            : await callClaudeText(apiKey, prompt)
          const result = await upstream.json()
          res.statusCode = upstream.status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(result))
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: String(err) }))
        }
      })

      // ── /api/extract-competencies ──────────────────────────────────────────
      server.middlewares.use('/api/extract-competencies', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end('Method Not Allowed'); return }

        const envLocal = loadEnvLocal()
        const apiKey = envLocal.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY
        if (!apiKey) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'ANTHROPIC_API_KEY is not set in the environment' }))
          return
        }

        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const { data, mimeType } = JSON.parse(Buffer.concat(chunks).toString()) as { data: string; mimeType: string }

        const prompt = `Analyze this course outline or program document and extract all program learning outcomes, graduate attributes, or competencies that student work is assessed against.

Return ONLY a valid JSON array — no markdown fences, no commentary. Each element:
{
  "name": "short competency name (5 words max)",
  "description": "one clear sentence describing what this competency covers"
}

Rules:
- extract only genuine learning outcomes or competencies, not administrative content
- 3–12 competencies depending on the document
- use the exact language from the document where possible
- if the document lists numbered outcomes (e.g. LO1, CLO3), include the number in the name`

        try {
          const upstream = await callClaude(apiKey, data, mimeType, prompt)
          const result = await upstream.json()
          res.statusCode = upstream.status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(result))
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: String(err) }))
        }
      })

      // ── /api/speak (ElevenLabs text-to-speech) ─────────────────────────────
      server.middlewares.use('/api/speak', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end('Method Not Allowed'); return }

        const envLocal = loadEnvLocal()
        const apiKey = envLocal.ELEVENLABS_API_KEY || process.env.ELEVENLABS_API_KEY
        const voiceId = envLocal.ELEVENLABS_VOICE_ID || process.env.ELEVENLABS_VOICE_ID
        if (!apiKey || !voiceId) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID must be set in .env.local' }))
          return
        }

        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const { text } = JSON.parse(Buffer.concat(chunks).toString()) as { text: string }

        try {
          const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'xi-api-key': apiKey },
            body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5' }),
          })
          if (!upstream.ok) {
            res.statusCode = upstream.status
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: `ElevenLabs error ${upstream.status}: ${await upstream.text()}` }))
            return
          }
          res.statusCode = 200
          res.setHeader('Content-Type', 'audio/mpeg')
          res.end(Buffer.from(await upstream.arrayBuffer()))
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: String(err) }))
        }
      })

    },
  }
}

export default defineConfig({
  // Single source of truth for the version label: the Tauri app version
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(resolve(__dirname, 'src-tauri/tauri.conf.json'), 'utf8')).version) },
  plugins: [
    react(),
    anthropicProxyPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered from main.tsx, and only outside the desktop app
      injectRegister: false,
      workbox: {
        // Don't cache API routes — they must always hit the server
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // 4 MiB
      },
      manifest: {
        name: 'WhipMarks',
        short_name: 'WhipMarks',
        description: 'Student marking and rubric builder for educators',
        theme_color: '#18181b',
        background_color: '#0f0f10',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
})
