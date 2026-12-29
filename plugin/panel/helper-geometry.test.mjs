import assert from 'node:assert/strict';
import test from 'node:test';
import geometry from './helper-geometry.js';

const { owlPosition, owlSlot, internPlaces, internSpawn, advance, OWL_MIN_GAP } = geometry;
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

const floor = { x: 16, y: 48, w: 240, h: 176 };
const grid = { cell: 4, columns: 68, blocked: new Uint8Array(68 * 60) };

test('estagiários compartilham bancos, estante e impressora sem tomar a estação de trabalho', () => {
  const place = internPlaces([
    { assento: true, station: 0, x: 48, y: 96, w: 16, h: 16 },
    { assento: true, tipo: 'bench', x: 96, y: 128, w: 32, h: 16 },
    { tipo: 'bookshelf', x: 48, y: 48, w: 32, h: 16 },
    { tipo: 'printer', x: 176, y: 48, w: 16, h: 16 },
  ], floor, grid);
  const desk = { x: 56, y: 110 };
  assert.equal(place(0, desk).x, 104);
  assert.equal(place(1, { x: 180, y: 110 }).x, 120);
  assert.equal(place(2, desk).prop, 'book');
  assert.equal(place(3, desk).prop, 'paper');
  assert.equal(place(4, desk).prop, 'tablet');
  assert.equal(place(0, desk).seated, true);
});

test('sem móveis, 32 estagiários em pé com tablet têm destinos distintos dentro da sala', () => {
  const place = internPlaces([], floor, grid);
  const desk = { x: 100, y: 80 };
  const points = Array.from({ length: 32 }, (_, i) => place(i, desk));
  assert.equal(new Set(points).size, 32);
  assert.ok(points.every(p => !p.seated && p.prop === 'tablet' && p.x >= 16 && p.y >= 48));
  assert.ok(dist(internSpawn(desk, 31), desk) < 24);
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
