import type { Kit } from './kit';
import { SHINIER_PALETTE as p } from './materials';
import { counter } from './furniture-ref';

export function poolTable(k: Kit, x: number, z: number, w: number, d: number) {
  k.push(x, 0, z);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const a = sx * (w / 2 - 0.26),
        b = sz * (d / 2 - 0.26);
      k.cyl('satin', p.walnut, 0.135, 0.1, 0.65, a, 0.325, b);
      k.cyl('metal', p.gold, 0.105, 0.11, 0.08, a, 0.05, b);
    }
  k.rbox('satin', p.walnut, w, 0.23, d, 0.06, 0, 0.725, 0);
  k.box('metal', p.gold, w + 0.01, 0.025, d + 0.01, 0, 0.73, 0);
  k.box('fabric', p.darkBlue, w - 0.24, 0.02, d - 0.24, 0, 0.85, 0);
  for (const side of [-1, 1]) {
    k.box('satin', p.walnut, w - 0.08, 0.08, 0.14, 0, 0.88, side * (d / 2 - 0.08));
    k.box('satin', p.walnut, 0.14, 0.08, d - 0.08, side * (w / 2 - 0.08), 0.88, 0);
    for (const a of [0, 1, -1]) {
      const px = a * (w / 2 - 0.14),
        pz = side * (d / 2 - 0.14);
      k.cyl('metal', p.yellow, 0.139, 0.139, 0.03, px, 0.922, pz);
      k.cyl('matte', p.charcoal, 0.099, 0.099, 0.012, px, 0.94, pz);
    }
  }
  const balls = [p.cream, p.yellow, p.lightBlue, p.graphiteSoft, p.gold, p.blue, p.cream, p.walnut, p.charcoal];
  const points = [
    [-0.26, 0.09],
    [-0.07, -0.18],
    [0.13, 0],
    [0.16, -0.045],
    [0.16, 0.045],
    [0.19, -0.09],
    [0.19, 0],
    [0.19, 0.09],
    [0.22, 0],
  ];
  points.forEach(([a, b], i) => k.sphere('gloss', balls[i], 0.062, 0.062, 0.062, a * w, 0.922, b * d));
  k.pop();
}

export function receptionDesk(k: Kit, x: number, z: number, w: number, d: number) {
  k.push(x, 0, z);
  k.rbox('satin', p.darkBlue, w - 0.1, 0.88, d - 0.1, 0.04, 0, 0.44, 0);
  k.box('satin', p.yellow, w - 0.25, 0.52, 0.03, 0, 0.49, d / 2 - 0.045);
  k.rbox('satin', p.gold, w, 0.08, d, 0.025, 0, 0.92, 0);
  k.box('metal', p.charcoal, 0.3, 0.03, 0.19, 0, 0.975, 0);
  k.box('metal', p.graphite, 0.055, 0.23, 0.055, 0, 1.09, 0);
  k.rbox('satin', p.charcoal, 0.77, 0.42, 0.05, 0.02, 0, 1.31, 0);
  k.box('glow', p.lightBlue, 0.7, 0.35, 0.01, 0, 1.31, -0.026);
  k.cyl('ceramic', p.yellow, 0.075, 0.06, 0.16, w * 0.33, 1.04, 0);
  for (let i = -1; i <= 1; i++)
    k.cyl('satin', p.books[i + 2], 0.012, 0.012, 0.21, w * 0.33 + i * 0.035, 1.13, 0, { rz: -i * 0.2 });
  k.pop();
}

export const cabinetHeight = 1.38;
export const cabinetWidth = 0.86;
export const cabinetDepth = 0.92;
export function filingCabinet(k: Kit, x: number, z: number, w: number, d: number) {
  // Armários ficam na coluna da parede Leste com gavetas viradas para Oeste (interior da sala)
  // e folga clara entre unidades vizinhas (slot 2D tem 32×25 px com margem interna).
  const cw = Math.min(cabinetWidth, w * 0.72);
  const cd = Math.min(cabinetDepth, d * 0.64);
  k.push(x, 0, z, -Math.PI / 2);
  k.rbox('metal', p.darkBlue, cd, cabinetHeight, cw, 0.025, 0, cabinetHeight / 2, 0);
  for (let i = 0; i < 3; i++) {
    const y = 0.24 + i * 0.44;
    k.box('satin', p.lightBlue, cd - 0.09, 0.38, 0.04, 0, y, cw / 2 - 0.01);
    k.box('metal', p.yellow, cd * 0.36, 0.05, 0.07, 0, y + 0.06, cw / 2 + 0.025);
    k.box('matte', p.cream, cd * 0.28, 0.075, 0.012, 0, y - 0.07, cw / 2 + 0.014);
  }
  k.pop();
}
export function printer(k: Kit, x: number, z: number, w: number, d: number) {
  k.box('satin', p.darkBlue, w * 0.8, 0.74, d * 0.7, x, 0.37, z);
  k.rbox('satin', p.cream, 0.74, 0.38, 0.59, 0.045, x, 0.93, z);
  k.box('satin', p.graphite, 0.69, 0.055, 0.51, x, 1.14, z);
  k.box('matte', p.charcoal, 0.55, 0.1, 0.02, x, 0.87, z + 0.3);
  k.box('matte', p.plasticWhite, 0.39, 0.01, 0.21, x, 0.84, z + 0.37);
  k.box('glow', p.blue, 0.15, 0.065, 0.01, x + 0.19, 1.03, z + 0.3);
}
export function microwave(k: Kit, x: number, z: number, w: number, d: number) {
  k.push(x, 0, z);
  counter(k, 'counter');
  k.rbox('satin', p.chrome, w * 0.84, 0.44, d * 0.53, 0.03, 0, 1.14, 0);
  k.box('gloss', p.charcoal, w * 0.6, 0.33, 0.025, -w * 0.075, 1.14, d * 0.27);
  for (const y of [1.06, 1.2]) k.cyl('metal', p.graphite, 0.044, 0.044, 0.04, w * 0.32, y, d * 0.28, { rx: Math.PI / 2 });
  k.pop();
}
export function vendingMachine(k: Kit, x: number, z: number, w: number, d: number) {
  k.rbox('satin', p.darkBlue, w * 0.95, 1.98, d * 0.83, 0.04, x, 0.99, z);
  k.box('glow', p.yellow, 0.77, 0.16, 0.02, x, 1.8, z + 0.42 * d);
  k.box('gloss', p.charcoal, 0.64, 1.14, 0.02, x - 0.07, 1.03, z + 0.42 * d);
  for (let i = 0; i < 4; i++) {
    const y = 0.52 + i * 0.27;
    k.box('metal', p.chrome, 0.63, 0.02, 0.13, x - 0.07, y, z + 0.45 * d);
    for (let j = 0; j < 4; j++)
      k.cyl('satin', p.books[(i * 4 + j) % p.books.length], 0.05, 0.05, 0.18, x - 0.3 + j * 0.15, y + 0.1, z + 0.47 * d);
  }
  k.box('glow', p.blue, 0.11, 0.18, 0.02, x + 0.35, 1.12, z + 0.42 * d);
  k.box('matte', p.charcoal, 0.5, 0.16, 0.03, x, 0.24, z + 0.42 * d);
}
export function bench(k: Kit, x: number, z: number, w: number, d: number) {
  for (const s of [-1, 1]) k.box('metal', p.graphite, 0.09, 0.43, d * 0.57, x + s * w * 0.38, 0.215, z);
  for (let i = -1; i <= 1; i++) k.box('satin', p.oak, w, 0.07, d * 0.19, x, 0.46, z + i * d * 0.21);
  for (const s of [-1, 1]) k.box('metal', p.graphite, 0.05, 0.45, 0.06, x + s * w * 0.38, 0.68, z - d * 0.3);
  k.box('satin', p.oak, w, 0.21, 0.06, x, 0.79, z - d * 0.25);
}
export function trashBin(k: Kit, x: number, z: number, w: number, d: number) {
  const r = Math.min(w, d) * 0.25;
  k.cyl('metal', p.graphiteSoft, r, r * 0.8, 0.57, x, 0.285, z);
  k.cyl('metal', p.chrome, r + 0.02, r + 0.02, 0.04, x, 0.57, z);
  k.cyl('matte', p.charcoal, r - 0.02, r - 0.02, 0.02, x, 0.59, z);
}
export function shelfWall(k: Kit, x: number, z: number, w: number, d: number) {
  k.box('satin', p.walnut, w, 0.075, d, x, 1.49, z + d / 2);
  for (let i = 0; i < Math.floor(w * 6); i++) {
    const h = 0.22 + (i % 3) * 0.06;
    k.box('matte', p.books[i % p.books.length], 0.11, h, 0.19, x - w / 2 + 0.14 + i * 0.15, 1.53 + h / 2, z + 0.15);
  }
}
export function rug(k: Kit, x: number, z: number, w: number, d: number, color = p.blue) {
  k.box('fabric', p.cream, w, 0.012, d, x, 0.01, z, { cast: false });
  k.box('fabric', color, w - 0.09, 0.009, d - 0.09, x, 0.019, z, { cast: false });
  for (const s of [-1, 1])
    k.box('fabric', p.lightBlue, w - 0.16, 0.004, 0.023, x, 0.024, z + s * (d / 2 - 0.11), { cast: false });
}
