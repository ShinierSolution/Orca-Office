import { spawn } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { JsonValue } from 'orca/worker'

const MAX_RPC_BYTES = 256 * 1024
const MAX_STORAGE_BYTES = 512 * 1024
const KEEPALIVE_MS = 25_000

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

const LINUX_APP_BROWSERS = [
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  'chromium-browser',
  'brave-browser',
  'brave',
  'microsoft-edge',
  'microsoft-edge-stable',
  'vivaldi',
  'vivaldi-stable',
  'opera',
]

const MAC_APP_BROWSERS = [
  '/Applications/Google Chrome.app',
  '/Applications/Chromium.app',
  '/Applications/Brave Browser.app',
  '/Applications/Microsoft Edge.app',
]

const WIN_APP_BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
]

export interface PopoutStorage {
  get(key: string): Promise<JsonValue>
  set(key: string, value: JsonValue): Promise<void>
  delete(key: string): Promise<void>
}

export interface PopoutOpenResult {
  ok: boolean
  url?: string
  launched?: boolean
  error?: string
}

export interface LaunchOptions {
  maximize?: boolean
  platform?: NodeJS.Platform
  findBinary?: (name: string) => string | null
  spawnProcess?: (bin: string, args: string[]) => { unref?: () => void }
}

export interface PopoutServerOptions {
  panelDir: string | null
  handleRequest: (name: string, input: unknown) => Promise<unknown>
  storage: PopoutStorage
  getLastState: () => unknown
  launch?: (url: string, options: { maximize?: boolean }) => boolean
}

export interface PopoutServer {
  open(options?: { maximize?: boolean; launch?: boolean }): Promise<PopoutOpenResult>
  broadcast(event: string, payload: unknown): void
  close(): Promise<void>
}

export function resolvePanelDir(candidates?: string[]): string | null {
  const defaults = (() => {
    const dirs: string[] = []
    const pushFrom = (base: string) => {
      dirs.push(resolve(base, '../panel'), resolve(base, 'panel'), resolve(base, '../../panel'))
    }
    try {
      pushFrom(dirname(fileURLToPath(import.meta.url)))
    } catch { /* fallback */ }
    try {
      if (typeof __dirname === 'string' && __dirname) pushFrom(__dirname)
    } catch { /* fallback */ }
    if (process.argv[1]) {
      try { pushFrom(dirname(resolve(process.argv[1]))) } catch { /* fallback */ }
    }
    dirs.push(resolve(process.cwd(), 'panel'), resolve(process.cwd(), 'plugin/panel'))
    return [...new Set(dirs)]
  })()
  for (const dir of candidates ?? defaults) {
    if (existsSync(join(dir, 'index.html'))) return dir
  }
  return null
}

function findInPath(binary: string): string | null {
  const pathEnv = process.env.PATH ?? ''
  for (const segment of pathEnv.split(':')) {
    if (!segment) continue
    const candidate = join(segment, binary)
    if (existsSync(candidate)) return candidate
  }
  return null
}

export function launchAppWindow(url: string, options: LaunchOptions = {}): boolean {
  const platform = options.platform ?? process.platform
  const findBinary = options.findBinary ?? findInPath
  const spawnProcess = options.spawnProcess ?? ((bin: string, args: string[]) =>
    spawn(bin, args, { detached: true, stdio: 'ignore' }))
  const sizeArg = options.maximize ? '--start-maximized' : '--window-size=1440,900'

  try {
    if (platform === 'linux') {
      for (const name of LINUX_APP_BROWSERS) {
        const bin = findBinary(name)
        if (!bin) continue
        const child = spawnProcess(bin, [`--app=${url}`, '--class=shinier-office', sizeArg])
        child.unref?.()
        return true
      }
      return false
    }
    if (platform === 'darwin') {
      for (const appPath of MAC_APP_BROWSERS) {
        if (!existsSync(appPath)) continue
        const child = spawnProcess('open', ['-na', appPath, '--args', `--app=${url}`, sizeArg])
        child.unref?.()
        return true
      }
      return false
    }
    if (platform === 'win32') {
      for (const exe of WIN_APP_BROWSERS) {
        if (!existsSync(exe)) continue
        const child = spawnProcess(exe, [`--app=${url}`, sizeArg])
        child.unref?.()
        return true
      }
      return false
    }
  } catch {
    return false
  }
  return false
}

function tokensMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(actual, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function isBlockedRelativePath(rel: string): boolean {
  const normalized = rel.replace(/\\/g, '/')
  if (!normalized || normalized.startsWith('..') || isAbsolute(rel)) return true
  const parts = normalized.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..' || part.startsWith('.'))) return true
  if (normalized.startsWith('vendor/office-3d-src/')) return true
  if (/\.test\.(?:m?js|cjs|ts)$/i.test(normalized)) return true
  return false
}

function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = []
    let size = 0
    let done = false
    req.on('data', (chunk: Buffer) => {
      if (done) return
      size += chunk.length
      if (size > maxBytes) {
        done = true
        rejectBody(Object.assign(new Error('payload_too_large'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (done) return
      done = true
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolveBody(raw ? JSON.parse(raw) : {})
      } catch {
        rejectBody(Object.assign(new Error('invalid_json'), { status: 400 }))
      }
    })
    req.on('error', (err) => {
      if (done) return
      done = true
      rejectBody(err)
    })
  })
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

function sendStatus(res: ServerResponse, status: number, message = ''): void {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(message)
}

export function createPopoutServer(options: PopoutServerOptions): PopoutServer {
  let server: Server | null = null
  let port = 0
  let token = ''
  let starting: Promise<string> | null = null
  const clients = new Set<ServerResponse>()
  let keepalive: ReturnType<typeof setInterval> | null = null

  function originForServer(): string {
    return `http://127.0.0.1:${port}`
  }

  function hasValidPostHeaders(req: IncomingMessage): boolean {
    if (req.headers['x-office-popout'] !== '1') return false
    const origin = req.headers.origin
    if (origin && origin !== originForServer()) return false
    return true
  }

  function writeSse(res: ServerResponse, event: string, payload: unknown): void {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
    } catch {
      clients.delete(res)
    }
  }

  async function handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const rawUrl = req.url ?? '/'
    let pathname: string
    try {
      pathname = new URL(rawUrl, 'http://127.0.0.1').pathname
    } catch {
      sendStatus(res, 400, 'Bad Request')
      return
    }

    const match = /^\/p\/([A-Za-z0-9_-]+)(\/.*)?$/.exec(pathname)
    if (!match || !tokensMatch(token, match[1])) {
      sendStatus(res, 403, 'Forbidden')
      return
    }
    const subpath = match[2] || '/'

    if (req.method === 'GET' && subpath === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Content-Type-Options': 'nosniff',
      })
      res.write(': connected\n\n')
      clients.add(res)
      const latest = options.getLastState()
      if (latest) writeSse(res, 'office.state', latest)
      req.on('close', () => { clients.delete(res) })
      return
    }

    if (req.method === 'POST' && subpath === '/api/rpc') {
      if (!hasValidPostHeaders(req)) {
        sendStatus(res, 403, 'Forbidden')
        return
      }
      try {
        const body = await readJsonBody(req, MAX_RPC_BYTES)
        if (!body || typeof body !== 'object' || typeof (body as { name?: unknown }).name !== 'string') {
          sendJson(res, 400, { error: 'invalid_params' })
          return
        }
        const { name, input } = body as { name: string; input?: unknown }
        if (name === 'office.popout') {
          sendJson(res, 403, { error: 'not_permitted' })
          return
        }
        const output = await options.handleRequest(name, input)
        sendJson(res, 200, { output })
      } catch (err) {
        const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500
        const code = typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code : 'action_failed'
        sendJson(res, status, { error: code })
      }
      return
    }

    if (req.method === 'POST' && subpath === '/api/storage') {
      if (!hasValidPostHeaders(req)) {
        sendStatus(res, 403, 'Forbidden')
        return
      }
      try {
        const body = await readJsonBody(req, MAX_STORAGE_BYTES)
        if (!body || typeof body !== 'object') {
          sendJson(res, 400, { error: 'invalid_params' })
          return
        }
        const { op, key, value } = body as { op?: unknown; key?: unknown; value?: JsonValue }
        if (typeof key !== 'string' || !key || key.length > 200) {
          sendJson(res, 400, { error: 'invalid_params' })
          return
        }
        if (op === 'get') {
          const stored = await options.storage.get(key)
          sendJson(res, 200, { value: stored ?? null })
          return
        }
        if (op === 'set') {
          await options.storage.set(key, value ?? null)
          sendJson(res, 200, { ok: true })
          return
        }
        if (op === 'delete') {
          await options.storage.delete(key)
          sendJson(res, 200, { ok: true })
          return
        }
        sendJson(res, 400, { error: 'invalid_params' })
      } catch (err) {
        const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500
        sendJson(res, status, { error: 'action_failed' })
      }
      return
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendStatus(res, 405, 'Method Not Allowed')
      return
    }

    const panelDir = options.panelDir
    if (!panelDir) {
      sendStatus(res, 500, 'Panel directory unavailable')
      return
    }

    let decodedRel: string
    try {
      decodedRel = decodeURIComponent(subpath === '/' ? 'index.html' : subpath.slice(1))
    } catch {
      sendStatus(res, 400, 'Bad Request')
      return
    }

    if (isBlockedRelativePath(decodedRel)) {
      sendStatus(res, 403, 'Forbidden')
      return
    }

    const fullPath = resolve(panelDir, decodedRel)
    const relCheck = relative(panelDir, fullPath)
    if (isBlockedRelativePath(relCheck)) {
      sendStatus(res, 403, 'Forbidden')
      return
    }

    const ext = extname(fullPath).toLowerCase()
    const mime = MIME_TYPES[ext]
    if (!mime) {
      sendStatus(res, 403, 'Forbidden')
      return
    }

    try {
      const data = await readFile(fullPath)
      const headers: Record<string, string> = {
        'Content-Type': mime,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      }
      if (ext === '.html') {
        headers['Content-Security-Policy'] =
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'"
      }
      res.writeHead(200, headers)
      if (req.method === 'HEAD') res.end()
      else res.end(data)
    } catch {
      sendStatus(res, 404, 'Not Found')
    }
  }

  async function ensureStarted(): Promise<string> {
    if (server && port && token) return `${originForServer()}/p/${token}/`
    if (starting) return starting
    starting = new Promise<string>((resolveUrl, rejectUrl) => {
      token = randomBytes(24).toString('base64url')
      const httpServer = createServer((req, res) => {
        void handleHttp(req, res)
      })
      httpServer.on('error', (err) => {
        starting = null
        rejectUrl(err)
      })
      httpServer.listen(0, '127.0.0.1', () => {
        const address = httpServer.address()
        if (!address || typeof address === 'string') {
          httpServer.close()
          starting = null
          rejectUrl(new Error('Failed to bind local popout server'))
          return
        }
        server = httpServer
        port = address.port
        keepalive = setInterval(() => {
          for (const client of clients) {
            try { client.write(': ping\n\n') } catch { clients.delete(client) }
          }
        }, KEEPALIVE_MS)
        keepalive.unref?.()
        starting = null
        resolveUrl(`${originForServer()}/p/${token}/`)
      })
    })
    return starting
  }

  return {
    async open(openOptions = {}) {
      if (!options.panelDir) return { ok: false, error: 'panel_unavailable' }
      try {
        const url = await ensureStarted()
        if (openOptions.launch === false) return { ok: true, url, launched: false }
        const launch = options.launch ?? launchAppWindow
        const launched = launch(url, { maximize: Boolean(openOptions.maximize) })
        return { ok: true, url, launched }
      } catch {
        return { ok: false, error: 'start_failed' }
      }
    },
    broadcast(event, payload) {
      if (!clients.size) return
      for (const client of clients) writeSse(client, event, payload)
    },
    async close() {
      if (keepalive) {
        clearInterval(keepalive)
        keepalive = null
      }
      for (const client of clients) {
        try { client.end() } catch { /* ignore */ }
      }
      clients.clear()
      const currentServer = server
      server = null
      port = 0
      if (!currentServer) return
      await new Promise<void>((resolveClose) => {
        currentServer.close(() => resolveClose())
      })
    },
  }
}
