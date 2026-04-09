import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, readdir, unlink, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import type { ExtractionStrategy } from './types.js'

const DEFAULT_CACHE_DIR = join(homedir(), '.web2data', 'cache')
const DEFAULT_TTL_DAYS = 7

export class StrategyCache {
  private cacheDir: string
  private ttlMs: number

  constructor(opts?: { cacheDir?: string; ttlDays?: number }) {
    this.cacheDir = opts?.cacheDir ?? process.env.WEB2DATA_CACHE_DIR ?? DEFAULT_CACHE_DIR
    const ttlDays = opts?.ttlDays ?? (Number(process.env.WEB2DATA_CACHE_TTL) || DEFAULT_TTL_DAYS)
    this.ttlMs = ttlDays * 24 * 60 * 60 * 1000
  }

  async get(urlPattern: string, schemaKey: string): Promise<ExtractionStrategy | null> {
    const filePath = this.filePath(urlPattern, schemaKey)
    try {
      const raw = await readFile(filePath, 'utf-8')
      const strategy: ExtractionStrategy = JSON.parse(raw)

      // Check TTL
      if (Date.now() - strategy.createdAt > this.ttlMs) {
        await unlink(filePath).catch(() => {})
        return null
      }

      return strategy
    } catch {
      return null
    }
  }

  async set(urlPattern: string, schemaKey: string, strategy: ExtractionStrategy): Promise<void> {
    await mkdir(this.cacheDir, { recursive: true })
    const filePath = this.filePath(urlPattern, schemaKey)
    await writeFile(filePath, JSON.stringify(strategy, null, 2), 'utf-8')
  }

  async delete(urlPattern: string, schemaKey: string): Promise<void> {
    const filePath = this.filePath(urlPattern, schemaKey)
    await unlink(filePath).catch(() => {})
  }

  async clear(): Promise<void> {
    await rm(this.cacheDir, { recursive: true, force: true })
  }

  async stats(): Promise<{ entries: number; totalSize: number }> {
    try {
      const files = await readdir(this.cacheDir)
      let totalSize = 0
      for (const file of files) {
        try {
          const content = await readFile(join(this.cacheDir, file), 'utf-8')
          totalSize += content.length
        } catch {}
      }
      return { entries: files.length, totalSize }
    } catch {
      return { entries: 0, totalSize: 0 }
    }
  }

  private filePath(urlPattern: string, schemaKey: string): string {
    const hash = createHash('sha256').update(`${urlPattern}::${schemaKey}`).digest('hex').slice(0, 16)
    return join(this.cacheDir, `${hash}.json`)
  }
}

// --- Utility functions ---

/**
 * Convert a URL to a cache-friendly pattern.
 * e.g. "https://news.ycombinator.com/newest?page=2" → "news.ycombinator.com/newest"
 */
export function toUrlPattern(url: string): string {
  try {
    const u = new URL(url)
    // Keep host + pathname (without trailing slash), drop query/hash
    const path = u.pathname.replace(/\/+$/, '') || '/'
    return `${u.host}${path}`
  } catch {
    return url
  }
}

/**
 * Generate a stable cache key from schema fields and/or prompt.
 */
export function toSchemaKey(schema?: string[], prompt?: string): string {
  const parts: string[] = []
  if (schema && schema.length > 0) {
    parts.push(`schema:${schema.sort().join(',')}`)
  }
  if (prompt) {
    parts.push(`prompt:${prompt}`)
  }
  if (parts.length === 0) {
    parts.push('auto')
  }
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 12)
}

/** Singleton cache */
export const strategyCache = new StrategyCache()
