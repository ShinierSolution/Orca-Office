import { assert, test } from 'orca/testing'
import {
  AGENT_NAMES_KEY,
  MAX_AGENT_NAMES,
  MAX_AGENT_NAME_LENGTH,
  agentNameKey,
  applyAgentName,
  loadAgentNames,
  normalizeAgentName,
  resolveAgentCustomName,
  serializeAgentNames,
} from './agent-names'
import { limitSnapshot } from './snapshot-limit'
import type { OfficeSnapshot } from './office-types'

test('normaliza nomes removendo controle, espaços extras e respeitando 60 code points', () => {
  assert.equal(normalizeAgentName('  Arquiteto   Principal\n\t '), 'Arquiteto Principal')
  assert.equal(normalizeAgentName('\u0000\u001f   \u007f'), undefined)
  assert.equal(normalizeAgentName(''), undefined)
  assert.equal(normalizeAgentName(null), undefined)
  assert.equal(normalizeAgentName(123), undefined)

  const longAscii = 'a'.repeat(MAX_AGENT_NAME_LENGTH + 15)
  assert.equal(normalizeAgentName(longAscii), 'a'.repeat(MAX_AGENT_NAME_LENGTH))

  const emojis = '🚀'.repeat(MAX_AGENT_NAME_LENGTH + 5)
  assert.equal([...(normalizeAgentName(emojis) ?? '')].length, MAX_AGENT_NAME_LENGTH)
})

test('loadAgentNames e serializeAgentNames ignoram chaves de protótipo e valores inválidos', () => {
  assert.equal(AGENT_NAMES_KEY, 'office.agentNames.v1')
  assert.equal(loadAgentNames(null).size, 0)
  assert.equal(loadAgentNames(['a']).size, 0)

  const raw = JSON.parse('{"__proto__":"evil","constructor":"evil","prototype":"evil","orca_session_id:s1":"  Ana  ","s2":"","s3":42}')
  const loaded = loadAgentNames(raw)
  assert.equal(loaded.size, 1)
  assert.equal(loaded.get('orca_session_id:s1'), 'Ana')
  assert.deepEqual(serializeAgentNames(loaded), { 'orca_session_id:s1': 'Ana' })
})

test('applyAgentName e resolveAgentCustomName usam identity canônica, limpam alias e aplicam limite de 500 entradas', () => {
  const map = new Map<string, string>([['legacy-id', 'Antigo']])

  assert.equal(agentNameKey({ id: 'orca_session_id:t1' }), 't1')
  assert.equal(agentNameKey({ id: 't1', identity: 'orca_session_id:sess-1' }), 'sess-1')

  const renamed = applyAgentName(map, { agentId: 'legacy-id', identity: 'orca_session_id:sess-1', name: '  Nina  ' })
  assert.deepEqual(renamed, { key: 'sess-1', customName: 'Nina', changed: true })
  assert.equal(map.has('legacy-id'), false)
  assert.equal(resolveAgentCustomName(map, { id: 'legacy-id', identity: 'sess-1' }), 'Nina')
  assert.equal(resolveAgentCustomName(map, { id: 'other-id', identity: 'orca_session_id:sess-1' }), 'Nina')

  const cleared = applyAgentName(map, { agentId: 'legacy-id', identity: 'sess-1', name: null })
  assert.deepEqual(cleared, { key: 'sess-1', changed: true })
  assert.equal(map.size, 0)
  assert.equal(resolveAgentCustomName(map, { id: 'legacy-id', identity: 'sess-1' }), undefined)

  for (let i = 0; i < MAX_AGENT_NAMES + 5; i++) {
    applyAgentName(map, { agentId: `agent-${i}`, name: `Nome ${i}` })
  }
  assert.equal(map.size, MAX_AGENT_NAMES)
  assert.equal(map.has('agent-0'), false)
  assert.equal(map.has('agent-4'), false)
  assert.equal(map.has('agent-5'), true)
  assert.equal(map.get(`agent-${MAX_AGENT_NAMES + 4}`), `Nome ${MAX_AGENT_NAMES + 4}`)

  const overloaded = Object.fromEntries(Array.from({ length: MAX_AGENT_NAMES + 3 }, (_, i) => [`k-${i}`, `V ${i}`]))
  const capped = loadAgentNames(overloaded)
  assert.equal(capped.size, MAX_AGENT_NAMES)
  assert.equal(capped.has('k-0'), false)
  assert.equal(capped.has('k-3'), true)
})

test('limitSnapshot preserva customName e identity ao compactar snapshot grande', () => {
  const snapshot: OfficeSnapshot = {
    rev: 1,
    at: 1000,
    rooms: [{ id: 'r1', name: 'Projeto '.repeat(12), open: true, slot: 1 }],
    desks: [{ id: 'd1', roomId: 'r1', name: 'Mesa '.repeat(12), terminalCount: 1, hasOpenTabs: true }],
    agents: [{
      id: 'a1',
      identity: 'sess-a1',
      kind: 'chat',
      deskId: 'd1',
      provider: 'claude',
      title: 'Título longo '.repeat(10),
      customName: 'Chefe de Dados',
      state: 'working',
      screen: 'code',
      hat: 'none',
      skills: ['skill-a', 'skill-b'],
    }],
    bots: [],
  }
  const compact = limitSnapshot(snapshot, 600)
  assert.equal(compact.agents[0]?.identity, 'sess-a1')
  assert.equal(compact.agents[0]?.customName, 'Chefe de Dados')
})
