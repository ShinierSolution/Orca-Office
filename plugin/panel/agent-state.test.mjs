import assert from 'node:assert/strict';
import test from 'node:test';
import './agent-state.js';

const { next, chiefOrder } = globalThis.officeAgentState;

test('working stays at the desk, waiting and blocked head to the chief', () => {
  assert.equal(next(undefined, { state: 'working' }, 0, 0).location, 'desk');
  for (const state of ['waiting', 'blocked']) assert.equal(next(undefined, { state }, 0, 0).location, 'chief');
});

test('crosses three minutes once, stays asleep through jitter and wakes on work', () => {
  const idle = next(undefined, { state: 'idle', stateSince: 1_000 }, 180_999, 180_999);
  assert.equal(idle.location, 'desk');
  const asleep = next(idle, { state: 'done', stateSince: 170_000 }, 181_000, 181_000);
  assert.equal(asleep.location, 'apartment');
  assert.equal(next(asleep, { state: 'idle', stateSince: 182_000 }, 182_001, 182_001).location, 'apartment');
  const working = next(asleep, { state: 'working' }, 183_000, 183_000);
  assert.equal(working.location, 'desk');
  assert.equal(next(working, { state: 'idle' }, 184_000, 184_000).location, 'desk');
});

test('pergunta mantém o agente com o Chefe mesmo após descanso ou leitura', () => {
  const now = 600000;
  const agent = { state: 'done', awaiting: { question: 'Posso?' } };
  assert.deepEqual(next(undefined, agent, now, now), { location: 'chief' });
  const asleep = next(undefined, { state: 'done', stateSince: 0 }, now, now);
  assert.equal(asleep.location, 'apartment');
  for (const previous of [undefined, asleep]) {
    assert.deepEqual(next(previous, { ...agent, stateSince: 0, unread: false }, now, now), { location: 'chief' });
  }
  assert.equal(next(undefined, { state: 'done' }, now, now).location, 'desk');
  assert.equal(next(undefined, { state: 'waiting' }, now, now).location, 'chief');
});

test('fila do Chefe preserva chegada, desempata por id e avança sem buracos', () => {
  const rows = ['e','d','a','c','b'].map(id=>({id,since:id==='e'?10:20}));
  const first = chiefOrder([], rows);
  assert.deepEqual(first,['e','a','b','c','d']);
  assert.deepEqual(chiefOrder(first,[{id:'z',since:0}, ...rows.filter(a=>a.id!=='a')]),['e','b','c','d','z']);
  assert.deepEqual(chiefOrder(first,[]),[]);
});

test('ordem elimina IDs duplicados usando a primeira chegada', () => {
  assert.deepEqual(chiefOrder([], [{id:'a',since:1},{id:'b',since:2},{id:'a',since:3}]), ['a','b']);
});
test('reordenar a entrada preserva a fila e quem retorna vai ao fim', () => {
  const rows = ['a','b','c'].map((id,since)=>({id,since}));
  const prior = chiefOrder([],rows);
  assert.deepEqual(chiefOrder(prior,[...rows].reverse()),prior);
  const left = chiefOrder(prior,rows.slice(1));
  assert.deepEqual(chiefOrder(left,rows),['b','c','a']);
});
