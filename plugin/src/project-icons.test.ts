import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { lucideName, projectIcons, validateProjectIcon } from './project-icons'
import { activateOffice, deactivate } from './worker'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jqFkAAAAASUVORK5CYII='
const named = { id: 'repo:one', updatedAt: 1, displayName: 'Projeto', badgeColor: '#123456', repoIcon: { type: 'image', src: png } }
const hosted = { ...named, id: 'github:owner/project', sourceRepoIds: ['source-uuid'] }
const empty = { id: 'repo:no-icon', displayName: 'Vazio', badgeColor: 'url(...)' }

test('aceita data URI raster limitado e rejeita SVG, URL, base64 inválido e conteúdo disfarçado', () => {
  assert.equal(validateProjectIcon(png), png)
  for (const src of [
    'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', 'https://example.com/a.png',
    'data:image/png;base64,PHN2Zz4=', png + '$', png + 'AAAA', png + 'A'.repeat(1024 * 1024),
  ]) assert.equal(validateProjectIcon(src), undefined)
})

test('combina solicitações, usa TTL, revalida invalidação e preserva o último cache após falha', async () => {
  let count = 0
  let now = 0
  let fail = false
  const icons = projectIcons(async () => {
    count++
    if (fail) throw new Error('offline')
    return { projects: [named, empty, hosted] }
  }, () => now)
  const [image, absent] = await Promise.all([icons.get(named.id), icons.get(empty.id)])
  assert.deepEqual(image, { src: png, displayName: named.displayName, badgeColor: named.badgeColor })
  assert.deepEqual(absent, { none: true, displayName: empty.displayName })
  assert.equal(count, 1)
  assert.equal(await icons.get(named.id), image)
  assert.equal(await icons.get('one'), image)
  assert.deepEqual(await icons.get('source-uuid'), image)
  icons.invalidate()
  assert.equal(await icons.get(named.id), image)
  assert.equal(count, 2)
  now += 60001
  fail = true
  assert.equal(await icons.get(named.id), image)
  assert.equal(count, 3)
  await icons.get(named.id)
  assert.equal(count, 3)
})

test('handler entrega apenas um ícone e trata solicitações sem ícone ou projeto', async () => {
  const host = mockHost({
    results: { 'project.list': { projects: [], truncated: false }, 'workspace.list': { workspaces: [], truncated: false } },
  })
  const worker = await mountWorker({
    default: (orca) => activateOffice(orca, async () => () => false, projectIcons(async () => ({ projects: [named, empty, hosted] }))),
    deactivate,
  }, { host })
  try {
    assert.deepEqual(await worker.request('office.projectIcon', { projectId: '' }), { none: true })
    assert.deepEqual(await worker.request('office.projectIcon', { projectId: 'repo:missing' }), { none: true })
    assert.deepEqual(await worker.request('office.projectIcon', { projectId: empty.id }), { none: true, displayName: empty.displayName })
    const result = await worker.request('office.projectIcon', { projectId: named.id })
    assert.ok('src' in result && result.src === png)
    assert.equal(JSON.stringify(await worker.request('office.snapshot')).includes('data:image'), false)
  } finally {
    await worker.deactivate()
  }
})

test('normaliza nomes Lucide, inclusive sufixos numéricos, e rejeita entradas inseguras', () => {
  assert.equal(lucideName('Wrench'), 'wrench')
  assert.equal(lucideName('ChartBar'), 'chart-bar')
  assert.equal(lucideName('Rows3'), 'rows-3')
  assert.equal(lucideName('Axis3D'), 'axis-3d')
  assert.equal(lucideName('../x'), undefined)
  assert.equal(lucideName(''), undefined)
})

test('handler diferencia ícone Lucide, imagem, ausência e tipo inválido', async () => {
  const host = mockHost({ results: { 'project.list': { projects: [], truncated: false }, 'workspace.list': { workspaces: [], truncated: false } } })
  const worker = await mountWorker({
    default: (orca) => activateOffice(orca, async () => () => false, projectIcons(async () => ({ projects: [
      named,
      { id: 'lucide', repoIcon: { type: 'lucide', name: 'Wrench' }, badgeColor: '#ef4444' },
      { id: 'none', repoIcon: null },
      { id: 'other', repoIcon: { type: 'unknown', name: 'Wrench' } },
      { id: 'bad', repoIcon: { type: 'lucide', name: '../x' } },
    ] }))),
    deactivate,
  }, { host })
  try {
    assert.deepEqual(await worker.request('office.projectIcon', { projectId: 'lucide' }),
      { kind: 'lucide', name: 'wrench', badgeColor: '#ef4444' })
    assert.ok('src' in await worker.request('office.projectIcon', { projectId: named.id }))
    for (const projectId of ['none', 'other', 'bad']) {
      assert.deepEqual(await worker.request('office.projectIcon', { projectId }), { none: true })
    }
  } finally {
    await worker.deactivate()
  }
})
