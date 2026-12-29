import type { AgentRecentEvent, AgentState, AgentTelemetry } from './office-types'

const labels = {
  working: 'Trabalhando', waiting: 'Aguardando', blocked: 'Bloqueado', done: 'Concluído', idle: 'Ocioso',
}
const short = (value: string) => value.slice(0, 100)
const historyLimit = 15

interface Entry extends AgentTelemetry {
  state?: AgentState
  prompt?: AgentRecentEvent
}

export function createAgentTelemetry() {
  const entries = new Map<string, Entry>()
  let sequence = 0

  function record(id: string, ts: number, kind: AgentRecentEvent['kind'], text: string,
    level: AgentRecentEvent['level'] = 'info'): Entry {
    const entry: Entry = entries.get(id) ?? { toolCount: 0, errorCount: 0, recent: [] }
    entries.delete(id)
    entries.set(id, entry)
    if (entries.size > 256) entries.delete(entries.keys().next().value!)
    entry.lastEventAt = ts
    entry.recent.unshift({ id: String(++sequence), ts, kind, text: short(text), level })
    if (entry.recent.length > historyLimit) entry.recent.pop()
    return entry
  }

  function snapshotFor(keys: (string | undefined)[]): AgentTelemetry | undefined {
    const rows = [...new Set(keys)].flatMap(key => key ? entries.get(key) ?? [] : [])
    if (!rows.length) return
    const newest = (a: AgentRecentEvent, b: AgentRecentEvent) => b.ts - a.ts || Number(b.id) - Number(a.id)
    const recent = rows.flatMap(row => row.recent).sort(newest).slice(0, historyLimit)
    const prompt = rows.flatMap(row => row.prompt ?? []).sort(newest)[0]
    const lastError = rows.flatMap(row => row.lastError ?? []).sort((a, b) => b.ts - a.ts)[0]
    return {
      toolCount: rows.reduce((sum, row) => sum + row.toolCount, 0),
      errorCount: rows.reduce((sum, row) => sum + row.errorCount, 0),
      ...(prompt && { currentTask: prompt.text }),
      ...(lastError && { lastError: { ...lastError } }),
      lastEventAt: recent[0]!.ts,
      recent: recent.map(event => ({ ...event })),
    }
  }

  return {
    snapshotFor,
    recordPrompt(id: string, prompt: string, ts: number) {
      const entry = record(id, ts, 'prompt', prompt)
      entry.prompt = entry.recent[0]!
    },
    recordToolBefore(id: string, tool: string, _input: unknown, ts: number) {
      record(id, ts, 'tool', 'Usando ' + short(tool)).toolCount++
    },
    recordToolAfter(id: string, tool: string, output: unknown, ts: number, error?: unknown) {
      const result = output && typeof output === 'object' ? output as Record<string, unknown> : {}
      const failure = error || result.error || (result.isError === true && (result.message || true))
      if (!failure) return
      const detail = typeof failure === 'object' && 'message' in failure ? failure.message : failure
      const message = typeof detail === 'string' ? short(detail) : undefined
      const entry = record(id, ts, 'error', 'Erro em ' + short(tool) + (message ? ': ' + message : ''), 'error')
      entry.errorCount++
      entry.lastError = { tool: short(tool), ts, ...(message && { message }) }
    },
    recordStateChange(id: string, value: unknown, ts: number, awaitingQuestion?: string) {
      if (typeof value !== 'string' || !Object.hasOwn(labels, value)) return
      const state = value as AgentState
      if (entries.get(id)?.state === state) return
      const question = state === 'waiting' && awaitingQuestion
      const level = state === 'done' ? 'success' : state === 'waiting' || state === 'blocked' ? 'warning' : 'info'
      record(id, ts, question ? 'awaiting' : 'state', question || labels[state], level).state = state
    },
  }
}
