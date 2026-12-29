import * as THREE from 'three';
import { SHINIER_PALETTE as PALETTE } from './materials';
import { mulberry32 } from './math';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
const cache = new Map<string, THREE.CanvasTexture>();
function canvasTexture(key: string, w: number, h: number, draw: Draw, opts: { srgb?: boolean; repeat?: boolean } = {}) {
  const existing = cache.get(key);
  if (existing) return existing;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  if (opts.srgb !== false) texture.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  cache.set(key, texture);
  texture.addEventListener('dispose', () => {
    if (cache.get(key) === texture) cache.delete(key);
  });
  return texture;
}

export function marbleFloorTexture() {
  return canvasTexture(
    'marble',
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = PALETTE.background;
      ctx.fillRect(0, 0, w, h);
      const random = mulberry32(31);
      ctx.strokeStyle = '#dde4ec';
      for (let i = 0; i < 36; i++) {
        ctx.lineWidth = random() * 2 + 0.3;
        let y = random() * 800 - 240;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 8; x <= w; x += 8) {
          y += random() * 14 - 4;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = '#dedfdf';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 128) for (let y = 0; y < h; y += 128) ctx.strokeRect(x, y, 128, 128);
    },
    { repeat: true },
  );
}
export function corridorFloorTexture() {
  return canvasTexture(
    'corridor',
    128,
    128,
    (c, w, h) => {
      c.fillStyle = '#89adc9';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#6c92b6';
      for (let y = 0; y < h; y += 16) c.fillRect(0, y, w, 5);
    },
    { repeat: true },
  );
}

const modes = ['off', 'browser', 'sheet', 'docs', 'code', 'terminal', 'show'];
export function screenCanvasTexture(mode: string, time: number, seed: number) {
  if (!modes.includes(mode)) mode = 'off';
  // Milliseconds from the 2D frame. Share four animation frames per mode.
  const bucket = mode === 'off' ? 0 : (Math.floor(time / 450) + seed) & 3;
  return canvasTexture('screen-' + mode + bucket, 192, 108, (c, w, h) => {
    const rect = (color: string, x: number, y: number, a: number, b: number) => {
      c.fillStyle = color;
      c.fillRect(x, y, a, b);
    };
    const p = PALETTE;
    const dark = ['code', 'terminal', 'show', 'off'].includes(mode);
    rect(dark ? p.charcoal : p.cream, 0, 0, w, h);
    if (mode === 'off') return;
    rect(p.darkBlue, 0, 0, w, 12);
    for (let j = 0; j < 3; j++) rect(p.books[j], 6 + j * 9, 4, 5, 5);
    const rng = mulberry32(bucket + 12);
    switch (mode) {
      case 'show':
        for (let j = 0; j < 9; j++) {
          const height = 16 + rng() * 56;
          rect(j === bucket ? p.yellow : p.blue, 10 + 20 * j, 98 - height, 14, height);
        }
        break;
      case 'sheet':
        for (let j = 0; j < 6; j++)
          for (let i = 0; i < 8; i++)
            rect(j === 0 ? p.darkBlue : i === bucket ? p.yellow : p.lightBlue, 4 + i * 23, 16 + j * 15, 21, 13);
        break;
      case 'browser':
        rect(p.lightBlue, 6, 17, 180, 33);
        rect(p.darkBlue, 12, 28, 92, 10);
        for (let i = 0; i < 3; i++) rect(p.books[i + bucket], 6 + i * 62, 55, 55, 45);
        break;
      default:
        if (mode === 'docs') rect(p.darkBlue, 22, 20, 80, 7);
        for (let i = 0; i < 8; i++) {
          const x = mode === 'docs' ? 22 : mode === 'code' ? 10 + (i % 3) * 14 : 9;
          const y = 33 + i * 9;
          rect(mode === 'docs' ? p.graphiteSoft : mode === 'terminal' ? '#8ff4c5' : p.blue, x, y, 34 + rng() * 65, 4);
          if (mode === 'code') rect(i % 2 ? p.yellow : p.blush, x + 102, y, 25, 4);
        }
        if (mode === 'terminal' && bucket % 2) c.fillRect(8, 98, 6, 8);
    }
  });
}

export function providerEmblemTexture(provider = '') {
  const patterns: Record<string, string[]> = {
    claude: ['..#..', '#.#.#', '.###.', '#####', '.###.', '#.#.#'],
    codex: ['.###.', '##..#', '#.#.#', '#..##', '.###.'],
    antigravity: ['..#..', '.#.#.', '#...#', '#####', '#...#'],
    grok: ['.####', '#..#.', '#.#.#', '.#..#', '####.'],
  };
  const key = Object.hasOwn(patterns, provider) ? provider : 'neutral';
  return canvasTexture('emblem-' + key, 32, 32, (c) => {
    const pattern = patterns[key] ?? ['..#..', '.###.', '#####', '.###.', '..#..'];
    c.fillStyle = '#fff4e7';
    pattern.forEach((row, y) =>
      [...row].forEach((pixel, x) => {
        if (pixel === '#') c.fillRect(6 + x * 4, 16 - pattern.length * 2 + y * 4, 4, 4);
      }),
    );
  });
}

export function awaitingBadgeTexture() {
  return canvasTexture('awaiting', 96, 96, (c) => {
    c.fillStyle = PALETTE.yellow;
    c.strokeStyle = PALETTE.darkBlue;
    c.lineWidth = 6;
    c.beginPath();
    c.arc(48, 48, 44, 0, 2 * Math.PI);
    c.fill();
    c.stroke();
    c.font = 'bold 68px sans-serif';
    c.fillStyle = PALETTE.graphiteSoft;
    c.textAlign = 'center';
    c.fillText('?', 48, 72);
  });
}
export function wallPosterTexture(variant: number) {
  const index = Math.abs(Math.trunc(variant)) % 3;
  return canvasTexture('poster-' + index, 192, 256, (c) => {
    c.fillStyle = PALETTE.cream;
    c.fillRect(0, 0, 192, 256);
    c.fillStyle = PALETTE.yellow;
    c.beginPath();
    c.arc(60 + index * 35, 78, 36, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 3; i++) {
      c.fillStyle = PALETTE.books[i + index];
      c.beginPath();
      c.moveTo(12, 138 + i * 24);
      c.quadraticCurveTo(80, 68 + i * 58, 180, 135 + i * 32);
      c.lineTo(180, 244);
      c.lineTo(12, 244);
      c.fill();
    }
  });
}

export function loadSafeLogoTexture(
  src: string,
  onLoaded: (tex: THREE.Texture, aspect: number) => void,
  onSecurityFallback: (src: string) => void,
): () => void {
  const image = new Image();
  image.onerror = () => onSecurityFallback(src);
  image.onload = () => {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 2;
    const ctx = probe.getContext('2d')!;
    try {
      ctx.drawImage(image, 0, 0, 2, 2);
      ctx.getImageData(0, 0, 2, 2);
    } catch {
      onSecurityFallback(src);
      return;
    }
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    const aspect = image.naturalHeight > 0 && Number.isFinite(image.naturalWidth / image.naturalHeight)
      ? image.naturalWidth / image.naturalHeight : 1;
    onLoaded(texture, aspect);
  };
  image.src = src;
  return () => {
    image.onload = image.onerror = null;
  };
}
export function blobShadowTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'blob-shadow',
    128,
    128,
    (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.85)');
      g.addColorStop(0.45, 'rgba(0,0,0,0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { srgb: false },
  );
}
export function ringTexture(): THREE.CanvasTexture {
  return canvasTexture('ring', 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.25)');
    g.addColorStop(0.78, 'rgba(255,255,255,1)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function clockFaceTexture(): THREE.CanvasTexture {
  return canvasTexture('clock-face', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.cream;
    ctx.fill();
    ctx.strokeStyle = PALETTE.graphite;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 88 : 98;
      ctx.lineWidth = i % 3 === 0 ? 8 : 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
      ctx.lineTo(cx + Math.sin(a) * 112, cy - Math.cos(a) * 112);
      ctx.stroke();
    }
  });
}
