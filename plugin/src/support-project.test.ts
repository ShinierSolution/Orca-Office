import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { selectSupportProject } from './support-project'
import { activateOffice, deactivate } from './worker'
import { projectIcons } from './project-icons'
import officeLayout from '../panel/layout.js'

const choices = [{ id: 's', name: ' SÚPORTE ' }, { id: 'b', name: 'Projetos' }]

test('resolve nome com acento, respeita override e recupera vínculo removido', () => {
  assert.equal(selectSupportProject(choices)?.id, 's')
  assert.equal(selectSupportProject(choices, 'b')?.id, 'b')
  assert.equal(selectSupportProject(choices, 'repo:b')?.id, 'b')
  assert.equal(selectSupportProject(choices, 'removed')?.id, 's')
  assert.equal(selectSupportProject([choices[1]], 'removed'), undefined)
})

test('migra a sala antiga, mantém posição de suporte e redireciona mesas e agentes', async () => {
  const old = officeLayout.plan([{ id: 's', mesas: 1, ordemDeAbertura: 1 }, { id: 'b', mesas: 3, ordemDeAbertura: 2 }])
  const host = mockHost({
    storage: {
      'office.roomSlots': [['s', -1], ['b', 1]],
      'office.companyLayout.v1': JSON.parse(JSON.stringify(old)),
    },
    results: {
      'project.list': { projects: [
        { id: 's', kind: 'git', name: 'Nome antigo', path: '/s', hostId: 'local' },
        { id: 'b', kind: 'git', name: 'Projetos', path: '/b', hostId: 'local' },
      ], truncated: false },
      'workspace.list': { workspaces: [
        { id: 's-main', projectId: 's', kind: 'worktree', name: 'master', path: '/s', hostId: 'local', branch: 'master' },
        { id: 'b-main', projectId: 'b', kind: 'worktree', name: 'main', path: '/b', hostId: 'local', branch: 'main' },
      ], truncated: false },
      'terminal.list': ({ workspaceId }: { workspaceId: string }) => ({
        terminals: workspaceId === 's-main' ? [{ id: 'agent' }] : [], truncated: false,
      }),
      'agents.list': ({ workspaceId }: { workspaceId: string }) => ({
        agents: workspaceId === 's-main' ? [{ terminalId: 'agent', agent: 'codex', title: 'Suporte', state: 'working', stateStartedAt: 123 }] : [],
      }),
    },
  })
  const worker = await mountWorker({
    default: (orca) => activateOffice(orca, async () => () => false, projectIcons(async () => ({
      projects: [{ id: 'repo:s', displayName: 'SúpOrte' }],
    }))),
    deactivate,
  }, { host })
  try {
    const snapshot = await worker.request('office.snapshot')
    assert.equal(snapshot.linkedProject?.id, 's')
    assert.equal(host.data().storage.supportProjectId, 's')
    assert.equal(snapshot.rooms.find((room) => room.id === '@support')?.projectId, 's')
    assert.ok(!snapshot.rooms.some((room) => room.id === 's'))
    assert.ok(!snapshot.layout?.rooms.some((room) => room.id === 's'))
    assert.ok(!snapshot.layout?.corridors.some((link) => link.to === 's' || link.from === 's'))
    const room = snapshot.layout?.rooms.find((entry) => entry.id === '@support')
    assert.deepEqual([room?.x, room?.y], [old.rooms[1].x, old.rooms[1].y])
    assert.ok((room?.h ?? 0) > old.rooms[1].h)
    assert.equal(snapshot.desks.find((desk) => desk.id === 's-main')?.roomId, '@support')
    assert.equal(snapshot.agents[0].deskId, 's-main')

    assert.deepEqual(await worker.request('office.supportLink', { projectId: 'inexistente' }), { ok: false })
    assert.deepEqual(await worker.request('office.supportLink', { projectId: 'b' }), { ok: true })
    const updated = await worker.request('office.snapshot')
    assert.equal(updated.linkedProject?.id, 'b')
    assert.equal(host.data().storage.supportProjectId, 'b')
    assert.equal(updated.desks.find((desk) => desk.id === 'b-main')?.roomId, '@support')
    assert.equal(updated.desks.find((desk) => desk.id === 's-main')?.roomId, 's')
  } finally {
    await worker.deactivate()
  }
})
