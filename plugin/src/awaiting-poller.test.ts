import { assert, test } from 'orca/testing'
import { createAwaitingPoller } from './awaiting-poller'

const done = { id: 'a', session: 'a', state: 'done', stateSince: 10, provider: 'codex', kind: 'chat' as const }
const history = { entries: [{ kind: 'message', role: 'assistant', text: 'Posso?' }] }
const options = { log() {}, onChange() {} }

test('cache por sessão e atividade, para chats e terminais', async () => {
  let calls = 0
  const poller = createAwaitingPoller({ ...options, read: async () => { calls++; return history } })
  const agents = ['claude','codex','antigravity'].flatMap(provider => (['chat','terminal'] as const)
    .map(kind => ({ ...done, provider, kind, session: provider + kind })))
  for (const unread of [true, false]) {
    poller.update(agents.map(a => ({ ...a, unread })))
    await poller.idle()
    for (const a of agents) assert.deepEqual(poller.get(a), { question: 'Posso?' })
  }
  assert.equal(calls, 6)
  poller.update(agents.map(a => ({ ...a, stateSince: 20 })))
  await poller.idle()
  assert.equal(calls, 12)
  const working = { ...agents[0]!, state: 'working' }
  poller.update([working])
  await poller.idle()
  assert.equal(poller.get(working), undefined)
  assert.equal(calls, 12)
})

test('falha preserva pergunta por um TTL', async () => {
  let now = 0
  const p = createAwaitingPoller({ ...options, now: () => now, read: async () => {
    if (now) throw Error()
    return history
  } })
  for (const time of [0, 1, 4000, 4001]) {
    now = time
    const a = { ...done, stateSince: time ? 20 : 10 }
    p.update([a])
    await p.idle()
    assert.equal(p.get(a)?.question, time < 4001 ? 'Posso?' : undefined)
  }
})

test('até seis sessões por ciclo e respeita orçamento restante', async () => {
  let calls = 0
  const p = createAwaitingPoller({ ...options, read: async () => { calls++; return history } })
  const agents = Array.from({ length: 10 }, (_, i) => ({ ...done, session: String(i) }))
  p.update(agents)
  await p.idle()
  assert.equal(calls, 6)
  p.update(agents, 2)
  await p.idle()
  assert.equal(calls, 8)
})

test('nova atividade com resposta do usuário encerra a espera mesmo se o estado continuar done', async () => {
  let answered = false
  const p = createAwaitingPoller({ ...options, read: async () => answered
    ? { entries: [...history.entries, { kind: 'message', role: 'user', text: 'Sim' }] } : history })
  p.update([{ ...done, updatedAt: 1 }])
  await p.idle()
  assert.ok(p.get(done))
  answered = true
  p.update([{ ...done, updatedAt: 2 }])
  await p.idle()
  assert.equal(p.get(done), undefined)
})
