import assert from 'node:assert/strict';
import test from 'node:test';
import geometry from './cabinet-layout.js';

test('a coluna direita usa toda a altura disponível sem espaçamento ou teto fixo', () => {
  const slots = geometry.positions({ width: 432, height: 480 });
  assert.equal(slots.length, 16);
  for (const [i, { bounds, standing }] of slots.entries()) {
    assert.equal(bounds.y, 48 + i * 25);
    assert.equal(bounds.h, 25);
    assert.equal(bounds.x, 400);
    assert.equal(standing.x + standing.w, bounds.x);
    assert.ok(standing.y < bounds.y + bounds.h && standing.y + standing.h > bounds.y);
  }
  assert.deepEqual(geometry.positions({ width: 40, height: 80 }), []);
});

test('o empilhamento recomeça logo depois da porta leste', () => {
  const door = { x: 336, y: 128, w: 96, h: 80 };
  const slots = geometry.positions({ width: 432, height: 480, obstacles: [door] });
  assert.equal(slots.length, 3 + 9);
  assert.equal(slots[3].bounds.y, 208);
  for (const { bounds, standing } of slots) {
    assert.ok(!geometry.overlap(bounds, door) && !geometry.overlap(standing, door));
  }
});

test('as pastas usam a capacidade real, incluindo Raiz e Mais… apenas quando necessários', () => {
  for (const count of [6, 12, 30]) for (const files of [false, true]) {
    const dirs = Array.from({ length: count }, (_, i) => ({ name: 'dir' + i, kind: 'dir' }));
    const entries = files ? [...dirs, { name: 'nota', kind: 'file' }] : dirs;
    for (const capacity of [0, 1, 6, 12, 13, 16, 30, 31]) {
      const names = geometry.contents(entries, capacity);
      const overflow = entries.length > capacity;
      assert.equal(names.length, Math.min(entries.length, capacity));
      assert.equal(names.some(n => n.kind === 'more'), capacity > 0 && overflow);
      assert.equal(names.some(n => n.kind === 'root'), files && capacity > 1);
      const take = Math.max(0, names.length - Number(files) - Number(overflow));
      assert.deepEqual(names.filter(n => n.kind === 'folder').map(n => n.label), dirs.slice(0, take).map(d => d.name));
    }
  }
});

test('canvas do armário usa a variante Shinier do sprite Habblaud', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const sprite = { width: 16, height: 24 };
  const calls = [];
  const art = runInNewContext(readFileSync(new URL('./sprites.js', import.meta.url), 'utf8') + '\nofficeArt', {
    habblaudArt: { furnitureSprites(...args) { calls.push(args); return { base: { canvas: sprite } }; } },
  });
  art.cabinet({ canvas: { width: 39, height: 34 }, drawImage(image) { assert.equal(image, sprite); } });
  assert.deepEqual(calls, [['filing_cabinet', 'shinier']]);
});
