import { chromium, type Browser, type BrowserContext } from 'playwright'
import type { BrowserLaunchOptions, PageOptions, Page, Cookie } from './types.js'

const STEALTH_SCRIPT = `
// 1. Hide webdriver flag
Object.defineProperty(navigator, 'webdriver', { get: () => false });

// 2. Stub window.chrome
if (!window.chrome) {
  window.chrome = {
    runtime: {
      onConnect: { addListener() {}, removeListener() {} },
      onMessage: { addListener() {}, removeListener() {} },
      connect() { return { onDisconnect: { addListener() {} }, postMessage() {} }; },
      sendMessage() {},
      id: undefined,
    },
    loadTimes() { return {}; },
    csi() { return {}; },
  };
}

// 3. Fake navigator.plugins
if (navigator.plugins.length === 0) {
  Object.defineProperty(navigator, 'plugins', {
    get: () => {
      const plugins = [
        { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
        { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '' },
        { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' },
      ];
      plugins.item = (i) => plugins[i] || null;
      plugins.namedItem = (n) => plugins.find(p => p.name === n) || null;
      plugins.refresh = () => {};
      return plugins;
    },
  });
}

// 4. Ensure navigator.languages is populated
if (!navigator.languages || navigator.languages.length === 0) {
  Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
}

// 5. Filter playwright frames from Error.stack
const origStackDesc = Object.getOwnPropertyDescriptor(Error.prototype, 'stack');
if (origStackDesc && origStackDesc.get) {
  const origGet = origStackDesc.get;
  Object.defineProperty(Error.prototype, 'stack', {
    get() {
      const stack = origGet.call(this);
      if (typeof stack !== 'string') return stack;
      return stack.split('\\n').filter(line =>
        !line.includes('pptr:') &&
        !line.includes('__puppeteer') &&
        !line.includes('__playwright') &&
        !line.includes('debugger://')
      ).join('\\n');
    },
  });
}

// 6. Clean up CDP artifacts
for (const key of Object.keys(window)) {
  if (key.startsWith('cdc_') || key.startsWith('__playwright') || key.startsWith('__puppeteer')) {
    try { delete window[key]; } catch {}
  }
}
for (const key of Object.keys(document)) {
  if (key.startsWith('$cdc_')) {
    try { delete document[key]; } catch {}
  }
}

// 7. Normalize Permissions.query
const origQuery = window.navigator.permissions?.query?.bind(navigator.permissions);
if (origQuery) {
  navigator.permissions.query = (params) => {
    if (params.name === 'notifications') {
      return Promise.resolve({ state: Notification.permission, onchange: null });
    }
    return origQuery(params);
  };
}

// 8. Consistent outerWidth/outerHeight
if (window.outerWidth === 0) {
  Object.defineProperty(window, 'outerWidth', { get: () => window.innerWidth });
}
if (window.outerHeight === 0) {
  Object.defineProperty(window, 'outerHeight', { get: () => window.innerHeight });
}
`

const IDLE_TIMEOUT = 5 * 60 * 1000 // 5 minutes

export class BrowserPool {
  private browser: Browser | null = null
  private context: BrowserContext | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private launchOpts: BrowserLaunchOptions = {}
  private activePage = 0

  async launch(opts?: BrowserLaunchOptions): Promise<void> {
    if (this.browser) return
    this.launchOpts = opts ?? {}

    this.browser = await chromium.launch({
      headless: this.launchOpts.headless !== false,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',
        '--no-default-browser-check',
      ],
      ...(this.launchOpts.proxy ? { proxy: { server: this.launchOpts.proxy } } : {}),
    })

    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      viewport: { width: 1440, height: 900 },
      locale: 'en-US',
    })

    await this.context.addInitScript(STEALTH_SCRIPT)
    this.resetIdleTimer()
  }

  async getPage(opts?: PageOptions): Promise<Page> {
    if (!this.browser || !this.context) {
      await this.launch(this.launchOpts)
    }

    const page = await this.context!.newPage()
    page.setDefaultTimeout(opts?.timeout ?? 30000)

    if (opts?.cookies && opts.cookies.length > 0) {
      await this.context!.addCookies(opts.cookies)
    }

    this.activePage++
    this.resetIdleTimer()

    return page
  }

  async releasePage(page: Page): Promise<void> {
    try {
      await page.close()
    } catch {
      // page may already be closed
    }
    this.activePage--
    this.resetIdleTimer()
  }

  async close(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    if (this.context) {
      await this.context.close().catch(() => {})
      this.context = null
    }
    if (this.browser) {
      await this.browser.close().catch(() => {})
      this.browser = null
    }
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    if (this.activePage > 0) return

    this.idleTimer = setTimeout(async () => {
      if (this.activePage === 0) {
        await this.close()
      }
    }, IDLE_TIMEOUT)
  }
}

/** Singleton browser pool */
export const browserPool = new BrowserPool()
