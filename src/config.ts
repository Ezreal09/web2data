import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'

const CONFIG_DIR = join(homedir(), '.web2data')
const CONFIG_FILE = join(CONFIG_DIR, 'config.json')

export interface Web2DataConfig {
  api_key?: string
  base_url?: string
  model?: string
  proxy?: string
  headless?: boolean
  cache_ttl?: number
}

const VALID_KEYS: (keyof Web2DataConfig)[] = [
  'api_key', 'base_url', 'model', 'proxy', 'headless', 'cache_ttl',
]

/**
 * Load config from ~/.web2data/config.json
 * Environment variables always take precedence over config file.
 */
export async function loadConfig(): Promise<Web2DataConfig> {
  let fileConfig: Web2DataConfig = {}
  try {
    const raw = await readFile(CONFIG_FILE, 'utf-8')
    fileConfig = JSON.parse(raw)
  } catch {
    // No config file, that's fine
  }

  // Env vars override file config
  return {
    api_key: process.env.WEB2DATA_API_KEY ?? fileConfig.api_key,
    base_url: process.env.WEB2DATA_BASE_URL ?? fileConfig.base_url,
    model: process.env.WEB2DATA_MODEL ?? fileConfig.model,
    proxy: process.env.WEB2DATA_PROXY ?? fileConfig.proxy,
    headless: process.env.WEB2DATA_HEADLESS !== undefined
      ? process.env.WEB2DATA_HEADLESS !== 'false'
      : fileConfig.headless,
    cache_ttl: process.env.WEB2DATA_CACHE_TTL
      ? Number(process.env.WEB2DATA_CACHE_TTL)
      : fileConfig.cache_ttl,
  }
}

/**
 * Set a config value in ~/.web2data/config.json
 */
export async function setConfigValue(key: string, value: string): Promise<void> {
  if (!VALID_KEYS.includes(key as keyof Web2DataConfig)) {
    throw new Error(`Unknown config key: "${key}". Valid keys: ${VALID_KEYS.join(', ')}`)
  }

  await mkdir(CONFIG_DIR, { recursive: true })

  let config: Web2DataConfig = {}
  try {
    const raw = await readFile(CONFIG_FILE, 'utf-8')
    config = JSON.parse(raw)
  } catch {
    // Start fresh
  }

  // Type coercion for non-string fields
  if (key === 'headless') {
    (config as Record<string, unknown>)[key] = value === 'true'
  } else if (key === 'cache_ttl') {
    (config as Record<string, unknown>)[key] = Number(value)
  } else {
    (config as Record<string, unknown>)[key] = value
  }

  await writeFile(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n', 'utf-8')
}

/**
 * Get a single config value
 */
export async function getConfigValue(key: string): Promise<string | undefined> {
  const config = await loadConfig()
  const val = (config as Record<string, unknown>)[key]
  return val !== undefined ? String(val) : undefined
}

/**
 * Show all config
 */
export async function showConfig(): Promise<string> {
  const config = await loadConfig()
  const lines: string[] = []
  for (const key of VALID_KEYS) {
    let val = (config as Record<string, unknown>)[key]
    // Mask API key
    if (key === 'api_key' && typeof val === 'string' && val.length > 8) {
      val = val.slice(0, 4) + '...' + val.slice(-4)
    }
    const source = process.env[`WEB2DATA_${key.toUpperCase()}`] ? '(env)' : val !== undefined ? '(config)' : ''
    lines.push(`  ${key}: ${val ?? '(not set)'} ${source}`)
  }
  return lines.join('\n')
}

export const CONFIG_PATH = CONFIG_FILE
