import assert from 'node:assert/strict';
import test from 'node:test';
import layout from './layout.js';
import './company-path.js';

const tile = layout.TILE;
const scene = (room, desks = []) => ({
  id: room.id, x: room.x * tile, y: room.y * tile,
  canvas: { width: room.w * tile, height: room.h * tile }, desks,
});

test('crosses the planned doorways while moving to the chief', () => {
  const plan = layout.plan(Array.from({ length: 16 }, (_, i) => ({ id: 'p' + i, mesas: i % 5 + 1, ordemDeAbertura: i })));
  const rooms = plan.rooms.map((room) => scene(room));
  const project = rooms.find((room) => room.id === 'p15');
  const chief = rooms.find((room) => room.id === layout.CHIEF);
  const path = officePath.walk(rooms, { x: project.x + 40, y: project.y + 70 },
    { x: chief.x + 50, y: chief.y + 100 }, { ...plan, tile });
  const entry = plan.corridors.find((corridor) => corridor.to === project.id);
  for (const door of entry.doors) {
    const position = officePath.portal(door, tile).outer;
    assert.ok(path.some(({ x, y }) => x === position.x && y === position.y));
  }
  assert.ok(path.length > 6);
});

test('routes inside an office around a desk instead of walking through it', () => {
  const plan = layout.plan([]);
  const project = scene(plan.rooms[0], [{ x: 100, y: 95, width: 100 }]);
  const x = project.x + 100;
  const y = project.y + 60;
  const path = officePath.walk([project], { x, y }, { x, y: y + 78 }, { ...plan, tile });
  assert.ok(path.some((point) => point.x < x - 34 || point.x > x + 50));
  const points = [{ x, y }, ...path];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    assert.ok(a.x === b.x || a.y === b.y);
    if (a.x === b.x && a.x >= x - 34 && a.x <= x + 50) {
      assert.ok(Math.max(a.y, b.y) < project.y + 86 || Math.min(a.y, b.y) > project.y + 109);
    }
  }
});

import chiefRoom from './chief-room.js';
import { createHash } from 'node:crypto';

test('30 rotas da porta sul preservam curvas e distâncias sem reordenar toda a fila', () => {
  const map = { ...layout.plan([]), tile };
  const room = { ...scene(map.rooms[0]), projectPlan: chiefRoom.plan };
  const start = officePath.portal(map.exit.doors[0],tile).inner;
  const targets = Array.from({ length:30 }, (_,i) => chiefRoom.slots[i] ?? chiefRoom.queue(i));
  const sort = Array.prototype.sort;
  let sorts = 0;
  let routes;
  try {
    Array.prototype.sort = function(compare) { sorts++; return sort.call(this, compare); };
    routes = targets.map(p => officePath.walk([room], start, { x:room.x+p.x, y:room.y+p.y }, map));
  } finally { Array.prototype.sort = sort; }
  const distances = routes.map(route => {
    let {x,y} = start;
    let distance = 0;
    for (const p of route) {
      assert.ok(x === p.x || y === p.y);
      while (x !== p.x || y !== p.y) {
        x += 4*Math.sign(p.x-x);
        y += 4*Math.sign(p.y-y);
        distance += 4;
        // O A* permite o destino arredondado na borda do móvel.
        if (x === route.at(-1).x && y === route.at(-1).y) continue;
        assert.ok(!room.projectPlan.pathBlocks.some(b => x-room.x >= b.x && x-room.x < b.x+b.w &&
          y-room.y >= b.y && y-room.y < b.y+b.h));
      }
    }
    return distance;
  });
  // Referência do A* anterior à T23b, executado sobre a planta atual.
  assert.deepEqual(distances,[136,120,104,120,152,72,176,128,264,248,232,312,248,240,256,
    272,184,200,216,280,328,104,136,168,104,136,72,72,64,96]);
  assert.equal(createHash('sha256').update(JSON.stringify(routes)).digest('hex'),
    '387440451fb837ff77ba3ed70bc97c563c029b74f1fee237f662b19ad4ea7198');
  assert.equal(sorts,0);
});

test('avoidSeats contorna o sofá e as cadeiras; sem a opção a rota continua atravessando', () => {
  const map = { ...layout.plan([]), tile };
  const room = { ...scene(map.rooms[0]), projectPlan: chiefRoom.plan };
  const seats = chiefRoom.plan.elements.filter((piece) => piece.assento || /chair/.test(piece.tipo));
  const sofa = seats.find((piece) => piece.tipo === 'sofa');
  // Acima e abaixo do sofá, em células livres: a rota reta passa por cima dele.
  const above = { x: room.x + sofa.x + sofa.w / 2, y: room.y + sofa.y - 8 };
  const below = { x: above.x, y: room.y + sofa.y + sofa.h + 12 };
  const crosses = (start, path, box) => {
    const points = [start, ...path];
    for (let i = 1; i < points.length; i++) {
      for (let step = 0; step <= 8; step++) {
        const x = points[i - 1].x + (points[i].x - points[i - 1].x) * step / 8 - room.x;
        const y = points[i - 1].y + (points[i].y - points[i - 1].y) * step / 8 - room.y;
        if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h) return true;
      }
    }
    return false;
  };
  assert.equal(crosses(above, officePath.indoors(room, above, below), sofa), true);
  const around = officePath.indoors(room, above, below, { avoidSeats: true });
  assert.ok(around.length > 0);
  for (const seat of seats) assert.equal(crosses(above, around, seat), false, `rota pisa em ${seat.tipo}`);
});

test('indoors sem opções é idêntico a indoors com avoidSeats falso', () => {
  const map = { ...layout.plan([]), tile };
  const room = { ...scene(map.rooms[0]), projectPlan: chiefRoom.plan };
  const a = { x: room.x + 40, y: room.y + 100 }, b = { x: room.x + 200, y: room.y + 150 };
  assert.deepEqual(officePath.indoors(room, a, b), officePath.indoors(room, a, b, { avoidSeats: false }));
});
