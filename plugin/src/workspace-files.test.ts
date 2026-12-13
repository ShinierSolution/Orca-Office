import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { safeRelative, workspaceFiles } from './workspace-files'
import { activateOffice, deactivate } from './worker'

test('rejeita traversal, NUL, caminhos absolutos e nomes longos', () => {
  for (const path of ['../x', '/etc', 'a/../../b', 'x\u0000y', 'C:/Windows', '\\\\wsl$\\home', 'x'.repeat(1025)]) {
    assert.equal(safeRelative(path), false)
  }
  assert.equal(safeRelative('pasta/arquivo.txt'), true)
})

test('limita à raiz real, omite ocultos, ordena pastas antes de arquivos e trunca', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'shinier-files-'))
  try {
    const root = join(tmp, 'root')
    const outside = join(tmp, 'outside')
    await mkdir(root)
    await mkdir(outside)
    await writeFile(join(outside, 'other.txt'), '')
    await mkdir(join(root, 'z-folder'))
    await mkdir(join(root, 'node_modules'))
    await mkdir(join(root, '.git'))
    await writeFile(join(root, '.env.example'), '')
    await writeFile(join(root, 'a.txt'), '')
    await symlink(outside, join(root, 'escape'))
    await symlink(join(outside, 'other.txt'), join(root, 'outside.txt'))
    await symlink(join(root, 'a.txt'), join(root, 'inside.txt'))
    const files = workspaceFiles((id) => ({ path: root, hostId: id === 'remote' ? 'ssh:test' : 'local' }), async () => true)
    assert.deepEqual((await files.list('desk', '')).entries, [
      { name: 'z-folder', kind: 'dir' }, { name: 'a.txt', kind: 'file' }, { name: 'inside.txt', kind: 'file' },
    ])
    assert.ok((await files.list('desk', '', true)).entries.some((row) => row.name === '.env.example'))
    assert.ok((await files.list('desk', 'escape')).error)
    assert.equal((await files.open('desk', 'outside.txt')).ok, false)
    assert.equal((await files.list('remote', '')).unavailable, true)
    const many = join(root, 'many')
    await mkdir(many)
    for (let i = 1; i <= 310; i++) await writeFile(join(many, `item-${i}.txt`), '')
    const page = await files.list('desk', 'many')
    assert.equal(page.entries.length, 300)
    assert.equal(page.total, 310)
    assert.equal(page.truncated, true)
    assert.equal(page.entries.at(-1)?.name, 'item-300.txt')
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('handler abre arquivo relativo pelo editor.open da Host API', async () => {
  const root = await mkdtemp(join(tmpdir(), 'shinier-editor-'))
  try {
    await writeFile(join(root, 'guia.txt'), '')
    const host = mockHost({ results: {
      'project.list': { projects: [], truncated: false },
      'workspace.list': { workspaces: [{ id: 'w', kind: 'folder', path: root, name: 'Pasta', branch: null, hostId: 'local' }], truncated: false },
      'terminal.list': { terminals: [], truncated: false },
      'agents.list': { agents: [] },
      'editor.open': { opened: true },
    } })
    const worker = await mountWorker({ default: (orca) => activateOffice(orca, async () => () => false), deactivate }, { host })
    try {
      const listing = await worker.request('office.fs.list', { deskId: 'w' })
      assert.deepEqual(listing.entries, [{ name: 'guia.txt', kind: 'file' }])
      assert.deepEqual(await worker.request('office.file.open', { deskId: 'w', path: 'guia.txt' }), { ok: true })
      assert.equal((await worker.request('office.file.open', { deskId: 'w', path: '../guia.txt' })).ok, false)
      assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'w', path: 'guia.txt' }])
    } finally {
      await worker.deactivate()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
