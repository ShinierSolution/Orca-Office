import assert from 'node:assert/strict';
import test from 'node:test';
import botMenu from './bot-menu.js';

const rooms = [
  { id: '@support', name: 'Suporte', open: true }, { id: 'p1', name: 'Projeto', open: true },
  { id: 'p2', name: 'Fechada', open: false }, { id: 'p1', name: 'Duplicada', open: true },
];

test('roomChoices põe Chefe e Suporte primeiro, só lista salas abertas e sem duplicar', () => {
  assert.deepEqual(botMenu.roomChoices(rooms), [
    { id: '@chief', name: 'Sala do Chefe' }, { id: '@support', name: 'Suporte' }, { id: 'p1', name: 'Projeto' },
  ]);
});

test('itemsFor: Automático envia null e marca a sala atual somente quando é escolha manual', () => {
  const auto = botMenu.itemsFor({ bot: { id: 'b', roomId: 'p1', workspaceId: 'w' }, rooms, hasIconOverride: false });
  const autoItem = auto.find((item) => item.id === 'room' && item.roomId === null);
  assert.equal(autoItem.label, 'Automático');
  assert.equal(autoItem.current, true);
  assert.equal(auto.some((item) => item.id === 'room' && item.current && item.roomId !== null), false);
  const manual = botMenu.itemsFor({ bot: { id: 'b', roomId: 'p1', roomOverride: true, workspaceId: 'w' }, rooms, hasIconOverride: false });
  assert.equal(manual.find((item) => item.roomId === null).current, false);
  assert.equal(manual.find((item) => item.roomId === 'p1').current, true);
});

test('itemsFor: restaurar ícone só aparece com ícone próprio e abrir chat exige workspace', () => {
  const none = botMenu.itemsFor({ bot: { id: 'b' }, rooms: [], hasIconOverride: false });
  assert.equal(none.some((item) => item.id === 'icon-reset'), false);
  assert.equal(none.find((item) => item.id === 'open').disabled, true);
  const full = botMenu.itemsFor({ bot: { id: 'b', workspaceId: 'w' }, rooms: [], hasIconOverride: true });
  assert.equal(full.some((item) => item.id === 'icon-reset'), true);
  assert.equal(full.find((item) => item.id === 'open').disabled, false);
});

test('clampPosition mantém o menu dentro da janela com margem de 8 px', () => {
  assert.deepEqual(botMenu.clampPosition(10, 10, 200, 100, 800, 600), { x: 10, y: 10 });
  assert.deepEqual(botMenu.clampPosition(790, 590, 200, 100, 800, 600), { x: 592, y: 492 });
  assert.deepEqual(botMenu.clampPosition(-5, -5, 200, 100, 800, 600), { x: 8, y: 8 });
  assert.deepEqual(botMenu.clampPosition(0, 0, 900, 700, 800, 600), { x: 8, y: 8 });
});
