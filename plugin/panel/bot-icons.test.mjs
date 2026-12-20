import assert from 'node:assert/strict';
import test from 'node:test';
import botIcons from './bot-icons.js';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jqFkAAAAASUVORK5CYII=';
const memory = () => {
  const data = new Map();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
};
const orcaMemory = () => {
  const data = new Map();
  return { data, get: async (k) => data.get(k) ?? null, set: async (k, v) => { data.set(k, v); }, delete: async (k) => { data.delete(k); } };
};

test('normalizeImage aceita raster pequeno e recusa SVG, texto e imagens acima de 128 KiB', () => {
  assert.equal(botIcons.normalizeImage(png), png);
  assert.equal(botIcons.normalizeImage('data:image/svg+xml;base64,PHN2Zz4='), undefined);
  assert.equal(botIcons.normalizeImage('https://exemplo.test/a.png'), undefined);
  assert.equal(botIcons.normalizeImage(42), undefined);
  assert.equal(botIcons.normalizeImage('data:image/png;base64,' + 'A'.repeat(botIcons.MAX_IMAGE_BYTES)), undefined);
});

test('mascotStyle é determinístico, tem cor hex e usa o código como emblema', () => {
  assert.deepEqual(botIcons.mascotStyle('K2'), botIcons.mascotStyle('K2'));
  assert.match(botIcons.mascotStyle('K2').color, /^#[0-9a-f]{6}$/);
  assert.equal(botIcons.mascotStyle('k2').label, 'K2');
  assert.notEqual(botIcons.mascotStyle('K2').color, botIcons.mascotStyle('Z9').color);
});

test('describe: ícone próprio vence o do Orca; mascote vira emblema; sem nada usa a inicial do nome', () => {
  assert.deepEqual(botIcons.describe({ name: 'Nina', override: png, remote: { kind: 'emoji', emoji: '🤖' } }), { kind: 'image', src: png });
  assert.deepEqual(botIcons.describe({ name: 'Nina', remote: { src: png } }), { kind: 'image', src: png });
  assert.deepEqual(botIcons.describe({ name: 'Nina', remote: { kind: 'emoji', emoji: '🤖' } }), { kind: 'emoji', emoji: '🤖' });
  assert.equal(botIcons.describe({ name: 'Nina', remote: { kind: 'mascot', code: 'K2' } }).label, 'K2');
  assert.deepEqual(botIcons.describe({ name: 'nina' }), { kind: 'emblem', color: botIcons.mascotStyle('nina').color, label: 'N' });
});

test('store grava o ícone próprio no espelho local e no armazenamento do Orca e remove com null', async () => {
  const localStorage = memory(), orcaStorage = orcaMemory();
  const store = botIcons.createStore({ orcaStorage, localStorage, request: async () => ({ none: true }) });
  await store.setOverride('b1', png);
  assert.equal(store.overrideFor('b1'), png);
  assert.deepEqual(JSON.parse(localStorage.data.get('office.botIcons.v1')), { b1: png });
  assert.deepEqual(orcaStorage.data.get('office.botIcons.v1'), { b1: png });
  await store.setOverride('b1', null);
  assert.equal(store.overrideFor('b1'), undefined);
  assert.equal(localStorage.data.has('office.botIcons.v1'), false);
  assert.equal(orcaStorage.data.has('office.botIcons.v1'), false);
  await assert.rejects(() => store.setOverride('b1', 'data:image/svg+xml;base64,PHN2Zz4='));
});

test('initSync lê o espelho local e syncFromOrca traz o que está no Orca', async () => {
  const localStorage = memory(), orcaStorage = orcaMemory();
  localStorage.setItem('office.botIcons.v1', JSON.stringify({ a: png, __proto__: png, b: 'nao-imagem' }));
  const store = botIcons.createStore({ orcaStorage, localStorage, request: async () => ({ none: true }) });
  store.initSync();
  assert.equal(store.overrideFor('a'), png);
  assert.equal(store.overrideFor('b'), undefined);
  orcaStorage.data.set('office.botIcons.v1', { c: png });
  await store.syncFromOrca();
  assert.equal(store.overrideFor('c'), png);
  assert.equal(store.overrideFor('a'), undefined);
});

test('visualFor pede o ícone ao worker uma única vez por bot e atualiza quando a resposta chega', async () => {
  let calls = 0;
  const store = botIcons.createStore({ localStorage: memory(), request: async (name, input) => {
    calls++;
    assert.equal(name, 'office.botIcon');
    assert.deepEqual(input, { botId: 'b1' });
    return { kind: 'mascot', code: 'K2' };
  } });
  assert.equal(store.visualFor({ id: 'b1', name: 'Nina' }).kind, 'emblem');
  assert.equal(store.visualFor({ id: 'b1', name: 'Nina' }).kind, 'emblem');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(store.visualFor({ id: 'b1', name: 'Nina' }).label, 'K2');
  assert.equal(calls, 1);
});

test('falha ao pedir o ícone não derruba nem repete a requisição a cada quadro', async () => {
  let calls = 0;
  const store = botIcons.createStore({ localStorage: memory(), request: async () => { calls++; throw new Error('indisponível'); } });
  store.visualFor({ id: 'b1', name: 'Nina' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  store.visualFor({ id: 'b1', name: 'Nina' });
  assert.equal(calls, 1);
});
