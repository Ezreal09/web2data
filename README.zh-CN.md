<div align="center">

# web2data

**AI 驱动的网页结构化数据提取工具**

给一个 URL，返回 JSON。无需适配器，无需选择器，AI 自动理解网页结构。

[快速开始](#快速开始) · [工作原理](#工作原理) · [命令行](#命令行用法) · [REST API](#rest-api) · [MCP 集成](#mcp-集成) · [Docker](#docker) · [English](./README.md)

![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6)

</div>

---

## 为什么选择 web2data？

| | Firecrawl | Jina Reader | Browser Use | **web2data** |
|---|:---:|:---:|:---:|:---:|
| 结构化 JSON 输出 | ❌ Markdown | ❌ 纯文本 | ❌ 不稳定 | ✅ |
| 动态 SPA 页面 | ❌ | ❌ | ✅ | ✅ |
| 需登录的站点 | ❌ | ❌ | ❌ | ✅ Cookie 注入 |
| 反检测 | ❌ | ❌ | ❌ | ✅ 隐身模式 |
| 无限滚动 | ❌ | ❌ | ⚠️ 不稳定 | ✅ |
| 可自部署 | ⚠️ 付费版 | ❌ | ✅ | ✅ |
| MCP 支持 | ❌ | ❌ | ❌ | ✅ |
| 价格 | $49–499/月 | 免费（有限制） | 免费 | **免费开源** |

## 快速开始

```bash
# 安装
npm install -g web2data

# 配置 LLM API Key（仅需一次）
web2data config set api_key sk-xxx

# 从任意网页提取数据
web2data "https://news.ycombinator.com" --extract "title,url,points"
```

输出：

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

## 工作原理

```
URL + "你想要什么"
        │
        ▼
┌───────────────────────────────────────────────┐
│  1. 用真实浏览器打开页面 (Playwright)           │
│  2. 注入反检测脚本（隐身模式）                   │
│  3. 精简 DOM（移除 script、style、SVG 等）      │
│  4. 将精简 HTML + 用户需求发送给 LLM            │
│  5. LLM 生成数据提取的 JS 代码                  │
│  6. 在浏览器中执行 JS → 结构化 JSON             │
│  7. 缓存提取策略，下次复用                       │
└───────────────────────────────────────────────┘
        │
        ▼
  结构化 JSON 数组
```

**核心设计：** LLM 生成的是提取*脚本*，而非数据本身。脚本会被缓存，同一网站结构只需调用一次 LLM，后续请求 **LLM 成本为零**。

## 命令行用法

### 提取数据

```bash
# 指定要提取的字段
web2data "https://news.ycombinator.com" --extract "title,url,points"

# 让 AI 自动判断最佳字段
web2data "https://news.ycombinator.com"

# 用自然语言描述你想提取什么
web2data "https://amazon.com/s?k=mouse" --prompt "商品名称、价格、评分、评论数"

# 处理无限滚动页面
web2data "https://some-site.com/feed" --scroll 3

# 使用 Cookie 访问需登录的站点
web2data "https://xiaohongshu.com/explore" --cookies ./xhs-cookies.json
```

### 配置管理

```bash
# 设置 API Key（保存到 ~/.web2data/config.json）
web2data config set api_key sk-xxx

# 使用其他 LLM 服务商（DeepSeek、Ollama 等）
web2data config set base_url https://api.deepseek.com/v1
web2data config set model deepseek-chat

# 查看当前配置
web2data config show
```

### 缓存管理

```bash
web2data cache stats    # 查看缓存统计
web2data cache clear    # 清除所有缓存策略
```

## REST API

启动服务：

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

### 认证（可选）

设置 `WEB2DATA_SERVER_API_KEY` 环境变量启用接口认证：

```bash
WEB2DATA_SERVER_API_KEY=my-secret web2data serve
```

请求时携带 `Authorization: Bearer my-secret` 或 `X-API-Key: my-secret` 头。

## MCP 集成

web2data 支持 [MCP 协议](https://modelcontextprotocol.io/)，让 Claude、Cursor 等 AI 助手可以直接提取网页数据。

### Claude Desktop

在 `claude_desktop_config.json` 中添加：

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

在 MCP 设置中添加：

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

配置完成后，直接对 AI 说：

> "帮我从这个亚马逊页面提取所有商品的名称和价格：https://..."

AI 会自动调用 `web2data_extract` 工具并返回结构化结果。

## Docker

```bash
# 基础用法
docker run -p 3000:3000 -e WEB2DATA_API_KEY=sk-xxx web2data/web2data

# 带 Cookie 和代理
docker run -p 3000:3000 \
  -v ./cookies.json:/app/cookies.json \
  -e WEB2DATA_API_KEY=sk-xxx \
  -e WEB2DATA_COOKIES=/app/cookies.json \
  -e WEB2DATA_PROXY=http://host.docker.internal:7890 \
  web2data/web2data
```

## LLM 服务商支持

web2data 兼容所有 OpenAI 格式的 API：

| 服务商 | base_url | 模型 |
|--------|----------|------|
| OpenAI | `https://api.openai.com/v1`（默认） | `gpt-4o-mini` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| Ollama（本地） | `http://localhost:11434/v1` | `llama3` |
| Azure OpenAI | `https://{name}.openai.azure.com/...` | `gpt-4o-mini` |
| 其他兼容服务 | 自定义 URL | 自定义模型 |

```bash
web2data config set base_url https://api.deepseek.com/v1
web2data config set model deepseek-chat
web2data config set api_key your-deepseek-key
```

## 环境变量

所有配置项也可通过环境变量设置（优先级高于配置文件）：

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `WEB2DATA_API_KEY` | LLM API 密钥 | — |
| `WEB2DATA_BASE_URL` | LLM API 地址 | `https://api.openai.com/v1` |
| `WEB2DATA_MODEL` | LLM 模型名 | `gpt-4o-mini` |
| `WEB2DATA_PORT` | 服务端口 | `3000` |
| `WEB2DATA_PROXY` | 浏览器代理地址 | — |
| `WEB2DATA_HEADLESS` | 无头浏览器模式 | `true` |
| `WEB2DATA_CACHE_TTL` | 缓存过期天数 | `7` |
| `WEB2DATA_MAX_CONCURRENT` | 最大并发提取数 | `5` |
| `WEB2DATA_SERVER_API_KEY` | REST 服务认证密钥 | — |

## 项目架构

```
src/
├── index.ts        CLI 入口（extract / serve / mcp / config / cache）
├── extractor.ts    核心引擎：浏览器 → 精简 DOM → LLM → 执行 → 缓存
├── browser.ts      Playwright 浏览器池 + 反检测注入
├── llm.ts          OpenAI 兼容 LLM 客户端
├── cache.ts        基于文件的提取策略缓存
├── config.ts       ~/.web2data/config.json 配置管理
├── server.ts       Hono REST API 服务
├── mcp.ts          MCP 协议服务（stdio）
└── types.ts        TypeScript 类型定义
```

## 本地开发

```bash
git clone https://github.com/user/web2data.git
cd web2data
npm install
npm run build
npm test
```

## 参与贡献

欢迎贡献代码！提交 PR 前请阅读贡献指南。

1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 提交 Pull Request

## 开源许可

[MIT](./LICENSE)
