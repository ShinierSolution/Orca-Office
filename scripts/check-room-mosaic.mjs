import assert from 'node:assert/strict';
import mosaic from '../plugin/panel/room-mosaic.js';

for (const [width, height, counts] of [[22, 19, [1, 2, 3, 4, 2]], [14, 10, [2]], [16, 12, [1, 2, 3]]]) {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let inRange = 0;
  let failures = 0;
  let fallback = 0;
  for (let seed = 0; seed < 300; seed++) {
    const input = { width, height, seed,
      doors: [{ side: 'south', pos: Math.floor(width / 2) - 1, w: 3 }],
      worktrees: counts.map((count, i) => ({ id: 'worktree-' + i, count })) };
    const result = mosaic.plan(input);
    if (!result.complete) failures++;
    if (result.config.optional < 2) fallback++;
    min = Math.min(min, result.density);
    max = Math.max(max, result.density);
    sum += result.density;
    if (result.density >= 0.15 && result.density <= 0.28) inRange++;
  }
  console.log(JSON.stringify({ width, height, seeds: 300, failures, fallback, inRange,
    min: +min.toFixed(3), mean: +(sum / 300).toFixed(3), max: +max.toFixed(3) }));
  if (failures) process.exitCode = 1;
}
assert.equal(process.exitCode ?? 0, 0);
