import { assert, test } from 'orca/testing'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPopoutServer, launchAppWindow, resolvePanelDir } from './popout-server'

async function withPanelFixture(run: (panelDir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'shinier-popout-'))
  try {
    await mkdir(join(dir, 'brand'), { recursive: true })
    await mkdir(join(dir, 'vendor', 'office-3d-src'), { recursive: true })
    await writeFile(join(dir, 'index.html'), '<!doctype html><title>Shinier Office</title>')
    await writeFile(join(dir, 'office.js'), 'console.log("ok")')
    await writeFile(join(dir, 'office.test.mjs'), '/* secret test */')
    await writeFile(join(dir, 'vendor', 'office-3d-src', 'secret.ts'), 'export const x = 1')
    await writeFile(join(dir, 'brand', 'logo.png'), Buffer.from([137, 80, 78, 71]))
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('resolvePanelDir finds the directory containing index.html', async () => {
  await withPanelFixture(async (panelDir) => {
    const found = resolvePanelDir([join(panelDir, 'missing'), panelDir])
    assert.equal(found, panelDir)
    assert.equal(resolvePanelDir([join(panelDir, 'missing')]), null)
  })
})

test('popout server enforces token, serves static files, blocks traversal and test/source files', async () => {
  await withPanelFixture(async (panelDir) => {
    const store = new Map<string, unknown>([['office.viewMode.v1', '3d']])
    const rpcCalls: Array<{ name: string; input: unknown }> = []
    let latest: unknown = { rev: 1, rooms: [], desks: [], agents: [], bots: [] }

    const server = createPopoutServer({
      panelDir,
      getLastState: () => latest,
      handleRequest: async (name, input) => {
        rpcCalls.push({ name, input })
        if (name === 'office.focus') return { ok: true }
        throw Object.assign(new Error('unknown'), { code: 'unknown_method' })
      },
      storage: {
        get: async (key) => (store.has(key) ? (store.get(key) as never) : null),
        set: async (key, value) => { store.set(key, value) },
        delete: async (key) => { store.delete(key) },
      },
      launch: () => true,
    })

    try {
      const opened = await server.open({ maximize: false })
      assert.equal(opened.ok, true)
      assert.equal(opened.launched, true)
      assert.match(opened.url ?? '', /^http:\/\/127\.0\.0\.1:\d+\/p\/[A-Za-z0-9_-]+\/$/)

      const base = opened.url!
      const origin = new URL(base).origin

      // Sem token ou token errado -> 403
      const wrongToken = await fetch(`${origin}/p/wrong-token/`)
      assert.equal(wrongToken.status, 403)
      const rootHit = await fetch(`${origin}/`)
      assert.equal(rootHit.status, 403)

      // Arquivos permitidos -> 200 com headers seguros
      const htmlRes = await fetch(base)
      assert.equal(htmlRes.status, 200)
      assert.match(htmlRes.headers.get('content-type') ?? '', /text\/html/)
      assert.equal(htmlRes.headers.get('cache-control'), 'no-store')
      assert.match(await htmlRes.text(), /Shinier Office/)

      const pngRes = await fetch(`${base}brand/logo.png`)
      assert.equal(pngRes.status, 200)
      assert.equal(pngRes.headers.get('content-type'), 'image/png')

      // Arquivos bloqueados (testes, fonte TS, traversal) -> 403/404
      assert.equal((await fetch(`${base}office.test.mjs`)).status, 403)
      assert.equal((await fetch(`${base}vendor/office-3d-src/secret.ts`)).status, 403)
      assert.equal((await fetch(`${base}..%2F..%2Fetc%2Fpasswd`)).status, 403)

      // RPC exige header X-Office-Popout: 1 e Origin compatível
      const noHeader = await fetch(`${base}api/rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'office.focus', input: { agentId: 'a1' } }),
      })
      assert.equal(noHeader.status, 403)

      const badOrigin = await fetch(`${base}api/rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Office-Popout': '1', Origin: 'https://evil.example' },
        body: JSON.stringify({ name: 'office.focus', input: { agentId: 'a1' } }),
      })
      assert.equal(badOrigin.status, 403)

      const okRpc = await fetch(`${base}api/rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Office-Popout': '1', Origin: origin },
        body: JSON.stringify({ name: 'office.focus', input: { agentId: 'a1' } }),
      })
      assert.equal(okRpc.status, 200)
      assert.deepEqual(await okRpc.json(), { output: { ok: true } })
      assert.deepEqual(rpcCalls, [{ name: 'office.focus', input: { agentId: 'a1' } }])

      // Storage get / set / delete
      const getRes = await fetch(`${base}api/storage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Office-Popout': '1' },
        body: JSON.stringify({ op: 'get', key: 'office.viewMode.v1' }),
      })
      assert.equal(getRes.status, 200)
      assert.deepEqual(await getRes.json(), { value: '3d' })

      const setRes = await fetch(`${base}api/storage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Office-Popout': '1' },
        body: JSON.stringify({ op: 'set', key: 'office.viewMode.v1', value: '2d' }),
      })
      assert.equal(setRes.status, 200)
      assert.equal(store.get('office.viewMode.v1'), '2d')

      const delRes = await fetch(`${base}api/storage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Office-Popout': '1' },
        body: JSON.stringify({ op: 'delete', key: 'office.viewMode.v1' }),
      })
      assert.equal(delRes.status, 200)
      assert.equal(store.has('office.viewMode.v1'), false)

      // SSE entrega último snapshot imediatamente e novos broadcasts
      const controller = new AbortController()
      const sseRes = await fetch(`${base}events`, { signal: controller.signal })
      assert.equal(sseRes.status, 200)
      assert.match(sseRes.headers.get('content-type') ?? '', /text\/event-stream/)
      const reader = sseRes.body!.getReader()
      const decoder = new TextDecoder()

      let buffer = ''
      const readUntil = async (needle: string) => {
        while (!buffer.includes(needle)) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
        }
      }
      await readUntil('"rev":1')
      assert.match(buffer, /event: office\.state/)

      latest = { rev: 2, rooms: [], desks: [], agents: [], bots: [] }
      server.broadcast('office.state', latest)
      await readUntil('"rev":2')
      assert.match(buffer, /"rev":2/)

      controller.abort()
    } finally {
      await server.close()
    }
  })
})

test('launchAppWindow uses --app with window-size or start-maximized on Linux and falls back cleanly', () => {
  const calls: Array<{ bin: string; args: string[] }> = []
  const launched = launchAppWindow('http://127.0.0.1:4321/p/abc/', {
    platform: 'linux',
    findBinary: (name) => (name === 'google-chrome' ? '/usr/bin/google-chrome' : null),
    spawnProcess: (bin, args) => {
      calls.push({ bin, args })
      return { unref() {} }
    },
  })
  assert.equal(launched, true)
  assert.deepEqual(calls[0], {
    bin: '/usr/bin/google-chrome',
    args: ['--app=http://127.0.0.1:4321/p/abc/', '--class=shinier-office', '--window-size=1440,900'],
  })

  launchAppWindow('http://127.0.0.1:4321/p/abc/', {
    platform: 'linux',
    maximize: true,
    findBinary: (name) => (name === 'chromium' ? '/usr/bin/chromium' : null),
    spawnProcess: (bin, args) => {
      calls.push({ bin, args })
      return { unref() {} }
    },
  })
  assert.deepEqual(calls[1], {
    bin: '/usr/bin/chromium',
    args: ['--app=http://127.0.0.1:4321/p/abc/', '--class=shinier-office', '--start-maximized'],
  })

  const missing = launchAppWindow('http://127.0.0.1:4321/p/abc/', {
    platform: 'linux',
    findBinary: () => null,
    spawnProcess: () => ({ unref() {} }),
  })
  assert.equal(missing, false)
})
