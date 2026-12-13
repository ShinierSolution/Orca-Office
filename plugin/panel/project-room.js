'use strict';

const officeProjectRoom = (() => {
  const mosaic = typeof module !== 'undefined' && module.exports ? require('./room-mosaic.js') : officeRoomMosaic;
  const TILE = 16;
  const SWATCHES = [
    { shirt: '#8e70bd', chair: 'purple' },
    { shirt: '#3f8a62', chair: 'green' },
    { shirt: '#b44a4a', chair: 'red' },
    { shirt: '#bc823f', chair: 'gold' },
  ];

  function plan({ id, width, height, desks, doors, wallReserved = [], fixedActor }, cabinetPositions) {
    const inner = { x: 1, y: 3, w: width / TILE - 2, h: height / TILE - 4 };
    const floor = { x: inner.x * TILE, y: inner.y * TILE, w: inner.w * TILE, h: inner.h * TILE };
    const boxForDoor = ({ side, x, y }) => {
      const northSouth = side === 'north' || side === 'south';
      const pos = (northSouth ? x - floor.x : y - floor.y) / TILE;
      const span = northSouth ? inner.w : inner.h;
      const start = Math.max(0, Math.min(span - 3, Math.floor(pos) - 1));
      return { side, pos: start, w: 3 };
    };
    const doorTiles = doors.map(boxForDoor);
    const portalAreas = doorTiles.map((door) => toPixels(mosaic.doorBox(door, inner.w, inner.h)));
    const cabinets = cabinetPositions({ width, height, obstacles: portalAreas });

    function toPixels(rect) {
      return { x: (rect.x + inner.x) * TILE, y: (rect.y + inner.y) * TILE, w: rect.w * TILE, h: rect.h * TILE };
    }

    function toTiles(rect) {
      const left = Math.max(0, Math.floor(rect.x / TILE) - inner.x);
      const top = Math.max(0, Math.floor(rect.y / TILE) - inner.y);
      return { x: left, y: top,
        w: Math.min(inner.w, Math.ceil((rect.x + rect.w) / TILE) - inner.x) - left,
        h: Math.min(inner.h, Math.ceil((rect.y + rect.h) / TILE) - inner.y) - top };
    }

    // Keep both the storage column and its walkable aisle clear even before the folder list arrives.
    const archive = { x: inner.w - 2, y: 0, w: 2, h: inner.h };
    const access = cabinets.map(({ access: point }) => ({ x: point.x - inner.x, y: point.y - inner.y }));
    const obstacles = cabinets.map(({ bounds }) => toTiles(bounds)).filter(r => r.w > 0 && r.h > 0);
    const packed = mosaic.plan({ width: inner.w, height: inner.h, doors: doorTiles, obstacles, access,
      exclusive: [archive], worktrees: desks, seed: id, fixedActor,
      wallReserved: wallReserved.map(({ x, w }) => ({ x: (x - floor.x - 3) / TILE, w: (w + 6) / TILE })) });

    const stations = packed.stations.map(({ worktreeId, index, desk, chair }) => {
      const table = toPixels(desk);
      const north = chair.y < desk.y;
      const x = table.x + table.w / 2;
      const y = table.y + table.h;
      const seat = { x, y: y + (north ? -18 : 12), dir: north ? 'down' : 'up',
        chairOffset: north ? 3 : 1, ...(north ? { tableEdge: 2 } : {}) };
      return { worktreeId, index, x, y, width: table.w, seat, bounds: table };
    });
    const elements = packed.elements.map((piece) => ({ ...piece, ...toPixels(piece) }));
    const anchors = packed.anchors.map(({ id: actorId, x, y, dir }) => {
      const feet = toPixels({ x, y, w: 1, h: 1 });
      const center = feet.x;
      const bottom = feet.y + TILE;
      return { id: actorId, x: center, y: bottom, dir, footprint: { x: center - 12, y: bottom - 36, w: 24, h: 36 } };
    });
    const pathBlocks = elements.filter((piece) => !piece.assento && !piece.parede && piece.tipo !== 'rug');
    return { ...packed, seed: mosaic.hash(id), stations, elements, anchors, cabinets, pathBlocks: [...pathBlocks, ...anchors.map(({ footprint }) => footprint)], floor };
  }

  return { plan, SWATCHES };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeProjectRoom;
else globalThis.officeProjectRoom = officeProjectRoom;
