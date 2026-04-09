import { describe, it, expect } from 'vitest'
import { toUrlPattern, toSchemaKey } from '../src/cache.js'

describe('extractor utilities', () => {
  describe('toUrlPattern', () => {
    it('normalizes common URLs', () => {
      const cases: [string, string][] = [
        ['https://news.ycombinator.com', 'news.ycombinator.com/'],
        ['https://news.ycombinator.com/', 'news.ycombinator.com/'],
        ['https://news.ycombinator.com/item?id=12345', 'news.ycombinator.com/item'],
        ['https://www.amazon.com/s?k=wireless+mouse&page=2', 'www.amazon.com/s'],
        ['https://zhihu.com/hot', 'zhihu.com/hot'],
        ['https://example.com/a/b/c?q=1#section', 'example.com/a/b/c'],
      ]

      for (const [input, expected] of cases) {
        expect(toUrlPattern(input)).toBe(expected)
      }
    })

    it('same-structure pages produce same pattern', () => {
      // Two different Amazon search queries should match the same pattern
      const a = toUrlPattern('https://www.amazon.com/s?k=keyboard')
      const b = toUrlPattern('https://www.amazon.com/s?k=mouse')
      expect(a).toBe(b)
    })
  })

  describe('toSchemaKey', () => {
    it('schema order does not matter', () => {
      expect(toSchemaKey(['a', 'b', 'c'])).toBe(toSchemaKey(['c', 'a', 'b']))
    })

    it('different schemas produce different keys', () => {
      expect(toSchemaKey(['title'])).not.toBe(toSchemaKey(['price']))
    })

    it('schema + prompt combined', () => {
      const schemaOnly = toSchemaKey(['title'])
      const withPrompt = toSchemaKey(['title'], 'include links')
      expect(schemaOnly).not.toBe(withPrompt)
    })
  })
})
