#!/usr/bin/env node

import { extract } from './extractor.js'
import { browserPool } from './browser.js'
import { strategyCache } from './cache.js'
import { loadConfig, setConfigValue, showConfig, CONFIG_PATH } from './config.js'

const VERSION = '0.1.0'

const HELP = `
web2data v${VERSION} — Extract structured data from any webpage using AI.

Usage:
  web2data <url> [options]         Extract data from a URL
  web2data serve [options]         Start REST API server
  web2data mcp                     Start MCP server (stdio mode)
  web2data config set <key> <val>  Set a config value (saved to ~/.web2data/config.json)
  web2data config show             Show current configuration
  web2data cache clear             Clear extraction strategy cache
  web2data cache stats             Show cache statistics
  web2data --help                  Show this help
  web2data --version               Show version

Extract options:
  --extract <fields>    Comma-separated field names (e.g. "title,url,points")
  --prompt <text>       Describe what to extract in natural language
  --scroll <n>          Scroll page N times to load more content
  --cookies <path>      Path to cookies JSON file
  --timeout <ms>        Page load timeout in ms (default: 30000)

Server options:
  --port <n>            Port number (default: 3000)

Config keys:
  api_key               LLM API key (required for extraction)
  base_url              LLM API base URL (default: https://api.openai.com/v1)
  model                 LLM model name (default: gpt-4o-mini)
  proxy                 Browser proxy URL
  headless              Headless mode (default: true)
  cache_ttl             Cache TTL in days (default: 7)

Quick start:
  web2data config set api_key sk-xxx
  web2data "https://news.ycombinator.com" --extract "title,url,points"
`.trim()

function parseArgs(argv: string[]): { command: string; args: Record<string, string>; positional: string[] } {
  const args: Record<string, string> = {}
  const positional: string[] = []
  let command = ''

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      args['help'] = 'true'
    } else if (arg === '--version' || arg === '-v') {
      args['version'] = 'true'
    } else if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next && !next.startsWith('--')) {
        args[key] = next
        i++
      } else {
        args[key] = 'true'
      }
    } else if (!command && ['serve', 'mcp', 'cache', 'config'].includes(arg)) {
      command = arg
      // For "cache clear" / "cache stats" / "config set key val" / "config show"
      if (command === 'cache' && argv[i + 1]) {
        args['subcommand'] = argv[i + 1]
        i++
      }
      if (command === 'config') {
        args['subcommand'] = argv[i + 1] ?? ''
        if (args['subcommand'] === 'set' && argv[i + 2] && argv[i + 3]) {
          args['config_key'] = argv[i + 2]
          args['config_val'] = argv[i + 3]
          i += 3
        } else {
          i++
        }
      }
    } else {
      positional.push(arg)
    }
  }

  // If first positional looks like a URL, treat as extract command
  if (!command && positional.length > 0 && (positional[0].startsWith('http') || positional[0].includes('.'))) {
    command = 'extract'
  }

  return { command, args, positional }
}

async function main() {
  const { command, args, positional } = parseArgs(process.argv.slice(2))

  if (args['help'] || (!command && positional.length === 0)) {
    console.log(HELP)
    process.exit(0)
  }

  if (args['version']) {
    console.log(VERSION)
    process.exit(0)
  }

  // Load config (merges ~/.web2data/config.json + env vars)
  const config = await loadConfig()

  // Inject config into env so downstream modules (llm.ts, etc.) can read them
  if (config.api_key && !process.env.WEB2DATA_API_KEY) {
    process.env.WEB2DATA_API_KEY = config.api_key
  }
  if (config.base_url && !process.env.WEB2DATA_BASE_URL) {
    process.env.WEB2DATA_BASE_URL = config.base_url
  }
  if (config.model && !process.env.WEB2DATA_MODEL) {
    process.env.WEB2DATA_MODEL = config.model
  }

  // --- Config command ---
  if (command === 'config') {
    if (args['subcommand'] === 'set') {
      const key = args['config_key']
      const val = args['config_val']
      if (!key || !val) {
        console.error('Usage: web2data config set <key> <value>')
        process.exit(1)
      }
      await setConfigValue(key, val)
      console.log(`Set ${key} in ${CONFIG_PATH}`)
    } else if (args['subcommand'] === 'show') {
      console.log(`Config file: ${CONFIG_PATH}\n`)
      console.log(await showConfig())
    } else {
      console.error('Usage: web2data config [set <key> <value> | show]')
      process.exit(1)
    }
    return
  }

  // --- Extract command ---
  if (command === 'extract') {
    const url = positional[0]
    if (!url) {
      console.error('Error: URL is required')
      process.exit(1)
    }

    const schema = args['extract']?.split(',').map(s => s.trim()).filter(Boolean)

    await browserPool.launch({
      headless: config.headless !== false,
      proxy: config.proxy,
    })

    try {
      const result = await extract({
        url,
        schema,
        prompt: args['prompt'],
        scroll: args['scroll'] ? Number(args['scroll']) : undefined,
        cookies: args['cookies'],
        timeout: args['timeout'] ? Number(args['timeout']) : undefined,
      })

      console.log(JSON.stringify(result, null, 2))
      process.exit(result.ok ? 0 : 1)
    } finally {
      await browserPool.close()
    }
  }

  // --- Serve command ---
  if (command === 'serve') {
    const { startServer } = await import('./server.js')
    const port = Number(args['port'] ?? process.env.WEB2DATA_PORT ?? 3000)

    await browserPool.launch({
      headless: config.headless !== false,
      proxy: config.proxy,
    })

    await startServer({ port, apiKey: process.env.WEB2DATA_SERVER_API_KEY })
  }

  // --- MCP command ---
  if (command === 'mcp') {
    const { startMCP } = await import('./mcp.js')

    await browserPool.launch({
      headless: config.headless !== false,
      proxy: config.proxy,
    })

    await startMCP()
  }

  // --- Cache command ---
  if (command === 'cache') {
    if (args['subcommand'] === 'clear') {
      await strategyCache.clear()
      console.log('Cache cleared.')
    } else if (args['subcommand'] === 'stats') {
      const stats = await strategyCache.stats()
      console.log(`Cache entries: ${stats.entries}`)
      console.log(`Total size: ${(stats.totalSize / 1024).toFixed(1)} KB`)
    } else {
      console.error('Usage: web2data cache [clear|stats]')
      process.exit(1)
    }
  }
}

main().catch(err => {
  console.error('Fatal error:', err.message ?? err)
  process.exit(1)
})
