import assert from 'node:assert/strict';
import test from 'node:test';
import geometry from './agent-geometry.js';

const { seat, hitBounds, fitOverview, clampZoom, OUTLINE } = geometry;
const overlap = (a, b) => a.left - OUTLINE < b.left + b.width + OUTLINE &&
  a.left + a.width + OUTLINE > b.left - OUTLINE &&
  a.top - OUTLINE < b.top + b.height + OUTLINE &&
  a.top + a.height + OUTLINE > b.top - OUTLINE;

test('separa zonas de destaque de três assentos, segunda fileira e mesa vizinha', () => {
  const near = Array.from({ length: 6 }, (_, i) => seat(72, 76, i, 6));
  const next = Array.from({ length: 3 }, (_, i) => seat(248, 76, i, 3));
  const positions = [...near, ...next].map(({ x, y }) => hitBounds(x, y));
  for (const [index, a] of positions.entries()) {
    for (const b of positions.slice(index + 1)) assert.equal(overlap(a, b), false);
  }
});

test('permite enquadrar toda a planta em viewport estreito e limita aproximação', () => {
  const bounds = { left: -600, right: 2100, top: -500, bottom: 1600 };
  const scale = fitOverview(420, 540, bounds);
  assert.equal(clampZoom(0.01, scale), scale);
  assert.ok(scale * (bounds.right - bounds.left) < 420);
  assert.ok(scale * (bounds.bottom - bounds.top) < 540);
  assert.equal(clampZoom(10, scale), 3.6);
});

test('mantém computador e teclado livres com um a seis agentes', () => {
  const x = 74;
  const y = 76;
  const monitor = geometry.monitorBounds(x, y);
  const keyboard = { left: x - 20, top: y + 7, width: 15, height: 2 };
  assert.deepEqual(geometry.monitorBounds(x, y, 16), {
    left: (x - 22) / 16, top: (y - 11) / 16, width: 21 / 16, height: 15 / 16,
  });
  for (let count = 1; count <= 6; count++) {
    const seats = Array.from({ length: count }, (_, i) => seat(x, y, i));
    for (const [i, position] of seats.entries()) {
      const hit = hitBounds(position.x, position.y);
      assert.equal(overlap(hit, monitor), false);
      assert.equal(overlap(hit, keyboard), false);
      for (const other of seats.slice(i + 1)) assert.equal(overlap(hit, hitBounds(other.x, other.y)), false);
    }
  }
});

test('prioriza trabalho ativo e atividade recente e preserva o terminal sem agentes', () => {
  const people = [
    { id: 'a', screen: 'browser', state: 'working', screenAt: 10 },
    { id: 'b', screen: 'code', state: 'working', screenAt: 20 },
    { id: 'c', screen: 'sheet', state: 'waiting', screenAt: 30 },
  ];
  assert.equal(geometry.screenForDesk(people, 0), 'code');
  assert.equal(geometry.screenForDesk(people.slice(2), 0), 'sheet');
  assert.equal(geometry.screenForDesk([], 1), 'terminal');
  assert.equal(geometry.screenForDesk([], 0), 'off');
});
