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

  // Heap mínimo de custos distintos. Cada custo tem uma pilha para reproduzir
  // o desempate original (sort estável e pop) sem reordenar nós empatados.
  class Frontier {
    heap = [];
    buckets = new Map();

    push(node) {
      const cost = node.f;
      const bucket = this.buckets.get(cost);
      if (bucket) {
        bucket.push(node);
        return;
      }
      this.buckets.set(cost, [node]);
      const heap = this.heap;
      let i = heap.length;
      while (i) {
        const parent = (i - 1) >> 1;
        if (cost >= heap[parent]) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = cost;
    }

    pop() {
      const heap = this.heap;
      const cost = heap[0];
      const bucket = this.buckets.get(cost);
      const node = bucket.pop();
      if (bucket.length) return node;
      this.buckets.delete(cost);
      const last = heap.pop();
      if (heap.length) {
        let i = 0;
        while (2*i+1 < heap.length) {
          let child = 2*i+1;
          if (child+1 < heap.length && heap[child+1] < heap[child]) child++;
          if (heap[child] >= last) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = last;
      }
      return node;
    }
  }

  // Rasteriza os retângulos uma vez por busca, inclusive armários que podem mudar.
  // Peça em que alguém se senta: assentos do mosaico e a cadeira do Chefe.
  const isSeat = (piece) => (piece.assento || /chair/.test(piece.tipo ?? '')) && !piece.parede;

  // avoidSeats (robôs): bloqueia também assentos e dá uma célula de folga a todos os móveis.
  function obstacles(room, columns, rows, avoidSeats = false) {
    const blocked = new Uint8Array(columns * rows);
    const pad = avoidSeats ? cell : 0;
    function mark(left,top,right,bottom) {
      left -= pad; top -= pad; right += pad; bottom += pad;
      const x = Math.max(0,Math.ceil(left/cell));
      const end = Math.min(columns,Math.ceil(right/cell));
      const stop = Math.min(rows,Math.ceil(bottom/cell));
      if (end <= x) return;
      for (let y = Math.max(0,Math.ceil(top/cell)); y < stop; y++) {
        blocked.fill(1,y*columns+x,y*columns+end);
      }
    }
    for (const boxes of [room.cabinetBlocks,room.projectPlan?.pathBlocks]) {
      for (const b of boxes ?? []) mark(b.x,b.y,b.x+b.w,b.y+b.h);
    }
    if (avoidSeats) for (const b of room.projectPlan?.elements ?? []) if (isSeat(b)) mark(b.x,b.y,b.x+b.w,b.y+b.h);
    if (!room.projectPlan) for (const d of room.desks ?? []) {
      mark(d.x-34,d.y-9,(Math.floor((d.x+d.width/2)/cell)+1)*cell,d.y+15);
    }
    return blocked;
  }

  // Four-way A* with a turn penalty, adapted from Habblaud's world/path/astar.ts.
  function indoors(room, from, to, options = {}) {
    const width = room.canvas.width;
    const bottom = Math.floor((room.canvas.height - 4) / cell) * cell;
    const snap = (value) => Math.round(value / cell) * cell;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, snap(value)));
    const local = (point) => ({ x: clamp(point.x - room.x, 8, width - 8), y: clamp(point.y - room.y, 44, bottom) });
    const start = local(from);
    const goal = local(to);
    const columns = Math.ceil(width/cell);
    const rows = bottom/cell+1;
    const key = (x,y) => (y/cell)*columns+x/cell;
    const blocked = obstacles(room,columns,rows,options.avoidSeats === true);
    const best = new Float64Array(columns*rows).fill(Infinity);
    best[key(start.x,start.y)] = 0;
    const open = new Frontier();
    open.push({ ...start, g: 0, f: 0, facing: -1, prev: null });

    while (open.heap.length) {
      const current = open.pop();
      if (current.g !== best[key(current.x,current.y)]) continue;
      if (current.x === goal.x && current.y === goal.y) {
        const path = [];
        for (let previous = current; previous.prev; previous = previous.prev) {
          path.push({ x: room.x + previous.x, y: room.y + previous.y, facing: previous.facing });
        }
        path.reverse();
        return path.filter((point, index) => point.facing !== path[index + 1]?.facing);
      }
      for (let index = 0; index < directions.length; index++) {
        const dx = directions[index][0], dy = directions[index][1];
        const x = current.x + dx * cell;
        const y = current.y + dy * cell;
        if (x < 8 || x > width - 8 || y < 44 || y > bottom) continue;
        const destination = x === goal.x && y === goal.y;
        const id = key(x,y);
        if (!destination && blocked[id]) continue;
        const g = current.g + 1 + (current.facing !== -1 && current.facing !== index ? 0.35 : 0);
        if (g >= best[id]) continue;
        best[id] = g;
        open.push({ x, y, g, f: g + (Math.abs(x - goal.x) + Math.abs(y - goal.y)) / cell, facing: index, prev: current });
      }
    }
    return [];
  }

  function walk(rooms, from, to, map, options = {}) {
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
      path.push(...indoors(byId.get(step.from), point, out.inner, options), out.inner, out.outer, enter.outer, enter.inner);
      point = enter.inner;
    }
    path.push(...indoors(end.room, point, end.pivot ?? to, options));
    if (end.pivot) path.push(...end.path.reverse());
    return path;
  }

  // Grade de células bloqueadas em coordenadas locais da sala (usada para escolher paradas dos robôs).
  function grid(room, options = {}) {
    const width = room.canvas.width;
    const bottom = Math.floor((room.canvas.height - 4) / cell) * cell;
    const columns = Math.ceil(width/cell);
    const rows = bottom/cell+1;
    return { cell, width, bottom, columns, rows, blocked: obstacles(room, columns, rows, options.avoidSeats === true) };
  }

  return { walk, portal, indoors, grid, isSeat };
})();
