import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import mosaic from '../plugin/panel/room-mosaic.js';
import project from '../plugin/panel/project-room.js';
import cabinet from '../plugin/panel/cabinet-layout.js';
import layout from '../plugin/panel/layout.js';
import wall from '../plugin/panel/wall-layout.js';
import '../plugin/panel/company-path.js';

// Run timing assertions outside the parallel plugin suite, without unrelated test workers.
// Use --large to test the large room alone in a fresh Node process.
function checkLargeRoom() {
  const input = { width: 40, height: 30, seed: 'room10',
    doors: [{ side: 'west', pos: 2, w: 3 }, { side: 'north', pos: 5, w: 3 }],
    worktrees: Array.from({ length: 10 }, (_, i) => ({ id: 'wt' + i, count: 1 + i % 3 })) };
  const start = performance.now();
  const result = mosaic.plan(input);
  const elapsed = performance.now() - start;
  console.log('40×30 ms', elapsed.toFixed(1));
  assert.ok(result.complete && result.stations.length === 19);
  assert.ok(elapsed <= 60, '40×30 exceeds 60 ms');
}
if (process.argv.includes('--large')) {
  checkLargeRoom();
  process.exit(0);
}

// Pipe the output of orca plugin dev request plugin office.snapshot --json.
const next = JSON.parse(readFileSync(0, 'utf8')).result.result;
const plan = next.layout;
const live = new Map(next.rooms.filter(r => r.open && plan.rooms.some(p => p.id === r.id)).map(r => [r.id, r]));
const necessary = new Set([layout.CHIEF, layout.SUPPORT, ...live.keys()]);
for (const c of [...plan.corridors].reverse()) if (necessary.has(c.to)) necessary.add(c.from);
const doors = [...plan.corridors.filter(c => necessary.has(c.from) && necessary.has(c.to)).flatMap(c => c.doors), ...plan.exit.doors];
const inputs = [];
for (const r of plan.rooms) {
  const support = r.id === layout.SUPPORT;
  if (!support && (r.slot <= 0 || !live.has(r.id))) continue;
  const width = r.w * 16, height = r.h * 16;
  const local = doors.filter(d => d.roomId === r.id).map(d => {
    const { outer } = officePath.portal(d, 16);
    return { side: d.side, x: outer.x - r.x * 16, y: outer.y - r.y * 16 };
  });
  const desks = next.desks.filter(d => d.roomId === r.id).map(({ id }) => ({
    id, count: next.agents.filter(a => a.deskId === id).length,
  }));
  if (support) desks.unshift({ id: '@support-bench', count: 0 });
  const name = support ? 'Suporte' : live.get(r.id).name;
  const decor = wall.decor(width, height, local, support ? 'support' : 'project', Math.min(126, Math.max(44, name.length * 5 + 12)));
  inputs.push({ id: support ? next.linkedProject?.id ?? r.id : r.id, width, height, desks, doors: local,
    wallReserved: [decor.title, decor.mark].filter(Boolean), fixedActor: support ? 'support' : undefined });
}
assert.ok(inputs.length);
const start = performance.now();
const results = inputs.map(input => {
  const t = performance.now();
  const room = project.plan(input, cabinet.positions, cabinet.overlap);
  return [input.width / 16, input.height / 16, input.desks.length, room.complete, room.config.optional, Math.round(performance.now() - t)];
});
const elapsed = performance.now() - start;
console.log('w h worktrees complete optional ms', results, 'total ms', elapsed.toFixed(1));
assert.ok(results.every(row => row[3]));
assert.ok(elapsed <= 300, 'Snapshot exceeds 300 ms');
checkLargeRoom();
