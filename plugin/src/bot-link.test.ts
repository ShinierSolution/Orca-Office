import { assert, test } from 'orca/testing'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readBotLinks } from './bot-link'

async function makeDb(payload: string | undefined): Promise<string> {
  const { DatabaseSync } = await import('node:sqlite')
  const dir = mkdtempSync(join(tmpdir(), 'bot-link-'))
  const path = join(dir, 'profile-state.db')
  const db = new DatabaseSync(path)
  db.exec('create table profile_state_documents (domain text primary key not null, payload text not null, domain_version integer not null, revision integer not null, updated_at integer not null, content_hash text not null)')
  if (payload !== undefined) {
    db.prepare("insert into profile_state_documents values ('bots', ?, 1, 1, 0, 'x')").run(payload)
  }
  db.close()
  return path
}

test('lê o mapa botId → projectId do domínio bots', async () => {
  const path = await makeDb(JSON.stringify([{ id: 'b1', projectId: 'repo:p1' }, { id: 'b2' }]))
  const links = await readBotLinks(path)
  assert.deepEqual([...(links ?? [])], [['b1', 'repo:p1']])
})

test('arquivo inexistente devolve undefined', async () => {
  assert.equal(await readBotLinks(join(tmpdir(), 'nao-existe-bot-link.db')), undefined)
})

test('arquivo que não é SQLite devolve undefined', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-link-'))
  const path = join(dir, 'lixo.db')
  writeFileSync(path, 'isto não é um banco')
  assert.equal(await readBotLinks(path), undefined)
})

test('domínio bots ausente devolve undefined', async () => {
  assert.equal(await readBotLinks(await makeDb(undefined)), undefined)
})

test('payload que não é JSON ou não é array devolve undefined', async () => {
  assert.equal(await readBotLinks(await makeDb('{{{')), undefined)
  assert.equal(await readBotLinks(await makeDb('{"id":"b1","projectId":"repo:p1"}')), undefined)
})

test('ignora entradas sem id string e projectId vazio ou inválido', async () => {
  const path = await makeDb(JSON.stringify([
    { projectId: 'repo:p0' }, { id: 7, projectId: 'repo:p7' }, { id: 'b3', projectId: '' },
    { id: 'b4', projectId: 9 }, { id: 'b5', projectId: 'repo:p5' },
  ]))
  assert.deepEqual([...(await readBotLinks(path) ?? [])], [['b5', 'repo:p5']])
})
