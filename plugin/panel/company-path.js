'use strict';

globalThis.officePath = (() => {
  const cell = 4;
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function portal(door, tile) {
    const horizontal = door.side === 'north' || door.side === 'south';
    const x = (door.x + (horizontal ? 0.5 : 0)) * tile;
    const y = (door.y + (horizontal ? 0 : 0.5)) * tile;
    return {
      outer: { x, y },
      inner: {
        x: x + (door.side === 'west' ? 8 : door.side === 'east' ? -8 : 0),
        y: y + (door.side === 'north' ? 48 : door.side === 'south' ? -8 : 0),
      },
    };
  }

  function containing(rooms, point) {
    return rooms.find((room) => point.x >= room.x && point.x < room.x + room.canvas.width &&
      point.y >= room.y && point.y < room.y + room.canvas.height);
  }

  // Four-way A* with a turn penalty, adapted from Habblaud's world/path/astar.ts.
  function indoors(room, from, to) {
    const width = room.canvas.width;
    const bottom = Math.floor((room.canvas.height - 4) / cell) * cell;
    const snap = (value) => Math.round(value / cell) * cell;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, snap(value)));
    const local = (point) => ({ x: clamp(point.x - room.x, 8, width - 8), y: clamp(point.y - room.y, 44, bottom) });
    const start = local(from);
    const goal = local(to);
    const key = (x, y) => y * width + x;
    const first = { ...start, g: 0, f: 0, facing: -1, prev: null };
    const open = [first];
    const best = new Map([[key(start.x, start.y), 0]]);

    while (open.length) {
      open.sort((a, b) => b.f - a.f);
      const current = open.pop();
      if (current.g !== best.get(key(current.x, current.y))) continue;
      if (current.x === goal.x && current.y === goal.y) {
        const path = [];
        for (let previous = current; previous.prev; previous = previous.prev) {
          path.push({ x: room.x + previous.x, y: room.y + previous.y, facing: previous.facing });
        }
        path.reverse();
        return path.filter((point, index) => point.facing !== path[index + 1]?.facing);
      }
      for (const [index, [dx, dy]] of directions.entries()) {
        const x = current.x + dx * cell;
        const y = current.y + dy * cell;
        if (x < 8 || x > width - 8 || y < 44 || y > bottom) continue;
        const destination = x === goal.x && y === goal.y;
        if (!destination && room.cabinetBlocks?.some((box) =>
          x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h)) continue;
        if (!destination && room.projectPlan?.pathBlocks.some((box) =>
          x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h)) continue;
        if (!destination && !room.projectPlan && room.desks?.some((desk) => x >= desk.x - 34 && x <= desk.x + desk.width / 2 &&
            y >= desk.y - 9 && y <= desk.y + 14)) continue;

        const g = current.g + 1 + (current.facing !== -1 && current.facing !== index ? 0.35 : 0);
        if (g >= (best.get(key(x, y)) ?? Infinity)) continue;
        best.set(key(x, y), g);
        open.push({ x, y, g, f: g + (Math.abs(x - goal.x) + Math.abs(y - goal.y)) / cell, facing: index, prev: current });
      }
    }
    return [];
  }

  function walk(rooms, from, to, map) {
    if (!map) return [];
    if (from.x === to.x && from.y === to.y) return [];
    const { tile, corridors, exit } = map;
    const byId = new Map(rooms.map((room) => [room.id, room]));
    const links = [...corridors, exit];
    function locate(point) {
      const room = containing(rooms, point);
      if (room) return { room, path: [] };
      let closest;
      let distance = Infinity;
      for (const link of links) {
        const vertical = link.doors[0].side === 'north' || link.doors[0].side === 'south';
        const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
        const center = vertical
          ? { x: (link.x + link.w / 2) * tile, y: clamp(point.y, link.y * tile, (link.y + link.h) * tile) }
          : { x: clamp(point.x, link.x * tile, (link.x + link.w) * tile), y: (link.y + link.h / 2) * tile };
        const metric = Math.hypot(point.x - center.x, point.y - center.y);
        if (metric >= distance) continue;
        const door = [...link.doors].sort((a, b) => Math.hypot(a.x * tile - center.x, a.y * tile - center.y) -
          Math.hypot(b.x * tile - center.x, b.y * tile - center.y))[0];
        const { outer, inner } = portal(door, tile);
        const adjacent = byId.get(door.roomId);
        if (!adjacent) continue;
        distance = metric;
        closest = { room: adjacent, pivot: inner, path: [center, outer, inner] };
      }
      return closest;
    }

    const start = locate(from);
    const end = locate(to);
    if (!start || !end) return [];
    const queue = [start.room.id];
    const visited = new Map([[start.room.id, null]]);
    for (let index = 0; index < queue.length && !visited.has(end.room.id); index++) {
      const id = queue[index];
      for (const link of corridors) {
        const next = link.from === id ? link.to : link.to === id ? link.from : null;
        if (!next || !byId.has(next) || visited.has(next)) continue;
        visited.set(next, { id, link });
        queue.push(next);
      }
    }
    if (!visited.has(end.room.id)) return [];
    const transitions = [];
    for (let id = end.room.id; id !== start.room.id;) {
      const previous = visited.get(id);
      transitions.push({ from: previous.id, to: id, link: previous.link });
      id = previous.id;
    }
    const path = [...start.path];
    let point = start.pivot ?? from;
    for (const step of transitions.reverse()) {
      const out = portal(step.link.doors.find((door) => door.roomId === step.from), tile);
      const enter = portal(step.link.doors.find((door) => door.roomId === step.to), tile);
      path.push(...indoors(byId.get(step.from), point, out.inner), out.inner, out.outer, enter.outer, enter.inner);
      point = enter.inner;
    }
    path.push(...indoors(end.room, point, end.pivot ?? to));
    if (end.pivot) path.push(...end.path.reverse());
    return path;
  }

  return { walk, portal, indoors };
})();
