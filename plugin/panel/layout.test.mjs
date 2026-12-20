import assert from 'node:assert/strict';
import test from 'node:test';
import layout from './layout.js';

const projects = Array.from({ length: 48 }, (_, i) => ({
  id: 'project-' + i,
  mesas: [1, 2, 3, 5, 8, 10, 13, 17][i % 8],
  ordemDeAbertura: i,
}));
const { rooms, corridors, doors, exit } = layout.plan(projects);

test('planeja 48 salas deterministicamente e o prefixo fica estável ao abrir outra sala', () => {
  assert.deepEqual(layout.plan(projects), layout.plan([...projects].reverse()));
  const short = layout.plan(projects.slice(0, -1));
  assert.deepEqual(rooms.slice(0, -1), short.rooms);
  assert.deepEqual(corridors.slice(0, -1), short.corridors);
  assert.equal(rooms.length, 50);
  assert.equal(rooms[0].x + rooms[0].w / 2, 0);
  assert.equal(rooms[0].y + rooms[0].h / 2, 0);
  assert.ok(rooms.slice(2).some(room => room.x < 0 && room.y > 0));
  assert.ok(rooms.slice(2).some(room => room.x > 0 && room.y < 0));
});

test('evita sobreposições e cada projeto é alcançável pelo corredor reto do pai', () => {
  const reachable = new Set([layout.CHIEF]);
  const index = new Map(rooms.map((room) => [room.id, room]));
  assert.equal(corridors.length, rooms.length - 1);
  for (const [i, a] of rooms.entries()) {
    for (const b of rooms.slice(i + 1)) assert.equal(layout.overlap(a, b, 5), false);
  }
  for (const [i, link] of corridors.entries()) {
    assert.ok(reachable.has(link.from));
    reachable.add(link.to);
    for (const room of rooms) assert.equal(layout.overlap(link, room), false);
    for (const later of corridors.slice(i + 1)) assert.equal(layout.overlap(link, later), false);
    assert.equal(layout.overlap(link, exit), false);
    assert.ok(link.w === 3 || link.h === 3);
    for (const door of link.doors) {
      const room = index.get(door.roomId);
      const horizontal = door.side === 'north' || door.side === 'south';
      const expected = horizontal ? room.y + (door.side === 'south' ? room.h : 0) : room.x + (door.side === 'east' ? room.w : 0);
      assert.equal(horizontal ? door.y : door.x, expected);
    }
  }
  assert.equal(reachable.size, rooms.length);
  assert.equal(doors.length, 2 * corridors.length + 1);
});

test('cresce monotonicamente e o mesmo degrau mantém toda a planta', () => {
  for (let i = 1; i < 200; i++) {
    const before = layout.dimensions(i);
    const after = layout.dimensions(i + 1);
    assert.ok(before.w <= after.w && before.h <= after.h);
  }
  const previous = layout.plan(projects);
  const updated = projects.map((entry, index) => index === 0 ? { ...entry, mesas: 2 } : entry);
  assert.deepEqual(layout.plan(updated, previous), previous);
});

test('crescimento de um degrau preserva a área original e as salas mais antigas', () => {
  const previous = layout.plan(projects);
  for (const index of [0, 3, 9, 17, 28]) {
    const old = previous.rooms[index + 2];
    const updated = projects.map((entry, i) => i === index ? { ...entry, mesas: old.tier + 1 } : entry);
    const next = layout.plan(updated, previous);
    assert.deepEqual(next.rooms.slice(0, index + 2), previous.rooms.slice(0, index + 2));
    assert.deepEqual(next.corridors.slice(0, index + 1), previous.corridors.slice(0, index + 1));
    const expanded = next.rooms[index + 2];
    assert.ok(expanded.x <= old.x && expanded.y <= old.y);
    assert.ok(expanded.x + expanded.w >= old.x + old.w && expanded.y + expanded.h >= old.y + old.h);
    assert.ok(expanded.w * expanded.h > old.w * old.h);
  }
});

test('conta worktrees e um assento extra de cada agente além do primeiro', () => {
  assert.deepEqual([...layout.tableUnits([{ id: 'a', roomId: 'root' }, { id: 'b', roomId: 'root' }],
    [{ deskId: 'a' }, { deskId: 'a' }, { deskId: 'a' }])], [['root', 4]]);
});

test('sala nova de cinco mesas fica compacta sem reduzir a sala legada nem alterar a porta', () => {
  const input = [{ id: 'cinco', mesas: 5, ordemDeAbertura: 1 }];
  const fresh = layout.plan(input);
  const room = fresh.rooms.find(({ id }) => id === 'cinco');
  assert.deepEqual({ w: room.w, h: room.h }, { w: 22, h: 19 });
  // Expand away from the only doorway, simulating a version 1 room saved before the compact tiers.
  const link = fresh.corridors.find(({ to }) => to === room.id);
  const door = link.doors.find(({ roomId }) => roomId === room.id);
  const old = { ...room, w: 33, h: 25 };
  if (door.side === 'east') old.x -= old.w - room.w;
  if (door.side === 'south') old.y -= old.h - room.h;
  const saved = { ...fresh, rooms: fresh.rooms.map((item) => item === room ? old : item) };
  const restored = layout.plan(input, saved);
  assert.deepEqual(restored.rooms.find(({ id }) => id === room.id), old);
  assert.deepEqual(restored.corridors, saved.corridors);
});

test('ignoredRoomIds remove a sala fantasma salva sem mexer nas demais salas', () => {
  const three = projects.slice(0, 3);
  const saved = layout.plan([...three, { id: 'ghost', mesas: 1, ordemDeAbertura: 99 }]);
  assert.ok(saved.rooms.some(({ id }) => id === 'ghost'));
  const cleaned = layout.plan(three, saved, { ignoredRoomIds: ['ghost'] });
  assert.equal(cleaned.rooms.some(({ id }) => id === 'ghost'), false);
  assert.equal(cleaned.corridors.some(({ to, from }) => to === 'ghost' || from === 'ghost'), false);
  assert.deepEqual(cleaned, layout.plan(three));
});

test('sem ignoredRoomIds a sala salva continua preservada (comportamento legado)', () => {
  const three = projects.slice(0, 3);
  const saved = layout.plan([...three, { id: 'ghost', mesas: 1, ordemDeAbertura: 99 }]);
  assert.ok(layout.plan(three, saved).rooms.some(({ id }) => id === 'ghost'));
});

test('ignoredRoomIds também descarta o projeto ghost vindo da entrada', () => {
  const three = projects.slice(0, 3);
  const result = layout.plan([...three, { id: 'ghost', mesas: 1, ordemDeAbertura: 99 }], undefined, { ignoredRoomIds: ['ghost'] });
  assert.deepEqual(result, layout.plan(three));
});
