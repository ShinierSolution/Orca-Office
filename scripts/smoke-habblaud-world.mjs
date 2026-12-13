import assert from 'node:assert/strict';
import '../plugin/panel/vendor/habblaud.js';

const { mountRoom, PathFinder, compareDepth, seatedPose, BLOCKED } = globalThis.habblaudWorld;
const input = { id: 'estudio', slot: 0, seed: 12, palette: 'shinier', desks: [
  { id: 'web', agentIds: ['ana', 'bia'] },
  { id: 'dados', agentIds: ['caio'] },
  { id: 'produto', agentIds: ['duda'] },
] };
const { area, grid, desks } = mountRoom(input);
const search = new PathFinder(grid);
const furniture = new Set(area.furniture.map(({ id }) => id));
assert.equal(area.rugs.length, 2);
assert.equal(area.spots.filter(({ kind }) => kind === 'desk').length, 6);
const used = new Set();
for (const { deskId, seats, agents } of desks) {
  assert.equal(seats.length, 2);
  assert.notEqual(seats[0].dir, seats[1].dir);
  for (const { agentId, spot } of agents) {
    assert.ok(spot && furniture.has(spot.deskId) && furniture.has(spot.furnitureId));
    assert.ok(!used.has(spot.id));
    used.add(spot.id);
    const path = [];
    assert.ok(search.find(area.door.x, area.door.y, spot.tx, spot.ty, path));
    assert.deepEqual(path.slice(-2), [spot.tx, spot.ty]);
    for (let i = 0; i < path.length; i += 2) assert.notEqual(grid.get(path[i], path[i + 1]), BLOCKED);
    const pose = seatedPose(spot, 'type');
    assert.ok(pose.seated);
    const chairY = pose.sortY - 0.25;
    const order = [
      { kind: 'front', y: chairY + 0.5 },
      { kind: 'actor', y: pose.sortY },
      { kind: 'furniture', y: chairY },
    ].sort(compareDepth);
    assert.deepEqual(order.map(({ kind }) => kind), ['furniture', 'actor', 'front']);
    console.log(JSON.stringify({ deskId, agentId, seat: [spot.tx, spot.ty], dir: pose.dir, path }));
  }
}
assert.equal(used.size, 4);
