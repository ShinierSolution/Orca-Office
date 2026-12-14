import type { AgentState, OfficeAgent } from './office-types'
import { orcaJSON } from './orca-cli'

const TTL_MS = 4000
export const AGENT_LIMIT = 12

interface CliAgent {
  id: string
  deskId: string
  kind: 'chat' | 'terminal'
  provider: string
  state: AgentState
  since: number
  updatedAt: number
  title?: string
}

export function sessionKey(id: string): string {
  return id.replace(/^orca_session_id:/, '')
}

export function listCliAgents(): Promise<unknown> {
  return orcaJSON(['agent', 'list'], 5000, 8 * 1024 * 1024)
}

function readTimestamp(value: unknown): number | undefined {
  const timestamp = typeof value === 'string' ? Date.parse(value) : value
  return typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : undefined
}

export function cachedCliAgents(load: () => Promise<unknown>, log: (message: string) => void, now = Date.now) {
  let current: { agents: CliAgent[]; truncated: boolean } = { agents: [], truncated: false }
  let expiresAt = -Infinity
  let pending: Promise<typeof current> | undefined
  let failed = false
  return function get() {
    if (now() < expiresAt) return Promise.resolve(current)
    pending ??= (async () => {
      try {
        const output = await Promise.resolve().then(load) as { agents?: unknown; truncated?: boolean }
        if (!Array.isArray(output?.agents)) throw new Error('Lista indisponível.')
        const previousActivity = new Map(current.agents.map(a => [a.id, a.updatedAt]))
        const agents: CliAgent[] = []
        for (const row of output.agents) {
          if (!row || (row.kind !== 'chat' && row.kind !== 'terminal') || typeof row.orcaSessionId !== 'string' || typeof row.worktreeId !== 'string') continue
          const id = sessionKey(row.orcaSessionId)
          if (!id || !row.worktreeId) continue
          const state = row.state === 'working' || row.state === 'waiting' || row.state === 'blocked' || row.state === 'done'
            ? row.state : row.state === 'idle' ? 'idle' : undefined
          if (!state) continue
          const updatedAt = readTimestamp(row.updatedAt) ?? readTimestamp(row.stateStartedAt) ?? previousActivity.get(id) ?? now()
          const since = readTimestamp(row.stateStartedAt) ?? updatedAt
          agents.push({ id, deskId: row.worktreeId, kind: row.kind, state, since, updatedAt,
            provider: typeof row.agent === 'string' ? row.agent.slice(0, 80) : 'agent',
            ...(typeof row.title === 'string' ? { title: row.title.slice(0, 80) } : {}),
          })
        }
        if (output.truncated && !current.truncated) log('A lista de agentes do CLI está truncada.')
        failed = false
        current = { agents, truncated: output.truncated === true }
      } catch {
        if (!failed) log('Lista de agentes do CLI indisponível. Mantendo o último resultado válido.')
        failed = true
      } finally {
        expiresAt = now() + TTL_MS
        pending = undefined
      }
      return current
    })()
    return pending
  }
}

function groupKey(deskId: string, provider: string) {
  return JSON.stringify([deskId, provider.trim().toLowerCase()])
}

function normalTitle(title: string | undefined): string {
  return (title ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/(?:…|\.{2,})$/, '').trim()
}

export function supplementalAgents(cli: CliAgent[], host: OfficeAgent[], desks: ReadonlySet<string>) {
  const counts = new Map<string, number>()
  const hostByGroup = new Map<string, OfficeAgent[]>()
  for (const agent of host) {
    counts.set(agent.deskId, (counts.get(agent.deskId) ?? 0) + 1)
    if (agent.kind !== 'chat') continue
    const key = groupKey(agent.deskId, agent.provider)
    const group = hostByGroup.get(key) ?? []
    group.push(agent)
    hostByGroup.set(key, group)
  }
  const groups = new Map<string, CliAgent[]>()
  const seen = new Set<string>()
  for (const agent of [...cli].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (agent.kind !== 'chat' || seen.has(agent.id) || !desks.has(agent.deskId)) continue
    const key = groupKey(agent.deskId, agent.provider)
    const group = groups.get(key) ?? []
    group.push(agent)
    groups.set(key, group)
    seen.add(agent.id)
  }

  const additions: CliAgent[] = []
  const matches = new Map<string, CliAgent>()
  let capped = [...counts.values()].some((count) => count > AGENT_LIMIT)
  for (const [key, group] of groups) {
    const existing = hostByGroup.get(key) ?? []
    let remaining = Math.max(0, group.length - existing.length)
    const available = new Set(group)
    // The CLI supplies the chat count, not interchangeable session IDs. Pair
    // one-to-one (ID if available, title prefix, then close state timestamp).
    // The Host API keeps its stable ID. Only unmatched CLI rows may fill gaps.
    const associate = (person: OfficeAgent, entry: CliAgent | undefined) => {
      if (!entry) return
      matches.set(person.id, entry)
      available.delete(entry)
    }
    // Only accept a reciprocal unique best candidate. A tie in either direction
    // leaves the rows available for a stricter pass or for the missing-title fallback.
    function pair(score: (person: OfficeAgent, entry: CliAgent) => number) {
      const pending = existing.filter((person) => !matches.has(person.id))
      const entries = [...available]
      function unique<T>(items: T[], rank: (item: T) => number) {
        const ranked = items.map((item) => ({ item, score: rank(item) }))
          .filter(({ score }) => Number.isFinite(score)).sort((a, b) => a.score - b.score)
        return ranked[0] && ranked[0].score !== ranked[1]?.score ? ranked[0].item : undefined
      }
      for (const person of pending) {
        const entry = unique(entries, (candidate) => score(person, candidate))
        if (entry && unique(pending, (candidate) => score(candidate, entry)) === person) associate(person, entry)
      }
    }
    const no = Infinity
    const delta = (person: OfficeAgent, entry: CliAgent) =>
      person.state === entry.state && person.stateSince !== undefined ? Math.abs(person.stateSince - entry.since) : no
    const titleIs = (person: OfficeAgent, entry: CliAgent) => {
      const a = normalTitle(person.title), b = normalTitle(entry.title)
      if (a.length < 3 || b.length < 3) return 0
      return a === b ? 2 : (a.startsWith(b) || b.startsWith(a) ? 1 : 0)
    }
    pair((person, entry) => [person.id, person.identity].some((id) => id && sessionKey(id) === entry.id) ? 0 : no)
    pair((person, entry) => titleIs(person, entry) === 2 ? 0 : no)
    pair((person, entry) => titleIs(person, entry) ? Math.min(delta(person, entry), 120_001) : no)
    pair((person, entry) => (!normalTitle(person.title) || !normalTitle(entry.title)) && delta(person, entry) <= 120_000
      ? delta(person, entry) : no)
    const unmatched = existing.filter((person) => !matches.has(person.id))
    if (unmatched.length === 1 && available.size === 1 && !normalTitle(unmatched[0].title)) {
      const entry = [...available][0]
      if (entry.state === unmatched[0].state) associate(unmatched[0], entry)
    }
    for (const agent of available) {
      if (remaining <= 0) break
      const count = counts.get(agent.deskId) ?? 0
      if (count >= AGENT_LIMIT) {
        capped = true
        break
      }
      counts.set(agent.deskId, count + 1)
      additions.push(agent)
      remaining--
    }
  }
  additions.sort((a, b) => b.updatedAt - a.updatedAt)
  return { additions, matches, capped }
}
