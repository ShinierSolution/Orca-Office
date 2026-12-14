'use strict';

const officeRoomModules = (() => {
  const p = (tipo, x, y, w = 1, h = 1, variante, extra = {}) => ({ tipo, variante, x, y, w, h, rot: 0, ...extra });
  const wall = (tipo, x, w, variante) => p(tipo, x, 0, w, 0, variante, { parede: true });
  const seat = (tipo, x, y, variante, dir = 'up') => p(tipo, x, y, 1, 1, variante, { assento: true, dir });
  const south = (x, y, station) => [
    p('desk', x, y, 2, 1, 'shinier', { station }),
    { ...seat('office_chair', x, y + 1), station },
  ];
  const north = (x, y, station) => [
    p('desk_back', x, y, 2, 1, 'shinier', { station }),
    { ...seat('office_chair_front', x, y - 1, undefined, 'down'), station },
  ];
  // The front monitor reaches 34 px above its baseline. Allow three tiles
  // between baselines so the desk behind it (including its shadow) stays visible.
  const frontRow = 4;
  const pair = (x, station) => [...north(x, 1, station), ...south(x, frontRow, station + 1)];
  const line = (n) => Array.from({ length: n }, (_, i) => south(i * 2, 0, i)).flat();
  const rug = { margem: 0.25, cor: '#9caec1' };
  function define(id, nome, w, h, peças, exigeParede = 'none', tapete = rug, grupo = 'apoio') {
    return { id, nome, w, h, peças, exigeParede, tapete, grupo,
      assentos: peças.filter((piece) => piece.assento).map(({ x, y, dir, station }) => ({ x, y, dir, station })) };
  }
  const work = (id, name, w, h, pieces) => define(id, name, w, h, pieces, 'none', rug, 'trabalho');
  const conversation = (y) => [seat('armchair', 0, y, 'right', 'right'), p('coffee_table', 1, y, 2),
    seat('armchair', 3, y, 'left', 'left')];
  const modules = [
    work('W1', 'Estação individual', 2, 2, south(0, 0, 0)),
    define('W1W', 'Estação junto à parede', 2, 2, south(0, 0, 0), 'edge', rug, 'trabalho'),
    work('W2', 'Duas estações frente a frente', 2, frontRow + 2, pair(0, 0)),
    work('W2S', 'Duas estações lado a lado', 4, 2, line(2)),
    work('W3', 'Três estações', 4, frontRow + 2, [...pair(0, 0), ...south(2, frontRow, 2)]),
    work('W3S', 'Três estações em linha', 6, 2, line(3)),
    work('W4', 'Quatro estações', 4, frontRow + 2, [...pair(0, 0), ...pair(2, 2)]),
    work('W6', 'Seis estações', 6, frontRow + 2, [...pair(0, 0), ...pair(2, 2), ...pair(4, 4)]),
    define('L_TV2', 'Sofá e TV', 6, 5, [wall('tv', 0, 3), ...conversation(2), seat('beanbag', 5, 2, 'blue'),
      p('sofa', 0, 4, 3, 1, 'up', { assento: true }), p('floor_lamp', 4, 4)], 'edge', rug, 'convivência'),
    define('L_LOUNGE', 'Sofá e mesa de centro', 5, 4, [p('sofa', 0, 0, 3, 1, 'down', { assento: true }),
      p('floor_lamp', 4, 0), ...conversation(3)], 'edge', rug, 'convivência'),
    define('L_PINGPONG', 'Pingue-pongue', 5, 4, [p('pingpong_table', 1, 1, 3, 2)], 'none', rug, 'convivência'),
    define('L_MEET', 'Mesa de reunião', 5, 2, [p('meeting_table', 1, 0, 3, 2),
      seat('stool', 0, 0, undefined, 'right'), seat('stool', 4, 0, undefined, 'left')], 'none', rug, 'convivência'),
    define('L_REST', 'Canto de descanso', 4, 2, [p('plant_small', 0, 0, 1, 1, 'fern'),
      seat('armchair', 2, 0, 'down', 'down'), p('floor_lamp', 3, 0)], 'corner', rug, 'convivência'),
    define('D_SHELF', 'Biblioteca', 4, 1, [p('bookshelf', 0, 0, 2), p('bookshelf', 2, 0, 2)], 'edge', null),
    define('D_PRINT', 'Impressão', 2, 1, [p('printer', 0, 0), p('trash_bin', 1, 0)], 'side', null),
    define('D_COFFEE', 'Café e micro-ondas', 6, 1, [p('coffee_machine', 0, 0), p('counter_sink', 1, 0),
      p('counter', 2, 0), p('microwave', 3, 0), p('water_cooler', 4, 0), p('trash_bin', 5, 0)], 'edge', null),
    define('K_PANTRY', 'Copa com bancada', 10, 1, [p('fridge', 0, 0), p('counter', 1, 0, 1, 1, 'drawers'),
      p('counter_sink', 2, 0), p('counter', 3, 0), p('microwave', 4, 0), p('coffee_machine', 5, 0),
      p('counter', 6, 0), p('vending_machine', 7, 0), p('water_cooler', 8, 0), p('trash_bin', 9, 0)], 'edge', null),
    define('K_COPA', 'Copa', 6, 1, [p('fridge', 0, 0), p('counter', 1, 0, 1, 1, 'drawers'),
      p('counter_sink', 2, 0), p('microwave', 3, 0), p('coffee_machine', 4, 0), p('vending_machine', 5, 0)], 'edge'),
    define('K_BISTRO', 'Bistrô', 3, 2, [p('cafe_table', 1, 1), seat('cafe_chair', 0, 1, 'right', 'right'),
      seat('cafe_chair', 2, 1, 'left', 'left')], 'none', rug, 'convivência'),
    define('R_RECEP', 'Recepção', 6, 3, [p('reception_desk', 2, 0, 3), p('plant_tall', 0, 0, 1, 1, 'palm'),
      ...conversation(2).map(p => ({ ...p, x: p.x + 2 }))], 'edge', rug, 'convivência'),
    define('R_FRONT', 'Balcão de atendimento', 5, 1, [p('reception_desk', 0, 0, 3), p('plant_small', 4, 0)], 'side', null),
    define('D_GREEN', 'Canto verde', 3, 1, [p('plant_small', 0, 0, 1, 1, 'fern'),
      seat('armchair', 2, 0, 'down', 'down')], 'corner', null),
    define('D_PLANTS', 'Banco de praça', 4, 1, [p('plant_tall', 0, 0), p('bench', 2, 0, 2, 1, undefined, { assento: true })], 'none', null),
    define('L_BOARD', 'Mural kanban', 3, 2, [wall('whiteboard', 0, 3)], 'edge', null),
    define('L_LIB', 'Biblioteca', 5, 3, [p('bookshelf', 0, 0, 2), p('bookshelf', 2, 0, 2),
      ...conversation(2)], 'edge', rug, 'convivência'),
    define('L_LONG', 'Mesa de reunião longa', 8, 2, [p('meeting_table', 1, 0, 3, 2), p('meeting_table', 4, 0, 3, 2),
      seat('stool', 0, 0, undefined, 'right'), seat('stool', 7, 0, undefined, 'left'),
      seat('stool', 0, 1, undefined, 'right'), seat('stool', 7, 1, undefined, 'left')], 'none', rug, 'convivência'),
    define('L_MEETL', 'Reunião grande', 6, 6, [wall('whiteboard', 0, 3), wall('tv', 4, 2),
      p('meeting_table', 0, 3, 3, 2), p('meeting_table', 3, 3, 3, 2),
      ...[0, 1, 2, 3, 4, 5].flatMap((x) => [seat('cafe_chair', x, 2, 'down', 'down'), seat('cafe_chair', x, 5, 'up')])],
    'edge', rug, 'convivência'),
    define('L_MEETR', 'Bistrô duplo', 3, 4, [p('cafe_table', 1, 0), p('cafe_table', 1, 3),
      seat('stool', 0, 0), seat('stool', 2, 0), seat('stool', 0, 3), seat('stool', 2, 3)],
    'none', rug, 'convivência'),
    define('K_COMM', 'Mesa comunitária', 6, 4, [p('meeting_table', 0, 1, 3, 2), p('meeting_table', 3, 1, 3, 2),
      ...[0, 1, 2, 3, 4, 5].flatMap((x) => [seat('cafe_chair', x, 0, 'down', 'down'), seat('cafe_chair', x, 3, 'up')])],
    'none', rug, 'convivência'),
    define('K_BAR', 'Balcão de café', 5, 2, [wall('shelf_wall', 0, 2), p('counter', 0, 0, 1, 1, 'plain'),
      p('coffee_machine', 1, 0), p('counter', 2, 0, 1, 1, 'drawers'), p('counter', 3, 0), p('fridge', 4, 0),
      ...[0, 2, 3].map((x) => seat('stool', x, 1))], 'edge'),
    define('R_WAIT', 'Sala de espera', 6, 4, [p('bench', 0, 0, 2, 1, undefined, { assento: true }),
      p('plant_tall', 3, 0), p('water_cooler', 5, 0), ...conversation(3)], 'edge', rug, 'convivência'),
    define('D_READING', 'Estante baixa e banqueta', 3, 1, [p('bookshelf', 0, 0, 2), seat('stool', 2, 0)], 'edge', null),
    define('D_WATER', 'Bebedouro', 1, 1, [p('water_cooler', 0, 0)], 'edge', null),
    ];
  const pending = {
    WS: 'Mesa de pé', L_TV: 'Sofá, TV e console', L_GAME: 'Cantinho de videogame',
    L_HOME: 'Cinema', L_ARCADE: 'Fliperama temático', L_MUSIC: 'Sala de música',
    L_LIB_LADDER: 'Biblioteca com escada', L_MEETL_PROJECTOR: 'Reunião com projeção', D_GARDEN: 'Jardim com fonte',
    S_SERVER: 'Datacenter', S_LAB: 'Laboratório', S_STUDIO: 'Estúdio', S_GYM: 'Academia',
    K_SNACK: 'Lanches com vending temático',
  };
  const catalog = Object.fromEntries([
    ...modules.map((m) => [m.id, m]),
    ...Object.entries(pending).map(([id, nome]) => [id, { id, nome, pendente: 'sprite' }]),
  ]);
  return { catalog };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeRoomModules;
else globalThis.officeRoomModules = officeRoomModules;
