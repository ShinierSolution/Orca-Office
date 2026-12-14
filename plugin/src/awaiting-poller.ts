import { detectAwaiting, type Awaiting } from './awaiting'
import { HELPER_SESSIONS_PER_CYCLE, HELPER_TTL_MS, type HelperCandidate } from './helper-poller'

type Candidate = HelperCandidate & { stateSince?: number; updatedAt?: number }
type Entry = { key: string; value?: Awaiting; failedAt?: number }
const stamp = (a: Candidate) => [a.state, a.stateSince, a.updatedAt].join(':')

export function createAwaitingPoller(options: {
  read: (session: string) => Promise<unknown>
  log: (message: string) => void
  onChange: () => void
  now?: () => number
}) {
  const now = options.now ?? Date.now
  const cache = new Map<string, Entry>()
  let latest = new Map<string, string>()
  let running: Promise<void> | undefined

  async function cycle(due: [string, string][]) {
    let changed = false
    for (const [session, key] of due) {
      if (latest.get(session) !== key) continue
      const prior = cache.get(session)
      let next: Entry
      try {
        const result = await options.read(session) as { entries?: unknown }
        if (!Array.isArray(result?.entries)) throw Error()
        next = { key, value: detectAwaiting(result.entries) ?? undefined }
      } catch {
        if (prior?.failedAt === undefined) options.log('Histórico indisponível ao verificar pergunta pendente.')
        next = { key, failedAt: now(), value: prior?.failedAt === undefined ? prior?.value : undefined }
      }
      if (latest.get(session) !== key) continue
      if (next.value?.question !== prior?.value?.question) changed = true
      cache.set(session, next)
    }
    if (changed) options.onChange()
  }

  return {
    update(agents: Candidate[], budget = HELPER_SESSIONS_PER_CYCLE): void {
      latest = new Map(agents.filter(a => a.state !== 'working').map(a => [a.session, stamp(a)]))
      for (const session of cache.keys()) if (!latest.has(session)) cache.delete(session)
      if (running || budget <= 0) return
      const due = [...latest].filter(([session, key]) => {
        const entry = cache.get(session)
        return entry?.key !== key || (entry.failedAt !== undefined && now() - entry.failedAt >= HELPER_TTL_MS)
      }).sort(([a], [b]) => Number(cache.has(a)) - Number(cache.has(b)))
      if (due.length) running = cycle(due.slice(0, Math.min(budget, HELPER_SESSIONS_PER_CYCLE)))
        .finally(() => { running = undefined })
    },
    get(agent: Candidate): Awaiting | undefined {
      return agent.state === 'working' ? undefined : cache.get(agent.session)?.value
    },
    idle(): Promise<void> { return running ?? Promise.resolve() },
  }
}

