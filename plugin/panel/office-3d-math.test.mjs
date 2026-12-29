import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const tooling = createRequire(new URL('../../tools/office-3d/package.json', import.meta.url));
const source = readFileSync(new URL('./vendor/office-3d-src/math.ts', import.meta.url), 'utf8');
const { code } = tooling('esbuild').transformSync(source, { loader: 'ts', format: 'esm' });
const {
  to3D,
  to2D,
  roomFloorRect3D,
  corridorRect3D,
  wallCutawayState,
  voxelizeHatDescriptor,
  SUPPORTED_FURNITURE_TYPES,
  mulberry32,
} = await import('data:text/javascript,' + encodeURIComponent(code));
const room = { id: 'r', x: -32, y: 80, w: 96, h: 128 };
test('pixels and tiles round-trip including negative positions', () => {
  const { x, z } = to3D(-24, 40);
  assert.deepEqual({ x, z }, { x: -1.5, z: 2.5 });
  assert.deepEqual(to2D(x, z), { x: -24, y: 40 });
});
test('north wall occupies three tiles and leaves at least one floor tile', () => {
  assert.deepEqual(roomFloorRect3D(room), { minX: -2, maxX: 4, minZ: 8, maxZ: 13, cx: 1, cz: 10.5, w: 6, d: 5 });
  for (const h of [16, 48]) assert.equal(roomFloorRect3D({ ...room, h }).d, 1);
});
test('north door and geometric contact each extend the corridor once', () => {
  const c = { x: 0, y: 1, w: 2, h: 4 };
  const doors = [{ roomId: 'r', side: 'north', x: 1, y: 5 }];
  for (const [corridor, rooms] of [
    [c, [room]],
    [{ ...c, doors }, [room]],
    [{ ...c, doors }, []],
  ]) {
    assert.deepEqual(corridorRect3D(corridor, rooms), { minX: 0, maxX: 2, minZ: 1, maxZ: 8, w: 2, d: 7, cx: 1, cz: 4.5 });
  }
  assert.equal(corridorRect3D({ ...c, x: 4 }, [room]).maxZ, 5);
  assert.equal(corridorRect3D({ ...c, y: 0 }, [room]).maxZ, 4);
});
test('only far walls stay tall in every quadrant', () => {
  for (const [angle, north, west] of [
    [0.22, true, true],
    [0.75, false, true],
    [-0.75, false, false],
    [-0.25, true, false],
  ])
    assert.deepEqual(wallCutawayState(Math.PI * angle), { north, west, east: !west, south: !north });
});
test('hat pixels are centered, inverted vertically and extruded twice', () => {
  const pixels = Array(16).fill('.'.repeat(16));
  pixels[0] = 'w' + '.'.repeat(15);
  pixels[15] = '.'.repeat(15) + 'k';
  assert.deepEqual(voxelizeHatDescriptor({ pixels, palette: { k: '#123456' } }), [
    ...[-0.5, 0.5].map((z) => ({ x: -7.5, y: 7.5, z, color: '#fff4df' })),
    ...[-0.5, 0.5].map((z) => ({ x: 7.5, y: -7.5, z, color: '#123456' })),
  ]);
  assert.deepEqual(voxelizeHatDescriptor(null), []);
});
test('decorative randomness repeats with the same seed', () => {
  const a = mulberry32(39),
    b = mulberry32(39);
  for (let i = 0; i < 100; i++) {
    const n = a();
    assert.equal(n, b());
    assert.ok(n >= 0 && n < 1);
  }
});
test('all module and chief plan pieces have a 3D type', () => {
  const modules = Object.values(require('./room-modules.js').catalog);
  const chief = require('./chief-room.js').plan.elements;
  const types = new Set([...modules.flatMap((m) => m.peças ?? []), ...chief].map((el) => el.tipo));
  assert.ok(types.has('desk') && types.has('pool'));
  assert.deepEqual(
    [...types].filter((t) => !SUPPORTED_FURNITURE_TYPES.includes(t)),
    [],
  );
});
