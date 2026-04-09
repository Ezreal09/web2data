import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { extract } from './extractor.js'

export async function startMCP() {
  const server = new McpServer({
    name: 'web2data',
    version: '0.1.0',
  })

  // Register the single universal extraction tool
  server.tool(
    'web2data_extract',
    'Extract structured data from any webpage. Give a URL and optionally describe what data you want. Returns a JSON array of extracted items.',
    {
      url: z.string().describe('The webpage URL to extract data from'),
      schema: z.string().optional().describe('Comma-separated field names to extract, e.g. "title,price,rating". If omitted, AI will infer the best fields.'),
      prompt: z.string().optional().describe('Describe what to extract in natural language, e.g. "all product listings with their prices"'),
      scroll: z.number().optional().describe('Number of times to scroll down to load more content (for infinite scroll pages)'),
    },
    async ({ url, schema, prompt, scroll }) => {
      const result = await extract({
        url,
        schema: schema?.split(',').map(s => s.trim()).filter(Boolean),
        prompt,
        scroll,
      })

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      }
    }
  )

  // Connect via stdio transport
  const transport = new StdioServerTransport()
  await server.connect(transport)
}
