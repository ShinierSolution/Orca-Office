'use strict';

const officeRoomMosaic = (() => {
  const { catalog } = typeof module !== 'undefined' && module.exports ? require('./room-modules.js') : officeRoomModules;
  const directions = ['up', 'right', 'down', 'left'];
  const target = [0.15, 0.28];
  const overlap = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap &&
    a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

  function hash(id) {
    let seed = 2166136261;
    for (const char of String(id)) seed = Math.imul(seed ^ char.codePointAt(0), 16777619);
    return seed >>> 0;
  }

  const freeTurn = new Set(['trash_bin', 'floor_lamp', 'beanbag', 'stool', 'armchair', 'cafe_chair']);
  const usable = new Set(['whiteboard', 'bookshelf', 'binder_shelf', 'filing_cabinet', 'printer', 'fridge', 'counter',
    'counter_sink', 'microwave', 'vending_machine', 'coffee_machine', 'water_cooler']);

  const tallSprite = new Set(['plant_tall', 'floor_lamp', 'bookshelf', 'binder_shelf', 'fridge', 'vending_machine']);
  // Pixels beyond the floor footprint, measured from the atlas anchors (16 px per tile).
  // Use the largest canopy and both chair directions before choosing the variant.
  const rise = { desk: 18, desk_back: 8, office_chair_front: 10, armchair: 11, sofa: 12, floor_lamp: 25,
    pingpong_table: 8, meeting_table: 5, plant_small: 6, bookshelf: 22, printer: 12, coffee_machine: 18,
    counter_sink: 8, counter: 4, microwave: 12, water_cooler: 20, fridge: 24, vending_machine: 24,
    cafe_table: 1, cafe_chair: 7, reception_desk: 16, plant_tall: 24, bench: 7 };
  const spread = { plant_tall: 6, plant_small: 3, reception_desk: 2, desk: 1, desk_back: 1, armchair: 1,
    sofa: 1, pingpong_table: 1, meeting_table: 1, bookshelf: 1, printer: 1, fridge: 1, vending_machine: 1, bench: 1 };
  function visualBounds(p) {
    if (p.tipo === 'rug' || p.parede) return p;
    const top = (rise[p.tipo] ?? 0) / 16;
    const side = (spread[p.tipo] ?? 0) / 16;
    return { x: p.x + (p.offsetX ?? 0) / 16 - side, y: p.y - top, w: p.w + 2 * side, h: p.h + top + 2 / 16 };
  }

  function needsPlantGap(piece) {
    return piece.assento || piece.tipo.includes('desk') || piece.tipo.includes('table');
  }

  function transform(module, turns, mirror) {
    let { w, h, peças } = module;
    if (!peças.every(p => freeTurn.has(p.tipo))) turns = 0;
    peças = peças.map((piece) => mirror ? { ...piece, x: w - piece.x - piece.w,
      dir: piece.dir === 'left' ? 'right' : piece.dir === 'right' ? 'left' : piece.dir,
      rot: (360 - piece.rot) % 360 } : { ...piece });
    for (const plant of peças.filter(p => p.tipo.startsWith('plant_'))) {
      const neighbor = peças.find(p => ['bench', 'armchair'].includes(p.tipo) && p.y === plant.y);
      plant.offsetX = (plant.x < neighbor.x ? -1 : 1) * (plant.tipo === 'plant_small' ? 11 : 14);
    }
    for (let angle = 0; angle < turns; angle++) {
      peças = peças.map((piece) => ({ ...piece, x: h - piece.y - piece.h, y: piece.x, w: piece.h, h: piece.w,
        rot: 0, dir: piece.dir ? directions[(directions.indexOf(piece.dir) + 1) % 4] : undefined }));
      [w, h] = [h, w];
    }
    return { ...module, w, h, peças, rot: turns * 90, mirror,
      assentos: peças.filter((piece) => piece.assento).map(({ x, y, dir, station }) => ({ x, y, dir, station })) };
  }

  const available = new Map(Object.values(catalog).filter((module) => !module.pendente).map((module) => {
    const variants = [];
    for (const turns of (module.peças.every(p => freeTurn.has(p.tipo)) ? [0, 1, 2, 3] : [0])) {
      for (const mirror of [false, true]) variants.push(transform(module, turns, mirror));
    }
    return [module.id, variants];
  }));

  function doorBox(door, width, height) {
    const horizontal = door.side === 'north' || door.side === 'south';
    const depth = Math.min(5, horizontal ? height : width);
    const pos = Math.max(0, door.pos - 1);
    const span = Math.min(horizontal ? width : height, door.pos + door.w + 1) - pos;
    return horizontal ? { x: pos, y: door.side === 'north' ? 0 : height - depth, w: span, h: depth }
      : { x: door.side === 'west' ? 0 : width - depth, y: pos, w: depth, h: span };
  }

  function approaches(doors, width, height) {
    return doors.flatMap(({ side, pos, w }) => Array.from({ length: w }, (_, i) => ({
      x: side === 'west' ? 0 : side === 'east' ? width - 1 : pos + i,
      y: side === 'north' ? 0 : side === 'south' ? height - 1 : pos + i,
    })).filter(({ x, y }) => x >= 0 && x < width && y >= 0 && y < height));
  }

  function reach(width, height, blocked, starts, goals) {
    const seen = new Uint8Array(width * height);
    const queue = new Int32Array(seen.length);
    const first = starts.length ? starts[0].y * width + starts[0].x : blocked.indexOf(0);
    if (first < 0 || blocked[first]) return false;
    let size = 1;
    queue[0] = first;
    seen[first] = 1;
    for (let head = 0; head < size; head++) {
      const id = queue[head];
      const x = id % width;
      if (x && !seen[id - 1] && !blocked[id - 1]) {
        seen[id - 1] = 1;
        queue[size++] = id - 1;
      }
      if (x + 1 < width && !seen[id + 1] && !blocked[id + 1]) {
        seen[id + 1] = 1;
        queue[size++] = id + 1;
      }
      if (id >= width && !seen[id - width] && !blocked[id - width]) {
        seen[id - width] = 1;
        queue[size++] = id - width;
      }
      if (id + width < seen.length && !seen[id + width] && !blocked[id + width]) {
        seen[id + width] = 1;
        queue[size++] = id + width;
      }
    }
    for (let i = 0; i < blocked.length; i++) size += blocked[i];
    if (size !== seen.length) return false;
    for (const points of [starts, goals]) for (const { x, y } of points) {
      if (x < 0 || x >= width || y < 0 || y >= height || !seen[y * width + x]) return false;
    }
    return true;
  }

  function workChunks(worktrees, max) {
    return worktrees.flatMap(({ id, count }) => {
      const groups = [];
      const total = Math.max(1, count);
      for (let offset = 0; offset < total; offset += max) {
        const size = Math.min(max, total - offset);
        groups.push({ id, offset, size });
      }
      return groups;
    }).sort((a, b) => b.size - a.size);
  }

  function workIds(size, south, compact) {
    if (south) return ['W1'];
    return ({ 1: ['W1'], 2: ['W2', 'W2S'], 3: compact ? ['W3S', 'W3'] : ['W3', 'W3S'], 4: ['W4'] })[size];
  }

  function attempt(input, config, verifyEach = false) {
    const { width, height, doors, worktrees, obstacles = [], access = [], wallReserved = [] } = input;
    const layout = [];
    const elements = [];
    const occupiedArt = [...(input.exclusive ?? [])];
    const stations = [];
    const area = width * height;
    const blocked = new Uint8Array(area);
    const entrances = doors.map((door) => doorBox(door, width, height));
    const starts = approaches(doors, width, height);
    const reserved = [...occupiedArt, ...entrances, ...obstacles, ...access.map(({ x, y }) => ({ x, y, w: 1, h: 1 }))];
    const goals = [...access];
    let solid = 0;
    function jitter(x, y, code) {
      let n = (config.seed ^ Math.imul(x + y * width + 1, 0x9e3779b1) ^ code ^ Math.imul(layout.length + 1, 0x85ebca77)) >>> 0;
      n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
      return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
    }
    function occupy(rect, value) {
      for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) blocked[y * width + x] = value;
    }
    for (const rect of obstacles) occupy(rect, 1);
    solid = blocked.reduce((sum, n) => sum + n, 0);

    const anchors = [];
    if (input.fixedActor) {
      const candidates = [];
      for (let y = 0; y + 3 <= height; y++) for (let x = 0; x + 2 <= width; x++) {
        const box = { x, y, w: 2, h: 3 };
        if (reserved.some((r) => overlap(r, box, 1))) continue;
        const foot = { x: x + 1, y: y + 2 };
        const door = starts[0] ?? { x: 0, y: 0 };
        const distance = Math.abs(foot.x - door.x) + Math.abs(foot.y - door.y);
        const edge = Math.min(x, y, width - x - 2, height - y - 3);
        candidates.push({ box, foot, score: distance + edge * 2 });
      }
      candidates.sort((a, b) => a.score - b.score);
      for (const { box, foot } of candidates) {
        if (!reach(width, height, blocked, starts, [...goals, foot])) continue;
        reserved.push(box);
        goals.push(foot);
        anchors.push({ ...foot, id: input.fixedActor, dir: 'down', reserve: box });
        break;
      }
    }

    const foliage = ['palm', 'ficus', 'monstera', 'bonsai'];
    function nearbyPlants(p) {
      return elements.filter((old) => old.tipo === 'plant_tall' &&
        ((old.x === p.x && Math.abs(old.y - p.y) <= 2) || (old.y === p.y && Math.abs(old.x - p.x) <= 2)));
    }

    // Mark forbidden top-left positions, rather than testing every rectangle at every tile.
    const forbidden = new Uint8Array(area);
    function exclude(r, w, h, gap, firstRow = 0) {
      const left = Math.max(0, r.x - w + 1 - gap);
      const right = Math.min(width, r.x + r.w + gap);
      const bottom = Math.min(height, r.y + r.h + gap);
      for (let row = Math.max(firstRow, r.y - h + 1 - gap); row < bottom; row++) {
        forbidden.fill(1, row * width + left, row * width + right);
      }
    }

    // Scores are stored in catalog order. Only find the next maximum after a rejection.
    const spacious = area > 600 && config.optional === 2;
    const sparse = area > 450 && config.aisle === 2;
    // Size buffers for the largest set of alternatives considered in one placement.
    const scores = new Float64Array(area * 8);
    const positions = new Int32Array(scores.length);
    function place(ids, phase, work) {
      const variants = [];
      const isWork = phase === 'trabalho';
      const sameWork = isWork && layout.some(m => m.worktreeId === work.id);
      let count = 0;
      for (const id of ids) {
        const copies = layout.filter(m => m.id === id).length;
        for (const v of available.get(id) ?? []) {
          if (config.south && v.rot !== 0) continue;
          if (spacious && v.exigeParede === 'none' && v.mirror !== Boolean((config.seed + layout.length) & 1)) continue;
          const { w, h } = v;
          const offset = variants.length * area;
          variants.push(v);
          const code = hash(id) ^ v.rot ^ Number(v.mirror);
          const wallPieces = v.peças.filter(p => p.parede);
          const high = v.peças.filter(p => tallSprite.has(p.tipo));
          forbidden.fill(0);
          for (const r of reserved) exclude(r, w, h, 0);
          for (const r of obstacles) exclude(r, w, h, isWork ? 2 : 1, !isWork && !r.y && h === 1 ? 1 : 0);
          for (const a of anchors) exclude(a.reserve, w, h, 1);
          for (const m of layout) {
            const otherWork = m.grupo === 'trabalho';
            const gap = isWork && otherWork ? config.aisle : isWork || otherWork ? 2 : 1;
            if (!isWork && !otherWork && !m.y && h === 1 && m.h === 1) {
              exclude(m, w, h, 0);
              exclude(m, w, h, 1, 1);
            } else exclude(m, w, h, gap);
          }
          const maxY = height - 2 - h;
          const maxX = width - w;
          // Sample open floor on a regular lattice. Keep every legal wall location.
          const step = v.exigeParede !== 'none' ? 1 : spacious ? 6 : sparse ? 2 : 1;
          for (let y = config.south ? maxY : 0; y <= maxY && y >= 0; y += step) {
            if (y && (v.exigeParede === 'edge' || v.exigeParede === 'corner')) break;
            const side = y && v.exigeParede === 'side';
            for (let x = side && v.mirror ? maxX : 0; x <= maxX && x >= 0; x += step) {
              if (side && !v.mirror && x) break;
              if (forbidden[y * width + x]) continue;
              if (v.exigeParede === 'corner' && x && x !== maxX) continue;
              if (wallReserved.length && y < 2 && high.some(p => wallReserved.some(r => x + p.x < r.x + r.w && r.x < x + p.x + p.w))) continue;
              if (wallPieces.length && wallPieces.some(p => wallReserved.some(r => x + p.x < r.x + r.w && r.x < x + p.x + p.w))) continue;
              const cx = x + w / 2;
              const cy = y + h / 2;
              let distance = 12, doorDistance = 12, cluster = Infinity, grid = 0;
              for (let k = 0; k < layout.length; k++) {
                const m = layout[k];
                const d = Math.abs(cx - m.x - m.w / 2) + Math.abs(cy - m.y - m.h / 2);
                if (d < distance) distance = d;
                if (!isWork || m.grupo !== 'trabalho') continue;
                if (sameWork && m.worktreeId === work.id && d < cluster) cluster = d;
                if (x === m.x || y === m.y) {
                  grid += x - m.x - m.w === 2 || m.x - x - w === 2 ||
                    y - m.y - m.h === 2 || m.y - y - h === 2 ? 18 : 1;
                }
              }
              for (let k = 0; k < starts.length; k++) {
                const d = Math.abs(cx - starts[k].x) + Math.abs(cy - starts[k].y);
                if (d < doorDistance) doorDistance = d;
              }
              const score = isWork ? sameWork ? -cluster + 0.08 * doorDistance
                : distance + 0.28 * Math.min(x, y, maxX - x, height - y - h, 5) + 0.1 * doorDistance
                : phase === 'convivência' ? doorDistance + 0.35 * distance + (y ? 0 : 1)
                  : phase === 'enchimento' ? distance + (y ? 0 : 0.3) - Math.min(3, copies) * 0.55
                    : distance + 0.2 * doorDistance;
              scores[count] = score + grid + 0.6 * jitter(x, y, code);
              positions[count++] = offset + y * width + x;
            }
          }
        }
      }

      // Fall back to sorting once if a series of visual conflicts rejects the leaders.
      let ranking;
      for (let tries = 0; tries < count; tries++) {
        if (tries === 4) {
          ranking = Array.from({ length: count }, (_, index) => index).sort((a, b) => scores[b] - scores[a]);
        }
        let best = 0;
        if (ranking) best = ranking[tries - 4];
        else for (let i = 1; i < count; i++) if (scores[i] > scores[best]) best = i;
        scores[best] = -Infinity;
        const pos = positions[best];
        const v = variants[Math.floor(pos / area)];
        const { w, h } = v;
        const x = pos % width;
        const y = Math.floor((pos % area) / width);
        const solidPieces = [];
        const seats = [];
        const pieces = v.peças.map((piece) => ({ ...piece, x: x + piece.x, y: y + piece.y }));
        const plants = [...elements, ...pieces].filter(p => p.tipo.startsWith('plant_'));
        const tall = plants.filter(p => p.tipo === 'plant_tall');
        if (plants.length > Math.ceil(area / 35) || tall.length > 3) continue;
        if (tall.some(p => tall.some(q => p !== q && Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) <= 1))) continue;
        let rug;
        if (v.tapete) {
          const margin = v.tapete.margem;
          const lamp = pieces.find(p => p.tipo === 'floor_lamp');
          const left = Math.max(0, x - margin, lamp && lamp.x < x + w / 2 ? lamp.x + 1 : 0);
          const right = Math.min(width, lamp && lamp.x >= x + w / 2 ? lamp.x : x + w + margin);
          const top = Math.max(0, y - margin);
          rug = { tipo: 'rug', variante: work ? ['#9caec1', '#b3c3d2', '#a5b9be'][hash(work.id) % 3] : v.tapete.cor,
            x: left, y: top, w: right - left, h: Math.min(height, y + h + margin) - top,
            rot: v.rot, module: layout.length };
        }

        const bounds = (rug ? [...pieces, rug] : pieces).filter(p => !p.parede).map(visualBounds);
        if (bounds.some(a => occupiedArt.some(b => overlap(a, b)) || obstacles.some(b => overlap(a, b)))) continue;
        if (plants.some(plant => {
          const neighbors = plant.module === undefined ? elements : pieces;
          return neighbors.some(p => needsPlantGap(p) && overlap(visualBounds(plant), visualBounds(p), 0.5));
        })) continue;
        const newPlants = [];
        for (const piece of pieces.filter((item) => item.tipo === 'plant_tall')) {
          const used = new Set([...nearbyPlants(piece), ...newPlants].map((old) => old.variante));
          const rotate = Math.floor(jitter(piece.x, piece.y, 29) * foliage.length);
          const palette = [...foliage.slice(rotate), ...foliage.slice(0, rotate)];
          piece.variante = palette.find((color) => !used.has(color)) ?? palette[0];
          newPlants.push(piece);
        }
        for (const piece of pieces) {
          if (piece.parede) continue;
          if (piece.assento) {
            for (let i = 0; i < piece.w; i++) seats.push({ ...piece, x: piece.x + i });
          }
          else solidPieces.push(piece);
        }
        const addition = solidPieces.reduce((sum, p) => sum + p.w * p.h, 0);
        if (!isWork && solid + addition > Math.floor(area * target[1])) continue;
        for (const piece of solidPieces) occupy(piece, 1);
        const seatCenters = work ? solidPieces.filter((piece) => piece.station !== undefined).map((desk) =>
          ({ x: desk.x + 1, y: seats.find((seat) => seat.station === desk.station).y })) : [];
        const use = pieces.filter(p => usable.has(p.tipo)).flatMap(p =>
          Array.from({ length: p.w }, (_, i) => ({ x: p.x + i, y: p.y + 1 })));
        if (verifyEach && !reach(width, height, blocked, starts, [...goals, ...seats, ...seatCenters, ...use])) {
          for (const piece of solidPieces) occupy(piece, 0);
          continue;
        }
        goals.push(...seats, ...seatCenters, ...use);
        solid += addition;
        const module = { id: v.id, nome: v.nome, x, y, w, h, rot: v.rot, mirror: v.mirror, grupo: phase, worktreeId: work?.id };
        layout.push(module);
        occupiedArt.push(...bounds);
        if (rug) elements.push(rug);
        if (work) {
          for (const desk of solidPieces.filter((piece) => piece.station !== undefined)) {
            const chair = seats.find((piece) => piece.station === desk.station);
            const index = work.offset + desk.station;
            stations.push({ worktreeId: work.id, index, desk, chair });
          }
        }
        elements.push(...pieces.map((piece) => ({ ...piece, module: layout.length - 1, worktreeId: work?.id,
          ...(piece.station === undefined ? {} : { station: work.offset + piece.station }) })));
        return true;
      }
      return false;
    }

    if (config.pantryFirst) place(['K_PANTRY'], 'parede');
    if (config.conference) {
      place(['L_LONG'], 'convivência');
      if (area >= 400) place(['K_COMM'], 'convivência');
    } else if (config.optional) {
      place(['L_TV2', 'L_LOUNGE', 'L_REST'], 'convivência');
      if (area >= 250) place(['L_PINGPONG'], 'convivência');
      if (area >= 300 && config.optional > 1) place(['L_MEET'], 'convivência');
      if (area >= 500 && config.optional > 1) place(['R_RECEP', 'K_BISTRO'], 'convivência');
    }

    const chunks = config.south ? workChunks(worktrees, 1) : workChunks(worktrees, config.max);
    for (const chunk of chunks) {
      const ids = workIds(chunk.size, config.south, config.aisle === 1);
      const singleRow = config.pantryFirst && !config.conference && ids.length > 1;
      place(singleRow ? ids.filter(id => id.endsWith('S')) : ids, 'trabalho', chunk);
    }

    const required = worktrees.reduce((sum, desk) => sum + Math.max(1, desk.count), 0);
    if (stations.length === required && !config.south) {
      // A small plant belongs to the island. Only extend its footprint when the aisle still fits.
      const islands = layout.filter(m => m.grupo === 'trabalho');
      const selected = [...islands].sort((a, b) => jitter(a.x, a.y, 17) - jitter(b.x, b.y, 17));
      let remainingPlants = Math.floor(islands.length / 2);
      for (const island of selected) {
        if (!remainingPlants) break;
        const module = layout.indexOf(island);
        for (const side of [-1, 1]) {
          const x = side < 0 ? island.x - 1 : island.x + island.w;
          const desk = elements.find(p => p.module === module && p.station !== undefined && !p.assento &&
            (side < 0 ? p.x === x + 1 : p.x + p.w === x));
          if (!desk || x < 1 || x >= width - 1) continue;
          const plant = { tipo: 'plant_small', variante: 'fern', x, y: desk.y + desk.h - 1,
            w: 1, h: 1, rot: 0, module, offsetX: side * 11 };
          if (elements.filter(p => p.tipo.startsWith('plant_')).length >= Math.ceil(area / 35) ||
            solid + 1 > area * target[1] || reserved.some(r => overlap(r, visualBounds(plant), 1)) ||
            layout.some(m => m !== island && overlap(m, plant, 2))) continue;
          if (input.exclusive?.some(r => overlap(visualBounds(plant), r))) continue;
          if (elements.some(p => p.module !== module && !p.parede && overlap(visualBounds(plant), visualBounds(p)))) continue;
          occupy(plant, 1);
          if (verifyEach && !reach(width, height, blocked, starts, goals)) {
            occupy(plant, 0);
            continue;
          }
          remainingPlants--;
          reserved.push(plant);
          elements.push(plant);
          occupiedArt.push(visualBounds(plant));
          solid++;
          break;
        }
      }
      const support = ['D_SHELF'];
      if (!layout.some(m => m.id === 'K_PANTRY') && !place(['K_PANTRY'], 'parede')) place([area >= 190 ? 'K_COPA' : 'D_COFFEE'], 'parede');
      if (area >= 200 || worktrees.length >= 3) support.push('D_PRINT');
      for (const id of support) place([id], 'parede');
      if ((config.conference || (input.exclusive?.length && area < 190)) && solid < area * target[0]) place(['R_FRONT'], 'parede');
      place(['D_PLANTS'], 'parede');
      if (!layout.some(m => m.id === 'L_MEET' || m.id === 'L_LONG') && solid < area * target[0]) {
        if (area < 190 || !place(['L_LONG'], 'convivência')) place(['L_MEET'], 'convivência');
      }
      const extras = [
        ...(area >= 400 ? ['K_COMM'] : []),
        ...(area >= 190 && !layout.some(m => m.id === 'R_RECEP') ? ['R_FRONT'] : []),
        ...(area >= 200 ? ['L_PINGPONG'] : []),
        'D_READING', 'D_WATER', 'L_MEETR', 'K_BISTRO',
      ];
      for (const id of extras) {
        if (solid >= Math.ceil(area * target[0])) break;
        if (id === 'D_WATER' && elements.some(p => p.tipo === 'water_cooler')) continue;
        if (!layout.some(m => m.id === id)) place([id], 'enchimento');
      }
      place(['L_BOARD'], 'parede');
    }

    stations.sort((a, b) => a.index - b.index);
    // Most rooms are connected by construction. Validate the whole layout once,
    // replaying with per-placement checks only if a path was actually lost.
    const reachable = reach(width, height, blocked, starts, goals);
    if (!reachable && !verifyEach) return attempt(input, config, true);
    const validPairs = stations.every(({ desk, chair }) => {
      const desks = stations.filter(({ desk: candidate }) => !overlap(candidate, chair) && overlap(candidate, chair, 0.01) &&
        (chair.x < candidate.x + candidate.w && candidate.x < chair.x + chair.w ||
         chair.y < candidate.y + candidate.h && candidate.y < chair.y + chair.h));
      return desks.length === 1 && desks[0].desk === desk;
    });
    const density = solid / area;
    const warnings = [];
    if (density < target[0] || density > target[1]) warnings.push('Densidade fora da faixa');
    if (config.south || stations.length !== required) warnings.push('Sala pequena para todas as estações');
    return { layout, elements, stations, anchors, density, warnings, reachable, validPairs, required, config,
      complete: reachable && validPairs && stations.length === required };
  }

  function plan(input) {
    const seed = hash(input.seed);
    const area = input.width * input.height;
    const retries = area > 600 ? 1 : input.doors.length > 1 ? 3 : area >= 190 ? 16 : 8;
    const strategies = [
      { seed, optional: 2, aisle: 2, max: 4 },
      { seed, optional: 1, aisle: 2, max: 4 },
      ...(area >= 190 ? [{ seed, conference: true, optional: 0, aisle: 2, max: 4 }] : []),
      { seed, optional: 0, aisle: 2, max: 4 },
      ...Array.from({ length: retries }, (_, i) => ({
        seed: seed + (i + 1) * 7919, conference: i % 2 === 1 && area >= 190, pantryFirst: i % 4 === 3 || (area < 250 && i % 4 === 2), optional: 0, aisle: 2, max: 4,
      })),
      { seed, optional: 0, aisle: 1, max: 4 },
      { seed, optional: 0, aisle: 1, max: 2 },
      ...Array.from({ length: 4 }, (_, index) => ({ seed: seed + (index + 1) * 7919, optional: 0, aisle: 1, max: 2 })),
      { seed, optional: 0, aisle: 1, max: 1, south: true },
    ];
    let best;
    for (const config of strategies) {
      if (best?.complete && config.aisle < 2) break;
      // Once all seats fit, preserve the anchor and cabinet layout instead of
      // rerolling constrained support rooms just to add optional decoration.
      if (best?.complete && input.fixedActor && input.obstacles?.length && config.seed !== seed) break;
      if (config.optional === 1 && area < 300) continue;
      const result = attempt(input, config);
      if (result.complete && result.density <= target[1] &&
        (result.density >= target[0] || area > 600)) return result;
      if (result.complete && (!best?.complete || result.density > best.density)) best = result;

      if (result.reachable && result.validPairs && (!best || result.stations.length > best.stations.length)) best = result;
      else if (!best) best = result;
    }
    return best;
  }

  return { plan, hash, transform, doorBox, approaches, reach, overlap, visualBounds };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeRoomMosaic;
else globalThis.officeRoomMosaic = officeRoomMosaic;
