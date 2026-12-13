'use strict';

const agentGeometry = (() => {
  const HIT_WIDTH = 24;
  const HIT_HEIGHT = 36;
  const SEAT_GAP = 32;
  const ROW_GAP = 46;
  const MAX_ZOOM = 3.6;
  const LABEL_MIN_ZOOM = 0.9;
  const OUTLINE = 4;

  function seat(x, y, index) {
    // Mesa no meio: os 3 primeiros ficam acima dela, os demais abaixo (3 por fileira).
    if (index < 3) return { x: x + 20 + index * SEAT_GAP, y: y - 16 };
    const k = index - 3;
    return { x: x + 20 + k % 3 * SEAT_GAP, y: y + 34 + Math.floor(k / 3) * ROW_GAP };
  }

  function lowerRows(count) {
    return Math.ceil(Math.max(0, count - 3) / 3);
  }

  function monitorBounds(x, y, tile = 1) {
    return { left: (x - 22) / tile, top: (y - 11) / tile, width: 21 / tile, height: 15 / tile };
  }

  function screenForDesk(people, terminalCount) {
    const activity = (person) => person.state === 'working' ? 2 : person.state === 'waiting' ? 1 : 0;
    const recent = (person) => person.screenAt ?? person.stateSince ?? 0;
    const active = people.reduce((best, person) => (
      !best || activity(person) > activity(best) || (activity(person) === activity(best) &&
        (recent(person) > recent(best) || (recent(person) === recent(best) && person.id < best.id))) ? person : best
    ), null);
    return active?.screen ?? (terminalCount > 0 ? 'terminal' : 'off');
  }

  function hitBounds(x, y) {
    return { left: x - HIT_WIDTH / 2, top: y - HIT_HEIGHT, width: HIT_WIDTH, height: HIT_HEIGHT };
  }

  function fitOverview(width, height, bounds) {
    return Math.max(0.01, Math.min(
      Math.max(1, width - 18) / (bounds.right - bounds.left),
      Math.max(1, height - 18) / (bounds.bottom - bounds.top),
      1.8,
    ));
  }

  function clampZoom(scale, overview) {
    return Math.min(MAX_ZOOM, Math.max(Math.min(0.55, overview), scale));
  }

  return { seat, lowerRows, monitorBounds, screenForDesk, hitBounds, fitOverview, clampZoom, ROW_GAP, LABEL_MIN_ZOOM, OUTLINE };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = agentGeometry;
else globalThis.agentGeometry = agentGeometry;
