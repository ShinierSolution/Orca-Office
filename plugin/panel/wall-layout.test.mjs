import assert from 'node:assert/strict';
import test from 'node:test';
import walls from './wall-layout.js';

test('creates no overlap with doors on each side and keeps a free plaque nearest the center', () => {
  const doors = [
    { side: 'north', x: 177, y: 0 }, { side: 'north', x: 55, y: 0 },
    { side: 'west', x: 0, y: 24 }, { side: 'east', x: 352, y: 58 },
    { side: 'south', x: 150, y: 200 },
  ];
  const layout = walls.decor(352, 200, doors, 'support', 56);
  assert.ok(layout.mark);
  assert.ok(layout.mark.x + layout.mark.w <= 153 || layout.mark.x >= 201);
  for (const rect of Object.values(layout)) {
    for (const door of doors) assert.equal(walls.overlaps(rect, walls.doorRect(door)), false);
  }
  const alone = walls.decor(352, 200, [], 'chief', 80);
  assert.equal(alone.mark.x + alone.mark.w / 2, 176);
});

test('shrinks into narrow wall intervals and omits decoration in a fully occupied small room', () => {
  const one = walls.arrange(115, 100, [{ side: 'north', x: 36, y: 0 }, { side: 'north', x: 94, y: 0 }],
    [{ id: 'tile', center: 60, sizes: [[32, 30], [20, 20], [10, 10]] }]);
  assert.equal(one.tile.w, 10);
  const none = walls.decor(70, 100, [{ side: 'north', x: 15, y: 0 }, { side: 'north', x: 56, y: 0 },
    { side: 'east', x: 70, y: 65 }, { side: 'west', x: 0, y: 65 }], 'project', 54);
  assert.equal(none.mark, undefined);
  assert.equal(none.board, undefined);
});
