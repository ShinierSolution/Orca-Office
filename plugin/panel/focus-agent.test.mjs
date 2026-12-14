import assert from 'node:assert/strict';
import test from 'node:test';
import createAgentFocus from './focus-agent.js';

const agent = { id: 'agent', title: 'Claude', provider: 'claude' };

test('terminal mantém silêncio e chat anuncia abertura e limpa o aviso', async () => {
  const messages = [];
  let finish;
  let output = { ok: true };
  const focus = createAgentFocus(async (command, input) => {
    assert.equal(command, 'office.focus');
    assert.deepEqual(input, { agentId: 'agent' });
    return output;
  }, (message) => messages.push(message), (callback, ms) => {
    assert.equal(ms, 6500);
    finish = callback;
    return 1;
  }, () => {});
  await focus(agent);
  assert.deepEqual(messages, ['']);
  output = { ok: true, chatFallback: true };
  await focus(agent);
  assert.match(messages.at(-1), /Abri a worktree de Claude.*host API 1\.10/);
  finish();
  assert.equal(messages.at(-1), '');
});

test('diferencia id inexistente e erro do host', async () => {
  let message;
  const missing = createAgentFocus(async () => ({ ok: false }), (text) => { message = text; });
  await missing(agent);
  assert.equal(message, 'Agente não encontrado (talvez tenha terminado).');
  const failing = createAgentFocus(async () => { throw new Error('Host'); }, (text) => { message = text; });
  await failing(agent);
  assert.equal(message, 'O Orca não conseguiu abrir o agente.');
});

test('prioriza customName sobre title e provider no aviso de foco e demonstração', async () => {
  const customAgent = { id: 'chat-1', title: 'Título antigo', customName: 'Arquiteto Fixo', provider: 'claude' };
  const liveMessages = [];
  const liveFocus = createAgentFocus(
    async () => ({ ok: true, chatFallback: true }),
    (text) => liveMessages.push(text),
    () => 1,
    () => {},
  );
  await liveFocus(customAgent);
  assert.match(liveMessages.at(-1), /Abri a worktree de Arquiteto Fixo\. O chat não pode/);

  const demoMessages = [];
  const demoFocus = createAgentFocus(null, (text) => demoMessages.push(text), () => 1, () => {});
  await demoFocus(customAgent);
  assert.equal(demoMessages.at(-1), 'Selecionado na demonstração · Arquiteto Fixo');
});
