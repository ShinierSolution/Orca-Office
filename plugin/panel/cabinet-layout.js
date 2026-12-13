'use strict';

const cabinetGeometry = (() => {
  // Height of the trimmed Habblaud filing_cabinet / shinier canvas including its shadow.
  const HEIGHT = 25;

  function overlap(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  function positions({ width, height, obstacles = [], tile = 16 }) {
    const x = width - 2 * tile;
    const accessX = Math.floor(x / tile) - 1;
    const slots = [];
    if (accessX < 1) return slots;
    let y = 3 * tile;
    while (y + HEIGHT <= height - 2 * tile) {
      const bounds = { x, y, w: 2 * tile, h: HEIGHT };
      const access = { x: accessX, y: Math.floor((y + HEIGHT / 2) / tile) };
      const standing = { x: access.x * tile, y: access.y * tile, w: tile, h: tile };
      const obstacle = obstacles.find(r => overlap(r, bounds) || overlap(r, standing));
      if (obstacle) {
        y = Math.max(y + 1, obstacle.y + obstacle.h);
        continue;
      }
      slots.push({ bounds, access, standing });
      y += HEIGHT;
    }
    return slots;
  }

  function contents(entries, capacity) {
    if (!capacity) return [];
    const dirs = entries.filter(e => e.kind === 'dir');
    const files = entries.some(e => e.kind === 'file');
    const extra = dirs.length + Number(files) > capacity;
    const root = files && (!extra || capacity > 1);
    const take = capacity - Number(root) - Number(extra);
    const names = dirs.slice(0, take).map(({ name }) => ({ label: name, path: name, kind: 'folder' }));
    if (root) names.push({ label: 'Raiz', path: '', kind: 'root' });
    if (extra) names.push({ label: 'Mais…', kind: 'more' });
    return names;
  }

  return { positions, overlap, contents };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = cabinetGeometry;
else globalThis.officeCabinetGeometry = cabinetGeometry;
