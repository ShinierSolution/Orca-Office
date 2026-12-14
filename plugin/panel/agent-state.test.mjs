import assert from 'node:assert/strict';
import test from 'node:test';
import './agent-state.js';

const { next, chiefSeat } = globalThis.officeAgentState;

test('working stays at the desk, waiting and blocked head to the chief with four seats', () => {
  assert.equal(next(undefined, { state: 'working' }, 0, 0).location, 'desk');
  for (const state of ['waiting', 'blocked']) assert.equal(next(undefined, { state }, 0, 0).location, 'chief');
  assert.equal(chiefSeat(0).pose, 'wait');
  assert.equal(chiefSeat(3).pose, 'wait');
  assert.equal(chiefSeat(4).pose, 'idle');
  assert.notEqual(chiefSeat(12).y, chiefSeat(4).y);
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
