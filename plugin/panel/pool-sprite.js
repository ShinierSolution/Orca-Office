'use strict';

const officePool = (() => {
  const size = { w: 64, h: 32 };
  // Contorno, nogueira e luz da madeira. O restante usa a paleta Shinier.
  const ink = '#382936', wood = '#784831', grain = '#AC6842';
  const gold = '#AE8E3E', light = '#FEDA9B', sky = '#B3D9FF';
  function table(ctx, x, y) {
    function box(dx, dy, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x+dx, y-32+dy, w, h);
    }
    for (const leg of [3,54]) {
      box(leg,26,7,6,ink);
      box(leg+1,28,5,3,wood);
      box(leg+1,30,5,1,gold);
    }
    box(1,0,62,29,ink);
    box(0,1,64,27,ink);
    box(1,1,62,26,wood);
    box(1,1,62,24,grain);
    box(2,1,60,1,light);
    box(2,25,60,1,gold);
    box(3,3,58,21,ink);
    box(3,3,58,21,'#5782AD');
    for (const px of [2,31,59]) for (const py of [2,21]) {
      box(px-1,py,5,3,gold);
      box(px,py-1,3,5,gold);
      box(px,py,3,3,ink);
    }
    for (const dx of [10,17,24,39,46,53]) box(dx,24,1,1,light);
    for (const [bx,by,color] of [[9,18,sky],[25,7,light],[29,19,ink],[39,13,grain],
      [45,10,sky],[45,16,gold],[51,7,light],[51,13,ink],[51,19,'#96C8FA']]) {
      box(bx-1,by+1,3,2,ink);
      box(bx-2,by-1,5,2,ink);
      box(bx-1,by-2,3,4,color);
      box(bx-1,by-2,1,1,sky);
    }
  }
  function cue(ctx, x, y, dir, phase) {
    const sign = dir === 'left' ? -1 : 1;
    function mark(dx,dy,w,h,color) {
      ctx.fillStyle = color;
      ctx.fillRect(x + sign*dx - (sign<0 ? w-1 : 0),y+dy,w,h);
    }
    if (dir === 'down') {
      mark(6,-28,2,27,ink);
      mark(6,-27,1,19,light);
      mark(6,-7,1,5,grain);
      mark(5,-13,3,3,light);
      return;
    }
    y += 5;
    const start = -14 + phase*2;
    mark(start,-17,27,2,ink);
    mark(start+1,-17,8,1,grain);
    mark(start+9,-17,17,1,light);
    mark(start+26,-17,1,1,sky);
    mark(4,-16,7,2,wood);
    mark(9,-17,3,2,light);
    mark(start+7,-18,3,3,light);
  }
  // Inclina o tronco em faixas de pixels, mantendo os pés apoiados.
  function strike(ctx, actor, x, y, dir, phase) {
    const sign = dir === 'left' ? -1 : 1;
    const { canvas, ax, ay } = actor;
    for (let row = 0; row < canvas.height;) {
      const shift = Math.min(5, Math.max(0, Math.floor((ay-row-5)/3)));
      const end = shift ? Math.min(canvas.height, ay-4-shift*3) : canvas.height;
      const height = end-row;
      ctx.drawImage(canvas,0,row,canvas.width,height,x-ax+sign*shift,y-ay+row,canvas.width,height);
      row = end;
    }
    cue(ctx,x,y,dir,phase);
  }
  return { size, table, cue, strike };
})();
if (typeof module !== 'undefined') module.exports = officePool;
