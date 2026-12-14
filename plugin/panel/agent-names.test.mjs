import assert from 'node:assert/strict';
import test from 'node:test';
import './agent-names.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

test('nome fixo substitui título do chat e respeita truncamento por zoom', () => {
  const { createStore, MAX_NAME_LENGTH } = globalThis.officeAgentNames;
  const store = createStore({ localStorage: memoryStorage() });
  const unnamedChat = { id: 'c1', kind: 'chat', provider: 'claude' };
  const namedChat = { id: 'c2', kind: 'chat', title: 'Título longo do chat', customName: 'Arquiteto de APIs', provider: 'claude' };

  assert.equal(store.labelFor(unnamedChat), 'Chat sem título');
  assert.equal(store.displayTitleFor(unnamedChat, 1), 'Chat sem título');
  assert.equal(store.labelFor({ id: 't1', kind: 'terminal', provider: 'codex' }), 'codex');

  // Sem bridge, usa espelho local; testamos também via setName
  assert.equal(store.displayTitleFor({ ...namedChat, customName: undefined }, 1), 'Título longo…');
  assert.equal(store.displayTitleFor({ ...namedChat, customName: undefined }, 1.5), 'Título longo do ch…');
  assert.equal(MAX_NAME_LENGTH, 60);
});

test('modo demonstração persiste e remove nome fixo no localStorage', async () => {
  const { createStore, STORAGE_KEY } = globalThis.officeAgentNames;
  const local = memoryStorage();
  let changes = 0;
  const store = createStore({ localStorage: local, onChange: () => { changes++; } });
  const agent = { id: 'a1', identity: 'orca_session_id:s1', kind: 'chat', title: 'Chat original', provider: 'claude' };

  const setResult = await store.setName(agent, '  Guardiao   de   Dados  ');
  assert.deepEqual(setResult, { ok: true, customName: 'Guardiao de Dados' });
  assert.equal(store.hasCustomName(agent), true);
  assert.equal(store.labelFor(agent), 'Guardiao de Dados');
  assert.equal(store.displayTitleFor(agent, 1), 'Guardiao de…');
  assert.equal(store.displayTitleFor(agent, 1.5), 'Guardiao de Dados');
  assert.ok(changes >= 1);

  // Recarregando em outra instância lê do localStorage
  const reloaded = createStore({ localStorage: local });
  assert.equal(reloaded.labelFor(agent), 'Guardiao de Dados');

  const cleared = await store.setName(agent, '   ');
  assert.deepEqual(cleared, { ok: true, customName: undefined });
  assert.equal(store.hasCustomName(agent), false);
  assert.equal(store.labelFor(agent), 'Chat original');
  assert.equal(local.getItem(STORAGE_KEY), null);
});

test('modo ao vivo envia RPC office.agentName.set, sincroniza snapshot e reverte em falha', async () => {
  const { createStore } = globalThis.officeAgentNames;
  const local = memoryStorage();
  const requests = [];
  let response = { ok: true, key: 's-live', customName: 'Operador' };
  let shouldThrow = false;
  let changes = 0;

  const store = createStore({
    localStorage: local,
    onChange: () => { changes++; },
    bridge: {
      async request(method, input) {
        requests.push([method, input]);
        if (shouldThrow) throw new Error('falha');
        return response;
      },
    },
  });

  const agent = { id: 't-live', identity: 'orca_session_id:s-live', kind: 'chat', title: 'Original', provider: 'claude' };

  const okRes = await store.setName(agent, 'Operador');
  assert.deepEqual(okRes, { ok: true, customName: 'Operador' });
  assert.deepEqual(requests[0], ['office.agentName.set', { agentId: 't-live', identity: 'orca_session_id:s-live', name: 'Operador' }]);
  assert.equal(store.labelFor(agent), 'Operador');

  // Snapshot confirma nome e depois outra mudança externa o altera e depois limpa
  store.syncSnapshot([{ ...agent, customName: 'Operador' }]);
  assert.equal(store.labelFor(agent), 'Operador');
  store.syncSnapshot([{ ...agent, customName: 'Outro Nome' }]);
  assert.equal(store.labelFor({ ...agent, customName: 'Outro Nome' }), 'Outro Nome');
  store.syncSnapshot([{ ...agent, customName: undefined }]);
  assert.equal(store.hasCustomName({ ...agent, customName: undefined }), false);
  assert.equal(store.labelFor({ ...agent, customName: undefined }), 'Original');

  // Falha no RPC reverte otimismo
  shouldThrow = true;
  const prevChanges = changes;
  const failRes = await store.setName({ ...agent, customName: 'Outro Nome' }, 'Tentativa');
  assert.equal(failRes.ok, false);
  assert.ok(failRes.error);
  assert.ok(changes >= prevChanges + 2);
  assert.equal(store.labelFor({ ...agent, customName: 'Outro Nome' }), 'Outro Nome');

  // Resposta { ok: false } também reverte
  shouldThrow = false;
  response = { ok: false };
  const rejectRes = await store.setName({ ...agent, customName: 'Outro Nome' }, null);
  assert.equal(rejectRes.ok, false);
  assert.equal(store.labelFor({ ...agent, customName: 'Outro Nome' }), 'Outro Nome');
});
