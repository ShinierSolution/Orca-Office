'use strict';

const art = globalThis.habblaudArt;
const world = globalThis.habblaudWorld;
const scale = 4;
const tile = art.TILE;
const seed = 12;
const original = art.roomTheme(seed);
const shinier = art.roomTheme(seed, 'shinier');
const furniture = art.FURNITURE;
const date = new Date(2026, 0, 1, 10, 10);

function card(list, label, width, height, draw) {
  const figure = document.createElement('figure');
  const preview = document.createElement('div');
  preview.className = 'preview';
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  canvas.setAttribute('aria-hidden', 'true');
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  preview.append(canvas);
  figure.append(preview, caption);
  list.append(figure);
}

function drawSprite(ctx, sprite, x, y, kind) {
  const left = x - sprite.ax;
  const top = y - sprite.ay;
  ctx.drawImage(sprite.canvas, left, top);
  for (const [name, rect] of Object.entries(sprite.rects ?? {})) {
    const region = { ...rect, x: left + rect.x, y: top + rect.y };
    if (name === 'board') art.drawBoard(ctx, region, [{ status: 'pending' }, { status: 'completed' }], 0);
    if (name === 'face' && kind === 'clock') art.drawClock(ctx, region, date);
    if (name === 'screen' && kind !== 'arcade') art.drawScreen(ctx, region, 'code', 1000, seed);
    if (name === 'sign') {
      ctx.fillStyle = '#ecf4fa';
      ctx.font = '5px sans-serif';
      ctx.fillText('Estúdio', region.x + 2, region.y + region.h - 2, region.w - 4);
    }
  }
}

function renderRoom(ctx, palette) {
  const { area, desks } = world.mountRoom({
    id: 'galeria', slot: 0, seed, palette,
    desks: [
      { id: 'web', agentIds: ['ana', 'bia'] },
      { id: 'dados', agentIds: ['caio'] },
      { id: 'produto', agentIds: ['duda'] },
    ],
  });
  const vis = world.buildAreaVis(art, area, undefined, null);
  const tileOffset = 8;
  ctx.translate(-vis.px.x, tileOffset - vis.px.y);
  ctx.drawImage(vis.floor, vis.px.x, vis.px.y);
  ctx.drawImage(vis.walls, vis.px.x, vis.px.y - tile);
  const items = [];
  for (const f of vis.furniture) {
    const { base, front } = art.furnitureSprites(f.kind, f.variant, 0, { seed: f.seed });
    items.push({ y: f.ay, kind: 'furniture', draw: () => drawSprite(ctx, base, f.ax, f.ay, f.kind) });
    if (front) items.push({ y: f.ay + 0.5, kind: 'front', draw: () => drawSprite(ctx, front, f.ax, f.ay, f.kind) });
  }
  for (const { agents } of desks) {
    for (const { agentId, spot } of agents) {
      if (!spot) continue;
      const { x, y, sortY, ...pose } = world.seatedPose(spot, 'type');
      const appearance = art.appearanceFromSeed(art.hash32(agentId));
      items.push({ y: sortY, kind: 'actor', draw: () => drawSprite(ctx, art.characterSprite({ ...pose, appearance, frame: 1 }), x, y) });
    }
  }
  for (const item of items.sort(world.compareDepth)) item.draw();
  for (const w of [...vis.wallItems, ...(vis.sign ? [vis.sign] : [])]) {
    const sprites = world.wallSprites(art, w.kind, w.variant, 0, w.seed);
    if (!sprites) continue;
    const { base } = sprites;
    const point = world.wallItemOrigin(w, base);
    if (w.kind === 'window' && base.rects?.glass) {
      const glass = base.rects.glass;
      art.drawWindowView(ctx, { ...glass, x: point.x + glass.x, y: point.y + glass.y }, 11, 0, seed);
    }
    drawSprite(ctx, base, point.x + base.ax, point.y + base.ay, w.kind);
  }
}

for (const [palette, label] of [['original', 'Habblaud · original'], ['shinier', 'Shinier · azul e dourado']]) {
  card(document.querySelector('.rooms'), label, 16 * tile, 12 * tile + 8, (ctx) => renderRoom(ctx, palette));
}

const furnitureGrid = document.querySelector('#moveis .grid');
for (const [kind, def] of Object.entries(furniture)) {
  for (const variant of def.variants ?? [undefined]) {
    for (let state = 0; state < (def.states ?? 1); state++) {
      const { base, front } = art.furnitureSprites(kind, variant, state, { seed });
      const left = Math.min(-base.ax, front ? -front.ax : 0) - 2;
      const top = Math.min(-base.ay, front ? -front.ay : 0) - 2;
      const right = Math.max(base.canvas.width - base.ax, front ? front.canvas.width - front.ax : 0) + 2;
      const bottom = Math.max(base.canvas.height - base.ay, front ? front.canvas.height - front.ay : 0) + 2;
      const label = [kind, variant, def.states ? `estado ${state}` : '', def.mount === 'wall' ? `${def.footprint.w} tiles de parede` : `${def.footprint.w} × ${def.footprint.h}`].filter(Boolean).join(' · ');
      card(furnitureGrid, label, right - left, bottom - top, (ctx) => {
        drawSprite(ctx, base, -left, -top, kind);
        if (front) drawSprite(ctx, front, -left, -top, kind);
      });
    }
  }
}

for (const kind of art.SEASONAL_PROPS) {
  const { buf } = art.renderSeasonalProp(kind);
  const image = document.createElement('canvas');
  image.width = buf.w;
  image.height = buf.h;
  image.getContext('2d').putImageData(new ImageData(buf.data, buf.w, buf.h), 0, 0);
  card(document.querySelector('#seasonal'), kind, buf.w, buf.h, (ctx) => ctx.drawImage(image, 0, 0));
}

for (const floor of art.FLOORS) {
  card(document.querySelector('#floors'), floor, 3 * tile, 2 * tile, (ctx) => {
    art.drawFloor(ctx, floor, 0, 0, 3 * tile, 2 * tile, { seed, tint: original.carpet, tint2: original.carpet2 });
  });
}

for (const pattern of art.WALL_PATTERNS) {
  card(document.querySelector('#walls'), pattern, 3 * tile, 2 * tile, (ctx) => {
    art.drawWallFace(ctx, 0, 0, 3 * tile, { ...shinier.wall, pattern });
  });
}

for (const [index, pattern] of art.RUG_PATTERNS.entries()) {
  card(document.querySelector('#rugs'), pattern, 3 * tile, 2 * tile, (ctx) => {
    art.drawRug(ctx, 0, 0, 3 * tile, 2 * tile, '#aab1bd', index);
  });
}

const appearance = art.appearanceFromSeed(43);
for (const [pose, frames] of Object.entries(art.POSE_FRAMES)) {
  const sprite = art.characterSprite({ appearance, dir: 'down', pose, frame: 1 });
  card(document.querySelector('#poses .grid'), `${pose} · ${frames} quadros`, sprite.canvas.width, sprite.canvas.height, (ctx) => {
    ctx.drawImage(sprite.canvas, 0, 0);
  });
}

card(document.querySelector('#sinuca .grid'), 'Sinuca · tacada e espera', 156, 52, ctx => {
  ctx.fillStyle = '#F5F2EE';
  ctx.fillRect(0,0,156,52);
  officePool.table(ctx, 46, 44);
  for (const [x,dir] of [[38,'right'],[118,'left'],[14,'down'],[140,'down']]) {
    const player = art.characterSprite({ appearance: art.appearanceFromSeed(x), dir, pose: 'stand', frame: 1 });
    if (dir === 'down') {
      ctx.drawImage(player.canvas,x-player.ax,42-player.ay);
      officePool.cue(ctx,x,42,dir,2);
    } else officePool.strike(ctx,player,x,42,dir,2);
  }
});
