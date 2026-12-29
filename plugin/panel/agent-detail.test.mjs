import assert from 'node:assert/strict';
import test from 'node:test';
import './agent-detail.js';

const { formatElapsed, formatAgo, formatClock, buildDetailModel } = globalThis.officeAgentDetail;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const NOW = new Date(2026, 0, 15, 14, 30, 45).getTime();

test('formatElapsed keeps two units at most', () => {
  assert.equal(formatElapsed(0), '0s');
  assert.equal(formatElapsed(999), '0s');
  assert.equal(formatElapsed(14 * SECOND), '14s');
  assert.equal(formatElapsed(59_999), '59s');
  assert.equal(formatElapsed(MINUTE), '1m 00s');
  assert.equal(formatElapsed(3 * MINUTE + 12 * SECOND), '3m 12s');
  assert.equal(formatElapsed(HOUR + 5 * MINUTE + 59 * SECOND), '1h 05m');
  assert.equal(formatElapsed(26 * HOUR), '1d 02h');
  for (const bad of [-1, NaN, Infinity, undefined]) assert.equal(formatElapsed(bad), '0s');
});

test('formatAgo is relative and tolerates clock skew', () => {
  assert.equal(formatAgo(NOW, NOW), 'agora');
  assert.equal(formatAgo(NOW + 5 * SECOND, NOW), 'agora');
  assert.equal(formatAgo(NOW - 8 * SECOND, NOW), 'há 8s');
  assert.equal(formatAgo(NOW - 4 * MINUTE - 30 * SECOND, NOW), 'há 4m');
  assert.equal(formatAgo(NOW - 2 * HOUR, NOW), 'há 2h');
  assert.equal(formatAgo(NOW - 50 * HOUR, NOW), 'há 2d');
  assert.equal(formatAgo(undefined, NOW), '');
});

test('formatClock is local HH:MM:SS', () => {
  assert.equal(formatClock(NOW), '14:30:45');
  assert.equal(formatClock(new Date(2026, 0, 1, 4, 5, 6).getTime()), '04:05:06');
  assert.equal(formatClock(undefined), '--:--:--');
  assert.equal(formatClock(1e20), '--:--:--');
});

test('a complete agent becomes a ready-to-render model', () => {
  const model = buildDetailModel({
    agent: {
      id: 'terminal-1', identity: 'orca_session_id:sessao-exemplo-1', kind: 'chat', provider: 'claude',
      title: 'Título do chat', state: 'working', stateSince: NOW - 14 * SECOND, tool: 'Bash',
      hat: 'tdd', skills: ['tdd', 'pesquisa'],
      helpers: { reliable: true, subagents: [{ id: 'sub:0', description: 'Revisar testes' }],
        monitors: [{ id: 'mon:0', description: 'Vigiar build' }, { id: 'mon:1', description: 'Aguardar deploy' }] },
      telemetry: { currentTask: 'Ajustar o painel', toolCount: 11, errorCount: 0, lastEventAt: NOW - 3 * SECOND,
        recent: [
          { ts: NOW - 9 * SECOND, text: 'Novo turno', level: 'info' },
          { ts: NOW - 3 * SECOND, text: 'Usando Bash', level: 'success' },
        ] },
    },
    room: { id: 'r', name: 'Estúdio' }, desk: { id: 'd', name: 'Web', branch: 'feat/x' },
    displayName: 'Ana', color: '#9be36d', now: NOW,
  });
  assert.deepEqual(model, {
    id: 'terminal-1', shortId: 'sessao-e', sessionId: 'sessao-exemplo-1', name: 'Ana', provider: 'Claude',
    kindLabel: 'Chat', state: 'working', stateLabel: 'Trabalhando', stateDuration: '14s', awaitingQuestion: '',
    currentTask: 'Ajustar o painel', currentTool: 'Bash', projectName: 'Estúdio', deskName: 'Web', branch: 'feat/x',
    color: '#9BE36D', toolCount: 11, errorCount: 0, lastError: null, skills: ['tdd', 'pesquisa'], hat: 'tdd',
    lastEventAgo: 'há 3s', lastEventClock: '14:30:42',
    subagents: [{ id: 'sub:0', description: 'Revisar testes' }],
    monitors: [{ id: 'mon:0', description: 'Vigiar build' }, { id: 'mon:1', description: 'Aguardar deploy' }],
    recent: [
      { clock: '14:30:42', text: 'Usando Bash', level: 'success' },
      { clock: '14:30:36', text: 'Novo turno', level: 'info' },
    ],
  });
});

test('a minimal agent gets safe defaults without inventing counts', () => {
  const model = buildDetailModel({ agent: { id: 'a', provider: 'codex', state: 'idle', hat: 'none', skills: [] }, now: NOW });
  assert.equal(model.name, 'Codex');
  assert.equal(model.kindLabel, 'Agente');
  assert.equal(model.stateLabel, 'Ocioso');
  assert.equal(model.stateDuration, '');
  assert.equal(model.hat, '');
  assert.equal(model.toolCount, null);
  assert.equal(model.errorCount, null);
  assert.equal(model.lastEventAgo, '');
  assert.match(model.color, /^#[0-9A-F]{6}$/);
  assert.deepEqual([model.subagents, model.monitors, model.recent, model.skills], [[], [], [], []]);
  assert.deepEqual([model.projectName, model.deskName, model.branch, model.currentTask], ['', '', '', '']);
  assert.doesNotThrow(() => buildDetailModel());
  assert.doesNotThrow(() => buildDetailModel({ agent: { id: 'a', telemetry: { recent: [null, 3, {}] }, helpers: {} } }));
});

test('a pending question wins over a finished turn', () => {
  const model = buildDetailModel({
    agent: { id: 'a', kind: 'terminal', provider: 'claude', state: 'done', stateSince: NOW - 192 * SECOND,
      awaiting: { question: 'Posso publicar?' } }, now: NOW,
  });
  assert.equal(model.kindLabel, 'Terminal');
  assert.equal(model.state, 'waiting');
  assert.equal(model.stateLabel, 'Aguardando');
  assert.equal(model.awaitingQuestion, 'Posso publicar?');
  assert.equal(model.currentTask, 'Posso publicar?');
  assert.equal(model.stateDuration, '3m 12s');
  const blocked = buildDetailModel({ agent: { id: 'a', state: 'blocked', awaiting: { question: 'Liberar?' } }, now: NOW });
  assert.equal(blocked.stateLabel, 'Bloqueado');
});

test('errors expose a summary with time, and unsafe colors are replaced', () => {
  const model = buildDetailModel({
    agent: { id: 'a', state: 'working', telemetry: { toolCount: 4, errorCount: 2,
      lastError: { tool: 'Bash', message: 'saiu com código 1', ts: NOW - MINUTE }, recent: [] } },
    color: 'url(x)', now: NOW,
  });
  assert.equal(model.errorCount, 2);
  assert.deepEqual(model.lastError, { text: 'Bash · saiu com código 1', clock: '14:29:45', ago: 'há 1m' });
  assert.match(model.color, /^#[0-9A-F]{6}$/);
  const plain = buildDetailModel({ agent: { id: 'a', telemetry: { errorCount: 1, lastError: 'falhou' } }, now: NOW });
  assert.deepEqual(plain.lastError, { text: 'falhou', clock: '', ago: '' });
});

test('recent activity is newest first, capped at 15, with known levels only', () => {
  const recent = Array.from({ length: 20 }, (_, i) => ({ at: NOW - (20 - i) * SECOND, text: `evento ${i}`, level: i === 19 ? 'fatal' : 'error' }));
  const model = buildDetailModel({ agent: { id: 'a', telemetry: { recent } }, now: NOW });
  assert.equal(model.recent.length, 15);
  assert.deepEqual(model.recent[0], { clock: '14:30:44', text: 'evento 19', level: 'info' });
  assert.equal(model.recent[1].level, 'error');
  assert.equal(model.recent.at(-1).text, 'evento 5');
  assert.equal(model.lastEventAgo, 'agora');
});
