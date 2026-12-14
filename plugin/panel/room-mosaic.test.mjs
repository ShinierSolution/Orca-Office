import assert from 'node:assert/strict';
import test from 'node:test';
import catalogModule from './room-modules.js';
import mosaic from './room-mosaic.js';

const { catalog } = catalogModule;
const touches = (a, b) => !mosaic.overlap(a, b) && mosaic.overlap(a, b, 0.01) &&
  (a.x < b.x + b.w && b.x < a.x + a.w || a.y < b.y + b.h && b.y < a.y + a.h);

test('módulos prontos têm peças distintas, uma cadeira por mesa e transformações reversíveis', () => {
  for (const module of Object.values(catalog)) {
    if (module.pendente) continue;
    for (const [i, a] of module.peças.entries()) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= module.w && a.y + a.h <= module.h, module.id);
      if (a.parede) continue;
      for (const b of module.peças.slice(i + 1)) assert.ok(!mosaic.overlap(a, b), module.id);
    }
    if (module.grupo !== 'trabalho') continue;
    for (const turns of [0, 1, 2, 3]) for (const mirror of [true, false]) {
      const { peças } = mosaic.transform(module, turns, mirror);
      const desks = peças.filter(({ tipo }) => tipo === 'desk' || tipo === 'desk_back');
      const seats = peças.filter(({ assento }) => assento);
      assert.equal(desks.length, seats.length, module.id);
      for (const seat of seats) assert.deepEqual(desks.filter((desk) => touches(seat, desk)).map((p) => p.station), [seat.station]);
    }
  }
});

test('o mosaico preserva ambas as portas, os armários e seus pontos de acesso', () => {
  const input = { width: 22, height: 19, seed: 'local',
    doors: [{ side: 'west', pos: 7, w: 3 }, { side: 'south', pos: 10, w: 3 }],
    worktrees: [1, 2, 3, 4, 2].map((count, i) => ({ id: 'wt' + i, count })),
    obstacles: [{ x: 20, y: 2, w: 2, h: 3 }], access: [{ x: 19, y: 3 }] };
  const result = mosaic.plan(input);
  assert.ok(result.complete);
  assert.deepEqual(mosaic.plan(input), result);
  assert.equal(result.stations.length, 12);
  const reserves = [...input.doors.map((d) => mosaic.doorBox(d, input.width, input.height)), ...input.obstacles];
  for (const box of result.layout) for (const reserved of reserves) assert.ok(!mosaic.overlap(box, reserved));
  for (const [index, module] of result.layout.entries()) for (const other of result.layout.slice(index + 1)) {
    assert.ok(!mosaic.overlap(module, other, module.grupo === 'trabalho' || other.grupo === 'trabalho' ? result.config.aisle : 0));
  }
  const blocked = new Uint8Array(input.width * input.height);
  for (const p of [...input.obstacles, ...result.elements.filter(({ tipo, assento, parede }) => tipo !== 'rug' && !assento && !parede)]) {
    for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) blocked[y * input.width + x] = 1;
  }
  for (const start of mosaic.approaches(input.doors, input.width, input.height)) {
    assert.ok(mosaic.reach(input.width, input.height, blocked, [start], [...result.stations.map(({ chair }) => chair), ...input.access]));
  }
});

test('uma sala inviável avisa sem duplicar cadeiras ou bloquear a entrada', () => {
  const result = mosaic.plan({ width: 6, height: 6, seed: 'pequena', doors: [{ side: 'south', pos: 1, w: 3 }],
    worktrees: [{ id: 'muitos', count: 12 }] });
  assert.ok(!result.complete);
  assert.ok(result.reachable && result.validPairs);
  assert.ok(result.warnings.includes('Sala pequena para todas as estações'));
});

test('o banco tem uma só planta e não há arquivos decorativos nem impressoras repetidas', () => {
  for (const width of [14, 22, 31]) {
    const r = mosaic.plan({ width, height: width - 4, seed: 'shinier', worktrees: [{ id: 'web', count: 1 }],
      doors: [{ side: 'south', pos: (width >> 1) - 1, w: 3 }] });
    assert.ok(r.complete);
    assert.ok(!r.elements.some(p => ['filing_cabinet', 'binder_shelf'].includes(p.tipo)));
    assert.ok(r.elements.filter(p => p.tipo === 'printer').length <= (width === 14 ? 0 : 1));
    for (const [i, m] of r.layout.entries()) {
      const plants = r.elements.filter(p => p.module === i && p.tipo.startsWith('plant_'));
      assert.ok(plants.length <= 1);
      if (m.id === 'D_PLANTS') assert.equal(plants.length, 1);
    }
  }
});

test('salas pequenas, Suporte e seis worktrees mantêm circulação e proporções', () => {
  for (const [width, height, counts, fixedActor] of [[14,10,[2]], [17,14,[2,1],'support'], [22,19,[2,1,1,1,1,1]]]) {
    for (const seed of ['shinier', 'local', 'office']) {
      const doors = [{ side: 'south', pos: Math.floor(width/2)-1, w: 3 }];
      const r = mosaic.plan({ width, height, seed, doors, fixedActor, worktrees: counts.map((count,id) => ({count,id})) });
      const label = JSON.stringify({ width, seed, density: r.density });
      assert.ok(r.complete && (!fixedActor || r.anchors.length), label);
      const blocked = new Uint8Array(width * height);
      const goals = [];
      for (const p of r.elements.filter(p => p.tipo !== 'rug')) {
        assert.equal(p.rot, 0);
        assert.ok(p.y + p.h <= height - 2);
        if (p.assento) {
          for (let x = p.x; x < p.x + p.w; x++) goals.push({ x, y: p.y });
        }
        else for (let j=0; j<p.h; j++) blocked.fill(1, (p.y+j)*width+p.x, (p.y+j)*width+p.x+p.w);
        if (/shelf|cabinet|machine|fridge|cooler|printer|whiteboard|microwave|counter/.test(p.tipo)) {
          for (let x=p.x; x<p.x+p.w; x++) goals.push({ x, y:p.y+1 });
        }
      }
      for (const door of doors) {
        for (const box of r.layout) assert.ok(!mosaic.overlap(box, mosaic.doorBox(door, width, height)));
      }
      assert.ok(mosaic.reach(width, height, blocked, mosaic.approaches(doors, width, height), goals));
      assert.equal(blocked.reduce((a, b) => a + b, 0) / blocked.length, r.density);
      for (const lamp of r.elements.filter(p => p.tipo === 'floor_lamp')) {
        assert.ok(!r.elements.some(p => p.tipo === 'rug' && mosaic.overlap(lamp, p)));
      }
      for (const [i,a] of r.layout.entries()) for (const b of r.layout.slice(i+1)) {
        const gap = [a,b].some(m => m.grupo === 'trabalho') ? 2 : a.y === 0 && b.y === 0 ? 0 : 1;
        assert.ok(!mosaic.overlap(a,b,gap),label);
      }
      const plants = r.elements.filter(p => p.tipo.startsWith('plant_'));
      assert.ok(plants.length <= Math.ceil(width*height/35));
      assert.ok(plants.filter(p => p.tipo === 'plant_tall').length <= 3);
      if (width === 14 && seed === 'shinier') {
        // The old vertical coordinates would spill into the reserved bottom rows, so keep both stations side by side.
        assert.ok(r.layout.some(m => m.id === 'W2S'));
        assert.deepEqual(r.stations.map(s => [s.desk.x, s.desk.y, s.chair.y]), [[7,3,4],[9,3,4]]);
      }
      assert.ok(r.density >= .15 && r.density <= .28,label);
    }
  }
});

test('mesa de centro deixa uma linha livre diante do sofá', () => {
  for (const id of ['L_LOUNGE','L_TV2']) {
    const find = tipo => catalog[id].peças.find(p => p.tipo === tipo);
    const sofa = find('sofa');
    const table = find('coffee_table');
    if (id === 'L_TV2') assert.equal(sofa.y - table.y, 2);
    else {
      // The sofa shadow extends one pixel below the tile and the chairs rise eleven pixels.
      for (const p of catalog[id].peças.filter(p => ['armchair', 'coffee_table'].includes(p.tipo))) {
        assert.equal(p.y, table.y);
        assert.ok((p.y - sofa.y - 1) * 16 - 1 - (p.tipo === 'armchair' ? 11 : 0) >= 16);
      }
    }
  }
});

test('a TV fica centrada, as banquetas nas pontas e o puff perto da TV', () => {
  const [tv, sofa] = ['tv', 'sofa'].map(tipo => catalog.L_TV2.peças.find(p => p.tipo === tipo));
  assert.equal(tv.x + tv.w / 2, sofa.x + sofa.w / 2);
  assert.equal(sofa.variante, 'up');
  assert.equal(sofa.y, 4);
  for (const p of catalog.L_MEET.peças.filter(p => p.assento)) assert.ok([0, 4].includes(p.x));
  assert.ok(catalog.L_TV2.peças.some(p => p.tipo === 'beanbag'));
  for (const turns of [0, 1, 2, 3]) {
    assert.equal(mosaic.transform(catalog.L_TV2, turns, true).rot, 0);
  }
});

test('apoio encostado na parede, iluminação junto aos assentos e reuniões distintas', () => {
  for (const width of [17, 22]) for (const seed of ['shinier', 'local', 'office']) {
    const height = width - 3;
    const r = mosaic.plan({ width, height, seed, doors: [{ side: 'south', pos: (width >> 1) - 1, w: 3 }],
      worktrees: (width === 22 ? [2,1,1,1,1,1] : [2,1]).map((count,id) => ({ count, id })) });
    assert.ok(r.complete);
    const meetings = r.layout.filter(m => ['L_MEET','L_LONG','K_COMM','L_MEETL'].includes(m.id));
    assert.ok(meetings.length <= (width * height >= 400 ? 2 : 1));
    assert.equal(new Set(meetings.map(m => m.id)).size, meetings.length);
    const support = r.elements.filter(p => /cabinet|shelf|printer|water_cooler/.test(p.tipo));
    const anchored = new Set(support.filter(p => !p.y || !p.x || p.x + p.w === width));
    for (const a of anchored) for (const b of support) if (touches(a,b)) anchored.add(b);
    assert.equal(anchored.size, support.length);
    for (const p of r.elements) {
      if (p.tipo === 'floor_lamp') assert.ok(r.elements.some(q => ['armchair','sofa'].includes(q.tipo) &&
        q.module === p.module && mosaic.overlap(p,q,1.01)));
      if (p.tipo === 'beanbag') assert.ok(['L_LOUNGE','L_TV2'].includes(r.layout[p.module].id));
    }
    if (width === 22) {
      const islands = r.layout.filter(m => m.grupo === 'trabalho');
      const offset = islands.filter(a => !islands.some(b => a !== b && (a.x === b.x || a.y === b.y)));
      assert.ok(offset.length <= 1, JSON.stringify(offset));
    }
  }
});

test('sem divisórias e sem invasão visual de tapetes ou móveis de outros grupos', () => {
  for (const m of Object.values(catalog)) assert.ok(!m.peças?.some(p => p.tipo === 'glass_partition'));
  for (const seed of ['shinier', 'local', 'office']) for (const width of [17, 22, 31]) {
    const r = mosaic.plan({ width, height: width - 3, seed, fixedActor: width === 17 ? 'support' : undefined,
      doors: [{ side: 'south', pos: (width >> 1) - 1, w: 3 }],
      worktrees: (width === 17 ? [2, 1] : [2, 1, 1, 1, 1, 1]).map((count, id) => ({ count, id })) });
    assert.ok(r.complete);
    for (const a of r.elements) for (const b of r.elements) {
      if (a.module === b.module || a.parede || b.parede) continue;
      assert.ok(!mosaic.overlap(mosaic.visualBounds(a), b), JSON.stringify({ seed, width, a, b }));
    }
  }
});

test('cada planta está na célula ao lado de uma mesa, banco ou poltrona', () => {
  assert.ok(!catalog.D_READING.peças.some(p => p.assento));
  function check(pieces) {
    for (const p of pieces.filter(p => p.tipo.startsWith('plant_'))) {
      assert.ok(pieces.some(q => p.module === q.module && ['desk','desk_back','armchair','bench'].includes(q.tipo) &&
        p.y === q.y + q.h - 1 && (p.x + 1 === q.x || q.x + q.w === p.x)), JSON.stringify(p));
      for (const q of pieces.filter(q => q.module !== p.module && (q.assento || /desk|table/.test(q.tipo)))) {
        assert.ok(!mosaic.overlap(mosaic.visualBounds(p), mosaic.visualBounds(q), .5), JSON.stringify([p, q]));
      }
    }
  }
  for (const m of Object.values(catalog)) if (!m.pendente) check(m.peças);
  for (const seed of ['office','local','shinier']) {
    const r = mosaic.plan({ width: 22, height: 19, seed, doors: [{side:'south', pos:10, w:3}],
      worktrees: [2,1,1,1,1,1].map((count,id) => ({count,id})) });
    check(r.elements);
  }
});
