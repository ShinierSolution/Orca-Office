// T16b: lê o histórico dos chats Claude em trabalho e mantém, por sessão, os subagentes (estagiários) e
// comandos em segundo plano (corujas) ativos. Regras: TTL de 4 s por sessão, no máximo 6 leituras por ciclo,
// chats Claude em trabalho ou com ajudantes ativos; falha mantém o último valor por um TTL; monitor com mais de 30 min some.
import { createHash } from 'node:crypto'
import { extractHelpers } from './agent-helpers'
import type { AgentHelpers } from './office-types'

export const HELPER_TTL_MS = 4_000
export const HELPER_SESSIONS_PER_CYCLE = 6
export const MONITOR_MAX_AGE_MS = 30 * 60_000

export interface HelperCandidate {
  id: string
  session: string
  kind?: 'chat' | 'terminal'
  provider: string
  state: string
}

interface Entry { value: AgentHelpers; checkedAt: number; failures: number }

const UNRELIABLE: AgentHelpers = { subagents: [], monitors: [], reliable: false }
const EMPTY: AgentHelpers = { subagents: [], monitors: [], reliable: true }

export function supportsHelpers(agent: Pick<HelperCandidate, 'kind' | 'provider'>): boolean {
  return agent.kind === 'chat' && agent.provider.trim().toLowerCase() === 'claude'
}


function stableIds<T extends { description: string }>(prefix: string, items: T[]): { id: string; description: string }[] {
  const seen = new Map<string, number>()
  return items.map(({ description }) => {
    const n = seen.get(description) ?? 0
    seen.set(description, n + 1)
    const digest = createHash('sha1').update(`${description}\u0000${n}`).digest('hex').slice(0, 12)
    return { id: `${prefix}:${digest}`, description }
  })
}

export function createHelperPoller(options: {
  read: (session: string) => Promise<unknown>
  log: (message: string) => void
  onChange: () => void
  now?: () => number
}) {
  const now = options.now ?? Date.now
  const cache = new Map<string, Entry>()
  const firstSeen = new Map<string, Map<string, number>>()
  let running: Promise<void> | undefined
  let latest: HelperCandidate[] = []

  function eligible(agent: HelperCandidate) {
    const value = cache.get(agent.session)?.value
    return supportsHelpers(agent) && (agent.state === 'working' || !!value?.monitors.length || (agent.state === 'done' && !!value?.subagents.length))
  }

  function evaluate(session: string, entries: unknown, at: number): AgentHelpers {
    const raw = extractHelpers(entries, 'claude')
    if (!raw.reliable) return raw
    const monitors = stableIds('mon', raw.monitors)
    const previous = firstSeen.get(session) ?? new Map<string, number>()
    const seen = new Map<string, number>()
    for (const item of monitors) seen.set(item.id, previous.get(item.id) ?? at)
    firstSeen.set(session, seen)
    return {
      subagents: stableIds('sub', raw.subagents),
      monitors: monitors.filter((item) => at - seen.get(item.id)! <= MONITOR_MAX_AGE_MS),
      reliable: true,
    }
  }

  function select(candidates: HelperCandidate[]) {
    const at = now()
    return candidates.filter((agent) => {
      const entry = cache.get(agent.session)
      return !entry || at - entry.checkedAt >= HELPER_TTL_MS
    }).sort((a, b) => (cache.get(a.session)?.checkedAt ?? -Infinity) - (cache.get(b.session)?.checkedAt ?? -Infinity))
      .slice(0, HELPER_SESSIONS_PER_CYCLE)
  }

  async function cycle(due: HelperCandidate[]): Promise<void> {
    let changed = false
    // Uma leitura por vez: cada uma abre um processo do CLI.
    for (const agent of due) {
      const prior = cache.get(agent.session)
      let next: Entry
      try {
        const result = await options.read(agent.session) as { entries?: unknown } | undefined
        next = { value: evaluate(agent.session, result?.entries, now()), checkedAt: now(), failures: 0 }
      } catch {
        const failures = (prior?.failures ?? 0) + 1
        if (failures === 1) options.log('Histórico de um chat indisponível. Mantendo o último resultado de ajudantes.')
        next = { value: failures === 1 && prior ? prior.value : UNRELIABLE, checkedAt: now(), failures }
      }
      if (JSON.stringify(next.value) !== JSON.stringify(prior?.value)) changed = true
      cache.set(agent.session, next)
    }
    if (changed) options.onChange()
  }

  return {
    update(agents: HelperCandidate[]): number {
      latest = agents
      const sessions = new Set(agents.map((agent) => agent.session))
      for (const session of firstSeen.keys()) if (!sessions.has(session)) firstSeen.delete(session)
      const working = new Set(agents.filter(eligible).map((agent) => agent.session))
      for (const session of cache.keys()) if (!working.has(session)) cache.delete(session)
      if (running) return HELPER_SESSIONS_PER_CYCLE
      const candidates = select(agents.filter(eligible))
      if (!candidates.length) return 0
      running = cycle(candidates).catch(() => undefined).finally(() => { running = undefined })
      return candidates.length
    },
    observe(session: string, entries: unknown) {
      if (!latest.some(a => a.session === session && supportsHelpers(a) && a.state !== 'working')) return
      const value = evaluate(session, entries, now())
      const prior = cache.get(session)?.value
      if (!prior && !value.monitors.length && !value.subagents.length) return
      cache.set(session, { value, checkedAt: now(), failures: 0 })
      if (JSON.stringify(prior) !== JSON.stringify(value)) options.onChange()
    },
    get(agent: HelperCandidate): AgentHelpers {
      if (!supportsHelpers(agent)) return UNRELIABLE
      if (!latest.some((row) => row.session === agent.session && eligible(row))) return EMPTY
      return cache.get(agent.session)?.value ?? EMPTY
    },
    idle(): Promise<void> {
      return running ?? Promise.resolve()
    },
  }
}
