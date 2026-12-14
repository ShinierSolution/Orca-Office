import { assert, test } from 'orca/testing'
import { createHelperPoller, MONITOR_MAX_AGE_MS } from './helper-poller'
import { extractHelpers } from './agent-helpers'

const sys = (text: string) => ({ kind: 'message', role: 'system', text })
const history = (...texts: string[]) => ({ entries: texts.map(sys) })
const claude = (id: string, state = 'working') => ({ id, session: id, kind: 'chat' as const, provider: 'claude', state })

function rig(read: (session: string) => Promise<unknown>) {
  let clock = 1_000_000
  const logs: string[] = []
  let changes = 0
  const calls: string[] = []
  const poller = createHelperPoller({
    read: (session) => { calls.push(session); return read(session) },
    log: (message) => logs.push(message),
    onChange: () => { changes++ },
    now: () => clock,
  })
  return { poller, logs, calls, advance: (ms: number) => { clock += ms }, changes: () => changes }
}

test('lê o histórico de chats Claude working e anexa subagentes e monitores', async () => {
  const r = rig(async () => history('Kicked off subagent Revisar A', 'Started background command "Vigiar build"'))
  r.poller.update([claude('s1')])
  await r.poller.idle()
  const helpers = r.poller.get(claude('s1'))
  assert.equal(helpers.reliable, true)
  assert.deepEqual(helpers.subagents.map((item) => item.description), ['Revisar A'])
  assert.deepEqual(helpers.monitors.map((item) => item.description), ['Vigiar build'])
  assert.equal(r.changes(), 1)
  assert.deepEqual(r.calls, ['s1'])
})

test('respeita TTL de 4 s por sessão', async () => {
  const r = rig(async () => history('Kicked off subagent A'))
  r.poller.update([claude('s1')])
  await r.poller.idle()
  r.advance(3_000)
  r.poller.update([claude('s1')])
  await r.poller.idle()
  assert.equal(r.calls.length, 1)
  r.advance(1_000)
  r.poller.update([claude('s1')])
  await r.poller.idle()
  assert.equal(r.calls.length, 2)
})

test('lê no máximo 6 sessões por ciclo, priorizando as nunca lidas', async () => {
  const r = rig(async () => history())
  const many = Array.from({ length: 9 }, (_, i) => claude(`s${i}`))
  r.poller.update(many)
  await r.poller.idle()
  assert.equal(r.calls.length, 6)
  r.poller.update(many)
  await r.poller.idle()
  // as 3 restantes entram no ciclo seguinte, mesmo com TTL das outras ainda válido
  assert.deepEqual(r.calls.slice(6).sort(), ['s6', 's7', 's8'])
})

test('só lê Claude working; outros provedores ficam reliable:false e parado fica vazio', async () => {
  const r = rig(async () => history('Kicked off subagent A'))
  const codex = { id: 'c', session: 'c', kind: 'chat' as const, provider: 'codex', state: 'working' }
  const term = { id: 't', session: 't', kind: 'terminal' as const, provider: 'claude', state: 'working' }
  r.poller.update([claude('s1'), codex, term, claude('s2', 'done')])
  await r.poller.idle()
  assert.deepEqual(r.calls, ['s1'])
  assert.deepEqual(r.poller.get(codex), { subagents: [], monitors: [], reliable: false })
  assert.deepEqual(r.poller.get(term), { subagents: [], monitors: [], reliable: false })
  assert.deepEqual(r.poller.get(claude('s2', 'done')), { subagents: [], monitors: [], reliable: true })
  assert.equal(r.poller.get(claude('s1')).subagents.length, 1)
  // o agente parou de trabalhar: helpers vazios imediatamente
  r.poller.update([claude('s1', 'waiting')])
  assert.deepEqual(r.poller.get(claude('s1', 'waiting')).subagents, [])
})

test('falha de leitura mantém o último valor por um TTL, registra no log e depois zera', async () => {
  let fail = false
  const r = rig(async () => { if (fail) throw new Error('boom'); return history('Kicked off subagent A') })
  r.poller.update([claude('s1')])
  await r.poller.idle()
  fail = true
  r.advance(4_000)
  r.poller.update([claude('s1')])
  await r.poller.idle()
  assert.equal(r.poller.get(claude('s1')).subagents.length, 1)
  assert.equal(r.logs.length, 1)
  assert.equal(r.logs.some((line) => line.includes('Revisar') || line.includes('subagent')), false)
  assert.equal(r.logs.some((line) => line.includes('s1')), false)
  r.advance(4_000)
  r.poller.update([claude('s1')])
  await r.poller.idle()
  assert.deepEqual(r.poller.get(claude('s1')), { subagents: [], monitors: [], reliable: false })
  assert.equal(r.logs.length, 1)
})

test('monitor visto pela primeira vez há mais de 30 min some mesmo sem completed', async () => {
  let texts = ['Started background command "Velho"']
  const r = rig(async () => history(...texts))
  r.poller.update([claude('s1')])
  await r.poller.idle()
  r.advance(20 * 60_000)
  texts = ['Started background command "Velho"', 'Started background command "Novo"']
  r.poller.update([claude('s1')])
  await r.poller.idle()
  assert.deepEqual(r.poller.get(claude('s1')).monitors.map((item) => item.description), ['Velho', 'Novo'])
  r.advance(MONITOR_MAX_AGE_MS - 20 * 60_000 + 1)
  r.poller.update([claude('s1')])
  await r.poller.idle()
  assert.deepEqual(r.poller.get(claude('s1')).monitors.map((item) => item.description), ['Novo'])
})

test('ids ficam estáveis quando a janela do histórico desliza', async () => {
  let texts = ['Kicked off subagent A', 'Started background command "B"']
  const r = rig(async () => history(...texts))
  r.poller.update([claude('s1')])
  await r.poller.idle()
  const first = r.poller.get(claude('s1'))
  texts = ['outra mensagem', ...texts]
  r.advance(4_000)
  r.poller.update([claude('s1')])
  await r.poller.idle()
  const second = r.poller.get(claude('s1'))
  assert.equal(second.subagents[0]!.id, first.subagents[0]!.id)
  assert.equal(second.monitors[0]!.id, first.monitors[0]!.id)
  assert.equal(r.changes(), 1)
})

test('monitores: até 24 itens (todas as corujas)', () => {
  const many = Array.from({ length: 30 }, (_, i) => sys(`Started background command "cmd ${i}"`))
  assert.equal(extractHelpers(many).monitors.length, 24)
})

test('coruja segue na mesa após done até terminar o comando', async () => {
  let active = true
  const r = rig(async () => history(active ? 'Started background command "Build"' : 'Background command "Build" completed'))
  const done = claude('s', 'done')
  for (const state of ['working', 'done', 'done']) {
    r.poller.update([claude('s', state)])
    await r.poller.idle()
    r.advance(2000)
  }
  assert.equal(r.calls.length, 2)
  assert.equal(r.poller.get(done).monitors.length, 1)
  active = false
  r.advance(2000)
  r.poller.update([done])
  await r.poller.idle()
  assert.equal(r.poller.get(done).monitors.length, 0)
  assert.equal(r.calls.length, 3)
})
