import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import chief from './chief-room.js';
import modules from './room-modules.js';
import mosaic from './room-mosaic.js';
import officeProjectRoom from './project-room.js';

const atlas = runInNewContext(readFileSync(new URL('./vendor/habblaud.js', import.meta.url), 'utf8') + '\nhabblaudArt', {
  document: { createElement: () => ({ getContext: () => null }) },
});
const art = runInNewContext(readFileSync(new URL('./project-art.js', import.meta.url), 'utf8') + '\nofficeProjectArt', {
  officePool: { table(ctx,x,y) { ctx.drawImage({ type: 'pool' },x,y); } },
  officeProjectRoom, officeArt: { rect() {} },
  habblaudArt: {
    drawScreen(ctx,rect,mode) { ctx.drawImage({type: mode},rect.x,rect.y); },
    roomTheme: () => ({}), drawFloor() {}, drawRug() {}, drawWallFace() {}, hash32: () => 0,
    furnitureSprites(type, variant) {
      if (type === 'plant_tall' || type === 'bench') {
        const { base } = atlas.furnitureSprites(type, variant);
        return { base: { ...base, canvas: { ...base.canvas, type, variant } } };
      }
      if (type === 'arcade') return {base:{ax:8,ay:39,canvas:{type,variant},rects:{screen:{x:3,y:7,w:10,h:7}}}};
      const layer = front => ({ ax: 0, ay: 0, canvas: { type, variant, front } });
      return { base: layer(false), front: variant === 'up' || type === 'office_chair' ? layer(true) : undefined };
    },
  },
});

function draw(elements, stations = [], sofaOccupied = false) {
  const calls = [];
  const ctx = { save() {}, restore() {}, rect() {}, clip() {}, beginPath() {}, fillRect() {}, drawImage(sprite, x, y) { calls.push({ ...sprite, x, y }); } };
  art.room({ ctx, sofaOccupied, canvas: { width: 320, height: 240 }, projectPlan: { seed: 1, elements }, stations });
  return calls;
}

test('cadeiras atrás do tampo saem antes dele, cadeiras da frente depois, inclusive com espelhamento', () => {
  for (const m of Object.values(modules.catalog)) for (const mirror of [false, true]) {
    if (!m.assentos?.length || m.grupo === 'trabalho') continue;
    const pieces = mosaic.transform(m, 0, mirror).peças.filter(p => !p.parede);
    const calls = draw(pieces.map(p => ({ ...p, x:p.x*16, y:p.y*16, w:p.w*16, h:p.h*16 })));
    const index = p => ['plant_tall', 'plant_small', 'bench'].includes(p.tipo) ? calls.findIndex(c => c.type === p.tipo) : calls.findIndex(c => c.type === p.tipo && c.x === (p.x + p.w / 2)*16 && c.y === (p.y + p.h)*16);
    for (const p of pieces) assert.ok(index(p) >= 0, m.id);
    for (const chair of pieces.filter(p => p.assento)) {
      for (const table of pieces.filter(p => /table|counter|desk/.test(p.tipo) && mosaic.overlap(p, chair, .01))) {
        if (chair.dir === 'down') assert.ok(index(chair) < index(table), m.id);
        if (chair.dir === 'up') assert.ok(index(chair) > index(table), m.id);
      }
    }
    const bases = calls.filter(c => !c.front);
    const feet = bases.map(c => c.y + (['plant_tall','bench'].includes(c.type) ? atlas.furnitureSprites(c.type, c.variant).base.ay : 0));
    assert.deepEqual(feet, [...feet].sort((a,b) => a-b), m.id);
    assert.ok(calls.slice(bases.length).every(c => c.front), m.id);
  }
});

test('estações e móveis compartilham a linha de base com desempate estável por direção', () => {
  const desk = (y, dir) => ({ id: 'd', x: 16, width: 32, y, agent: { id: 'a' },
    seat: { x: 16, y: y + (dir === 'down' ? -18 : 12), dir, chairOffset: dir === 'down' ? 3 : 1 } });
  const prop = (tipo, dir) => ({ tipo, dir, assento: !!dir, x: 64, y: 64, w: 16, h: 16 });
  const calls = draw([prop('cafe_chair', 'up'), prop('cafe_table'), prop('cafe_chair', 'down')],
    [desk(112, 'up'), desk(48, 'down')]);
  assert.deepEqual(calls.filter(c => !c.front).map(c => c.variant === 'up' || c.variant === 'down' ? c.variant : c.type),
    ['office_chair_front', 'desk_back', 'down', 'cafe_table', 'up', 'desk', 'office_chair']);
});

test('a copa da planta fica a 6–8 pixels do banco em ambas as orientações', () => {
  for (const id of ['D_PLANTS', 'R_WAIT']) for (const mirror of [false, true]) {
    for (const variante of ['bonsai', 'ficus', 'palm', 'monstera']) {
      const pieces = mosaic.transform(modules.catalog[id], 0, mirror).peças;
      const calls = draw(pieces.map(p => ({ ...p, module: 0, x: p.x * 16, y: p.y * 16, w: p.w * 16, h: p.h * 16,
        variante: p.tipo === 'plant_tall' ? variante : p.variante })));
      const [left, right] = calls.filter(c => ['plant_tall', 'bench'].includes(c.type)).sort((a,b) => a.x - b.x);
      const gap = right.x - left.x - left.width;
      assert.ok(gap >= 6 && gap <= 8, JSON.stringify({ id, mirror, variante, gap }));
    }
  }
});

test('o monitor da frente não cobre nenhum pixel da mesa traseira nos pares de trabalho', () => {
  for (const id of ['W2', 'W3', 'W4', 'W6']) for (const mirror of [false, true]) {
    const { peças } = mosaic.transform(modules.catalog[id], 0, mirror);
    const rear = peças.filter(p => p.tipo === 'desk_back');
    assert.equal(rear.length, id === 'W6' ? 3 : id === 'W4' ? 2 : 1);
    for (const back of rear) for (let seed = 0; seed < 6; seed++) {
      const front = peças.find(p => p.tipo === 'desk' && p.x === back.x);
      const sprite = (p) => atlas.furnitureSprites(p.tipo, 'shinier', 0, { seed }).base;
      assert.equal(front.y, back.y + back.h);
      const baseline = (back.y + back.h) * 16;
      const last = art.monitor({ x: 16, y: baseline, seat: { dir: 'down' } }).top + 23 - 8;
      const first = (front.y + front.h) * 16 - sprite(front).ay;
      assert.equal(first, last, JSON.stringify({ id, mirror, seed, last, first }));
    }
  }
});

test('samambaias ficam a 4–10 pixels do móvel adjacente', () => {
  for (const type of ['desk', 'desk_back', 'armchair']) for (const side of [-1, 1]) {
    const plant = mosaic.transform(modules.catalog.D_GREEN, 0, side > 0).peças[0];
    const base = atlas.furnitureSprites(plant.tipo, plant.variante).base;
    const neighbor = atlas.furnitureSprites(type, type === 'armchair' ? 'down' : 'shinier').base;
    const [call] = draw([{ ...plant, x: 16 * plant.x, y: 0, w: 16, h: 16 }]);
    const edge = (plant.x + (side < 0 ? 1 : 0)) * 16;
    const half = type === 'armchair' ? 8 : 16;
    const left = edge - side * half - neighbor.ax;
    const gap = side < 0 ? left - (call.x - base.ax + base.canvas.width) : call.x - base.ax - left - neighbor.canvas.width;
    assert.ok(gap >= 4 && gap <= 10, JSON.stringify({ type, side, gap }));
  }
});

test('Chefe desenha móveis por profundidade e liga a TV com o sofá ocupado', () => {
  for (const on of [false,true]) {
    const calls = draw(chief.plan.elements, [], on);
    assert.equal(calls.find(c=>c.type==='tv').variant, on ? 'ligada' : 'desligada');
    assert.equal(calls.filter(c=>c.type==='game').length,3);
    const bases = calls.filter(c=>!c.front && !['tv','game'].includes(c.type));
    assert.deepEqual(bases.slice(-4).map(c=>c.type),['pool','arcade','arcade','arcade']);
    for (const c of bases) if(c.type==='arcade') c.y+=39;
    assert.deepEqual(bases.map(c=>c.y),bases.map(c=>c.y).sort((a,b)=>a-b));
  }
});
