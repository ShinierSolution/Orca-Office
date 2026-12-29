import assert from 'node:assert/strict';
import test from 'node:test';
import './view-mode.js';

const { STORAGE_KEY, normalizeMode, createStore, detectWebGL } = globalThis.officeViewMode;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
    dump: () => Object.fromEntries(data),
  };
}

function orcaMemory(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    async get(key) { return data.get(key) ?? null; },
    async set(key, value) { data.set(key, value); },
    async delete(key) { data.delete(key); },
    dump: () => Object.fromEntries(data),
  };
}

const brokenLocal = {
  getItem() { throw new Error('bloqueado'); },
  setItem() { throw new Error('bloqueado'); },
  removeItem() { throw new Error('bloqueado'); },
};
const brokenOrca = {
  async get() { throw new Error('indisponível'); },
  async set() { throw new Error('indisponível'); },
  async delete() { throw new Error('indisponível'); },
};

test('uses the documented key and accepts only 2d or 3d', () => {
  assert.equal(STORAGE_KEY, 'office.viewMode.v1');
  assert.equal(normalizeMode('3d'), '3d');
  assert.equal(normalizeMode('2d'), '2d');
  for (const bad of [undefined, null, '', '4d', 3, true, {}, ['3d']]) assert.equal(normalizeMode(bad), '2d');
});

test('starts in 2d and restores the local mirror synchronously', () => {
  assert.equal(createStore().get(), '2d');
  const store = createStore({ localStorage: memoryStorage({ [STORAGE_KEY]: '3d' }) });
  assert.equal(store.initSync(), '3d');
  assert.equal(store.get(), '3d');
  assert.equal(createStore({ localStorage: memoryStorage({ [STORAGE_KEY]: 'lixo' }) }).initSync(), '2d');
});

test('set persists to both storages, including the way back to 2d', async () => {
  const localStorage = memoryStorage();
  const orcaStorage = orcaMemory();
  const store = createStore({ localStorage, orcaStorage });
  assert.equal(await store.set('3d'), '3d');
  assert.deepEqual(localStorage.dump(), { [STORAGE_KEY]: '3d' });
  assert.deepEqual(orcaStorage.dump(), { [STORAGE_KEY]: '3d' });
  assert.equal(await store.set('2d'), '2d');
  assert.equal(createStore({ localStorage }).initSync(), '2d');
  assert.equal(await createStore({ orcaStorage }).syncFromOrca(), '2d');
});

test('Orca storage wins over the mirror and refreshes it', async () => {
  const localStorage = memoryStorage({ [STORAGE_KEY]: '2d' });
  const store = createStore({ localStorage, orcaStorage: orcaMemory({ [STORAGE_KEY]: '3d' }) });
  store.initSync();
  assert.equal(await store.syncFromOrca(), '3d');
  assert.deepEqual(localStorage.dump(), { [STORAGE_KEY]: '3d' });
});

test('a local choice is copied to an empty Orca storage', async () => {
  const orcaStorage = orcaMemory();
  const store = createStore({ localStorage: memoryStorage({ [STORAGE_KEY]: '3d' }), orcaStorage });
  store.initSync();
  assert.equal(await store.syncFromOrca(), '3d');
  assert.deepEqual(orcaStorage.dump(), { [STORAGE_KEY]: '3d' });
});

test('broken storages never throw and keep the mode in memory', async () => {
  const store = createStore({ localStorage: brokenLocal, orcaStorage: brokenOrca });
  assert.equal(store.initSync(), '2d');
  assert.equal(await store.syncFromOrca(), '2d');
  assert.equal(await store.set('3d'), '3d');
  assert.equal(await store.syncFromOrca(), '3d');
  assert.equal(store.get(), '3d');
});

test('a click made while Orca storage is loading is not undone', async () => {
  let release;
  const orcaStorage = { get: () => new Promise((resolve) => { release = resolve; }), async set() {} };
  const store = createStore({ orcaStorage });
  const syncing = store.syncFromOrca();
  await store.set('3d');
  release('2d');
  assert.equal(await syncing, '3d');
  assert.equal(store.get(), '3d');
});

test('onChange fires once per real change, before persistence finishes', async () => {
  const seen = [];
  const store = createStore({
    localStorage: memoryStorage({ [STORAGE_KEY]: '3d' }),
    orcaStorage: orcaMemory({ [STORAGE_KEY]: '2d' }),
    onChange: (mode) => seen.push(mode),
  });
  store.initSync();
  store.initSync();
  await store.syncFromOrca();
  const saving = store.set('3d');
  assert.deepEqual(seen, ['3d', '2d', '3d']);
  await saving;
  await store.set('3d');
  assert.deepEqual(seen, ['3d', '2d', '3d']);
});

test('detectWebGL is false without a DOM and never throws', () => {
  assert.equal(detectWebGL(), false);
  assert.equal(detectWebGL(null), false);
  const view = { WebGL2RenderingContext: class {} };
  const doc = (getContext, defaultView = view) => ({ defaultView, createElement: () => ({ getContext }) });
  assert.equal(detectWebGL(doc(() => ({}))), true);
  assert.equal(detectWebGL(doc((kind) => (kind === 'webgl' ? {} : null), { WebGLRenderingContext: class {} })), true);
  assert.equal(detectWebGL(doc(() => null)), false);
  assert.equal(detectWebGL(doc(() => ({}), {})), false);
  assert.equal(detectWebGL(doc(() => { throw new Error('GPU bloqueada'); })), false);
});
