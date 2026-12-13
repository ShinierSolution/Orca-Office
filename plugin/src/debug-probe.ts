import type { OrcaWorkerApi } from 'orca/worker'

export type ProbeEvent = 'agent.tool.before' | 'agent.tool.after' | 'agent.status.changed' | 'agent.prompt.before' | 'agent.launch.before'
export interface ProbeEntry {
  event: ProbeEvent
  at: number
  agent?: string
  terminalId?: string
  tool?: string
  callId?: string
  hasCallId?: boolean
  inputKeys?: string[]
  descriptionLength?: number
  descriptionPrefix?: string
  promptLength?: number
  runInBackground?: boolean
  previousState?: string
  state?: string
  mainAgent?: { state?: string; outcome?: string }
  paneKey?: string
  sessionId?: string
}
export type ProbeResult = { disabled: true } | { entries: ProbeEntry[]; since: number }

const LIMIT = 300
const MAX_RESPONSE_BYTES = 256 * 1024
const FLAG = 'debugProbe'
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const finiteTime = (at: number) => Number.isFinite(at) ? at : 0
const validKey = (key: string) => /^[a-z_][\w.-]{0,63}$/i.test(key)

function identifier(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  if (/[\\/\r\n]/.test(value)) return '[redigido]'
  return value.slice(0, 100)
}

function prefix(description: string): string {
  return description
    .replace(/(?:[a-z]:)?(?:[\\/]|~[\\/]|\.\.?[\\/])[^\s"'\x60<>|]*/gi, '[caminho]')
    .replace(/\b[\w.-]+(?:[\\/][^\s"'\x60<>|]+)+/g, '[caminho]')
    .replace(/\b(?:password|senha|token|secret|api[_-]?key)\s*[:=]\s*\S+/gi, '[segredo]')
    .replace(/\s+/g, ' ')
    .slice(0, 40)
}

export function probeEntry(event: ProbeEvent, payload: unknown, at: number): ProbeEntry {
  const data = object(payload)
  const result: ProbeEntry = { event, at: finiteTime(at) }
  const agent = identifier(data.agent)
  const terminalId = identifier(data.terminalId)
  if (agent !== undefined) result.agent = agent
  if (terminalId !== undefined) result.terminalId = terminalId
  if (event === 'agent.tool.before' || event === 'agent.tool.after') {
    const tool = identifier(data.tool)
    const callId = identifier(data.callId)
    const input = object(data.input)
    if (tool !== undefined) result.tool = tool
    result.hasCallId = Boolean(callId)
    if (callId) result.callId = callId
    result.inputKeys = Object.keys(input).filter(validKey).slice(0, 32)
    if (/^bash$/i.test(tool ?? '') && typeof input.run_in_background === 'boolean') {
      result.runInBackground = input.run_in_background
    }
    if (typeof input.prompt === 'string') result.promptLength = input.prompt.length
    if (typeof input.description === 'string') {
      result.descriptionLength = input.description.length
      if (/^(task|agent)$/i.test(tool ?? '')) result.descriptionPrefix = prefix(input.description)
    }
  } else if (event === 'agent.prompt.before') {
    if (typeof data.prompt === 'string') result.promptLength = data.prompt.length
  } else if (event === 'agent.status.changed') {
    const main = object(data.mainAgent)
    const state = identifier(data.state)
    const paneKey = identifier(data.paneKey)
    const sessionId = identifier(data.sessionId)
    if (state !== undefined) result.state = state
    if (paneKey !== undefined) result.paneKey = paneKey
    if (sessionId !== undefined) result.sessionId = sessionId
    const mainState = identifier(main.state)
    const outcome = identifier(main.outcome)
    if (mainState !== undefined || outcome !== undefined) {
      result.mainAgent = {
        ...(mainState !== undefined ? { state: mainState } : {}),
        ...(outcome !== undefined ? { outcome } : {}),
      }
    }
  }
  return result
}

function statusKey(entry: ProbeEntry) {
  if (entry.event !== 'agent.status.changed') return
  for (const key of ['sessionId', 'paneKey', 'terminalId'] as const) {
    const value = entry[key]
    if (value && value !== '[redigido]') return `${key}:${value}`
  }
}

function jsonResponse(entries: ProbeEntry[], since: number) {
  const empty = { entries: [], since: finiteTime(since) }
  try {
    let size = Buffer.byteLength(JSON.stringify(empty), 'utf8')
    let first = entries.length
    while (first > 0) {
      const addition = Buffer.byteLength(JSON.stringify(entries[first - 1]), 'utf8')
      const separator = first === entries.length ? 0 : 1
      if (size + addition + separator >= MAX_RESPONSE_BYTES) break
      size += addition + separator
      first--
    }
    return JSON.parse(JSON.stringify({ ...empty, entries: entries.slice(first) })) as { entries: ProbeEntry[]; since: number }
  } catch {
    return empty
  }
}

export function createDebugProbe(storage: Pick<OrcaWorkerApi['storage'], 'get' | 'set'>, now = Date.now) {
  const ring: ProbeEntry[] = []
  let head = 0
  let since = now()
  let enabled = false
  const ready = Promise.resolve().then(() => storage.get(FLAG)).then((value) => {
    enabled = value === true
    since = now()
  }).catch(() => {})

  function reset() {
    ring.length = 0
    head = 0
    since = now()
  }

  return {
    record(event: ProbeEvent, payload: unknown) {
      if (!enabled) return
      let entry: ProbeEntry
      try {
        entry = probeEntry(event, payload, now())
      } catch {
        return
      }
      const key = statusKey(entry)
      if (key && entry.state) {
        for (let offset = 1; offset <= ring.length; offset++) {
          const previous = ring[(head - offset + LIMIT) % LIMIT]
          if (statusKey(previous) !== key || !previous.state) continue
          if (previous.state !== entry.state) entry.previousState = previous.state
          break
        }
      }
      ring[head] = entry
      head = (head + 1) % LIMIT
    },
    async read(clear?: boolean): Promise<ProbeResult> {
      await ready
      if (!enabled) return { disabled: true }
      const entries = ring.length < LIMIT ? [...ring] : [...ring.slice(head), ...ring.slice(0, head)]
      const result = jsonResponse(entries, since)
      if (clear) reset()
      return result
    },
    async enable(on: unknown) {
      await ready
      if (typeof on !== 'boolean') return { ok: false, enabled }
      try {
        await storage.set(FLAG, on)
      } catch {
        return { ok: false, enabled }
      }
      if (enabled !== on) reset()
      enabled = on
      return { ok: true, enabled }
    },
  }
}
