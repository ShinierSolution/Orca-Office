'use strict';

const officeWallLayout = (() => {
  function overlaps(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  function doorRect(door) {
    if (door.side === 'north') return { x: door.x - 24, y: 0, w: 48, h: 48 };
    if (door.side === 'south') return { x: door.x - 24, y: door.y - 24, w: 48, h: 24 };
    return { x: door.side === 'east' ? door.x - 22 : 0, y: door.y - 24, w: 22, h: 48 };
  }

  function arrange(width, height, doors, items) {
    const occupied = doors.map(doorRect);
    const placements = {};
    for (const item of items) {
      for (const [w, h] of item.sizes) {
        const min = 7;
        const max = width - w - 7;
        const desired = Math.max(min, Math.min(max, Math.round(item.center - w / 2)));
        const y = item.y ?? 22 - Math.floor(h / 2);
        if (max < min || y < 0 || y + h > height) continue;
        for (let distance = 0; distance <= max - min && !placements[item.id]; distance++) {
          for (const x of distance ? [desired - distance, desired + distance] : [desired]) {
            if (x < min || x > max) continue;
            const rect = { x, y, w, h };
            if (occupied.some((obstacle) => overlaps(rect, obstacle))) continue;
            placements[item.id] = rect;
            occupied.push({ x: x - 3, y: y - 2, w: w + 6, h: h + 4 });
            break;
          }
        }
        if (placements[item.id]) break;
      }
    }
    return placements;
  }

  function decor(width, height, doors, kind, titleWidth) {
    const sizes = kind === 'chief' ? [[42, 42], [32, 32], [24, 24]] : [[32, 32], [24, 24], [18, 18]];
    return arrange(width, height, doors, [
      ...(kind === 'passage' ? [] : [{ id: 'mark', center: width / 2, sizes }]),
      { id: 'title', center: 12 + titleWidth / 2, y: 7, sizes: [[titleWidth, 16], [54, 16], [32, 16]] },
      { id: 'board', center: width - 47, y: 9, sizes: [[55, 26], [38, 23]] },
      { id: 'window', center: width * 0.22, y: 25, sizes: [[40, 15], [26, 15]] },
      ...((kind === 'project' || kind === 'support') ? [{ id: 'poster', center: width * 0.68, y: 8, sizes: [[18, 21], [13, 17]] }] : []),
      { id: 'plant', center: width - 17, y: 44, sizes: [[13, 17]] },
    ]);
  }

  return { arrange, decor, doorRect, overlaps };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeWallLayout;
else globalThis.officeWallLayout = officeWallLayout;
