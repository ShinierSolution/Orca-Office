import assert from 'node:assert/strict';
import test from 'node:test';
import layout from './layout.js';
import chiefRoom from './chief-room.js';
import './company-path.js';
import botNavigation from './bot-navigation.js';

const tile = layout.TILE;
const sceneOf = (room, extra = {}) => ({ id: room.id, x: room.x * tile, y: room.y * tile,
  canvas: { width: room.w * tile, height: room.h * tile }, desks: [], ...extra });

const table = { tipo: 'desk', x: 96, y: 96, w: 64, h: 32 };
const chairs = [
  { tipo: 'chair', assento: true, x: 104, y: 128, w: 16, h: 16 },
  { tipo: 'chair', assento: true, x: 136, y: 128, w: 16, h: 16 },
];
const synthetic = () => ({ x: 0, y: 0, canvas: { width: 320, height: 240 }, desks: [],
  projectPlan: { pathBlocks: [table], elements: [table, ...chairs] } });
const overlaps = (p, box, pad = 0) => p.x > box.x - pad && p.x < box.x + box.w + pad && p.y > box.y - pad && p.y < box.y + box.h + pad;
const gap = (p, box) => Math.max(box.x - p.x, p.x - (box.x + box.w), box.y - p.y, p.y - (box.y + box.h), 0);

test('numa sala com mesas, cada parada fica livre e a até 12 px de uma cadeira', () => {
  const room = synthetic();
  const stops = botNavigation.botStops(room);
  assert.ok(stops.length >= 2);
  for (const stop of stops) {
    assert.equal(overlaps(stop, table), false);
    for (const chair of chairs) assert.equal(overlaps(stop, chair), false);
    assert.ok(chairs.some((chair) => gap(stop, chair) <= 12), 'parada longe das cadeiras');
  }
});

test('paradas são determinísticas, únicas e alcançáveis com avoidSeats', () => {
  const room = synthetic();
  const stops = botNavigation.botStops(room);
  assert.deepEqual(stops, botNavigation.botStops(room));
  assert.equal(new Set(stops.map(({ x, y }) => `${x}/${y}`)).size, stops.length);
  const entry = { x: 160, y: 220 };
  for (const stop of stops) assert.ok(officePath.indoors(room, entry, stop, { avoidSeats: true }).length > 0);
});

test('sala sem cadeiras ainda oferece pontos livres de circulação', () => {
  const stops = botNavigation.botStops({ x: 0, y: 0, canvas: { width: 320, height: 240 }, desks: [] });
  assert.ok(stops.length >= 1);
});

test('Sala do Chefe: paradas fora de móveis e assentos e alcançáveis da porta', () => {
  const map = { ...layout.plan([]), tile };
  const room = sceneOf(map.rooms[0], { projectPlan: chiefRoom.plan });
  const stops = botNavigation.botStops(room);
  assert.ok(stops.length >= 1);
  const boxes = [...chiefRoom.plan.pathBlocks, ...chiefRoom.plan.elements.filter((p) => p.assento || /chair/.test(p.tipo))];
  const entry = officePath.portal(map.exit.doors[0], tile).inner;
  for (const stop of stops) {
    for (const box of boxes) assert.equal(overlaps(stop, box), false, `parada em ${box.tipo}`);
    const world = { x: room.x + stop.x, y: room.y + stop.y };
    assert.ok(officePath.indoors(room, entry, world, { avoidSeats: true }).length > 0);
  }
});

test('pickStop gira pelas paradas com o tempo e fica parado com movimento reduzido', () => {
  const stops = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
  assert.deepEqual(botNavigation.pickStop(stops, 'a', 0, true), stops[0]);
  assert.deepEqual(botNavigation.pickStop(stops, 'b', 99999, true), stops[0]);
  assert.deepEqual(botNavigation.pickStop(stops, 'a', 0, false), botNavigation.pickStop(stops, 'a', 1000, false));
  const seen = new Set([0, 1, 2].map((i) => JSON.stringify(botNavigation.pickStop(stops, 'a', i * botNavigation.DWELL_MS, false))));
  assert.equal(seen.size, 3);
  assert.equal(botNavigation.pickStop([], 'a', 0, false), undefined);
});

test('nenhuma parada fica colada na parede norte, onde ficam as portas e o robô cobriria a passagem', () => {
  const map = { ...layout.plan([]), tile };
  const chief = sceneOf(map.rooms[0], { projectPlan: chiefRoom.plan });
  for (const room of [chief, synthetic(), { x: 0, y: 0, canvas: { width: 320, height: 240 }, desks: [] }]) {
    for (const stop of botNavigation.botStops(room)) assert.ok(stop.y >= botNavigation.MIN_STOP_Y, `parada y=${stop.y}`);
  }
});
