import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { StrategyCache, toUrlPattern, toSchemaKey } from '../src/cache.js'
import { join } from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import type { ExtractionStrategy } from '../src/types.js'

describe('toUrlPattern', () => {
  it('strips query params and hash', () => {
    expect(toUrlPattern('https://news.ycombinator.com/newest?page=2#top'))
      .toBe('news.ycombinator.com/newest')
  })

  it('keeps host and path', () => {
    expect(toUrlPattern('https://www.amazon.com/s?k=mouse'))
      .toBe('www.amazon.com/s')
  })

  it('handles root path', () => {
    expect(toUrlPattern('https://example.com'))
      .toBe('example.com/')
  })

  it('handles trailing slash', () => {
    expect(toUrlPattern('https://example.com/path/'))
      .toBe('example.com/path')
  })

  it('returns raw string for invalid URL', () => {
    expect(toUrlPattern('not-a-url')).toBe('not-a-url')
  })
})

describe('toSchemaKey', () => {
  it('generates consistent key for same schema', () => {
    const a = toSchemaKey(['title', 'url', 'points'])
    const b = toSchemaKey(['title', 'url', 'points'])
    expect(a).toBe(b)
  })

  it('generates same key regardless of field order', () => {
    const a = toSchemaKey(['url', 'title', 'points'])
    const b = toSchemaKey(['title', 'points', 'url'])
    expect(a).toBe(b)
  })

  it('generates different key for different schema', () => {
    const a = toSchemaKey(['title', 'url'])
    const b = toSchemaKey(['title', 'price'])
    expect(a).not.toBe(b)
  })

  it('uses "auto" for empty input', () => {
    const a = toSchemaKey()
    const b = toSchemaKey(undefined, undefined)
    expect(a).toBe(b)
  })

  it('incorporates prompt', () => {
    const a = toSchemaKey(undefined, 'get all prices')
    const b = toSchemaKey(undefined, 'get all titles')
    expect(a).not.toBe(b)
  })
})

describe('StrategyCache', () => {
  let cache: StrategyCache
  let tmpDir: string

  const testStrategy: ExtractionStrategy = {
    script: '(() => { return [{ title: "test" }]; })()',
    urlPattern: 'example.com/',
    schemaKey: 'abc123',
    createdAt: Date.now(),
  }

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'web2data-test-'))
    cache = new StrategyCache({ cacheDir: tmpDir, ttlDays: 1 })
  })

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('returns null for cache miss', async () => {
    const result = await cache.get('example.com/', 'nonexistent')
    expect(result).toBeNull()
  })

  it('stores and retrieves strategy', async () => {
    await cache.set('example.com/', 'schema1', testStrategy)
    const result = await cache.get('example.com/', 'schema1')
    expect(result).not.toBeNull()
    expect(result!.script).toBe(testStrategy.script)
  })

  it('deletes strategy', async () => {
    await cache.set('example.com/', 'schema1', testStrategy)
    await cache.delete('example.com/', 'schema1')
    const result = await cache.get('example.com/', 'schema1')
    expect(result).toBeNull()
  })

  it('expires old entries', async () => {
    const expired: ExtractionStrategy = {
      ...testStrategy,
      createdAt: Date.now() - 2 * 24 * 60 * 60 * 1000, // 2 days ago
    }
    await cache.set('example.com/', 'schema1', expired)
    const result = await cache.get('example.com/', 'schema1')
    expect(result).toBeNull()
  })

  it('clears all entries', async () => {
    await cache.set('example.com/', 'schema1', testStrategy)
    await cache.set('other.com/', 'schema2', testStrategy)
    await cache.clear()
    expect(await cache.get('example.com/', 'schema1')).toBeNull()
    expect(await cache.get('other.com/', 'schema2')).toBeNull()
  })

  it('reports stats', async () => {
    await cache.set('example.com/', 'schema1', testStrategy)
    await cache.set('other.com/', 'schema2', testStrategy)
    const stats = await cache.stats()
    expect(stats.entries).toBe(2)
    expect(stats.totalSize).toBeGreaterThan(0)
  })
})
