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
