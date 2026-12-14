'use strict';

const officeProjectArt = (() => {
  const art = globalThis.habblaudArt;
  const sampleTime = new Date(2026, 0, 1, 10, 10);
  const shirts = officeProjectRoom.SWATCHES;

  function swatch(agent) {
    return shirts[art.hash32(agent.identity ?? agent.id) % shirts.length];
  }

  function sprite(ctx, item, x, y, stretch = 1) {
    ctx.drawImage(item.canvas, Math.round(x - item.ax * stretch), Math.round(y - item.ay),
      Math.round(item.canvas.width * stretch), item.canvas.height);
  }

  function chair(seat, agent) {
    return art.furnitureSprites(seat.dir === 'down' ? 'office_chair_front' : 'office_chair', swatch(agent).chair);
  }

  function chairBack(ctx, front, x, feet, seat) {
    // The seat and the raised back share the same centerline. The back covers the lower torso.
    sprite(ctx, front, x, feet + seat.chairOffset - 3);
  }

  function frontDesk(desk) {
    return desk.seat.dir === 'down' ? art.furnitureSprites('desk_back', 'shinier', 0, { seed: 0 }).base
      : art.furnitureSprites('desk', 'shinier', 0, { seed: art.hash32(desk.id) }).base;
  }

  function deskFace(ctx, base, desk, y) {
    const extra = Math.max(0, Math.round((desk.width - 32) / 2));
    const left = Math.round(desk.x - 16);
    for (const x of [left - extra, left + 31]) {
      officeArt.rect(ctx, x, y - 16, extra + 1, 17, '#34465a');
      officeArt.rect(ctx, x + 1, y - 15, extra, 11, '#FEDA9B');
      officeArt.rect(ctx, x + 1, y - 13, extra, 1, '#fff0c9');
      officeArt.rect(ctx, x + 1, y - 5, extra, 2, '#AE8E3E');
      officeArt.rect(ctx, x + 1, y - 2, extra, 4, '#5782AD');
    }
    sprite(ctx, base, desk.x, y);
  }

  const rearInset = 6;
  function monitor(desk) {
    if (desk.seat.dir === 'down') return { left: desk.x - 6, top: desk.y + rearInset - 23, width: 12, height: 6 };
    const base = frontDesk(desk);
    const region = base.rects.screen;
    return {
      left: Math.round(desk.x - base.ax) + region.x,
      top: desk.y - base.ay + region.y,
      width: region.w,
      height: region.h,
    };
  }

  function screen(ctx, width, height, mode, time, seed) {
    if (mode !== 'sheet') {
      art.drawScreen(ctx, { x: 0, y: 0, w: width, h: height }, mode, time, seed);
      return;
    }
    officeArt.rect(ctx, 0, 0, width, height, '#d6ebdc');
    officeArt.rect(ctx, 0, 0, width, 2, '#3f8a62');
    for (let x = 3; x < width; x += 4) officeArt.rect(ctx, x, 2, 1, height - 2, '#79b694');
    for (let y = 4; y < height; y += 3) officeArt.rect(ctx, 0, y, width, 1, '#79b694');
    officeArt.rect(ctx, 0, Math.min(height - 1, 3), 3, 1, '#5782AD');
  }

  function wallItem(ctx, kind, box, seed, sofaOccupied) {
    if (!box) return;
    const { base } = art.furnitureSprites(kind, kind === 'poster' ? 'cat' : kind === 'tv' ? (sofaOccupied ? 'ligada' : 'desligada') : undefined, 0, { seed });
    const x = box.x + Math.round((box.w - base.canvas.width) / 2);
    const y = box.y + Math.round((box.h - base.canvas.height) / 2);
    // Large accessories are clipped to their assigned wall rectangle to leave every doorway clear.
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.drawImage(base.canvas, x, y);
    const tv = base.rects?.tv;
    if (tv && sofaOccupied) {
      art.drawScreen(ctx, { ...tv, x: x + tv.x, y: y + tv.y }, 'show', 1000, seed);
    }
    const face = base.rects?.face;
    const board = base.rects?.board;
    if (face) art.drawClock(ctx, { ...face, x: x + face.x, y: y + face.y }, sampleTime);
    if (board) art.drawBoard(ctx, { ...board, x: x + board.x, y: y + board.y }, [
      { status: 'pending' }, { status: 'in_progress' }, { status: 'completed' },
    ], 0);
    ctx.restore();
  }

  function arcade(ctx, base, x, y) {
    const left = x-base.ax, top = y-base.ay;
    const screen = base.rects.screen;
    const rect = (dx,dy,w,h,color) => officeArt.rect(ctx,left+dx,top+dy,w,h,color);
    sprite(ctx,base,x,y);
    // Frisos e letreiro sobre a carcaça do atlas, preservando os controles.
    for (const side of [1,14]) rect(side,5,1,32,'#5782AD');
    rect(1,1,14,4,'#FEDA9B');
    rect(1,1,14,1,'#B3D9FF');
    for (const dx of [3,5,8,10,12]) rect(dx,3,1,1,'#AE8E3E');
    rect(2,screen.y-1,12,screen.h+2,'#96C8FA');
    ctx.save();
    ctx.shadowColor = '#96C8FA';
    ctx.shadowBlur = 3;
    rect(screen.x,screen.y,screen.w,screen.h,'#B3D9FF');
    ctx.restore();
    art.drawScreen(ctx,{ ...screen,x:left+screen.x,y:top+screen.y },'game',1100,x/16|0);
  }

  function room(scene) {
    const { ctx, canvas: { width, height }, projectPlan } = scene;
    ctx.imageSmoothingEnabled = false;
    const { seed, elements } = projectPlan;
    const theme = art.roomTheme(seed, 'shinier');
    ctx.fillStyle = '#F5F2EE';
    ctx.fillRect(0, 0, width, height);
    art.drawFloor(ctx, 'marble', 0, 0, width, height, { seed });
    art.drawWallFace(ctx, 0, 0, width, { ...theme.wall, base: '#B3D9FF', trim: '#5782AD', pattern: 'tiles' });
    officeArt.rect(ctx, 0, 32, width, 7, '#96C8FA');
    officeArt.rect(ctx, 0, 39, width, 3, '#5782AD');
    officeArt.rect(ctx, 0, 42, 4, height - 42, '#5782AD');
    officeArt.rect(ctx, width - 4, 42, 4, height - 42, '#5782AD');
    officeArt.rect(ctx, 0, height - 6, width, 6, '#5782AD');
    for (const rug of elements.filter(({ tipo }) => tipo === 'rug')) {
      art.drawRug(ctx, rug.x, rug.y, rug.w, rug.h, rug.variante, seed);
    }
    // Interactive cabinets occupy an exclusive strip outside the canvas furniture bounds.
    const queue = [];
    for (const piece of elements) {
      if (piece.tipo === 'rug' || piece.station !== undefined) continue;
      if (piece.parede) {
        wallItem(ctx, piece.tipo, { x: piece.x, y: piece.wallY ?? 6, w: piece.w, h: 30 }, seed, scene.sofaOccupied);
        continue;
      }
      if (piece.tipo === 'pool') {
        queue.push({ pool: true, x: piece.x, y: piece.y + piece.h, order: 0 });
        continue;
      }
      const variant = piece.tipo === 'armchair' || piece.tipo === 'cafe_chair' ? piece.dir ?? piece.variante : piece.variante;
      const { base, front } = art.furnitureSprites(piece.tipo, variant, 0, { seed });
      let x = piece.x + piece.w / 2 + (piece.offsetX ?? 0);
      if (piece.tipo === 'plant_tall') {
        const bench = elements.find(p => p.module === piece.module && p.tipo === 'bench' && p.y === piece.y);
        if (bench) {
          // Adjust for the actual canopy width in the reserved outer margin.
          const benchSprite = art.furnitureSprites('bench', bench.variante, 0, { seed }).base;
          const left = bench.x + bench.w / 2 - benchSprite.ax;
          x = piece.x < bench.x ? left - 7 - base.canvas.width + base.ax : left + benchSprite.canvas.width + 7 + base.ax;
        }
      }
      queue.push({ base, front, x, arcade: piece.tipo === 'arcade', y: piece.y + piece.h + (piece.offsetY ?? 0),
        order: piece.assento ? seatOrder(piece.dir) : 0 });
    }
    for (const desk of scene.stations) {
      queue.push({ desk, base: frontDesk(desk), x: desk.x, y: desk.y, order: 0 });
      const seat = desk.seat;
      if (!desk.agent) continue;
      const { base, front } = chair(seat, desk.agent);
      queue.push({ seat, base, front, x: seat.x, y: seat.y + seat.chairOffset, order: seatOrder(seat.dir) });
    }
    queue.sort((a, b) => a.y - b.y || a.order - b.order);
    for (const item of queue) {
      if (item.pool) officePool.table(ctx, item.x, item.y);
      else if (item.arcade) arcade(ctx,item.base,item.x,item.y);
      else if (item.desk) {
        const inset = item.desk.seat.dir === 'down' ? rearInset : 0;
        deskFace(ctx, item.base, item.desk, item.y + inset);
        if (item.desk.seat.dir === 'down') {
          // Replace the rear legs with the shared surface up to the front desktop.
          const left = item.x - 17;
          officeArt.rect(ctx, left, item.y + inset - 8, 34, 18 - inset, '#34465a');
          officeArt.rect(ctx, left + 1, item.y + inset - 8, 32, 18 - inset, '#FEDA9B');
          officeArt.rect(ctx, left + 1, item.y + inset - 7, 32, 1, '#e9ba79');
          officeArt.rect(ctx, left + 2, item.y + 4, 5, 1, '#ffe5af');
        }
      }
      else sprite(ctx, item.base, item.x, item.y);
    }
    for (const { front, seat, x, y } of queue) {
      if (!front) continue;
      if (seat) chairBack(ctx, front, x, seat.y, seat);
      else sprite(ctx, front, x, y);
    }
  }

  function seatOrder(dir) {
    return dir === 'down' ? -1 : dir === 'up' ? 1 : 0;
  }

  function person(item, label, look, hat, pose, time, agent, seat) {
    if (item.label.textContent !== label) item.label.textContent = label;
    item.node.dataset.pose = pose;
    item.label.hidden = Boolean(seat?.labelHidden);
    item.label.style.top = seat?.labelTop === undefined ? '' : `${seat.labelTop}px`;
    item.label.style.marginLeft = seat?.labelShift ? `${seat.labelShift}px` : '';
    item.label.style.width = seat?.labelWidth ? `${seat.labelWidth}px` : '';
    const ctx = item.ctx;
    ctx.clearRect(0, 0, 36, 43);
    ctx.imageSmoothingEnabled = false;
    const identity = agent.identity ?? agent.id;
    if (item.projectLook?.identity !== identity || (agent.id === 'chief' && item.projectLook.look !== look)) {
      item.projectLook = {
        identity, look, appearance: {
          ...art.appearanceFromSeed(art.hash32(identity)),
          top: agent.id === 'chief' ? look.shirt : swatch(agent).shirt, skin: look.skin, hair: look.hair,
        },
      };
    }
    const { appearance } = item.projectLook;
    const poseName = pose === 'work' ? 'type' : pose === 'rest' || pose === 'watch' ? 'sit' :
      pose === 'cue' ? 'stand' : pose;
    const frame = Math.floor(time / art.poseFrameDuration(poseName)) % art.poseFrameCount(poseName);
    const direction = seat?.dir ?? item.direction ?? 'down';
    const actor = art.characterSprite({ appearance, dir: direction, pose: poseName, frame,
      held: seat?.prop === 'book' ? 'book' : undefined, seated: seat?.seated ?? Boolean(seat) });
    ctx.save();
    if (seat?.tableEdge !== undefined) {
      ctx.beginPath();
      ctx.rect(0, 0, 36, 39 + seat.tableEdge);
      ctx.clip();
    }
    const feet = seat?.tableEdge !== undefined ? 45 : 39;
    if (pose === 'cue') {
      const phase = [0,1,2,1][Math.floor(time/300)%4];
      officePool.strike(ctx, actor, 18, feet, direction, phase);
    } else {
      sprite(ctx, actor, 18, feet);
      if (seat?.prop === 'cue') officePool.cue(ctx,18,feet,direction,0);
    }
    // The colored backrest sits in front of the hips, while the head and shoulders stay above it.
    if (seat?.group === 'arcade') {
      for (const dx of [-6,5]) {
        officeArt.rect(ctx,18+dx,feet-19,2,6,appearance.top);
        officeArt.rect(ctx,18+dx,feet-21+(frame%2),2,3,appearance.skin);
      }
    } else if (seat?.dir === 'up' && seat.group) {
      const sofa = seat.group === 'sofa';
      const { front } = art.furnitureSprites(sofa ? 'sofa' : 'cafe_chair', 'up');
      if (front) {
        if (sofa) {
          ctx.beginPath();
          ctx.rect(10,0,16,43);
          ctx.clip();
        }
        sprite(ctx,front,sofa ? 18 + 72 - seat.x : 18,feet+2);
      }
    } else if (seat?.dir === 'up') {
      const { front } = chair(seat, agent);
      chairBack(ctx, front, 18, feet, seat);
    }
    officeCustom.paint(ctx, 10, feet - 36, hat);
    ctx.restore();
  }

  return { room, monitor, screen, person };
})();
