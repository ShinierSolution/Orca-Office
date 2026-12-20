import { assert, test } from 'orca/testing'
import { isBotFolder, normalizeProjectId, parseBotOverrides, resolveBotRoom, serializeBotOverrides } from './bots'
import { limitSnapshot } from './snapshot-limit'
import type { OfficeSnapshot } from './office-types'

const rooms = [{ id: 'p1', open: true }, { id: 'p2', open: false }]

test('isBotFolder reconhece a pasta do bot e subpastas, e nada além disso', () => {
  assert.equal(isBotFolder('/h/.orca/bots/x', '/h'), true)
  assert.equal(isBotFolder('/h/.orca/bots/x/memory', '/h'), true)
  assert.equal(isBotFolder('/h/.orca/bots', '/h'), false)
  assert.equal(isBotFolder('/h/.orca/botsx/y', '/h'), false)
  assert.equal(isBotFolder('/h/proj', '/h'), false)
})

test('normalizeProjectId remove só o prefixo repo:', () => {
  assert.equal(normalizeProjectId('repo:p1'), 'p1')
  assert.equal(normalizeProjectId('p1'), 'p1')
})

test('bot sem vínculo e sem override fica na Sala do Chefe', () => {
  assert.equal(resolveBotRoom({ rooms }), '@chief')
})

test('vínculo com prefixo repo: casa com a sala aberta de id sem prefixo', () => {
  assert.equal(resolveBotRoom({ projectId: 'repo:p1', rooms }), 'p1')
  assert.equal(resolveBotRoom({ projectId: 'p1', rooms: [{ id: 'repo:p1', open: true }] }), 'repo:p1')
})

test('sala do projeto fechada ou inexistente mantém o robô na Sala do Chefe', () => {
  assert.equal(resolveBotRoom({ projectId: 'repo:p2', rooms }), '@chief')
  assert.equal(resolveBotRoom({ projectId: 'repo:zz', rooms }), '@chief')
})

test('projeto do Suporte leva o robô para @support, com ou sem prefixo', () => {
  assert.equal(resolveBotRoom({ projectId: 'repo:s1', supportProjectId: 's1', rooms }), '@support')
  assert.equal(resolveBotRoom({ projectId: 's1', supportProjectId: 'repo:s1', rooms }), '@support')
})

test('override manual vence o vínculo; override inválido cai na Sala do Chefe', () => {
  assert.equal(resolveBotRoom({ override: 'p2', projectId: 'repo:p1', rooms }), 'p2')
  assert.equal(resolveBotRoom({ override: '@support', projectId: 'repo:p1', rooms }), '@support')
  assert.equal(resolveBotRoom({ override: 'sumiu', projectId: 'repo:p1', rooms }), '@chief')
})

test('parseBotOverrides descarta valores inválidos, chaves perigosas e passa de 100 entradas', () => {
  const raw: Record<string, unknown> = { a: 'p1', b: 7, c: '', ['x'.repeat(129)]: 'p1' }
  Object.defineProperty(raw, '__proto__', { value: 'p1', enumerable: true })
  for (let i = 0; i < 150; i++) raw[`bot${i}`] = 'p1'
  const map = parseBotOverrides(raw)
  assert.equal(map.get('a'), 'p1')
  assert.equal(map.has('b'), false)
  assert.equal(map.has('c'), false)
  assert.equal(map.has('__proto__'), false)
  assert.equal(map.size, 100)
  assert.deepEqual(parseBotOverrides(null), new Map())
  assert.deepEqual(parseBotOverrides([['a', 'p1']]), new Map())
  assert.deepEqual(serializeBotOverrides(new Map([['a', 'p1']])), { a: 'p1' })
})

test('limitSnapshot preserva os campos novos do bot ao compactar', () => {
  const snapshot: OfficeSnapshot = {
    rev: 1, at: 0, rooms: [], agents: [],
    desks: Array.from({ length: 400 }, (_, i) => ({ id: `d${i}`, roomId: 'r', name: 'x'.repeat(40), terminalCount: 0, hasOpenTabs: false, main: false })),
    bots: [{ id: 'b', name: 'Robô', state: 'idle', roomId: 'p1', roomOverride: true, workspaceId: 'w1', avatar: 'mascot:K2', paused: false }],
  }
  const limited = limitSnapshot(snapshot, 4000)
  assert.deepEqual(limited.bots[0], snapshot.bots[0])
})
