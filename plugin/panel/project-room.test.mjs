import assert from 'node:assert/strict';
import test from 'node:test';
import project from './project-room.js';
import cabinet from './cabinet-layout.js';
import company from './layout.js';
import geometry from './agent-geometry.js';
import './company-path.js';

function setup(counts) {
  const size = company.dimensions(counts.reduce((n, count) => n + Math.max(1, count), 0));
  const width = size.w * 16;
  const height = size.h * 16;
  const doors = [{ x: 0, y: 75, side: 'west' }, { x: width / 2, y: height, side: 'south' }];
  const args = { id: 'mock-layout', width, height, doors, desks: counts.map((count, id) => ({ id, count })) };
  return { args, room: project.plan(args, cabinet.positions, cabinet.overlap) };
}

test('cada estação tem alvo próprio e encaixe visual com sua única cadeira', () => {
  for (const count of [1, 2, 3, 4, 5, 6, 12]) {
    const { room } = setup([count]);
    assert.ok(room.complete, JSON.stringify({ count, countPlaced: room.stations.length, config: room.config }));
    assert.equal(room.stations.length, count);
    for (const [index, { seat, x, y }] of room.stations.entries()) {
      assert.equal(seat.x, x);
      if (seat.dir === 'down') assert.equal(seat.y + seat.tableEdge, y - 16);
      else assert.equal(seat.y + seat.chairOffset - 13, y);
      const rect = (p) => {
        const { left, top, width, height } = geometry.hitBounds(p.x, p.y);
        return { x: left, y: top, w: width, h: height };
      };
      for (const other of room.stations.slice(index + 1)) assert.ok(!cabinet.overlap(rect(seat), rect(other.seat)));
    }
  }
});

test('estações, tapetes e armários ficam determinísticos com passagem livre no A* do painel', () => {
  const { args, room } = setup([1, 2, 3, 4, 2]);
  assert.ok(room.complete);
  assert.deepEqual(room, project.plan(args, cabinet.positions, cabinet.overlap));
  assert.ok(room.elements.some(({ tipo }) => tipo === 'rug'));
  const scene = { x: 0, y: 0, canvas: { width: args.width, height: args.height }, projectPlan: room,
    cabinetBlocks: room.cabinets.map(({ bounds }) => bounds) };
  const path = globalThis.officePath;
  for (const door of args.doors) {
    const origin = door.side === 'west' ? { x: 8, y: door.y } : { x: door.x, y: args.height - 8 };
    for (const dest of [...room.stations.map(({ seat }) => seat),
      ...room.cabinets.slice(0, 2).map(({ access }) => ({ x: access.x * 16 + 8, y: access.y * 16 + 8 }))]) {
      assert.ok(path.indoors(scene, origin, dest).length, JSON.stringify({ origin, dest }));
    }
  }
});

test('a âncora fixa do Suporte fica fora das mesas, dos armários e da faixa das portas', () => {
  const { args } = setup([2, 1]);
  const room = project.plan({ ...args, fixedActor: 'support' }, cabinet.positions, cabinet.overlap);
  const [anchor] = room.anchors;
  assert.equal(anchor.id, 'support');
  for (const piece of room.pathBlocks.filter((p) => p !== anchor.footprint)) {
    assert.ok(!cabinet.overlap(anchor.footprint, piece));
  }
  for (const slot of room.cabinets) {
    assert.ok(!cabinet.overlap(anchor.footprint, slot.bounds));
    assert.ok(!cabinet.overlap(anchor.footprint, slot.standing));
  }
  assert.ok(globalThis.officePath.indoors({ x: 0, y: 0, canvas: args, projectPlan: room },
    { x: 8, y: 75 }, anchor).length);
});

test('armários têm acesso pela esquerda e a faixa inteira fica livre de móveis e tapetes', () => {
  for (const counts of [[1], [2, 1], [2, 1, 1, 1, 1, 1]]) {
    const { room } = setup(counts);
    assert.ok(room.complete && room.cabinets.length);
    assert.ok(room.density >= .15 && room.density <= .28, String(room.density));
    const left = room.cabinets[0].standing.x;
    for (const p of room.elements) assert.ok(p.x + p.w <= left, p.tipo);
    for (const { standing, bounds } of room.cabinets) {
      assert.ok(bounds.y <= room.floor.y || bounds.x + bounds.w >= room.floor.x + room.floor.w);
      assert.equal(standing.x + standing.w, bounds.x);
      assert.ok(bounds.y + bounds.h <= room.floor.y + room.floor.h - 16);
      assert.ok(!room.pathBlocks.some(p => cabinet.overlap(standing, p)));
    }
  }
});

test('a porta leste separa a coluna sem bloquear o acesso de nenhum armário', () => {
  const width = 432, height = 480;
  const doors = [{ side: 'east', x: width, y: 168 }];
  const room = project.plan({ id: 'archive', width, height, doors, fixedActor: 'support',
    desks: [{ id: 'workspace', count: 2 }] }, cabinet.positions);
  assert.ok(room.complete && room.anchors.length === 1);
  assert.equal(room.cabinets.length, 12);
  const scene = { x: 0, y: 0, canvas: { width, height }, projectPlan: room,
    cabinetBlocks: room.cabinets.map(slot => slot.bounds) };
  for (const { access, standing, bounds } of room.cabinets) {
    assert.ok(bounds.y + bounds.h <= 128 || bounds.y >= 208);
    assert.ok(!room.pathBlocks.some(p => cabinet.overlap(standing, p)));
    assert.ok(globalThis.officePath.indoors(scene, { x: width - 8, y: 168 },
      { x: access.x * 16 + 8, y: access.y * 16 + 8 }).length);
  }
});

test('mesmo sem espaço para todas as estações, a coluna mantém sua capacidade', () => {
  const args = { id: 'tight', width: 208, height: 192, doors: [], desks: [{ id: 'many', count: 20 }] };
  const room = project.plan(args, cabinet.positions);
  assert.ok(!room.complete);
  assert.deepEqual(room.cabinets, cabinet.positions(args));
});
