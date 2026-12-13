import { assert, test } from 'orca/testing'
import { stabilize } from './agent-stability'
import { limitSnapshot, SNAPSHOT_BUDGET } from './snapshot-limit'
import type { OfficeSnapshot } from './office-types'

test('segura oscilações e mantém o timestamp real do estado aceito', () => {
  const working = { state: 'working', since: 10 } as const
  const waiting = { state: 'waiting', since: 1000 } as const
  assert.deepEqual(stabilize(working, waiting, 2900), { stable: working, retryAt: 3000 })
  assert.deepEqual(stabilize(working, { state: 'working', since: 2910 }, 2950), { stable: working })
  assert.deepEqual(stabilize(working, waiting, 3000), { stable: waiting })
  assert.deepEqual(stabilize(waiting, { state: 'working', since: 4000 }, 4500), { stable: waiting, retryAt: 6000 })
  assert.deepEqual(stabilize(undefined, { state: 'done', since: 3000 }, 200000), { stable: { state: 'done', since: 3000 } })
})

test('reduz snapshots pelo tamanho UTF-8 sem deixar agentes ou mesas órfãos', () => {
  const title = '🧰'.repeat(80)
  const state: OfficeSnapshot = {
    rev: 1, at: 200, bots: [],
    rooms: [{ id: 'p', name: title, open: true, slot: 1 }],
    desks: Array.from({ length: 1500 }, (_, id) => ({ id: 'd' + id, roomId: 'p', name: title, terminalCount: 1, hasOpenTabs: true })),
    agents: Array.from({ length: 1500 }, (_, id) => ({
      id: 'a' + id, deskId: 'd' + id, provider: 'codex', state: 'working', screen: 'code', hat: 'none', skills: [], title,
    })),
  }
  const compact = limitSnapshot(state)
  assert.ok(Buffer.byteLength(JSON.stringify(compact), 'utf8') <= SNAPSHOT_BUDGET)
  assert.ok(compact.warning)
  assert.ok(compact.agents.length > 0)
  assert.ok(compact.agents.every((agent) => compact.desks.some((desk) => desk.id === agent.deskId)))
  assert.ok(compact.desks.every((desk) => compact.rooms.some((room) => room.id === desk.roomId)))
  assert.ok(compact.agents.every((agent) => !agent.title))
})
