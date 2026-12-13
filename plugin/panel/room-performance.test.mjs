import assert from 'node:assert/strict';
import test from 'node:test';
import mosaic from './room-mosaic.js';

test('a grade de salas grandes preserva as 19 estações e os acessos de dez worktrees', () => {
  const input = { width: 40, height: 30, seed: 'room10',
    doors: [{ side: 'west', pos: 2, w: 3 }, { side: 'north', pos: 5, w: 3 }],
    worktrees: Array.from({ length: 10 }, (_, i) => ({ id: 'wt' + i, count: 1 + i % 3 })) };
  const result = mosaic.plan(input);
  assert.ok(result.complete && result.reachable && result.stations.length === 19);
  for (const { id, count } of input.worktrees) {
    assert.equal(result.stations.filter(s => s.worktreeId === id).length, count);
  }
  for (const door of input.doors) {
    const entrance = mosaic.doorBox(door, input.width, input.height);
    for (const m of result.layout) assert.ok(!mosaic.overlap(m, entrance));
  }
});
