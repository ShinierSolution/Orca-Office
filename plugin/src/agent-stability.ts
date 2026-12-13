import type { AgentState } from './office-types'

export interface StableAgent {
  state: AgentState
  since: number
}

const STABILITY_MS = 2000
const needsChief = (state: AgentState) => state === 'waiting' || state === 'blocked'

export function stabilize(
  previous: StableAgent | undefined,
  reported: StableAgent,
  now: number,
): { stable: StableAgent; retryAt?: number } {
  const incoming = { state: reported.state, since: Number.isFinite(reported.since) ? Math.min(reported.since, now) : now }
  if (previous?.state === incoming.state) return { stable: previous }
  const treatingAsWorking = !previous && needsChief(incoming.state)
  const acrossDestinations = previous && needsChief(previous.state) !== needsChief(incoming.state)
  const retryAt = incoming.since + STABILITY_MS
  if ((treatingAsWorking || acrossDestinations) && retryAt > now) {
    return { stable: previous ?? { state: 'working', since: incoming.since }, retryAt }
  }
  return { stable: incoming }
}
