<div align="center">

# web2data

**Extract structured data from any webpage using AI.**

Give a URL, get JSON. No adapters. No selectors. AI figures it out.

[Quick Start](#quick-start) · [How It Works](#how-it-works) · [CLI](#cli-usage) · [REST API](#rest-api) · [MCP](#mcp-integration) · [Docker](#docker) · [中文文档](./README.zh-CN.md)

![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6)

</div>

---

## Why web2data?

| | Firecrawl | Jina Reader | Browser Use | **web2data** |
|---|:---:|:---:|:---:|:---:|
| Structured JSON output | ❌ Markdown | ❌ Text | ❌ Unreliable | ✅ |
| Dynamic SPA pages | ❌ | ❌ | ✅ | ✅ |
| Login-required sites | ❌ | ❌ | ❌ | ✅ Cookie injection |
| Anti-detection | ❌ | ❌ | ❌ | ✅ Stealth mode |
| Infinite scroll | ❌ | ❌ | ⚠️ Fragile | ✅ |
| Self-hosted | ⚠️ Paid plan | ❌ | ✅ | ✅ |
| MCP support | ❌ | ❌ | ❌ | ✅ |
| Price | $49–499/mo | Free (limited) | Free | **Free & open source** |

## Quick Start

```bash
# Install
npm install -g web2data

# Configure your LLM API key (one-time setup)
web2data config set api_key sk-xxx

# Extract data from any webpage
web2data "https://news.ycombinator.com" --extract "title,url,points"
```

Output:

```json
{
  "ok": true,
  "data": [
    { "title": "Show HN: I built...", "url": "https://...", "points": 342 },
    { "title": "Why Rust is...", "url": "https://...", "points": 218 }
  ],
  "meta": { "url": "https://news.ycombinator.com", "duration": 3420, "cached": false, "itemCount": 30 }
}
```

## How It Works

```
URL + "what you want"
        │
        ▼
┌─────────────────────────────────────────────┐
│  1. Open page in real browser (Playwright)  │
│  2. Inject stealth scripts (anti-detection) │
│  3. Clean DOM (remove scripts, styles, SVG) │
│  4. Send clean HTML + schema to LLM         │
│  5. LLM generates extraction JS code        │
│  6. Execute JS in browser → structured JSON │
│  7. Cache extraction strategy for reuse     │
└─────────────────────────────────────────────┘
        │
        ▼
  Structured JSON array
```

**Key insight:** The LLM generates an extraction *script*, not the data itself. This script is cached so the same site structure only calls the LLM once. Subsequent requests are **zero LLM cost**.

## CLI Usage

### Extract data

```bash
# Specify fields to extract
web2data "https://news.ycombinator.com" --extract "title,url,points"

# Let AI decide the best fields
web2data "https://news.ycombinator.com"

# Describe what you want in natural language
web2data "https://amazon.com/s?k=mouse" --prompt "product name, price, rating, and number of reviews"

# Handle infinite scroll pages
web2data "https://some-site.com/feed" --scroll 3

# Use cookies for login-required sites
web2data "https://xiaohongshu.com/explore" --cookies ./xhs-cookies.json
```

### Configuration

```bash
# Set LLM API key (saved to ~/.web2data/config.json)
web2data config set api_key sk-xxx

# Use a different provider (DeepSeek, Ollama, etc.)
web2data config set base_url https://api.deepseek.com/v1
web2data config set model deepseek-chat

# View current configuration
web2data config show
```

### Cache management

```bash
web2data cache stats    # Show cache statistics
web2data cache clear    # Clear all cached strategies
```

## REST API

Start the server:

```bash
web2data serve --port 3000
```

### `POST /extract`

```bash
curl -X POST http://localhost:3000/extract \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://news.ycombinator.com",
    "schema": ["title", "url", "points"]
  }'
```

### `GET /health`

```bash
curl http://localhost:3000/health
# {"ok":true,"version":"0.1.0","activeRequests":0}
```

### Authentication (optional)

Set `WEB2DATA_SERVER_API_KEY` to require API key for requests:

```bash
WEB2DATA_SERVER_API_KEY=my-secret web2data serve
```

Then include `Authorization: Bearer my-secret` or `X-API-Key: my-secret` in requests.

## MCP Integration

web2data works as an [MCP](https://modelcontextprotocol.io/) server, allowing AI assistants like Claude and Cursor to extract web data directly.

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "web2data": {
      "command": "npx",
      "args": ["-y", "web2data", "mcp"],
      "env": {
        "WEB2DATA_API_KEY": "sk-xxx"
      }
    }
  }
}
```

### Cursor / Windsurf

Add to MCP settings:

```json
{
  "mcpServers": {
    "web2data": {
      "command": "web2data",
      "args": ["mcp"]
    }
  }
}
```

Then just ask your AI assistant:

> "Extract all product names and prices from this Amazon page: https://..."

The AI will automatically call `web2data_extract` and return structured results.

## Docker

```bash
# Basic usage
docker run -p 3000:3000 -e WEB2DATA_API_KEY=sk-xxx web2data/web2data

# With cookies and proxy
docker run -p 3000:3000 \
  -v ./cookies.json:/app/cookies.json \
  -e WEB2DATA_API_KEY=sk-xxx \
  -e WEB2DATA_COOKIES=/app/cookies.json \
  -e WEB2DATA_PROXY=http://host.docker.internal:7890 \
  web2data/web2data
```

## LLM Provider Support

web2data works with any OpenAI-compatible API:

| Provider | base_url | Model |
|----------|----------|-------|
| OpenAI | `https://api.openai.com/v1` (default) | `gpt-4o-mini` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| Ollama | `http://localhost:11434/v1` | `llama3` |
| Azure OpenAI | `https://{name}.openai.azure.com/...` | `gpt-4o-mini` |
| Any compatible | Custom URL | Custom model |

```bash
web2data config set base_url https://api.deepseek.com/v1
web2data config set model deepseek-chat
web2data config set api_key your-deepseek-key
```

## Environment Variables

All configuration can also be set via environment variables (takes precedence over config file):

| Variable | Description | Default |
|----------|-------------|---------|
| `WEB2DATA_API_KEY` | LLM API key | — |
| `WEB2DATA_BASE_URL` | LLM API base URL | `https://api.openai.com/v1` |
| `WEB2DATA_MODEL` | LLM model name | `gpt-4o-mini` |
| `WEB2DATA_PORT` | Server port | `3000` |
| `WEB2DATA_PROXY` | Browser proxy URL | — |
| `WEB2DATA_HEADLESS` | Headless browser mode | `true` |
| `WEB2DATA_CACHE_TTL` | Cache TTL in days | `7` |
| `WEB2DATA_MAX_CONCURRENT` | Max concurrent extractions | `5` |
| `WEB2DATA_SERVER_API_KEY` | API key for REST server auth | — |

## Architecture

```
src/
├── index.ts        CLI entry point (extract / serve / mcp / config / cache)
├── extractor.ts    Core: browser → clean DOM → LLM → execute → cache
├── browser.ts      Playwright browser pool + stealth injection
├── llm.ts          OpenAI-compatible LLM client
├── cache.ts        File-based extraction strategy cache
├── config.ts       ~/.web2data/config.json management
├── server.ts       Hono REST API server
├── mcp.ts          MCP protocol server (stdio)
└── types.ts        TypeScript type definitions
```

## Development

```bash
git clone https://github.com/user/web2data.git
cd web2data
npm install
npm run build
npm test
```

## Contributing

Contributions are welcome! Please read our contributing guidelines before submitting a PR.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

[MIT](./LICENSE)
