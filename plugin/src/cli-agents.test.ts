import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { AGENT_LIMIT, cachedCliAgents, supplementalAgents } from './cli-agents'
import { activateOffice, deactivate } from './worker'
import { projectIcons } from './project-icons'

const old = { orcaSessionId: 'orca_session_id:closed-chat', kind: 'chat', agent: 'antigravity',
  worktreeId: 'w', state: 'done', title: 'Pesquisa', updatedAt: 1000 }

test('deduplica chamadas simultâneas, respeita TTL e mantém última leitura truncada na falha', async () => {
  let now = 1000
  let calls = 0
  let fail = false
  const logs: string[] = []
  const get = cachedCliAgents(async () => {
    calls++
    if (fail) throw new Error('offline')
    return { agents: [old], truncated: true }
  }, (line) => logs.push(line), () => now)
  const [a, b] = await Promise.all([get(), get()])
  assert.equal(calls, 1)
  assert.deepEqual(a, b)
  assert.equal(a.agents[0].since, 1000)
  assert.equal(a.agents[0].id, 'closed-chat')
  assert.equal(a.truncated, true)
  assert.equal(await get(), a)
  now += 4100
  fail = true
  assert.equal(await get(), a)
  now += 4100
  assert.equal(await get(), a)
  assert.equal(logs.length, 2)
  assert.match(logs[0], /truncada/)
  assert.match(logs[1], /último resultado válido/)
})

test('mescla chat ausente, elimina duplicata da Host API, ignora worktree fora da lista e abre a worktree', async () => {
  const host = mockHost({ results: {
    'project.list': { projects: [{ id: 'p', kind: 'git', name: 'Shinier', path: '/p', hostId: 'local' }], truncated: false },
    'workspace.list': { workspaces: [{ projectId: 'p', id: 'w', kind: 'worktree', path: '/p', name: 'Site', branch: null, hostId: 'local' }], truncated: false },
    'terminal.list': { terminals: [{ id: 'runtime-id' }], truncated: false },
    'workspace.open': { opened: true },
    'agents.list': { agents: [{ terminalId: 'runtime-id', sessionId: 'same', title: 'Host', agent: 'claude', state: 'working', stateStartedAt: 1000 }] },
  } })
  const rows = [old, { ...old, orcaSessionId: 'orca_session_id:same', kind: 'terminal' },
    { ...old, worktreeId: 'archived', orcaSessionId: 'archived-chat' }]
  const worker = await mountWorker({
    default: (orca) => activateOffice(orca, async () => () => false, projectIcons(async () => ({ projects: [] })),
      async () => ({ agents: rows, truncated: true })),
    deactivate,
  }, { host })
  try {
    const state = await worker.request('office.snapshot')
    assert.deepEqual(state.agents.map((agent) => agent.id), ['runtime-id', 'closed-chat'])
    assert.equal(state.agents[1].stateSince, 1000)
    assert.equal(state.agents[1].state, 'done')
    assert.match(state.warning ?? '', /parcial/)
    assert.deepEqual(await worker.request('office.focus', { agentId: 'closed-chat' }), { ok: true, chatFallback: true })
    assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'w' }])
  } finally {
    await worker.deactivate()
  }
})

test('limita suplementares por worktree e prioriza os ativos', async () => {
  const get = cachedCliAgents(async () => ({ agents: Array.from({ length: 18 }, (_, i) => ({
    ...old, orcaSessionId: `agent-${i}`, state: i === 0 ? 'working' : 'done', updatedAt: i + 1000,
  })) }), () => {})
  const data = await get()
  const result = supplementalAgents(data.agents, [], new Set(['w']))
  assert.equal(result.capped, true)
  assert.equal(result.additions.length, AGENT_LIMIT)
  assert.equal(result.additions[0].id, 'agent-17')
})

test('regressão do Orca real: reconcilia chats por worktree/provedor apesar de IDs distintos e ignora terminais CLI', async () => {
  const channels = [
    ['youtube', 'claude', 'chat', 'working', '2e95c2a7', '57183d68', 'Editar calendário'],
    ['youtube', 'codex', 'terminal', 'done', 'term_f7105014', 'f1997ef6', 'Revisar página'],
    ['site', 'antigravity', 'chat', 'done', '945efe50', '452f054e', 'Atualizar o Site'],
    ['projeto-a', 'codex', 'terminal', 'done', 'terminal-miro', 'cli-miro', 'Projeto A'],
    ['plugin', 'antigravity', 'chat', 'done', '', 'cli-plugin', 'Atualizar plugin'],
    ['instagram', 'claude', 'chat', 'done', '', 'cli-instagram', 'Instagram'],
  ] as const
  const host: import('./office-types').OfficeAgent[] = channels.flatMap(([deskId, provider, kind, state, id, , title]) =>
    id ? [{ id, deskId, provider, kind, state, stateSince: 123000, title, screen: 'off', hat: 'none', skills: [] }] : [])
  const get = cachedCliAgents(async () => ({ agents: channels.map(([worktreeId, agent, kind, state, , orcaSessionId, title]) => ({
    worktreeId, agent, kind, state, orcaSessionId, title: title + ' · calendário do mês', updatedAt: 123500,
  })) }), () => {})
  const result = supplementalAgents((await get()).agents, host, new Set(channels.map(([desk]) => desk)))
  assert.deepEqual(result.additions.map((agent) => agent.id), ['cli-plugin', 'cli-instagram'])
  assert.equal(result.matches.get('2e95c2a7')?.id, '57183d68')
  assert.equal(result.matches.get('945efe50')?.id, '452f054e')
  assert.equal(host.length + result.additions.length, 6)
})

test('preenche apenas o déficit e prefere novo chat sem par de título ou de estado e tempo', async () => {
  const since = 1000000
  const host: import('./office-types').OfficeAgent[] = [{
    id: 'host', deskId: 'w', kind: 'chat', provider: 'Claude', state: 'done', stateSince: since,
    title: 'Planejar mês', screen: 'off', hat: 'none', skills: [],
  }]
  const get = cachedCliAgents(async () => ({ agents: [
    { ...old, orcaSessionId: 'cli-matched', agent: 'claude', title: 'Planejar mes de junho', updatedAt: since + 1000 },
    { ...old, orcaSessionId: 'cli-new', agent: 'claude', title: 'Novo projeto', updatedAt: since - 500000 },
  ] }), () => {})
  const result = supplementalAgents((await get()).agents, host, new Set(['w']))
  assert.deepEqual(result.additions.map(({ id }) => id), ['cli-new'])
  assert.equal(result.matches.get('host')?.id, 'cli-matched')
})

test('recupera o título do único chat correspondente mesmo quando o relógio do Host diverge', () => {
  const host: import('./office-types').OfficeAgent[] = [{
    id: 'host', deskId: 'w', kind: 'chat', provider: 'Claude', state: 'working', stateSince: 2000,
    screen: 'terminal', hat: 'none', skills: [],
  }]
  const cli = [{ id: 'cli', deskId: 'w', kind: 'chat' as const, provider: 'claude', state: 'working' as const,
    since: 500000, updatedAt: 500000, title: 'tem como no orca salvar a sessão' }]
  const found = supplementalAgents(cli, host, new Set(['w']))
  assert.equal(found.matches.get('host')?.title, cli[0].title)
  assert.deepEqual(found.additions, [])
  const ambiguous = supplementalAgents([...cli, { ...cli[0], id: 'different', title: 'Outra conversa' }], host, new Set(['w']))
  assert.equal(ambiguous.matches.has('host'), false)
})

test('prefixos compartilhados ficam sem pareamento quando o horário não distingue os chats', () => {
  const host = ['vc consegue ver abas', 'vc consegue instalar'].map((title, index) => ({
    id: 'host' + index, deskId: 'w', kind: 'chat' as const, provider: 'claude', title,
    state: 'working' as const, stateSince: 4000, screen: 'off' as const, hat: 'none' as const, skills: [],
  }))
  const cli = [0, 1].map((index) => ({
    id: 'cli' + index, deskId: 'w', kind: 'chat' as const, provider: 'claude', title: 'vc consegue…',
    state: 'working' as const, since: 4000, updatedAt: 4000,
  }))
  const ambiguous = supplementalAgents(cli, host, new Set(['w']))
  assert.equal(ambiguous.matches.size, 0)
  assert.equal(ambiguous.additions.length, 0)
  host[1].stateSince = 9000
  cli[0].since = 9000
  const distinct = supplementalAgents(cli, host, new Set(['w']))
  assert.equal(distinct.matches.get('host0')?.id, 'cli1')
  assert.equal(distinct.matches.get('host1')?.id, 'cli0')
})

test('sem carimbo de atividade, renovar a lista não simula atividade nova', async () => {
  let now = 1000
  const get = cachedCliAgents(async () => ({ agents: [{ ...old, updatedAt: undefined }] }), () => {}, () => now)
  const first = (await get()).agents[0]!
  now += 5000
  assert.equal((await get()).agents[0]!.updatedAt, first.updatedAt)
})
