import assert from 'node:assert/strict';
import test from 'node:test';
import owl from './owl-sprite.js';

test('coruja: 3 quadros de asa do mesmo tamanho, só cores da paleta Shinier e contorno', () => {
  assert.equal(owl.FRAMES.length, 3);
  const [w, h] = [owl.FRAMES[0][0].length, owl.FRAMES[0].length];
  assert.ok(w <= 16 && h <= 12);
  const shinier = ['#5782AD', '#96C8FA', '#B3D9FF', '#FEDA9B', '#AE8E3E'];
  for (const [key, color] of Object.entries(owl.PALETTE)) {
    assert.ok(shinier.includes(color) || key === 'o' || key === 'e', `${key} ${color}`);
  }
  for (const frame of owl.FRAMES) {
    assert.equal(frame.length, h);
    for (const row of frame) {
      assert.equal(row.length, w, row);
      for (const ch of row) assert.ok(ch === '.' || ch in owl.PALETTE, ch);
    }
  }
  // os quadros diferem (asa sobe e desce) e são simétricos
  assert.notDeepEqual(owl.FRAMES[0], owl.FRAMES[2]);
  for (const frame of owl.FRAMES) for (const row of frame) assert.equal(row, [...row].reverse().join(''));
});
