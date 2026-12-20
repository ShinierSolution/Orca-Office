import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { setTimeout as delay } from 'node:timers/promises'
import { activateOffice, deactivate, type BotDeps } from './worker'
import { archivedIndex } from './orca-cli'
import type { OrcaWorkerApi } from 'orca/worker'

const working = { state: 'working', unread: false, terminalCount: 1, lastActivityAt: 1 }
const HOME = '/h'

function fixture(extraStorage: Record<string, never> = {}) {
  return mockHost({
    storage: { 'office.roomSlots': [['folder:bw', 4]], ...extraStorage },
    results: {
      'project.list': { projects: [{ id: 'p1', name: 'Projeto', kind: 'git', path: '/p1', hostId: 'local' }], truncated: false },
      'workspace.list': { workspaces: [
        { id: 'w1', kind: 'worktree', path: '/p1', hostId: 'local', projectId: 'p1', name: 'Mesa', branch: 'main', status: working },
        { id: 'folder:bw', kind: 'folder', path: `${HOME}/.orca/bots/robo`, hostId: 'local', projectId: null, name: 'Robô', branch: null, status: working },
      ], truncated: false },
      'terminal.list': { terminals: [{ id: 't1' }], truncated: false },
      'agents.list': { agents: [{ terminalId: 't1', title: 'Codex', agent: 'codex', state: 'working', stateStartedAt: 1 }] },
      'terminal.focus': { focused: true },
      'workspace.open': { opened: true },
    },
  })
}

function deps(links: Map<string, string> | undefined): BotDeps {
  return {
    home: HOME,
    list: async () => [{ id: 'b1', name: 'Robô', state: 'idle' }],
    links: async () => links,
    metas: async () => [{ id: 'b1', folder: 'robo', avatar: 'mascot:K2' }],
  }
}

async function mount(botDeps: BotDeps, host = fixture()) {
  const worker = await mountWorker({
    default: (orca: OrcaWorkerApi) => activateOffice(orca, async () => archivedIndex([]), undefined, undefined, undefined, botDeps),
    deactivate,
  }, { host })
  return { worker, host }
}

async function snapshotWithBot(worker: Awaited<ReturnType<typeof mount>>['worker'], tries = 50) {
  let state = await worker.request('office.snapshot')
  for (let i = 0; i < tries && !state.bots.length; i++) {
    await delay(20)
    state = await worker.request('office.snapshot')
  }
  return state
}

test('pasta de bot não vira sala, mesa nem agente e o slot fantasma é limpo', async () => {
  const { worker, host } = await mount(deps(undefined))
  try {
    const state = await snapshotWithBot(worker)
    assert.deepEqual(state.rooms.map((room) => room.id), ['p1'])
    assert.deepEqual(state.desks.map((desk) => desk.id), ['w1'])
    assert.equal(state.agents.every((agent) => agent.deskId === 'w1'), true)
    assert.equal(JSON.stringify(host.data().storage['office.roomSlots']).includes('folder:bw'), false)
  } finally {
    await worker.deactivate()
  }
})

test('bot vinculado a projeto com sala aberta fica nessa sala e traz workspaceId e avatar', async () => {
  const { worker } = await mount(deps(new Map([['b1', 'repo:p1']])))
  try {
    const [bot] = (await snapshotWithBot(worker)).bots
    assert.equal(bot.roomId, 'p1')
    assert.equal(bot.workspaceId, 'folder:bw')
    assert.equal(bot.avatar, 'mascot:K2')
    assert.equal(bot.roomOverride, undefined)
  } finally {
    await worker.deactivate()
  }
})

test('bot sem vínculo, ou com leitor do banco indisponível, fica na Sala do Chefe', async () => {
  for (const links of [undefined, new Map<string, string>()]) {
    const { worker } = await mount(deps(links))
    try {
      assert.equal((await snapshotWithBot(worker)).bots[0].roomId, '@chief')
    } finally {
      await worker.deactivate()
    }
  }
})

test('office.botOverride.set grava, reflete no snapshot e limpa com null', async () => {
  const { worker, host } = await mount(deps(undefined))
  try {
    await snapshotWithBot(worker)
    assert.deepEqual(await worker.request('office.botOverride.set', { botId: 'b1', roomId: 'p1' }), { ok: true, roomId: 'p1' })
    let [bot] = (await worker.request('office.snapshot')).bots
    assert.equal(bot.roomId, 'p1')
    assert.equal(bot.roomOverride, true)
    assert.deepEqual(host.data().storage['office.botOverrides.v1'], { b1: 'p1' })
    assert.deepEqual(await worker.request('office.botOverride.set', { botId: 'b1', roomId: null }), { ok: true })
    ;[bot] = (await worker.request('office.snapshot')).bots
    assert.equal(bot.roomId, '@chief')
    assert.equal(bot.roomOverride, undefined)
    assert.equal(host.data().storage['office.botOverrides.v1'], undefined)
  } finally {
    await worker.deactivate()
  }
})

test('office.botOverride.set recusa bot ou sala desconhecidos e entradas inválidas', async () => {
  const { worker } = await mount(deps(undefined))
  try {
    await snapshotWithBot(worker)
    assert.deepEqual(await worker.request('office.botOverride.set', { botId: 'nope', roomId: 'p1' }), { ok: false })
    assert.deepEqual(await worker.request('office.botOverride.set', { botId: 'b1', roomId: 'sumiu' }), { ok: false })
    assert.deepEqual(await worker.request('office.botOverride.set', { botId: 7, roomId: 'p1' } as never), { ok: false })
  } finally {
    await worker.deactivate()
  }
})

test('office.focus com botId abre o workspace do bot e recusa bot desconhecido', async () => {
  const { worker, host } = await mount(deps(undefined))
  try {
    await snapshotWithBot(worker)
    assert.deepEqual(await worker.request('office.focus', { botId: 'b1' }), { ok: true })
    assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'folder:bw' }])
    assert.deepEqual(await worker.request('office.focus', { botId: 'nope' }), { ok: false })
  } finally {
    await worker.deactivate()
  }
})
