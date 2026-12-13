import assert from 'node:assert/strict';
import test from 'node:test';
import geometry from './helper-geometry.js';

const { owlPosition, owlSlot, internLayout, internSpawn, internTarget, advance, MAX_INTERNS, OWL_MIN_GAP } = geometry;
const center = { x: 200, y: 120 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('corujas: sem limite de quantidade e nunca totalmente sobrepostas', () => {
  for (const count of [1, 2, 5, 6, 13, 24, 40]) {
    for (const time of [0, 333, 1700, 4200, 9999, 61_000]) {
      const owls = Array.from({ length: count }, (_, i) => owlPosition(center, i, time));
      for (const [i, a] of owls.entries()) {
        for (const b of owls.slice(i + 1)) assert.ok(dist(a, b) >= OWL_MIN_GAP, `count ${count} t ${time}: ${dist(a, b)}`);
      }
    }
  }
});

test('corujas voam em volta e acima da mesa e a posição muda com o tempo', () => {
  for (let i = 0; i < 24; i++) {
    const a = owlPosition(center, i, 0);
    const b = owlPosition(center, i, 800);
    assert.ok(dist(a, b) > 1, `coruja ${i} parada`);
    assert.ok(a.y < center.y, 'órbita acima do centro da mesa');
    assert.ok(Math.abs(a.x - center.x) <= owlSlot(i).rx + 1);
    assert.ok([0, 1, 2].includes(a.frame));
  }
  // anéis externos comportam mais corujas; o índice determina o anel de forma estável
  assert.equal(owlSlot(0).ring, 0);
  assert.ok(owlSlot(23).ring > owlSlot(0).ring);
  assert.deepEqual(owlSlot(7), owlSlot(7));
});

test('corujas com reduced-motion ficam paradas com asa fixa', () => {
  const a = owlPosition(center, 3, 0, true);
  const b = owlPosition(center, 3, 5000, true);
  assert.deepEqual(a, b);
  assert.equal(a.frame, 1);
});

test('estagiários: no máximo 4 visíveis por agente e selo +N', () => {
  const items = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, description: `d${i}` }));
  assert.equal(MAX_INTERNS, 4);
  const layout = internLayout(items);
  assert.deepEqual(layout.shown.map((item) => item.id), ['s0', 's1', 's2', 's3']);
  assert.equal(layout.extra, 3);
  assert.equal(internLayout(items.slice(0, 2)).extra, 0);
  assert.equal(internLayout(undefined).shown.length, 0);
});

test('estagiários nascem ao lado da mesa e vão para pontos distintos dos armários', () => {
  const seat = { x: 100, y: 80 };
  const spawns = Array.from({ length: 4 }, (_, i) => internSpawn(seat, i));
  for (const spawn of spawns) assert.ok(dist(spawn, seat) <= 30 && dist(spawn, seat) >= 8);
  for (const cabinets of [[{ x: 300, y: 40 }], [{ x: 300, y: 40 }, { x: 20, y: 200 }], []]) {
    const targets = Array.from({ length: 4 }, (_, i) => internTarget(cabinets, i, seat));
    for (const [i, a] of targets.entries()) for (const b of targets.slice(i + 1)) assert.ok(dist(a, b) >= 6);
    if (cabinets.length) assert.ok(targets.every((t) => cabinets.some((c) => dist(c, t) <= 16)));
    else assert.ok(targets.every((t) => dist(t, seat) <= 40));
  }
});

test('avança ao longo do caminho pela distância exata e para no fim', () => {
  const start = { x: 0, y: 0 };
  const route = [{ x: 10, y: 0 }, { x: 10, y: 10 }];
  const half = advance(start, route, 15);
  assert.deepEqual([half.x, half.y, half.moving], [10, 5, true]);
  assert.equal(half.route.length, 1);
  assert.equal(half.facing, 'down');
  const end = advance(half, half.route, 100);
  assert.deepEqual([end.x, end.y, end.moving, end.route.length], [10, 10, false, 0]);
  assert.equal(route.length, 2, 'não muta o caminho recebido');
});
