'use strict';

const officeLayout = (() => {
  const TILE = 16;
  const CHIEF = '@chief';
  const SUPPORT = '@support';
  const GAP = 6;
  const WIDTH = 3;
  const MARGIN = 5;
  const STEPS = [2, 4, 8, 12, 16, 24, 32, 48, 64];
  const SIDES = ['north', 'east', 'south', 'west'];
  const OPPOSITE = { north: 'south', east: 'west', south: 'north', west: 'east' };
  const EXIT = { x: -2, y: 8, w: WIDTH, h: 6 };

  function hash(id) {
    let value = 2166136261;
    for (const ch of id) value = Math.imul(value ^ ch.codePointAt(0), 16777619);
    return value >>> 0;
  }

  function dimensions(mesas) {
    const needed = Math.max(1, Math.ceil(mesas));
    const tier = STEPS.find((step) => step >= needed) ?? Math.ceil(needed / 32) * 32;
    const columns = tier < 8 ? 2 : tier < 16 ? 3 : 4;
    const w = tier <= 2 ? 17 : tier <= 4 ? 19 : tier <= 8 ? 22 : tier <= 12 ? 25 : tier <= 16 ? 30 : tier <= 24 ? 36 : 44;
    // Reserve the vertical space for stacked seats even when all agents share one worktree.
    return { w, h: Math.max(12, 8 + Math.ceil(tier / 3) * 3, 7 + Math.ceil(tier / columns) * 4), tier, columns };
  }

  function overlap(a, b, margin = 0) {
    return a.x < b.x + b.w + margin && a.x + a.w + margin > b.x &&
      a.y < b.y + b.h + margin && a.y + a.h + margin > b.y;
  }

  function extension(parent, side, offset, size) {
    const { w, h } = size;
    if (side === 'east' || side === 'west') {
      return { ...size, x: side === 'east' ? parent.x + parent.w + GAP : parent.x - GAP - w, y: offset };
    }
    return { ...size, x: offset, y: side === 'south' ? parent.y + parent.h + GAP : parent.y - GAP - h };
  }

  function edge(parent, room, side, preferred) {
    const vertical = side === 'north' || side === 'south';
    const start = vertical ? Math.max(parent.x, room.x) : Math.max(parent.y, room.y);
    const end = vertical ? Math.min(parent.x + parent.w, room.x + room.w) : Math.min(parent.y + parent.h, room.y + room.h);
    if (end - start < WIDTH + 2) return null;
    const axis = Math.max(start + 1, Math.min(end - WIDTH - 1, preferred ?? Math.floor((start + end - WIDTH) / 2)));
    const begin = side === 'north' ? room.y + room.h : side === 'west' ? room.x + room.w
      : side === 'south' ? parent.y + parent.h : parent.x + parent.w;
    const finish = side === 'north' ? parent.y : side === 'west' ? parent.x : side === 'south' ? room.y : room.x;
    if (finish - begin < MARGIN) return null;
    const corridor = vertical ? { x: axis, y: begin, w: WIDTH, h: finish - begin }
      : { x: begin, y: axis, w: finish - begin, h: WIDTH };
    const center = (axis + 1);
    const door = (other, face) => {
      if (face === 'north' || face === 'south') return { roomId: other.id, side: face, x: center, y: face === 'north' ? other.y : other.y + other.h };
      return { roomId: other.id, side: face, x: face === 'west' ? other.x : other.x + other.w, y: center };
    };
    return { ...corridor, from: parent.id, to: room.id, doors: [door(parent, side), door(room, OPPOSITE[side])] };
  }

  function normals(room, parent) {
    return SIDES.filter((side) => side === 'north' ? room.y + room.h <= parent.y
      : side === 'south' ? parent.y + parent.h <= room.y
      : side === 'west' ? room.x + room.w <= parent.x : parent.x + parent.w <= room.x);
  }

  function clear(room, link, rooms, links) {
    if (!link || overlap(room, EXIT, 1) || overlap(link, EXIT, 1)) return false;
    if (rooms.some((other) => overlap(room, other, MARGIN) || (other.id !== link.from && overlap(link, other)))) return false;
    return !links.some((other) => overlap(room, other) || overlap(link, other, 1));
  }

  function anchored(room, size, anchor) {
    return { ...room, ...size, anchor,
      x: room.x - (anchor[0] === 'right' ? size.w - room.w : 0),
      y: room.y - (anchor[1] === 'bottom' ? size.h - room.h : 0) };
  }

  function expansionAnchor(room, side, rooms, links, height) {
    const mode = side === 'north' ? [['left', 'bottom'], ['right', 'bottom']]
      : side === 'south' ? [['left', 'top'], ['right', 'top']]
      : side === 'east' ? [['left', 'top'], ['left', 'bottom']]
      : [['right', 'top'], ['right', 'bottom']];
    if (room.anchor) mode.sort((a, b) => Number(b.join() === room.anchor.join()) - Number(a.join() === room.anchor.join()));
    return mode.find((anchor) => {
      // Width stops growing at four columns. Reserve the strip in the chosen
      // direction past every older boundary, so subsequent height steps can
      // grow arbitrarily without moving an older room or losing the doorway.
      const envelope = anchored(room, { w: 44, h: height }, anchor);
      return !overlap(envelope, EXIT, 1) &&
        !rooms.some((older) => overlap(envelope, older, MARGIN)) &&
        !links.some((link) => overlap(envelope, link));
    });
  }

  function reserveHeight(rooms, links) {
    const obstacles = [...rooms, ...links, EXIT];
    return Math.max(...obstacles.map((r) => r.y + r.h)) - Math.min(...obstacles.map((r) => r.y)) + 200;
  }

  function locate(id, size, rooms, links) {
    let best;
    const reserve = reserveHeight(rooms, links) + size.h * 2;
    let bestDistance = Infinity;
    let bestTie = Infinity;
    const seed = hash(id);
    for (const parent of rooms) {
      for (const side of SIDES) {
        const vertical = side === 'north' || side === 'south';
        const pStart = vertical ? parent.x : parent.y;
        const pSize = vertical ? parent.w : parent.h;
        const childSize = vertical ? size.w : size.h;
        const centered = Math.round(pStart + (pSize - childSize) / 2);
        const min = pStart - childSize + WIDTH + 2;
        const max = pStart + pSize - WIDTH - 2;
        // Rings on the parent's face, from center alignment outward. The outer
        // boundary of a finite plan always has at least one outward face.
        for (let ring = 0; ring <= Math.max(centered - min, max - centered); ring++) {
          for (const offset of (ring ? [centered - ring, centered + ring] : [centered])) {
            if (offset < min || offset > max) continue;
            const room = { id, ...extension(parent, side, offset, size) };
            const cx = room.x * 2 + room.w;
            const cy = room.y * 2 + room.h;
            const distance = cx * cx + cy * cy;
            if (distance > bestDistance) continue;
            const link = edge(parent, room, side);
            if (!clear(room, link, rooms, links)) continue;
            const anchor = expansionAnchor(room, side, rooms, links, reserve);
            if (!anchor) continue;
            const tie = hash(`${seed}/${parent.id}/${side}/${offset}`);
            if (distance === bestDistance && tie >= bestTie) continue;
            best = { room: { ...room, anchor }, link };
            bestDistance = distance;
            bestTie = tie;
          }
        }
      }
    }
    if (!best) throw new Error('Nenhuma face disponível para a sala ' + id);
    return best;
  }

  function base(supportTables, previous) {
    const chief = { id: CHIEF, x: -11, y: -8, w: 22, h: 16, slot: 0 };
    const old = previous?.rooms.find((room) => room.id === SUPPORT);
    const oldLink = previous?.corridors.find((link) => link.to === SUPPORT);
    const size = supportTables ? dimensions(supportTables + 1) : null;
    const support = { id: SUPPORT, x: chief.x + chief.w + GAP, y: -5,
      w: size ? Math.max(old?.w ?? 0, size.w) : old?.w ?? 16, h: size ? Math.max(old?.h ?? 0, size.h, 14) : old?.h ?? 12, slot: -1, ...(size ? { columns: size.columns, tier: size.tier } : {}) };
    const link = edge(chief, support, 'east', oldLink?.y);
    return { rooms: [chief, support], corridors: [link] };
  }

  function keepRoom(previous, size, rooms, links, savedLink) {
    const parent = rooms.find((room) => room.id === savedLink?.from);
    if (!parent) return null;
    const side = savedLink.doors[0].side;
    const vertical = side === 'north' || side === 'south';
    const preferred = vertical ? savedLink.x : savedLink.y;
    const reserve = reserveHeight(rooms, links) + size.h * 2;
    const anchor = expansionAnchor(previous, side, rooms, links, reserve);
    if (!anchor) return null;
    const room = anchored(previous, size, anchor);
    if (!normals(room, parent).includes(side)) return null;
    const link = edge(parent, room, side, preferred);
    return clear(room, link, rooms, links) ? { room, link } : null;
  }

  function plan(input, saved, options = {}) {
    const previous = saved?.version === 1 ? saved : null;
    const ignored = new Set(options.ignoredRoomIds ?? []);
    const existing = new Map((previous?.rooms ?? []).filter((room) => room.id !== options.linkedProjectId && !ignored.has(room.id)).map((room) => [room.id, room]));
    const savedLinks = new Map((previous?.corridors ?? []).map((link) => [link.to, link]));
    const projects = new Map(input.filter(({ id }) => id !== CHIEF && id !== SUPPORT && id !== options.linkedProjectId && !ignored.has(id)).map((entry) => [entry.id, entry]));
    for (const room of existing.values()) {
      if (room.slot > 0 && !projects.has(room.id)) projects.set(room.id, { id: room.id, mesas: room.tier, ordemDeAbertura: room.slot });
    }
    const ordered = [...projects.values()].sort((a, b) => {
      const first = existing.get(a.id), second = existing.get(b.id);
      return first && second ? first.slot - second.slot : first ? -1 : second ? 1
        : a.ordemDeAbertura - b.ordemDeAbertura || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
    const { rooms, corridors } = base(options.supportTables, previous);
    for (const [index, project] of ordered.entries()) {
      const old = existing.get(project.id);
      const savedLink = savedLinks.get(project.id);
      // Rooms never shrink. Older rooms and their links are accepted first.
      // Growth attempts keep the previous footprint inside the new one. On
      // conflict, only the current suffix is considered for placement again.
      const next = dimensions(Math.max(project.mesas, old?.tier ?? 0));
      const size = old ? { ...next, w: Math.max(old.w, next.w), h: Math.max(old.h, next.h) } : next;
      const fit = (old && keepRoom(old, size, rooms, corridors, savedLink)) ?? locate(project.id, size, rooms, corridors);
      rooms.push({ ...fit.room, slot: old?.slot ?? index + 1 });
      corridors.push(fit.link);
    }
    const exit = { ...EXIT, from: CHIEF, to: '@exit', doors: [{ roomId: CHIEF, side: 'south', x: EXIT.x + 1, y: EXIT.y }] };
    return { version: 1, rooms, corridors, doors: [...corridors.flatMap((link) => link.doors), ...exit.doors], exit };
  }

  function tableUnits(desks, agents) {
    const byDesk = new Map(desks.map((desk) => [desk.id, { roomId: desk.roomId, count: 0 }]));
    for (const agent of agents) {
      const desk = byDesk.get(agent.deskId);
      if (desk) desk.count++;
    }
    const result = new Map();
    for (const { roomId, count } of byDesk.values()) result.set(roomId, (result.get(roomId) ?? 0) + Math.max(1, count));
    return result;
  }

  return { plan, dimensions, overlap, tableUnits, CHIEF, SUPPORT, TILE };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeLayout;
else globalThis.officeLayout = officeLayout;
