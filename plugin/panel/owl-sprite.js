'use strict';

// T16b: coruja própria (pixel art original) para comandos em segundo plano. Paleta Shinier + contorno escuro.
// 13 x 10 px, três quadros de asa: 0 = asas para cima, 1 = abertas, 2 = para baixo.
const officeOwlSprite = (() => {
  const PALETTE = {
    o: '#24364F', // contorno
    e: '#24364F', // olhos
    b: '#5782AD', // corpo
    w: '#96C8FA', // asas
    l: '#B3D9FF', // peito
    f: '#FEDA9B', // disco facial
    k: '#AE8E3E', // bico, tufos e pés
  };
  const head = [
    '...k.....k...',
    '...obbbbbo...',
    '..obfffffbo..',
    '..obfefefbo..',
    '..obffkffbo..',
  ];
  const body = [
    '..obblllbbo..',
    '..oblllllbo..',
    '..obblllbbo..',
    '...obbbbbo...',
    '....k...k....',
  ];
  const wing = (rows, sides) => rows.map((row, i) => sides[i] ? sides[i] + row.slice(2, -2) + [...sides[i]].reverse().join('') : row);
  const all = [...head, ...body];
  const FRAMES = [
    wing(all, { 1: 'w.', 2: 'ww', 3: '.w' }),
    wing(all, { 5: 'ww', 6: '.w' }),
    wing(all, { 6: '.w', 7: 'ww', 8: 'w.' }),
  ];

  function draw(ctx, frame, x = 0, y = 0) {
    const rows = FRAMES[frame] ?? FRAMES[1];
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const color = PALETTE[row[i]];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x + i, y + j, 1, 1);
      }
    });
  }

  return { PALETTE, FRAMES, WIDTH: 13, HEIGHT: 10, draw };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeOwlSprite;
else globalThis.officeOwlSprite = officeOwlSprite;
