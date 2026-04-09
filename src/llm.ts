import OpenAI from 'openai'
import type { LLMOptions } from './types.js'

const SYSTEM_PROMPT = `You are a web data extraction expert. Given a simplified HTML DOM of a webpage, generate a JavaScript code snippet that extracts structured data from the page.

Rules:
1. Return ONLY valid JavaScript code, no markdown fences, no explanation.
2. The code must be an IIFE that returns a JSON array of objects: (() => { ... return [...]; })()
3. Use document.querySelectorAll to find repeating elements (lists, cards, rows, etc).
4. Each object in the array should have the fields specified by the user.
5. Handle missing data gracefully — use null for missing fields.
6. Do NOT use fetch, XMLHttpRequest, or any async operations.
7. Do NOT use external libraries.
8. Text content should be trimmed and cleaned (remove excess whitespace).
9. URLs should be absolute (prepend location.origin if relative).
10. Numbers should be parsed from strings when possible (remove commas, currency symbols, etc).`

const USER_PROMPT_TEMPLATE = (html: string, schema?: string[], prompt?: string): string => {
  let userMsg = `Here is the simplified HTML DOM of the webpage:\n\n${html}\n\n`

  if (schema && schema.length > 0) {
    userMsg += `Extract the following fields for each item: ${schema.join(', ')}\n`
  }

  if (prompt) {
    userMsg += `Additional instructions: ${prompt}\n`
  }

  if (!schema && !prompt) {
    userMsg += `Analyze the page and extract the most useful structured data you can identify. Infer appropriate field names.\n`
  }

  userMsg += `\nReturn ONLY the JavaScript code (an IIFE returning a JSON array). No explanation, no markdown.`
  return userMsg
}

export class LLMClient {
  private client: OpenAI
  private model: string

  constructor(opts?: LLMOptions) {
    const apiKey = opts?.apiKey ?? process.env.WEB2DATA_API_KEY
    const baseURL = opts?.baseURL ?? process.env.WEB2DATA_BASE_URL ?? 'https://api.openai.com/v1'
    this.model = opts?.model ?? process.env.WEB2DATA_MODEL ?? 'gpt-4o-mini'

    if (!apiKey) {
      throw new Error(
        'LLM API key is required. Set WEB2DATA_API_KEY environment variable or pass apiKey option.'
      )
    }

    this.client = new OpenAI({ apiKey, baseURL })
  }

  async generateExtractionScript(params: {
    html: string
    schema?: string[]
    prompt?: string
  }): Promise<string> {
    const { html, schema, prompt } = params

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: USER_PROMPT_TEMPLATE(html, schema, prompt) },
      ],
      temperature: 0,
      max_tokens: 4096,
    })

    let script = response.choices[0]?.message?.content?.trim() ?? ''

    // Strip markdown code fences if LLM accidentally includes them
    if (script.startsWith('```')) {
      script = script.replace(/^```(?:javascript|js)?\n?/, '').replace(/\n?```$/, '')
    }

    if (!script) {
      throw new Error('LLM returned empty extraction script')
    }

    return script
  }
}
