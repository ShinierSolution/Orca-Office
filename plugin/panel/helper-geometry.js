'use strict';

// T16b: geometria pura dos ajudantes. Corujas (comandos em segundo plano) voam em elipses aninhadas sobre a
// mesa do agente, sem limite de quantidade; estagiários (subagentes) compartilham vagas na sala.
const officeHelperGeometry = (() => {
  const OWL_MIN_GAP = 6;
  const LIFT = 22; // a órbita fica acima do tampo, na altura do monitor
  const BASE_RX = 26;
  const STEP_RX = 13;
  const BASE_RY = 8;
  const STEP_RY = 7;

  // Anel r comporta 5 + 3r corujas: elipses aninhadas nunca se cruzam, então duas corujas de anéis diferentes
  // ficam separadas por pelo menos STEP_RY; no mesmo anel giram juntas com espaçamento angular fixo.
  function owlSlot(index) {
    let ring = 0;
    let start = 0;
    while (index >= start + 5 + 3 * ring) {
      start += 5 + 3 * ring;
      ring++;
    }
    const capacity = 5 + 3 * ring;
    const k = index - start;
    return {
      ring, capacity,
      phase: (2 * Math.PI * k) / capacity + ring * 0.9,
      rx: BASE_RX + ring * STEP_RX,
      ry: BASE_RY + ring * STEP_RY,
      speed: 0.9 / (1 + ring * 0.35), // rad/s: anéis externos planam mais devagar
      dir: ring % 2 ? -1 : 1,
    };
  }

  function owlPosition(center, index, time, reduced = false) {
    const slot = owlSlot(index);
    const t = reduced ? 0 : time / 1000;
    const angle = slot.phase + slot.dir * slot.speed * t;
    const x = center.x + slot.rx * Math.cos(angle);
    const y = center.y - LIFT + slot.ry * Math.sin(angle);
    // Velocidade em x decide para que lado a coruja olha.
    const vx = -Math.sin(angle) * slot.dir;
    const frame = reduced ? 1 : Math.floor(time / 140 + index) % 3;
    return { x, y, frame, facing: vx >= 0 ? 'right' : 'left', ring: slot.ring };
  }

  // Uma fila compartilhada por sala. Calcula os destinos apenas quando muda a planta ou a ordem das mesas.
  function internPlaces(elements, floor, grid) {
    const seats = [], activities = [], standing = [];
    const free = (x, y) => x >= floor.x + 8 && x <= floor.x + floor.w - 8 &&
      y >= floor.y + 12 && y <= floor.y + floor.h - 4 &&
      !grid.blocked[Math.round(y / grid.cell) * grid.columns + Math.round(x / grid.cell)];
    for (const p of elements) {
      if (p.assento && p.station === undefined && !p.parede) {
        const count = Math.max(p.w, p.h) / 16;
        for (let i = 0; i < count; i++) {
          seats.push({ x: p.x + (p.w > p.h ? 8 + i * 16 : p.w / 2),
            y: p.y + (p.h > p.w ? 14 + i * 16 : p.h - 2), seated: true, prop: 'tablet' });
        }
      }
      if (p.tipo !== 'bookshelf' && p.tipo !== 'printer') continue;
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const spot = [[cx,p.y+p.h+12],[p.x-12,cy],[p.x+p.w+12,cy],[cx,p.y-12]]
        .find(([x,y]) => free(x,y) && activities.every(a => Math.hypot(a.x-x,a.y-y) >= 14));
      if (spot) activities.push({ x: spot[0], y: spot[1], prop: p.tipo === 'printer' ? 'paper' : 'book' });
    }
    for (let y = floor.y + 16; y < floor.y + floor.h; y += 16) {
      for (let x = floor.x + 8; x < floor.x + floor.w; x += 16) {
        if (free(x,y) && activities.every(a => Math.hypot(a.x-x,a.y-y) >= 14)) standing.push({ x, y, prop: 'tablet' });
      }
    }
    const assigned = [];
    return (index, desk) => {
      const key = desk.x + '/' + desk.y;
      if (assigned[index]?.key === key) return assigned[index].point;
      assigned.length = index;
      const used = new Set(assigned.map(a => a.point));
      for (const group of [seats, activities, standing]) {
        let point, best = Infinity;
        for (const p of group) {
          if (used.has(p)) continue;
          const d = Math.hypot(p.x - desk.x, p.y - desk.y);
          if (d < best) { best = d; point = p; }
        }
        if (point) {
          assigned.push({ key, point });
          return point;
        }
      }
      const point = { ...desk, y: desk.y + 8, prop: 'tablet' };
      assigned.push({ key, point });
      return point;
    };
  }

  function internSpawn(seat, index) {
    return { x: seat.x + (index % 2 ? -14 : 14), y: seat.y + 8 };
  }

  function facing(dx, dy, fallback) {
    if (!dx && !dy) return fallback;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  }

  // Anda `distance` px pelo caminho (lista de pontos). Não muta o caminho recebido.
  function advance(point, route, distance) {
    let { x, y } = point;
    let dir = point.facing ?? 'down';
    const rest = [...route];
    let budget = distance;
    while (budget > 0 && rest.length) {
      const next = rest[0];
      const length = Math.hypot(next.x - x, next.y - y);
      dir = facing(next.x - x, next.y - y, dir);
      if (length > budget) {
        x += ((next.x - x) * budget) / length;
        y += ((next.y - y) * budget) / length;
        budget = 0;
        break;
      }
      x = next.x;
      y = next.y;
      rest.shift();
      budget -= length;
    }
    return { x, y, route: rest, facing: dir, moving: rest.length > 0 };
  }

  return { owlSlot, owlPosition, internPlaces, internSpawn, advance, OWL_MIN_GAP };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeHelperGeometry;
else globalThis.officeHelperGeometry = officeHelperGeometry;
