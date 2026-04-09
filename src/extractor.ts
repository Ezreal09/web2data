import { readFile } from 'node:fs/promises'
import { browserPool } from './browser.js'
import { LLMClient } from './llm.js'
import { strategyCache, toUrlPattern, toSchemaKey } from './cache.js'
import type { ExtractOptions, ExtractResult, Page, Cookie } from './types.js'

let llmClient: LLMClient | null = null

function getLLM(): LLMClient {
  if (!llmClient) {
    llmClient = new LLMClient()
  }
  return llmClient
}

/**
 * Core extraction function.
 * Opens a URL in a real browser, uses LLM to generate extraction logic, returns structured data.
 */
export async function extract(options: ExtractOptions): Promise<ExtractResult> {
  const start = Date.now()
  const urlPattern = toUrlPattern(options.url)
  const schemaKey = toSchemaKey(options.schema, options.prompt)

  // Load cookies if specified
  let cookies: Cookie[] | undefined
  if (options.cookies) {
    try {
      const raw = await readFile(options.cookies, 'utf-8')
      cookies = JSON.parse(raw)
    } catch (err) {
      return makeError(options.url, start, `Failed to load cookies: ${err}`)
    }
  }

  // 1. Check cache — try to use a cached extraction script
  const cached = await strategyCache.get(urlPattern, schemaKey)
  if (cached) {
    try {
      const data = await runInBrowser(options, cookies, cached.script)
      if (Array.isArray(data) && data.length > 0) {
        return makeSuccess(options.url, start, data, true)
      }
      // Empty result from cache — might be stale, fall through to LLM
    } catch {
      // Script failed — cache is stale
    }
    await strategyCache.delete(urlPattern, schemaKey)
  }

  // 2. No cache — open page, get clean DOM, call LLM
  let page: Page | null = null
  try {
    page = await browserPool.getPage({ cookies, timeout: options.timeout })
    await page.goto(options.url, { waitUntil: 'networkidle', timeout: options.timeout ?? 30000 })

    // Scroll if requested
    if (options.scroll && options.scroll > 0) {
      await autoScroll(page, options.scroll)
    }

    // Get clean DOM
    const html = await getCleanDOM(page)

    // Call LLM to generate extraction script
    const script = await getLLM().generateExtractionScript({
      html,
      schema: options.schema,
      prompt: options.prompt,
    })

    // Execute the script in the browser
    const data = await page.evaluate(script)

    if (!Array.isArray(data)) {
      return makeError(options.url, start, 'Extraction script did not return an array')
    }

    // Cache the successful strategy
    await strategyCache.set(urlPattern, schemaKey, {
      script,
      urlPattern,
      schemaKey,
      createdAt: Date.now(),
    })

    return makeSuccess(options.url, start, data, false)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return makeError(options.url, start, msg)
  } finally {
    if (page) {
      await browserPool.releasePage(page)
    }
  }
}

// --- Helpers ---

async function runInBrowser(
  options: ExtractOptions,
  cookies: Cookie[] | undefined,
  script: string
): Promise<unknown> {
  const page = await browserPool.getPage({ cookies, timeout: options.timeout })
  try {
    await page.goto(options.url, { waitUntil: 'networkidle', timeout: options.timeout ?? 30000 })
    if (options.scroll && options.scroll > 0) {
      await autoScroll(page, options.scroll)
    }
    return await page.evaluate(script)
  } finally {
    await browserPool.releasePage(page)
  }
}

/**
 * Scroll the page N times to trigger lazy loading.
 */
async function autoScroll(page: Page, times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await page.waitForTimeout(1500) // Wait for content to load
  }
  // Scroll back to top
  await page.evaluate(() => window.scrollTo(0, 0))
}

/**
 * Get a cleaned/simplified version of the page DOM.
 * Removes scripts, styles, SVGs, and unnecessary attributes to reduce token count.
 */
async function getCleanDOM(page: Page): Promise<string> {
  const html = await page.evaluate(() => {
    const clone = document.documentElement.cloneNode(true) as HTMLElement

    // Remove unwanted elements
    const removeSelectors = [
      'script', 'style', 'svg', 'noscript', 'link[rel="stylesheet"]',
      'meta', 'iframe', 'video', 'audio', 'canvas', 'map',
      '[hidden]', '[aria-hidden="true"]',
    ]
    for (const sel of removeSelectors) {
      clone.querySelectorAll(sel).forEach(el => el.remove())
    }

    // Remove unwanted attributes
    const removeAttrs = [
      'style', 'onclick', 'onload', 'onerror', 'onmouseover',
      'srcset', 'sizes', 'loading', 'decoding', 'fetchpriority',
    ]
    clone.querySelectorAll('*').forEach(el => {
      for (const attr of removeAttrs) {
        el.removeAttribute(attr)
      }
      // Remove data-* attributes except data-id, data-testid
      const dataAttrs = Array.from(el.attributes).filter(
        a => a.name.startsWith('data-') && !['data-id', 'data-testid'].includes(a.name)
      )
      for (const a of dataAttrs) {
        el.removeAttribute(a.name)
      }
    })

    // Truncate long text nodes
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      if (node.textContent && node.textContent.length > 200) {
        node.textContent = node.textContent.slice(0, 200) + '...'
      }
    }

    return clone.outerHTML
  })

  // Limit total size (~60KB ≈ ~30K tokens)
  if (html.length > 60000) {
    return html.slice(0, 60000) + '\n<!-- truncated -->'
  }

  return html
}

function makeSuccess(
  url: string,
  start: number,
  data: Record<string, unknown>[],
  cached: boolean
): ExtractResult {
  return {
    ok: true,
    data,
    meta: {
      url,
      duration: Date.now() - start,
      cached,
      itemCount: data.length,
    },
  }
}

function makeError(url: string, start: number, error: string): ExtractResult {
  return {
    ok: false,
    error,
    meta: {
      url,
      duration: Date.now() - start,
      cached: false,
      itemCount: 0,
    },
  }
}
