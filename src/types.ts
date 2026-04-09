import type { Page, Cookie } from 'playwright'

// --- Extract Options & Result ---

export interface ExtractOptions {
  /** The webpage URL to extract data from */
  url: string
  /** Field names to extract, e.g. ["title", "price", "rating"] */
  schema?: string[]
  /** Free-form description of what to extract */
  prompt?: string
  /** Number of times to scroll down for more content */
  scroll?: number
  /** Path to a cookies JSON file */
  cookies?: string
  /** Page load timeout in ms (default 30000) */
  timeout?: number
}

export interface ExtractResult {
  ok: boolean
  data?: Record<string, unknown>[]
  error?: string
  meta: {
    url: string
    duration: number
    cached: boolean
    itemCount: number
  }
}

// --- Extraction Strategy (cached) ---

export interface ExtractionStrategy {
  /** JS code to execute in the browser page */
  script: string
  /** URL pattern this strategy applies to */
  urlPattern: string
  /** Schema key for cache lookup */
  schemaKey: string
  /** Timestamp when strategy was created */
  createdAt: number
}

// --- Browser Pool Options ---

export interface BrowserLaunchOptions {
  headless?: boolean
  proxy?: string
}

export interface PageOptions {
  cookies?: Cookie[]
  timeout?: number
}

// --- LLM Options ---

export interface LLMOptions {
  apiKey?: string
  baseURL?: string
  model?: string
}

// --- Server Options ---

export interface ServerOptions {
  port?: number
  apiKey?: string
}

export type { Page, Cookie }
