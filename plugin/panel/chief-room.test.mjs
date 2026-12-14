import test from 'node:test';
import assert from 'node:assert/strict';
import chief from './chief-room.js';
import mosaic from './room-mosaic.js';

const tile = p => ({ x: Math.floor(p.x / 16) - 1, y: Math.floor((p.y - 1) / 16) - 3 });
test('vagas do Chefe em ordem e visitante independente', () => {
  assert.deepEqual(chief.slots.map(s => s.group), Object.entries({chairs:4,pool:4,sofa:5,meeting:6,shelves:2,arcade:3})
    .flatMap(([name, n]) => Array(n).fill(name)));
  const points = [...chief.slots, ...Object.values(chief.anchors)];
  for (let i = chief.slots.length; i <= 60; i++) points.push(chief.queue(i));
  assert.equal(new Set(points.map(p => [p.x,p.y].join())).size, points.length);
  const blocked = new Uint8Array(240);
  for (const p of chief.pieces.filter(p => !p.parede)) {
    for (let x=p.x; x<p.x+p.w; x++) for (let y=p.y; y<p.y+p.h; y++) {
      assert.ok(x>=0 && x<20 && y>=0 && y<12);
      assert.ok(!chief.reserved(x,y), p.tipo);
      assert.equal(blocked[y*20+x], 0, p.tipo);
      blocked[y*20+x] = p.assento ? 2 : 1;
    }
  }
  for (const p of points.slice(chief.slots.length)) {
    const {x,y} = tile(p);
    assert.equal(blocked[y*20+x], 0);
    assert.ok(!chief.reserved(x,y));
  }
  assert.ok(mosaic.reach(20,12,blocked.map(v => v===1 ? 1 : 0),[{x:9,y:11}],points.map(tile)));
});
test('sala de estar compacta com uma mesinha entre a TV e o sofá', () => {
  const get = tipo => chief.pieces.find(p=>p.tipo===tipo);
  const table = get('coffee_table');
  assert.equal(chief.pieces.filter(p=>p.tipo==='coffee_table').length,1);
  assert.ok(table.y > get('tv').y && get('sofa').y <= 3);
  assert.equal(get('sofa').y,table.y+2);
  assert.equal(get('sofa').dir,'up');
  assert.equal(chief.pieces.filter(p=>p.tipo==='bookshelf').length,2);
  assert.equal(chief.slots.filter(p=>p.pose==='cue').length,2);
});

import layout from './layout.js';

test('TV liga na chegada a qualquer poltrona ou sofá', () => {
  for (const place of chief.slots) {
    assert.equal(chief.watching(place,false),place.group==='sofa');
    assert.equal(chief.watching(place,true),false);
  }
  assert.equal(chief.watching(chief.queue(24),false),false);
});
test('fila deixa pelo menos um tile até toda vaga, inclusive jogadores', () => {
  for (let i=chief.slots.length;i<=500;i++) {
    const p = chief.queue(i);
    for (const q of chief.slots) assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=16,JSON.stringify({i,p,q}));
  }
});
test('reservas seguem a saída sul e acesso do Suporte com margem de um tile', () => {
  for (const supportTables of [0,5,20]) {
    const plan=layout.plan([],undefined,{supportTables});
    const room=plan.rooms.find(r=>r.id===layout.CHIEF);
    const east=plan.corridors.find(c=>c.to===layout.SUPPORT);
    for (let x=0;x<20;x++) for(let y=0;y<12;y++) {
      const gx=room.x+1+x, gy=room.y+3+y;
      const south=y>=9 && gx>=plan.exit.x-1 && gx<=plan.exit.x+plan.exit.w;
      const access=x>=18 && gy>=east.y-1 && gy<=east.y+east.h;
      if (south || access) assert.ok(chief.reserved(x,y));
    }
  }
});

import walls from './wall-layout.js';
test('estantes, leitores e fila fora da frente da TV', () => {
  const tv=chief.pieces.find(p=>p.tipo==='tv');
  for (const shelf of chief.pieces.filter(p=>p.tipo==='bookshelf')) {
    assert.ok(shelf.x+shelf.w<=tv.x || shelf.x>=tv.x+tv.w);
  }
  for(const p of [...chief.slots,...Array.from({length:100},(_,i)=>chief.queue(i+24))]) {
    const {x,y}=tile(p);
    if (y<3 && x>=tv.x && x<tv.x+tv.w) assert.equal(p.group,'sofa');
  }
});
test('logo, título, TV e estantes têm retângulos separados com ou sem porta norte', () => {
  for(const x of [null,168,184]) {
    const doors=x ? [{x,y:0,side:'north'}] : [];
    const {mark,title}=chief.wall(doors,77);
    assert.ok(mark && title && title.w>=77);
    assert.ok(!walls.overlaps(mark,title));
    for(const p of chief.plan.elements.filter(p=>['bookshelf','tv'].includes(p.tipo))) {
      const box=p.parede ? {...p,y:0,h:30} : {...p,y:p.y-22,h:38};
      for(const rect of [mark,title]) assert.ok(!walls.overlaps(rect,box));
    }
  }
});
test('anel do tapete livre para circulação e reunião mais à direita', () => {
  const rug=chief.plan.elements.find(p=>p.tipo==='rug' && p.variante==='#A6C5DD');
  const outer={x:rug.x-16,y:rug.y-16,w:rug.w+32,h:rug.h+32};
  function check(box) {
    if(walls.overlaps(box,outer)) assert.ok(box.x>=rug.x && box.y>=rug.y &&
      box.x+box.w<=rug.x+rug.w && box.y+box.h<=rug.y+rug.h,JSON.stringify(box));
  }
  for(const p of chief.plan.elements.filter(p=>p.tipo!=='rug' && !p.parede)) check(p);
  for(const p of [...chief.slots,...Object.values(chief.anchors),...Array.from({length:37},(_,i)=>chief.queue(i+24))]) {
    check({x:p.x-8,y:p.y-14,w:16,h:16});
  }
  assert.ok(chief.pieces.find(p=>p.tipo==='meeting_table').x>14);
});
test('três fliperamas no canto com passagem entre eles, jogadores e fila com espaço', () => {
  const games=chief.pieces.filter(p=>p.tipo==='arcade');
  assert.deepEqual(games.map(p=>p.x),[15,17,19]);
  for (let i=1;i<games.length;i++) assert.ok(games[i].x-(games[i-1].x+games[i-1].w)>=1);
  for (const gap of [16,18]) for (const y of [10,11]) {
    assert.ok(!chief.pieces.some(p=>gap>=p.x && gap<p.x+p.w && y>=p.y && y<p.y+p.h));
    for (let n=0;n<=60;n++) assert.notDeepEqual(tile(chief.slots[n] ?? chief.queue(n)),{x:gap,y});
  }
  for(const [i,p] of games.entries()) {
    const player=chief.slots[21+i];
    assert.equal(p.y,10);
    assert.deepEqual(tile(player),{x:p.x,y:p.y+1});
    assert.equal(player.dir,'up');
    for(let n=24;n<=60;n++) {
      const q=chief.queue(n);
      assert.ok(Math.hypot(q.x-player.x,q.y-player.y)>=32);
    }
  }
});

test('somente o canto direito tem estantes e a TV fica no eixo do sofá', () => {
  const get=tipo=>chief.plan.elements.find(p=>p.tipo===tipo);
  const center=p=>p.x+p.w/2;
  assert.equal(center(get('tv')),center(get('sofa')));
  assert.ok(chief.pieces.filter(p=>p.tipo==='bookshelf').every(p=>p.x>=16));
  assert.ok(chief.slots.filter(p=>p.group==='shelves').every(p=>p.x>256));
});
test('cadeiras centralizadas e equidistantes dentro dos tapetes', () => {
  for (const [group,type,color] of [['chairs','reception_desk','#A6C5DD'],['meeting','meeting_table','#B3C3D2']]) {
    const rug=chief.plan.elements.find(p=>p.tipo==='rug' && p.variante===color);
    const table=chief.plan.elements.find(p=>p.tipo===type);
    const seats=chief.slots.filter(s=>s.group===group);
    for(const y of new Set(seats.map(p=>p.y))) {
      const xs=seats.filter(p=>p.y===y).map(p=>p.x).sort((a,b)=>a-b);
      for (let i=1;i<xs.length;i++) assert.equal(xs[i]-xs[i-1],xs[1]-xs[0]);
      const center=(xs[0]+xs.at(-1))/2;
      assert.ok(Math.abs(center-table.x-table.w/2)<=1);
      assert.ok(Math.abs(center-rug.x-rug.w/2)<=1);
      for(const x of xs) {
        assert.ok(x-8>rug.x && x+8<rug.x+rug.w && y-14>=rug.y && y+2<=rug.y+rug.h);
        assert.ok(chief.plan.elements.some(p=>p.tipo==='cafe_chair' && p.x+8===x && p.y+14===y));
      }
    }
  }
});
