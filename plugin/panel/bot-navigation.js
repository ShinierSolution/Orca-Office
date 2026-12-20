'use strict';

// Paradas e ritmo de passeio dos robôs (bots do Orca). Coordenadas locais da sala.
// Os robôs nunca pisam em mesas ou cadeiras: as paradas ficam em células livres da grade avoidSeats,
// encostadas nas cadeiras (salas de projeto/Suporte) ou espalhadas pela circulação (Sala do Chefe).
const officeBotNavigation = (() => {
  const DWELL_MS = 7000;
  const NEAR_SEAT = 12;
  const MIN_SPACING = 16;
  const MAX_STOPS = 24;
  // Abaixo da faixa da parede norte: lá ficam as portas e o robô taparia a passagem.
  const MIN_STOP_Y = 64;
  const CHIEF = '@chief';

  function hash(text) {
    let value = 2166136261;
    for (const char of String(text)) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0;
    return value;
  }

  const gap = (point, box) => Math.max(box.x - point.x, point.x - (box.x + box.w), box.y - point.y, point.y - (box.y + box.h), 0);

  function botStops(room) {
    const path = globalThis.officePath;
    const g = path.grid(room, { avoidSeats: true });
    const key = (x, y) => (y / g.cell) * g.columns + x / g.cell;
    const free = (x, y) => x >= 8 && x <= g.width - 8 && y >= 44 && y <= g.bottom && !g.blocked[key(x, y)];
    const cells = [];
    for (let y = 44; y <= g.bottom; y += g.cell) for (let x = 8; x <= g.width - 8; x += g.cell) if (free(x, y)) cells.push({ x, y });
    // Fica só com a maior região livre conectada: toda parada precisa ser alcançável pelo mesmo corredor.
    const seen = new Set();
    let main = [];
    for (const first of cells) {
      if (seen.has(key(first.x, first.y))) continue;
      const component = [];
      const queue = [first];
      seen.add(key(first.x, first.y));
      for (let i = 0; i < queue.length; i++) {
        const at = queue[i];
        component.push(at);
        for (const [dx, dy] of [[g.cell, 0], [-g.cell, 0], [0, g.cell], [0, -g.cell]]) {
          const x = at.x + dx, y = at.y + dy;
          if (!free(x, y) || seen.has(key(x, y))) continue;
          seen.add(key(x, y));
          queue.push({ x, y });
        }
      }
      if (component.length > main.length) main = component;
    }
    main = main.filter((cell) => cell.y >= MIN_STOP_Y).sort((a, b) => a.y - b.y || a.x - b.x);
    const seats = (room.projectPlan?.elements ?? []).filter(path.isSeat);
    const nearSeat = room.id !== CHIEF && seats.length > 0;
    const pool = nearSeat ? main.filter((cell) => seats.some((seat) => gap(cell, seat) <= NEAR_SEAT)) : main;
    const spacing = nearSeat ? MIN_SPACING : MIN_SPACING * 3;
    const cap = nearSeat ? MAX_STOPS : 12;
    const stops = [];
    for (const cell of pool.length ? pool : main) {
      if (stops.length >= cap) break;
      if (stops.every((stop) => Math.hypot(stop.x - cell.x, stop.y - cell.y) >= spacing)) stops.push({ x: cell.x, y: cell.y });
    }
    return stops;
  }

  // Cada robô ocupa uma parada por DWELL_MS e depois segue para a próxima; com movimento reduzido fica na primeira.
  function pickStop(stops, seed, time, reduced) {
    if (!stops.length) return undefined;
    if (reduced) return stops[0];
    return stops[(Math.floor(time / DWELL_MS) + hash(seed)) % stops.length];
  }

  return { botStops, pickStop, DWELL_MS, MIN_STOP_Y };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeBotNavigation;
globalThis.officeBotNavigation = officeBotNavigation;
