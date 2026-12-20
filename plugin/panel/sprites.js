'use strict';

const officeArt = (() => {
  const mint = '#8ff4c5';
  const ink = '#211831';

  function rect(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  function room(ctx, width, height, decor = {}) {
    const wall = '#5782AD';
    const light = '#B3D9FF';
    const pale = '#F5F2EE';
    const floor = '#dae5ee';
    rect(ctx, 0, 0, width, height, floor);
    for (let y = 45; y < height - 6; y += 12) {
      for (let x = 4; x < width; x += 12) {
        if (((x - 4) / 12 + (y - 45) / 12) % 2) {
          rect(ctx, x, y, Math.min(12, width - x), Math.min(12, height - y - 6), '#e4ebf0');
        }
      }
    }
    rect(ctx, 0, 0, width, 44, wall);
    rect(ctx, 4, 4, width - 4, 2, '#96C8FA');
    rect(ctx, 4, 40, width - 4, 4, light);
    rect(ctx, 0, 0, 4, height, '#314c6a');
    for (let y = 49; y < height - 10; y += 15) rect(ctx, 4, y, 2, 9, '#acc4d9');
    if (decor.window) {
      const { x, y, w, h } = decor.window;
      rect(ctx, x, y, w, h - 2, '#344e68');
      rect(ctx, x + 2, y + 2, w - 4, h - 6, light);
      rect(ctx, x + Math.floor(w / 2), y + 2, 2, h - 6, wall);
      rect(ctx, x, y + h - 2, w, 2, '#96C8FA');
    }
    if (decor.board) {
      const { x, y, w, h } = decor.board;
      rect(ctx, x, y, w, h, '#344e68');
      rect(ctx, x + 2, y + 2, w - 4, h - 4, pale);
      rect(ctx, x + 6, y + 6, Math.min(w - 12, 16), 1, wall);
      rect(ctx, x + 6, y + 10, 10, 1, '#AE8E3E');
      rect(ctx, x + 6, y + 14, 13, 1, wall);
      rect(ctx, x + w - 15, y + 6, 7, 6, '#FEDA9B');
      rect(ctx, x + w - 9, y + 13, 5, 6, '#96C8FA');
    }
    if (decor.plant) {
      const { x, y } = decor.plant;
      rect(ctx, x + 2, y + 8, 10, 8, '#9b7546');
      rect(ctx, x + 4, y + 11, 6, 6, '#AE8E3E');
      rect(ctx, x + 1, y + 4, 11, 7, '#52887e');
      rect(ctx, x + 4, y, 5, 10, '#5ca390');
    }
    rect(ctx, 0, height - 6, width, 6, '#314c6a');
    rect(ctx, width - 4, 0, 4, height, '#314c6a');
  }

  function door(ctx, x, y, side) {
    const wood = '#AE8E3E';
    const light = '#FEDA9B';
    const threshold = '#96C8FA';
    if (side === 'south' || side === 'north') {
      const top = side === 'north' ? 0 : y - 16;
      const depth = side === 'north' ? 44 : 16;
      rect(ctx, x - 18, top, 36, depth, '#dae5ee');
      rect(ctx, x - 18, top, 3, depth, wood);
      rect(ctx, x + 15, top, 3, depth, wood);
      rect(ctx, x - 15, side === 'north' ? 0 : y - 7, 30, 7, threshold);
      const hinge = side === 'north' ? 4 : y - 20;
      rect(ctx, x - 15, hinge, 9, 14, light);
      rect(ctx, x - 8, hinge + 5, 1, 3, '#654a2c');
    } else {
      const left = side === 'west' ? 0 : x - 16;
      rect(ctx, left, y - 18, 16, 36, '#dae5ee');
      rect(ctx, left, y - 18, 16, 3, wood);
      rect(ctx, left, y + 15, 16, 3, wood);
      rect(ctx, side === 'west' ? 0 : x - 7, y - 15, 7, 30, threshold);
      rect(ctx, left + 4, y - 15, 11, 9, light);
    }
  }

  function label(ctx, text, x, y, color = '#f7effb', width = 90) {
    ctx.font = 'bold 7px monospace';
    ctx.fillStyle = color;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y - 8, width, 10);
    ctx.clip();
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function monitor(ctx, x, y, mode, time) {
    rect(ctx, x, y, 21, 15, ink);
    rect(ctx, x + 2, y + 2, 17, 11, '#302943');
    if (mode !== 'off') {
      const screen = { browser: '#ad9cfa', sheet: '#8ff4c5', docs: '#f9db9d', code: '#e59ac8', terminal: '#8fccf1' }[mode];
      rect(ctx, x + 2, y + 2, 17, 11, screen);
      if (mode === 'sheet') {
        for (let i = 5; i < 18; i += 4) rect(ctx, x + i, y + 5, 1, 7, '#417a70');
        for (let i = 5; i < 13; i += 3) rect(ctx, x + 2, y + i, 17, 1, '#417a70');
      } else {
        rect(ctx, x + 3, y + 3, 15, 2, '#534567');
        rect(ctx, x + 4, y + 7, 9, 1, ink);
        rect(ctx, x + 4, y + 10, 5, 1, ink);
        if (time % 900 < 450) rect(ctx, x + 11, y + 10, 2, 1, ink);
      }
    }
    rect(ctx, x + 9, y + 15, 3, 2, ink);
  }

  function computer(ctx, x, y, mode, time) {
    monitor(ctx, x, y, mode, time);
    rect(ctx, x + 2, y + 18, 15, 2, '#78566a');
  }

  function desk(ctx, x, y, name, width, mode, time, drawComputer = true) {
    const right = width / 2 - 3;
    rect(ctx, x - 33, y - 2, right + 36, 29, '#b4c7d8');
    rect(ctx, x - 29, y, right + 32, 15, ink);
    rect(ctx, x - 27, y + 1, right + 28, 10, '#FEDA9B');
    rect(ctx, x - 27, y + 10, right + 28, 3, '#AE8E3E');
    rect(ctx, x - 26, y + 14, 4, 6, ink);
    rect(ctx, x + right - 3, y + 14, 4, 6, ink);
    if (drawComputer) computer(ctx, x - 22, y - 11, mode, time);
    rect(ctx, x + right - 5, y + 4, 4, 4, '#f8d894');
    if (name) {
      rect(ctx, x - 30, y + 25, Math.min(width - 4, 86), 13, '#344e68');
      label(ctx, name, x - 27, y + 34, '#fffaf1', Math.min(width - 10, 80));
    }
  }

  function emblem(ctx, x, y, provider) {
    const patterns = {
      claude: ['..#..', '#.#.#', '.###.', '#####', '.###.', '#.#.#'],
      codex: ['.###.', '##..#', '#.#.#', '#..##', '.###.'],
      antigravity: ['..#..', '.#.#.', '#...#', '#####', '#...#'],
      grok: ['.####', '#..#.', '#.#.#', '.#..#', '####.'],
    };
    const pattern = patterns[provider] ?? ['..#..', '.###.', '#####', '.###.', '..#..'];
    for (const [row, line] of pattern.entries()) {
      for (const [column, pixel] of [...line].entries()) {
        if (pixel === '#') rect(ctx, x + column, y + row, 1, 1, '#fff4e7');
      }
    }
  }

  function person(ctx, x, y, appearance, accessory, pose, time, provider) {
    const { shirt, skin, hair, style } = appearance;
    const seated = pose === 'work' || pose === 'rest' || pose === 'wait';
    if (seated) {
      rect(ctx, x - 10, y + 12, 20, 14, '#574364');
      rect(ctx, x - 1, y + 25, 2, 4, ink);
    }
    if (!accessory && style > 0) rect(ctx, x - 7, y + 4, 14, style === 1 ? 11 : 14, hair);
    rect(ctx, x - 7, y + 13, 14, 11, ink);
    rect(ctx, x - 6, y + 14, 12, 9, shirt);
    emblem(ctx, x - 2, y + 16, provider);
    const step = pose === 'walk' && time % 350 < 175 ? 2 : 0;
    rect(ctx, x - 5, y + 23, 4, 5 + step, '#3f3254');
    rect(ctx, x + 2, y + 23, 4, 7 - step, '#3f3254');
    rect(ctx, x - 6, y, 12, 14, ink);
    rect(ctx, x - 5, y + 2, 10, 11, skin);
    if (!accessory) {
      rect(ctx, x - 6, y, 12, style === 2 ? 5 : 3, hair);
      if (style === 1) rect(ctx, x - 4, y - 3, 8, 4, hair);
    }
    rect(ctx, x - 3, y + 7, 1, 2, ink);
    rect(ctx, x + 2, y + 7, 1, 2, ink);
    rect(ctx, x - 2, y + 11, 4, 1, '#ac686c');
    const hand = pose === 'work' && time % 340 < 170 ? 1 : 0;
    rect(ctx, x - 9, y + 17 + hand, 3, 3, skin);
    rect(ctx, x + 6, y + 18 - hand, 3, 3, skin);
    officeCustom.paint(ctx, x - 8, y - 8, accessory);
  }

  function interior(ctx, width, height, kind, decor) {
    room(ctx, width, height, decor);
    if (kind === 'support') {
      rect(ctx, 34, 59, 28, 38, ink);
      for (let i = 0; i < 3; i++) {
        rect(ctx, 36, 62 + i * 11, 24, 8, '#9773a5');
        rect(ctx, 39, 64 + i * 11, 10, 2, '#8ff4c5');
      }
      desk(ctx, 91, 78, 'Bancada de Suporte', 92, 'terminal', 0);
    }
  }

  function bed(ctx, skin, hair, phase) {
    rect(ctx, 0, 0, 22, 28, '#dbe6ef');
    rect(ctx, 2, 2, 18, 25, '#344e68');
    rect(ctx, 4, 4, 14, 20, '#F5F2EE');
    rect(ctx, 5, 5, 12, 7, '#fdfbf8');
    if (skin) {
      rect(ctx, 7, 6, 8, 6, skin);
      rect(ctx, 7, 6, 8, 2, hair);
      rect(ctx, 8, 10, 2, 1, '#344e68');
      rect(ctx, 12, 10, 2, 1, '#344e68');
    }
    rect(ctx, 4, 13, 14, 11, '#5782AD');
    rect(ctx, 4, 14, 14, 2, '#96C8FA');
    rect(ctx, 6, 20, 10, 1, '#B3D9FF');
    if (skin && phase) label(ctx, 'z', 15, 9, '#344e68', 7);
  }

  // visual (opcional): { kind: 'image'|'emoji'|'emblem', ... } mostrado no visor; image é um HTMLImageElement já carregado.
  function bot(ctx, x, y, phase, state, visual, image) {
    rect(ctx, x - 9, y + 6, 18, 3, '#564262');
    rect(ctx, x - 7, y - 9, 14, 14, ink);
    if (visual?.kind === 'image' && image) {
      rect(ctx, x - 5, y - 7, 10, 10, '#f5f8d7');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, x - 5, y - 7, 10, 10);
    } else if (visual?.kind === 'emblem') {
      rect(ctx, x - 5, y - 7, 10, 10, visual.color);
      label(ctx, visual.label, x - (visual.label.length > 1 ? 4 : 2), y - 0, '#f7effb', 10);
    } else if (visual?.kind === 'emoji') {
      rect(ctx, x - 5, y - 7, 10, 10, mint);
      ctx.font = '8px sans-serif';
      ctx.fillText(visual.emoji, x - 5, y + 1);
    } else {
      rect(ctx, x - 5, y - 7, 10, 10, mint);
      rect(ctx, x - 3, y - 3, 6, 3, '#376979');
      rect(ctx, x - 2, y - 2, 1, 1, '#f5f8d7');
      rect(ctx, x + 1, y - 2, 1, 1, '#f5f8d7');
    }
    rect(ctx, x - 5, y + 4, 3, 3 + phase, ink);
    rect(ctx, x + 2, y + 4, 3, 4 - phase, ink);
    rect(ctx, x, y - 12, 1, 3, ink);
    rect(ctx, x - 1, y - 13, 3, 2, state === 'asking' ? '#ffc76b' : '#f4a7d9');
  }

  function cabinet(ctx) {
    const { base } = globalThis.habblaudArt.furnitureSprites('filing_cabinet', 'shinier');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base.canvas, Math.floor((ctx.canvas.width - base.canvas.width) / 2), 0);
  }

  return { rect, room, desk, computer, person, bot, label, interior, bed, door, cabinet };
})();
