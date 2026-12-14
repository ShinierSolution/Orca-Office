'use strict';

const officeChiefRoom = (() => {
  // Interior de 20 × 12, depois da parede norte e das margens laterais.
  const walls = typeof module === 'undefined' ? officeWallLayout : require('./wall-layout.js');
  const rug = { x:112, y:48, w:96, h:96 };
  const pieces = [];
  const slots = [];
  const point = (col, row, dir) => ({ x: 24 + col * 16, y: 62 + row * 16, dir });
  const anchors = {
    chief: { id: 'chief', ...point(8.5, 1, 'down'), labelTop: 0 },
    guest: { id: 'chief-guest', ...point(11, 2, 'left') },
  };
  function add(tipo, x, y, w = 1, h = 1, extra = {}) {
    pieces.push({ tipo, x, y, w, h, ...extra });
  }
  function slot(group, pose, x, y, dir, prop) {
    const seated = ['sit','talk','watch'].includes(pose);
    slots.push({ group, pose, ...point(x,y,dir), prop, seated,
      labelWidth: group === 'pool' ? 16 : 15,
      labelTop: group === 'arcade' ? 36 : seated ? 1 : 0 });
  }
  function seat(group, pose, tipo, x, y, dir) {
    add(tipo, x, y, 1, 1, { assento: true, dir, variante: dir });
    slot(group, pose, x, y, dir);
  }

  // Só o canto direito tem estantes; a mesa do chefe fica no centro do tapete.
  for (const x of [16,18]) add('bookshelf', x, 0, 2);
  add('reception_desk', 8, 3, 2);
  for (const x of [7,8,9,10]) seat('chairs', 'sit', 'cafe_chair', x, 5, 'up');

  add('pool', 2, 9, 4, 2);
  for (const [x,dir] of [[1,'right'],[6,'left']]) slot('pool','cue',x,10,dir,'cue');
  for (const x of [2,5]) slot('pool','stand',x,8,'down','cue');

  // TV, mesinha e sofá no mesmo eixo; poltronas dos lados da mesinha.
  add('tv', 1, 0, 3, 0, { parede: true, wallY: 0 });
  add('coffee_table', 1, 1, 3);
  add('sofa', 1, 3, 3, 1, { assento: true, dir: 'up', variante: 'up' });
  for (const x of [1,2,3]) slot('sofa','watch',x,3,'up');
  seat('sofa','watch','armchair',0,1,'right');
  seat('sofa','watch','armchair',4,1,'left');
  add('floor_lamp', 0, 3);

  add('meeting_table', 15, 4, 3, 2);
  for (const [y,dir] of [[3,'down'],[6,'up']]) {
    for (const x of [15,16,17]) seat('meeting','talk','cafe_chair',x,y,dir);
  }
  for (const x of [16,19]) slot('shelves','read',x,1,'down','book');

  // Um ladrilho livre entre as máquinas para passar até a última vaga.
  for (const x of [15,17,19]) {
    add('arcade', x, 10, 1, 1, { offsetY: 8 });
    slot('arcade','use',x,11,'up');
  }

  function wall(doors,titleWidth) {
    // A placa e o título participam da mesma reserva, antes de aplicar o CSS.
    const tv = elements.find(p => p.tipo === 'tv');
    return walls.arrange(352,256,doors,[
      { id:'tv', center:tv.x+tv.w/2, y:0, sizes:[[tv.w,30]] },
      { id:'mark', center:130, sizes:[[36,36],[32,32],[24,24]] },
      { id:'title', center:250, y:6, sizes:[[titleWidth,16]] },
    ]);
  }

  function watching(place, moving) {
    return !moving && place?.group === 'sofa';
  }

  // Faixas da saída e do corredor leste, incluindo as duas alturas do Suporte.
  function reserved(x,y) {
    return (x >= 7 && x <= 11 && y >= 9) || (x >= 18 && y >= 3 && y <= 8);
  }

  // Começa perto da saída e só adensa a fila depois de esgotar os lugares livres.
  const line = [];
  const occupied = [...slots, ...Object.values(anchors)];
  for (const y of [11,9,7,10,8,6,5,4,3,2,1,0]) {
    for (const x of [12,14,16,18,13,15,17,19,6,5,4,3,2,1,0,11,10,9,8,7]) {
      // Não enfileirar pessoas no tapete, no anel de circulação nem diante da TV.
      if (reserved(x,y) || y < 7 || (x >= 15 && y >= 8)) continue;
      if (pieces.some(p => x >= p.x && x < p.x+p.w && y >= p.y && y < p.y+p.h)) continue;
      const p = point(x,y,'down');
      if (slots.some(s => s.group === 'pool' && s.x === p.x && p.y === s.y + 16)) continue;
      if (y === 8) p.y += 2;
      if (y === 11) p.y -= 5;
      // Reserva também o deslocamento horizontal das camadas de fila mais densas.
      if (occupied.some(s => Math.hypot(s.x - Math.max(p.x, Math.min(s.x, p.x+6)), s.y-p.y) < 16)) continue;
      // Jogadores de fliperama precisam de dois ladrilhos livres em volta.
      if (slots.some(s => s.group === 'arcade' && Math.hypot(s.x - Math.max(p.x, Math.min(s.x, p.x+6)), s.y-p.y) < 32)) continue;
      line.push({ ...p, pose: 'stand' });
    }
  }
  // Deixa intervalos entre as pessoas das duas primeiras fileiras.
  const front = p => p.y === 192 && [152,184,216,248].includes(p.x);
  line.sort((a,b) => Number(front(b)) - Number(front(a)));
  function queue(index) {
    const n = index - slots.length;
    const base = line[n % line.length];
    const layer = Math.floor(n / line.length);
    return { ...base, x: base.x + 6*layer/(layer+1), seated: false, labelWidth: 24, labelTop: 0 };
  }
  const elements = pieces.map(p => ({ ...p, x: 16 + p.x*16, y: 48 + p.y*16, w: p.w*16, h: p.h*16 }));
  const rugs = [[rug.x,rug.y,rug.w,rug.h,'#A6C5DD'],[18,49,78,68,'#DFCDAE'],[248,88,64,80,'#B3C3D2']]
    .map(([x,y,w,h,variante]) => ({ tipo: 'rug', x,y,w,h,variante }));
  const chiefChair = { tipo: 'office_chair_front', variante: 'blue', x: 152, y: 64, w: 16, h: 16 };
  const plan = { seed: 23, complete: true, cabinets: [], elements: [...rugs,chiefChair,...elements], pathBlocks: elements.filter(p => !p.assento && !p.parede) };
  return { pieces, slots, anchors, queue, plan, watching, reserved, wall };
})();
if (typeof module !== 'undefined') module.exports = officeChiefRoom;
