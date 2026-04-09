import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { extract } from './extractor.js'
import type { ServerOptions, ExtractOptions } from './types.js'

export async function startServer(opts?: ServerOptions) {
  const port = opts?.port ?? 3000
  const apiKey = opts?.apiKey

  const app = new Hono()

  // --- Middleware: Request logging ---
  app.use('*', async (c, next) => {
    const start = Date.now()
    await next()
    const duration = Date.now() - start
    console.log(`${c.req.method} ${c.req.path} ${c.res.status} ${duration}ms`)
  })

  // --- Middleware: API Key auth (optional) ---
  if (apiKey) {
    app.use('/extract', async (c, next) => {
      const provided = c.req.header('Authorization')?.replace('Bearer ', '')
        ?? c.req.header('X-API-Key')
      if (provided !== apiKey) {
        return c.json({ ok: false, error: 'Unauthorized' }, 401)
      }
      await next()
    })
  }

  // --- Concurrency limiter ---
  let activeRequests = 0
  const MAX_CONCURRENT = Number(process.env.WEB2DATA_MAX_CONCURRENT) || 5
  const queue: Array<() => void> = []

  async function withConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
    if (activeRequests >= MAX_CONCURRENT) {
      await new Promise<void>(resolve => queue.push(resolve))
    }
    activeRequests++
    try {
      return await fn()
    } finally {
      activeRequests--
      const next = queue.shift()
      if (next) next()
    }
  }

  // --- Routes ---

  app.get('/health', (c) => {
    return c.json({ ok: true, version: '0.1.0', activeRequests })
  })

  app.post('/extract', async (c) => {
    let body: Record<string, unknown>
    try {
      body = await c.req.json()
    } catch {
      return c.json({ ok: false, error: 'Invalid JSON body' }, 400)
    }

    const url = body.url as string
    if (!url || typeof url !== 'string') {
      return c.json({ ok: false, error: 'Missing required field: url' }, 400)
    }

    const options: ExtractOptions = {
      url,
      schema: typeof body.schema === 'string'
        ? body.schema.split(',').map((s: string) => s.trim()).filter(Boolean)
        : Array.isArray(body.schema) ? body.schema as string[] : undefined,
      prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
      scroll: typeof body.scroll === 'number' ? body.scroll : undefined,
      cookies: typeof body.cookies === 'string' ? body.cookies : undefined,
      timeout: typeof body.timeout === 'number' ? body.timeout : undefined,
    }

    const result = await withConcurrencyLimit(() => extract(options))
    return c.json(result, result.ok ? 200 : 500)
  })

  // --- Start server ---
  console.log(`web2data server listening on http://localhost:${port}`)
  console.log(`  POST /extract  — Extract structured data from any URL`)
  console.log(`  GET  /health   — Health check`)
  if (apiKey) {
    console.log(`  Auth: API key required (via Authorization or X-API-Key header)`)
  }
  console.log(`  Max concurrent: ${MAX_CONCURRENT}`)
  console.log()

  serve({ fetch: app.fetch, port })
}
