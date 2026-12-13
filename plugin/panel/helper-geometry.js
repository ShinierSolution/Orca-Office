'use strict';

// T16b: geometria pura dos ajudantes. Corujas (comandos em segundo plano) voam em elipses aninhadas sobre a
// mesa do agente, sem limite de quantidade; estagiários (subagentes) vão da mesa até os armários de arquivos.
const officeHelperGeometry = (() => {
  const MAX_INTERNS = 4;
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

  function internLayout(items, max = MAX_INTERNS) {
    const list = Array.isArray(items) ? items : [];
    return { shown: list.slice(0, max), extra: Math.max(0, list.length - max) };
  }

  // Nascem ao lado da cadeira do agente, em leque.
  function internSpawn(seat, index) {
    const side = index % 2 ? -1 : 1;
    return { x: seat.x + side * (14 + Math.floor(index / 2) * 8), y: seat.y + 8 };
  }

  // Cada estagiário escolhe um armário (rodízio); quem cai no mesmo armário fica ao lado do anterior.
  function internTarget(cabinets, index, seat) {
    if (!cabinets?.length) return { x: seat.x - 18 - (index % 2) * 9, y: seat.y + 12 + Math.floor(index / 2) * 9 };
    const cabinet = cabinets[index % cabinets.length];
    const k = Math.floor(index / cabinets.length);
    const offset = k === 0 ? 0 : (k % 2 ? 1 : -1) * 6 * Math.ceil(k / 2);
    return { x: cabinet.x + offset, y: cabinet.y + 8 }; // logo abaixo do rótulo da gaveta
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

  return { owlSlot, owlPosition, internLayout, internSpawn, internTarget, advance, MAX_INTERNS, OWL_MIN_GAP };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeHelperGeometry;
else globalThis.officeHelperGeometry = officeHelperGeometry;
