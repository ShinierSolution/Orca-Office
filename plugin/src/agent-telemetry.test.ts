import { assert, test } from 'orca/testing'
import { createAgentTelemetry } from './agent-telemetry'

test('combina chaves distintas sem contar aliases duas vezes e preserva snapshots anteriores', () => {
  const t = createAgentTelemetry()
  assert.equal(t.snapshotFor([undefined, 'a']), undefined)
  t.recordPrompt('a', 'início', 1)
  t.recordToolBefore('b', 'Read', 'privado', 2)
  const first = t.snapshotFor(['a', 'b', 'b'])!
  t.recordPrompt('b', 'fim', 3)
  assert.equal(first.currentTask, 'início')
  assert.equal(first.toolCount, 1)
  assert.deepEqual(first.recent.map(e => e.text), ['Usando Read', 'início'])
  assert.equal(t.snapshotFor(['b', 'a'])!.currentTask, 'fim')
})

test('só registra falhas explícitas e limita mensagens', () => {
  const t = createAgentTelemetry()
  t.recordToolAfter('a', 'Read', 'error', 1)
  t.recordToolAfter('a', 'Read', { error: null, isError: false }, 2)
  t.recordToolAfter('a', 'Read', { error: { message: 'falhou' } }, 3)
  assert.equal(t.snapshotFor(['a'])!.lastError?.message, 'falhou')
  t.recordToolAfter('a', 'Read', { isError: true }, 4)
  t.recordToolAfter('a', 'Read', {}, 5, 'x'.repeat(200))
  const result = t.snapshotFor(['a'])!
  assert.equal(result.errorCount, 3)
  assert.deepEqual(result.lastError, { tool: 'Read', ts: 5, message: 'x'.repeat(100) })
  assert.ok(result.recent.every(e => e.kind === 'error' && e.level === 'error' && e.text.length <= 100))
})

test('deduplica estados consecutivos e destaca perguntas, bloqueios e conclusão', () => {
  const t = createAgentTelemetry()
  t.recordStateChange('a', 'waiting', 1, 'Continuar?')
  t.recordStateChange('a', 'blocked', 2)
  t.recordStateChange('a', 'done', 3)
  t.recordStateChange('a', 'done', 4)
  const result = t.snapshotFor(['a'])!
  assert.equal(result.lastEventAt, 3)
  assert.equal(result.recent[2]!.text, 'Continuar?')
  assert.deepEqual(result.recent.map(e => [e.kind, e.level]), [
    ['state', 'success'], ['state', 'warning'], ['awaiting', 'warning'],
  ])
})

test('limita histórico, textos e chaves sem perder contadores', () => {
  const t = createAgentTelemetry()
  t.recordPrompt('a', 'x'.repeat(200), 0)
  for (let i = 1; i <= 20; i++) t.recordToolBefore('a', 'y'.repeat(200), {}, i)
  const result = t.snapshotFor(['a'])!
  assert.equal(result.currentTask?.length, 100)
  assert.equal(result.toolCount, 20)
  assert.equal(result.recent.length, 15)
  assert.equal(new Set(result.recent.map(e => e.id)).size, 15)
  assert.equal(result.recent[0]!.ts, 20)
  assert.ok(result.recent.every(e => e.text.length <= 100))
  for (let i = 0; i < 256; i++) t.recordPrompt(String(i), 'teste', i)
  assert.equal(t.snapshotFor(['a']), undefined)
  assert.ok(t.snapshotFor(['0']))
})
