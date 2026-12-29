import { assert, test } from 'orca/testing'
import { extractHelpers } from './agent-helpers'

const sys = (text: string) => ({ kind: 'message', role: 'system', text })
const tool = (name: string, state = 'completed') => ({ kind: 'tool', name, state })

test('subagente iniciado e ainda não finalizado conta; "Ran subagent" não conta', () => {
  const r = extractHelpers([
    tool('Agent'), sys('Kicked off subagent Tarefa A'),
    tool('Agent'), sys('Ran subagent Tarefa B'),
    tool('Agent'), sys('Kicked off subagent Tarefa C'),
  ])
  assert.equal(r.reliable, true)
  assert.deepEqual(r.subagents.map((s) => s.description), ['Tarefa A', 'Tarefa C'])
  assert.deepEqual(r.monitors, [])
})

test('comando em segundo plano: Started conta, completed remove', () => {
  const r = extractHelpers([
    sys('Started background command "Vigiar T1"'),
    sys('Started background command "Vigiar T2"'),
    sys('Background command "Vigiar T1" completed (exit code 0)'),
  ])
  assert.deepEqual(r.monitors.map((m) => m.description), ['Vigiar T2'])
})

test('descrição de Monitor sem prefixo perto da ferramenta Monitor (heurística)', () => {
  const r = extractHelpers([tool('Monitor'), sys('Aguarda o render terminar'), tool('Bash')])
  assert.deepEqual(r.monitors.map((m) => m.description), ['Aguarda o render terminar'])
  assert.deepEqual(extractHelpers([sys('Aguarda o render terminar')]).monitors, [])
})

test('state running nas ferramentas é aceito como reserva sem duplicar', () => {
  const r = extractHelpers([tool('Agent', 'running'), tool('Monitor', 'running')])
  assert.equal(r.subagents.length, 1)
  assert.equal(r.monitors.length, 1)
  // Visto em 13/12/2026: Bash em primeiro plano aparece como state:'running'; não é comando em segundo plano.
  assert.equal(extractHelpers([sys('x'), tool('Bash', 'running')]).monitors.length, 0)
  const d = extractHelpers([tool('Agent', 'running'), sys('Kicked off subagent X')])
  assert.equal(d.subagents.length, 1)
})

test('provedor sem o formato ou entrada inválida -> reliable:false', () => {
  assert.deepEqual(extractHelpers([tool('execute')], 'antigravity'), { subagents: [], monitors: [], reliable: false })
  assert.equal(extractHelpers(undefined).reliable, false)
  assert.equal(extractHelpers([]).reliable, false)
  assert.equal(extractHelpers([{ foo: 1 }]).reliable, false)
})

test('limita descrição e mantém todos os estagiários', () => {
  const many = Array.from({ length: 12 }, (_, i) => sys(`Kicked off subagent ${'x'.repeat(200)}${i}`))
  const r = extractHelpers(many)
  assert.equal(r.subagents.length, 12)
  assert.ok(r.subagents[0]!.description.length <= 80)
})
