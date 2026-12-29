import { limitSnapshot } from './snapshot-limit'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { setTimeout as delay } from 'node:timers/promises'
import * as main from './worker'
import { archivedIndex } from './orca-cli'
import type { JsonValue, OrcaWorkerApi } from 'orca/worker'

const isolated = {
  default: (orca: OrcaWorkerApi) => main.activateOffice(orca, async () => archivedIndex([])),
  deactivate: main.deactivate,
}

function fixture(extraStorage: Record<string, JsonValue> = {}) {
  const status = { state: 'working', unread: false, terminalCount: 2, lastActivityAt: 123 }
  return mockHost({
    storage: { 'office.roomSlots': [['previous', -1]], ...extraStorage },
    results: {
      'project.list': { projects: [{ id: 'p', name: 'Projeto', kind: 'git', path: '/p', hostId: 'local' }, { id: 'q', name: 'Outro', kind: 'git', path: '/q', hostId: 'local' }], truncated: false },
      'workspace.list': { workspaces: [
        { id: 'w', kind: 'worktree', path: '/p', hostId: 'local', projectId: 'p', name: 'Mesa', branch: 'main', status },
        { id: 'v', kind: 'worktree', path: '/q', hostId: 'local', projectId: 'q', name: 'Vazia', branch: null },
      ], truncated: false },
      'terminal.list': ({ workspaceId }: { workspaceId: string }) => ({
        terminals: workspaceId === 'w' ? [{ id: 'agent' }, { id: 'plain' }] : [], truncated: false,
      }),
      'agents.list': ({ workspaceId }: { workspaceId: string }) => ({
        agents: workspaceId === 'w' ? [{ terminalId: 'agent', title: 'Codex', agent: 'codex', state: 'working', stateStartedAt: 123 }] : [],
      }),
      'terminal.focus': { focused: true },
      'workspace.open': { opened: true },
    },
  })
}

test('agrega agentes, terminais comuns e salas, persiste a posição e valida o foco', async () => {
  const host = fixture()
  const worker = await mountWorker(isolated, { host })
  try {
    const state = await worker.request('office.snapshot')
    assert.deepEqual(state.rooms, [
      { id: 'p', name: 'Projeto', open: true, slot: 1 },
      { id: 'q', name: 'Outro', open: false },
    ])
    assert.equal(state.desks[0].terminalCount, 1)
    assert.equal(state.desks[0].tabCount, 2)
    assert.equal(state.agents[0].stateSince, 123)
    assert.deepEqual(host.data().storage['office.roomSlots'], [['previous', -1], ['p', 1]])
    assert.deepEqual(await worker.request('office.focus', { agentId: 'agent' }), { ok: true })
    assert.deepEqual(await worker.request('office.focus', { deskId: 'w' }), { ok: true })
    assert.deepEqual(await worker.request('office.focus', { agentId: 'missing' }), { ok: false })
    assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 'agent' }])
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('agrupa hooks em um push e guarda somente o hash do conteúdo da skill', async () => {
  const worker = await mountWorker(isolated, { host: fixture() })
  try {
    await worker.request('office.snapshot')
    await worker.hooks.fire('agent.prompt.before', { agent: 'codex', terminalId: 'agent', prompt: 'Use $chef', inputKind: 'driving' })
    const tool = { agent: 'codex', workspaceId: 'w', terminalId: 'agent', tool: 'Read', input: { path: '/skills/cartola/SKILL.md' }, callId: '1' }
    await worker.hooks.fire('agent.tool.before', tool)
    await worker.hooks.fire('agent.tool.after', { ...tool, output: '# Skill\nConteúdo' })
    for (let i = 0; i < 30 && worker.posts.length < 2; i++) await delay(20)
    assert.equal(worker.posts.length, 2)
    const state = await worker.request('office.snapshot')
    assert.equal(state.agents[0].screen, 'docs')
    assert.equal(state.agents[0].hat, 'cartola')
    assert.deepEqual(state.agents[0].skills, ['cartola'])
    assert.match(state.agents[0].skillHash ?? '', /^[a-f0-9]{64}$/)
    assert.equal(JSON.stringify(worker.posts).includes('Conteúdo'), false)
  } finally {
    await worker.deactivate()
  }
})

test('classifica ferramentas e extensões representativas', () => {
  const cases = [
    ['mcp__web__fetch', {}, 'browser'],
    ['Read', { path: 'data.csv' }, 'sheet'],
    ['Read', { path: 'notes.md' }, 'docs'],
    ['apply_patch', {}, 'code'],
    ['Bash', {}, 'terminal'],
  ] as const
  for (const [tool, input, screen] of cases) assert.equal(main.screenFor(tool, input), screen)
})

test('preserva o último snapshot quando uma lista falha e responde vazio antes do primeiro sucesso', async () => {
  const host = fixture()
  host.respond('project.list', () => { throw new Error('falha passageira') })
  const worker = await mountWorker(isolated, { host })
  try {
    const empty = await worker.request('office.snapshot')
    assert.deepEqual(empty.rooms, [])
    assert.ok(empty.warning)
    host.respond('project.list', fixtureProject())
    const valid = await worker.request('office.snapshot')
    assert.ok(valid.rooms.length)
    host.respond('workspace.list', () => { throw new Error('falha passageira') })
    assert.deepEqual(await worker.request('office.snapshot'), valid)
  } finally {
    await worker.deactivate()
  }
})

function fixtureProject() {
  return { projects: [{ id: 'p', name: 'Projeto', kind: 'git', path: '/p', hostId: 'local' }], truncated: false }
}

test('não perde o slot quando a gravação falha e grava no próximo scan', async () => {
  const host = fixture()
  let attempts = 0
  let saved: unknown
  host.respond('storage.set', (params: { key: string; value: unknown }) => {
    if (params.key !== 'office.roomSlots') return { ok: true }
    if (++attempts === 1) throw new Error('falha passageira')
    saved = params.value
    return { ok: true }
  })
  const worker = await mountWorker(isolated, { host })
  try {
    const first = await worker.request('office.snapshot')
    assert.equal(first.rooms[0].slot, 1)
    const next = await worker.request('office.snapshot')
    assert.equal(next.rooms[0].slot, 1)
    assert.equal(attempts, 2)
    assert.deepEqual(saved, [['previous', -1], ['p', 1]])
  } finally {
    await worker.deactivate()
  }
})

test('rejeita payloads incompletos e só interpreta nomes de skills instaladas', () => {
  for (const event of [undefined, null, {}, { terminalId: 'pane' }, { prompt: 'x' }, { terminalId: 123, prompt: 'x' }]) {
    assert.equal(main.hookFields(event, 'prompt'), false)
  }
  for (const event of [{ tool: 'Read' }, { terminalId: '', tool: 'Read' }, { terminalId: 'pane', tool: {} }]) {
    assert.equal(main.hookFields(event, 'tool'), false)
  }
  assert.equal(main.hookFields({ terminalId: 'pane', tool: 'Read' }, 'tool'), true)
  const catalog = new Map([['tmp', 'tmp'], ['chef', 'chef'], ['review', 'review']])
  assert.deepEqual(main.promptSkills('Use /tmp/example /etc $chef /review; $unknown', catalog), ['chef', 'review'])
})

test('ignora worktrees arquivadas antes de consultar seus terminais', async () => {
  const host = fixture()
  const module = {
    ...isolated,
    default: (orca: OrcaWorkerApi) => main.activateOffice(orca, async () => archivedIndex([
      { id: 'other-id', path: '/p', hostId: 'local', isArchived: true },
    ])),
  }
  const worker = await mountWorker(module, { host })
  try {
    const state = await worker.request('office.snapshot')
    assert.deepEqual(state.desks.map((desk) => desk.id), ['v'])
    assert.deepEqual(host.callsOf('terminal.list'), [{ workspaceId: 'v' }])
  } finally {
    await worker.deactivate()
  }
})

test('chats retornam aviso opcional e abrem worktree sem tentar focar terminal', async () => {
  const host = fixture()
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) => ({
    agents: workspaceId === 'w'
      ? [{ terminalId: null, sessionId: 'chat-session', title: 'Chat', agent: 'claude', state: 'done', stateStartedAt: 123 }]
      : [],
  }))
  const worker = await mountWorker(isolated, { host })
  try {
    const snapshot = await worker.request('office.snapshot')
    assert.equal(snapshot.agents[0].id, 'chat-session')
    assert.deepEqual(await worker.request('office.focus', { agentId: 'chat-session' }), { ok: true, chatFallback: true })
    assert.deepEqual(await worker.request('office.focus', { agentId: 'missing' }), { ok: false })
    assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'w' }])
    assert.deepEqual(host.callsOf('terminal.focus'), [])
  } finally {
    await worker.deactivate()
  }
})

test('T16b: anexa estagiários e corujas de chats Claude working e reliable:false para outros provedores', async () => {
  const host = fixture()
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) => ({
    agents: workspaceId === 'w' ? [
      { terminalId: null, sessionId: 'chat-claude', title: 'Claude', agent: 'claude', state: 'working', stateStartedAt: 123 },
      { terminalId: 'agent', title: 'Codex', agent: 'codex', state: 'working', stateStartedAt: 123 },
    ] : [],
  }))
  const reads: string[] = []
  const module = {
    ...isolated,
    default: (orca: OrcaWorkerApi) => main.activateOffice(orca, async () => archivedIndex([]), undefined, undefined, async (session) => {
      reads.push(session)
      return { entries: [
        { kind: 'message', role: 'system', text: 'Kicked off subagent Pesquisar' },
        { kind: 'message', role: 'system', text: 'Started background command "Vigiar"' },
      ] }
    }),
  }
  const worker = await mountWorker(module, { host })
  try {
    await worker.request('office.snapshot')
    let state = await worker.request('office.snapshot')
    for (let i = 0; i < 40 && !state.agents.find((a) => a.id === 'chat-claude')?.helpers?.subagents.length; i++) {
      await delay(25)
      state = await worker.request('office.snapshot')
    }
    const chat = state.agents.find((agent) => agent.id === 'chat-claude')!
    assert.deepEqual(chat.helpers?.subagents.map((item) => item.description), ['Pesquisar'])
    assert.deepEqual(chat.helpers?.monitors.map((item) => item.description), ['Vigiar'])
    assert.equal(chat.helpers?.reliable, true)
    const codex = state.agents.find((agent) => agent.id === 'agent')!
    assert.deepEqual(codex.helpers, { subagents: [], monitors: [], reliable: false })
    assert.deepEqual([...new Set(reads)], ['chat-claude'])
  } finally {
    await worker.deactivate()
  }
})

test('T16b: lê o histórico pelo orca_session_id do CLI quando o id da Host API é outro', async () => {
  const host = fixture()
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) => ({
    agents: workspaceId === 'w' ? [
      { terminalId: null, sessionId: 'provider-session', title: 'Revisar o painel', agent: 'claude', state: 'working', stateStartedAt: 123 },
    ] : [],
  }))
  const reads: string[] = []
  const module = {
    ...isolated,
    default: (orca: OrcaWorkerApi) => main.activateOffice(orca, async () => archivedIndex([]), undefined,
      async () => ({ agents: [{ kind: 'chat', orcaSessionId: 'orca-session', worktreeId: 'w', agent: 'claude', state: 'working',
        title: 'Revisar o painel', stateStartedAt: 123, updatedAt: 123 }] }),
      async (session) => {
        reads.push(session)
        return { entries: [{ kind: 'message', role: 'system', text: 'Kicked off subagent Pesquisar' }] }
      }),
  }
  const worker = await mountWorker(module, { host })
  try {
    let state = await worker.request('office.snapshot')
    for (let i = 0; i < 40 && !state.agents[0]?.helpers?.subagents.length; i++) {
      await delay(25)
      state = await worker.request('office.snapshot')
    }
    assert.equal(state.agents.length, 1)
    assert.equal(state.agents[0]!.id, 'provider-session')
    assert.deepEqual(state.agents[0]!.helpers?.subagents.map((item) => item.description), ['Pesquisar'])
    assert.deepEqual([...new Set(reads)], ['orca-session'])
  } finally {
    await worker.deactivate()
  }
})

test('T22 usa sessão Orca do terminal e respeita o limite compartilhado com ajudantes', async () => {
  const host = fixture()
  const chats = Array.from({ length: 5 }, (_, i) => ({ terminalId: null, title: 'Chat', sessionId: 'c' + i, agent: 'claude', state: 'working', stateStartedAt: 1 }))
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) => ({
    agents: workspaceId === 'w' ? [...chats, { terminalId: 'agent', title: 'Terminal', sessionId: 'provider', agent: 'codex', state: 'done', stateStartedAt: 1 }] : [],
  }))
  const reads: string[] = []
  const worker = await mountWorker({ ...isolated,
    default: (orca: OrcaWorkerApi) => main.activateOffice(orca, async () => archivedIndex([]), undefined,
      async () => ({ agents: [{ orcaSessionId: 'cli', kind: 'terminal', worktreeId: 'w', agent: 'codex', state: 'done', updatedAt: 1 }] }),
      async session => {
        reads.push(session)
        return { entries: [{ kind: 'message', role: 'assistant', text: 'Posso?' }] }
      }),
  }, { host })
  try {
    let state = await worker.request('office.snapshot')
    for (let i = 0; i < 20 && !state.agents.some(a => a.awaiting); i++) {
      await delay(25)
      state = await worker.request('office.snapshot')
    }
    assert.deepEqual(state.agents.find(a => a.id === 'agent')?.awaiting, { question: 'Posso?' })
    assert.deepEqual(reads, ['c0','c1','c2','c3','c4','cli'])
  } finally { await worker.deactivate() }
})

test('carrega office.agentNames.v1 do armazenamento e injeta customName no snapshot', async () => {
  const host = fixture({ 'office.agentNames.v1': { 'sess-1': 'Arquiteto', agent: 'Executor' } })
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) => ({
    agents: workspaceId === 'w' ? [
      { terminalId: 'agent', title: 'Codex', agent: 'codex', state: 'working', stateStartedAt: 123 },
      { terminalId: null, sessionId: 'sess-1', title: 'Chat original', agent: 'claude', state: 'working', stateStartedAt: 123 },
    ] : [],
  }))
  const worker = await mountWorker(isolated, { host })
  try {
    const state = await worker.request('office.snapshot')
    const term = state.agents.find((a) => a.id === 'agent')
    const chat = state.agents.find((a) => a.id === 'sess-1')
    assert.equal(term?.customName, 'Executor')
    assert.equal(chat?.customName, 'Arquiteto')
  } finally {
    await worker.deactivate()
  }
})

test('office.agentName.set persiste, publica office.state, limpa e rejeita inválidos', async () => {
  const host = fixture()
  host.respond('agents.list', ({ workspaceId }: { workspaceId: string }) => ({
    agents: workspaceId === 'w' ? [
      { terminalId: null, sessionId: 'sess-rename', title: 'Título do chat', agent: 'claude', state: 'working', stateStartedAt: 123 },
    ] : [],
  }))
  const worker = await mountWorker(isolated, { host })
  try {
    await worker.request('office.snapshot')
    const initialPosts = worker.posts.length

    const setRes = await worker.request('office.agentName.set', {
      agentId: 'sess-rename',
      identity: 'orca_session_id:sess-rename',
      name: '  Revisor   Senior  ',
    })
    assert.deepEqual(setRes, { ok: true, key: 'sess-rename', customName: 'Revisor Senior' })
    assert.deepEqual(host.data().storage['office.agentNames.v1'], { 'sess-rename': 'Revisor Senior' })
    assert.ok(worker.posts.length > initialPosts)
    const lastState = worker.posts.at(-1)?.payload as { agents: { id: string; customName?: string }[] }
    assert.equal(lastState.agents[0]?.customName, 'Revisor Senior')

    const clearEmpty = await worker.request('office.agentName.set', { agentId: 'sess-rename', name: '   ' })
    assert.deepEqual(clearEmpty, { ok: true, key: 'sess-rename' })
    assert.equal(host.data().storage['office.agentNames.v1'], undefined)
    const afterEmpty = await worker.request('office.snapshot')
    assert.equal(afterEmpty.agents[0]?.customName, undefined)

    await worker.request('office.agentName.set', { agentId: 'sess-rename', name: 'Temporário' })
    const clearNull = await worker.request('office.agentName.set', { agentId: 'sess-rename', name: null })
    assert.deepEqual(clearNull, { ok: true, key: 'sess-rename' })
    assert.equal((await worker.request('office.snapshot')).agents[0]?.customName, undefined)

    assert.deepEqual(await worker.request('office.agentName.set', { agentId: '   ', name: 'X' }), { ok: false })
    assert.deepEqual(await worker.request('office.agentName.set', { agentId: 'sess-rename', name: 123 as unknown as string }), { ok: false })
  } finally {
    await worker.deactivate()
  }
})

test('office.agentName.set preserva nome em memória na falha de gravação e salva no próximo scan', async () => {
  const host = fixture()
  let failSave = true
  let saved: unknown
  host.respond('storage.set', (params: { key: string; value: unknown }) => {
    if (params.key === 'office.agentNames.v1') {
      if (failSave) throw new Error('falha passageira')
      saved = params.value
    }
    return { ok: true }
  })
  const worker = await mountWorker(isolated, { host })
  try {
    await worker.request('office.snapshot')
    const res = await worker.request('office.agentName.set', { agentId: 'agent', name: 'Persistente' })
    assert.deepEqual(res, { ok: true, key: 'agent', customName: 'Persistente' })
    assert.equal(saved, undefined)
    const duringFailure = await worker.request('office.snapshot')
    assert.equal(duringFailure.agents[0]?.customName, 'Persistente')

    failSave = false
    const recovered = await worker.request('office.snapshot')
    assert.equal(recovered.agents[0]?.customName, 'Persistente')
    assert.deepEqual(saved, { agent: 'Persistente' })
  } finally {
    await worker.deactivate()
  }
})

test('snapshot agrega prompt, ferramentas e erro tardio e compacta sem histórico', async () => {
  const worker = await mountWorker(isolated, { host: fixture() })
  try {
    const prompt = 'a'.repeat(120)
    await worker.hooks.fire('agent.prompt.before', { agent: 'codex', terminalId: 'agent', prompt, inputKind: 'driving' })
    const tool = { agent: 'codex', workspaceId: 'w', terminalId: 'agent', tool: 'Read', input: {}, callId: '1' }
    await worker.hooks.fire('agent.tool.before', tool)
    await worker.hooks.fire('agent.tool.before', { ...tool, callId: '2' })
    await worker.hooks.fire('agent.tool.after', { ...tool, output: { error: 'falhou' } })
    const snapshot = await worker.request('office.snapshot')
    const stats = snapshot.agents[0]!.telemetry!
    assert.equal(stats.toolCount, 2)
    assert.equal(stats.errorCount, 1)
    assert.equal(stats.lastError?.message, 'falhou')
    assert.equal(stats.currentTask, prompt.slice(0, 100))
    assert.deepEqual(stats.recent.map(e => e.kind), ['error', 'tool', 'tool', 'prompt'])
    const compact = limitSnapshot(snapshot, Buffer.byteLength(JSON.stringify(snapshot)) - 1)
    assert.deepEqual(compact.agents[0]!.telemetry, {
      toolCount: 2, errorCount: 1, currentTask: prompt.slice(0, 48), lastEventAt: stats.lastEventAt, recent: [],
    })
  } finally {
    await worker.deactivate()
  }
})
