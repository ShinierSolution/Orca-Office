import assert from 'node:assert/strict';
import test from 'node:test';
import pool from './pool-sprite.js';

function paint(draw) {
  const pixels = new Map();
  draw({ fillRect(x,y,w,h) {
    assert.ok(['#5782AD','#96C8FA','#B3D9FF','#FEDA9B','#AE8E3E','#382936','#784831','#AC6842'].includes(this.fillStyle));
    for(let i=x;i<x+w;i++) for(let j=y;j<y+h;j++) pixels.set(i+','+j,this.fillStyle);
  } });
  return pixels;
}

test('feltro azul domina a mesa de quatro por dois tiles', () => {
  assert.deepEqual(pool.size,{ w:64,h:32 });
  const pixels=paint(ctx=>pool.table(ctx,0,32));
  assert.ok([...pixels.values()].filter(c=>c==='#5782AD').length>pixels.size/2);
  assert.ok([...pixels.keys()].every(k=>k.split(',').every((n,i)=>n>=0 && n<[64,32][i])));
});
test('tacada muda de fase nas duas pontas', () => {
  for(const dir of ['left','right']) {
    const phases=[0,1,2].map(i=>paint(ctx=>pool.cue(ctx,20,30,dir,i)));
    assert.notDeepEqual(phases[0],phases[1]);
    assert.notDeepEqual(phases[1],phases[2]);
  }
});
