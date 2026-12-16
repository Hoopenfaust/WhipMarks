// Shared Claude API call for the Vercel functions in api/ and the dev proxy in
// vite.config.ts. Files starting with "_" are not deployed as routes.
//
// Change the model here, or set CLAUDE_MODEL in .env.local / the Vercel env vars.
export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5'

/**
 * POST a Messages API request. `body` is everything except the model.
 * Server-side fallbacks are on, so a request a safety check declines is retried
 * on another model instead of coming back empty.
 */
export function callAnthropic(apiKey, body, model) {
  return fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    },
    body: JSON.stringify({
      model: model || process.env.CLAUDE_MODEL || DEFAULT_CLAUDE_MODEL,
      fallbacks: 'default',
      ...body,
    }),
  })
}
