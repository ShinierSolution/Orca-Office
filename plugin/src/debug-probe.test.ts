import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { createDebugProbe, probeEntry } from './debug-probe'
import { activateOffice, deactivate } from './worker'

test('sonda desabilitada por padrão, anel retém os 300 mais recentes e clear drena a leitura', async () => {
  let flag = false
  let time = 100
  const probe = createDebugProbe({
    get: async () => flag,
    set: async (_key, value) => { flag = value === true },
  }, () => time)
  probe.record('agent.tool.before', { tool: 'Agent' })
  assert.deepEqual(await probe.read(), { disabled: true })
  assert.deepEqual(await probe.enable(true), { ok: true, enabled: true })
  for (let i = 0; i < 330; i++) {
    time++
    probe.record('agent.tool.before', { tool: 'Agent', callId: String(i) })
  }
  const data = await probe.read(true)
  assert.ok('entries' in data)
  assert.equal(data.entries.length, 300)
  assert.equal(data.entries[0].callId, '30')
  assert.equal(data.entries.at(-1)?.callId, '329')
  assert.deepEqual(await probe.read(), { entries: [], since: time })
  await probe.enable(false)
  assert.deepEqual(await probe.read(), { disabled: true })
})

test('metadados não incluem prompts, valores, caminhos completos ou outputs', () => {
  const event = {
    agent: 'claude', terminalId: 'term_example', tool: 'Task', callId: 'call_x',
    input: { description: 'Ler /home/user/private.txt primeiro', prompt: 'PROMPT_SECRETO', path: '/etc/secret',
      '/etc/ignore': true, title: 'TITULO_SECRETO' },
    output: 'OUTPUT_SECRETO',
  }
  const entry = probeEntry('agent.tool.after', event, 42)
  assert.equal(entry.callId, 'call_x')
  assert.equal(entry.hasCallId, true)
  assert.deepEqual(entry.inputKeys, ['description', 'prompt', 'path', 'title'])
  assert.equal(entry.promptLength, event.input.prompt.length)
  assert.equal(entry.descriptionLength, event.input.description.length)
  assert.equal(entry.descriptionPrefix, 'Ler [caminho] primeiro')
  assert.equal(probeEntry('agent.tool.before', { ...event, tool: 'Read' }, 42).descriptionPrefix, undefined)
  const encoded = JSON.stringify(entry)
  for (const secret of ['PROMPT_SECRETO', 'TITULO_SECRETO', 'OUTPUT_SECRETO', '/home/', '/etc/']) assert.ok(!encoded.includes(secret))
  const state = probeEntry('agent.status.changed', { state: 'working', paneKey: '/home/x::pane', sessionId: 'session',
    mainAgent: { state: 'done', outcome: 'success' }, title: 'SEGREDO' }, 43)
  assert.equal(state.paneKey, '[redigido]')
  assert.deepEqual(state.mainAgent, { state: 'done', outcome: 'success' })
  assert.ok(!JSON.stringify(state).includes('SEGREDO'))
})

test('habilitar e registrar não expõe metadados no snapshot', async () => {
  const host = mockHost({ results: {
    'project.list': { projects: [], truncated: false },
    'workspace.list': { workspaces: [], truncated: false },
  } })
  const worker = await mountWorker({ default: (orca) => activateOffice(orca, async () => () => false), deactivate }, { host })
  try {
    const original = await worker.request('office.snapshot')
    assert.deepEqual(await worker.request('office.debug'), { disabled: true })
    await worker.request('office.debug.enable', { on: true })
    await worker.hooks.fire('agent.tool.before', { tool: 'Agent', agent: 'claude', terminalId: 'probe',
      workspaceId: null, callId: 'subtask', input: { description: 'Comparar estrutura', prompt: 'segredo' } })
    const debug = await worker.request('office.debug')
    assert.ok('entries' in debug)
    assert.equal(debug.entries[0].callId, 'subtask')
    assert.deepEqual(await worker.request('office.snapshot'), original)
    assert.equal(host.data().storage.debugProbe, true)
    await worker.request('office.debug.enable', { on: false })
  } finally {
    await worker.deactivate()
  }
})

test('sonda observa monitores e transições por sessão sem armazenar comandos', async () => {
  let time = 42
  const probe = createDebugProbe({ get: async () => true, set: async () => {} }, () => time)
  await probe.read()
  probe.record('agent.tool.before', { tool: 'Monitor', input: { command: 'conteúdo privado' } })
  probe.record('agent.tool.after', { tool: 'Bash', input: { run_in_background: false, command: 'conteúdo privado' } })
  probe.record('agent.tool.before', { tool: 'Read', input: { run_in_background: true } })
  probe.record('agent.status.changed', { sessionId: 'first', state: 'waiting' })
  probe.record('agent.status.changed', { sessionId: 'second', state: 'done' })
  time++
  probe.record('agent.status.changed', { sessionId: 'first', state: 'working' })
  const data = await probe.read()
  assert.ok('entries' in data)
  assert.equal(data.entries[0].tool, 'Monitor')
  assert.equal(data.entries[1].runInBackground, false)
  assert.equal(data.entries[2].runInBackground, undefined)
  assert.equal(data.entries.at(-1)?.previousState, 'waiting')
  assert.equal(data.entries.at(-1)?.at, 43)
  assert.ok(!JSON.stringify(data).includes('conteúdo privado'))
})

test('resposta da sonda é JSON puro e inferior a 256 KiB, preservando os eventos recentes', async () => {
  const probe = createDebugProbe({ get: async () => true, set: async () => {} }, () => Infinity)
  await probe.read()
  const circular: Record<string, unknown> = { optional: undefined, large: 7n }
  circular.self = circular
  circular.run_in_background = true
  const wide = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`key${i}_${'x'.repeat(55)}`, 7n]))
  for (let i = 0; i < 300; i++) {
    probe.record('agent.tool.before', { tool: 'Monitor', callId: String(i), input: wide })
  }
  probe.record('agent.tool.after', { tool: 'Bash', input: circular, output: circular })
  probe.record('agent.status.changed', { terminalId: 'demo', mainAgent: { state: 'working', outcome: undefined }, state: 'working' })
  const read = await probe.read()
  assert.ok('entries' in read)
  const encoded = JSON.stringify(read)
  assert.deepEqual(JSON.parse(encoded), read)
  assert.ok(Buffer.byteLength(encoded, 'utf8') < 256 * 1024)
  assert.ok(read.entries.length < 300)
  assert.ok(Number(read.entries[0].callId) > 0)
  assert.equal(read.entries.at(-2)?.runInBackground, true)
  assert.deepEqual(read.entries.at(-1)?.mainAgent, { state: 'working' })
  assert.equal(read.since, 0)
})
