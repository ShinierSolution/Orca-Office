// Local models adapted from agent-office-3d workspace, zones and frontArea.
import type { Kit } from './kit';
import { SHINIER_PALETTE as PALETTE } from './materials';
import { mulberry32 } from './math';
type PlantPlacement = { x: number; z: number; size: 's' | 'm' | 'l'; variant: number };
type DeskLayout = { x: number; z: number; yaw: number; slot: number; monitors: number };
const DESK = { width: 1.9, depth: 0.86, height: 0.72 };
const origin = { x: 0, z: 0 };
export interface MonitorSpec {
  /** Desk-local position of the monitor body center. */
  x: number;
  y: number;
  z: number;
  /** Rotation around Y (angled towards the user). */
  ry: number;
  w: number;
  h: number;
  /** Which half of the desk's screen canvas this monitor shows (0 = top, 1 = bottom). */
  slot: 0 | 1;
}

export const MONITOR_DEPTH = 0.03;
export const MONITOR_BEZEL = 0.018;

export function deskMonitors(desk: DeskLayout): MonitorSpec[] {
  if (desk.monitors === 1) return [{ x: 0, y: 1.04, z: 0.17, ry: 0, w: 0.8, h: 0.44, slot: 0 }];
  return [
    { x: -0.31, y: 1.0, z: 0.16, ry: -0.17, w: 0.56, h: 0.34, slot: 0 },
    { x: 0.31, y: 1.0, z: 0.16, ry: 0.17, w: 0.56, h: 0.34, slot: 1 },
  ];
}

const mugColors = () => [PALETTE.terracotta, PALETTE.cream, PALETTE.mustard, PALETTE.teal, '#96C8FA', PALETTE.blush];

/** Office chair at the current kit frame origin, facing local +z. */
export function officeChair(kit: Kit, color: string): void {
  // 5-star base
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    kit.box('satin', PALETTE.graphite, 0.04, 0.03, 0.3, Math.sin(a) * 0.14, 0.06, Math.cos(a) * 0.14, { ry: a, cast: false });
    kit.sphere('satin', PALETTE.charcoal, 0.03, 0.03, 0.03, Math.sin(a) * 0.28, 0.03, Math.cos(a) * 0.28, {
      seg: 8,
      cast: false,
      detail: true,
    });
  }
  kit.cyl('metal', PALETTE.metal, 0.025, 0.025, 0.32, 0, 0.23, 0, { seg: 10 });
  // seat + back
  kit.rbox('fabric', color, 0.47, 0.08, 0.45, 0.035, 0, 0.43, 0);
  kit.box('satin', PALETTE.graphite, 0.05, 0.32, 0.03, 0, 0.6, -0.24);
  kit.rbox('fabric', color, 0.45, 0.48, 0.07, 0.035, 0, 0.8, -0.25, { rx: -0.1 });
  // armrests
  for (const s of [-1, 1]) {
    kit.box('satin', PALETTE.graphite, 0.03, 0.2, 0.03, s * 0.24, 0.55, -0.02, { detail: true });
    kit.rbox('satin', PALETTE.graphite, 0.06, 0.03, 0.24, 0.012, s * 0.24, 0.66, 0.0, { detail: true });
  }
}

export function desk(kit: Kit, d: DeskLayout): void {
  kit.push(d.x, 0, d.z, d.yaw);
  const w = DESK.width;
  const dd = DESK.depth;
  const top = DESK.height;
  // top + legs
  kit.rbox('satin', PALETTE.oak, w, 0.04, dd, 0.012, 0, top - 0.02, 0);
  for (const s of [-1, 1]) {
    const lx = s * (w / 2 - 0.08);
    kit.box('metal', PALETTE.graphite, 0.045, top - 0.04, 0.045, lx, (top - 0.04) / 2, -dd / 2 + 0.08);
    kit.box('metal', PALETTE.graphite, 0.045, top - 0.04, 0.045, lx, (top - 0.04) / 2, dd / 2 - 0.08);
    kit.box('metal', PALETTE.graphite, 0.05, 0.03, dd - 0.08, lx, 0.015, 0, { cast: false });
    kit.box('metal', PALETTE.graphite, 0.04, 0.04, dd - 0.16, lx, top - 0.06, 0, { cast: false });
  }
  // monitors (bodies + stands; screen planes use dynamic monitor anchors)
  for (const m of deskMonitors(d)) {
    kit.push(m.x, 0, m.z, m.ry);
    kit.rbox('satin', PALETTE.graphite, 0.24, 0.015, 0.17, 0.006, 0, top + 0.008, 0.02);
    kit.box('satin', PALETTE.graphite, 0.045, m.y - top - 0.05, 0.03, 0, (top + m.y - 0.05) / 2, 0.035);
    kit.rbox('satin', PALETTE.charcoal, m.w, m.h, MONITOR_DEPTH, 0.012, 0, m.y, 0);
    kit.box('satin', PALETTE.graphiteSoft, m.w * 0.5, m.h * 0.45, 0.02, 0, m.y, 0.022, { cast: false });
    kit.pop();
  }
  // keyboard, mouse, pad
  kit.rbox('satin', PALETTE.plasticWhite, 0.44, 0.022, 0.14, 0.008, -0.04, top + 0.011, -0.13);
  kit.box('matte', '#c9cbc6', 0.4, 0.006, 0.105, -0.04, top + 0.024, -0.13, { cast: false, detail: true });
  kit.box('fabric', PALETTE.charcoal, 0.24, 0.004, 0.2, 0.34, top + 0.002, -0.12, { cast: false });
  kit.rbox('satin', PALETTE.plasticWhite, 0.06, 0.026, 0.095, 0.02, 0.34, top + 0.017, -0.12);
  // mug
  const mug = mugColors()[d.slot % mugColors().length];
  kit.cyl('ceramic', mug, 0.042, 0.04, 0.095, 0.6, top + 0.048, 0.05, { seg: 12 });
  kit.torus('ceramic', mug, 0.026, 0.007, 0.645, top + 0.05, 0.05, { arc: Math.PI, rz: -Math.PI / 2, cast: false, detail: true });
  // per-desk personality
  switch (d.slot % 5) {
    case 0: // succulent
      kit.cyl('ceramic', PALETTE.cream, 0.06, 0.05, 0.09, -0.6, top + 0.045, 0.2, { seg: 12 });
      kit.ico('foliage', PALETTE.foliage[1], 0.07, -0.6, top + 0.12, 0.2, { detail: true });
      kit.ico('foliage', PALETTE.foliage[3], 0.05, -0.56, top + 0.16, 0.22, { detail: true });
      break;
    case 1: // notebooks
      kit.box('matte', PALETTE.terracotta, 0.2, 0.02, 0.27, -0.58, top + 0.01, 0.0, { ry: 0.2 });
      kit.box('matte', PALETTE.teal, 0.19, 0.02, 0.26, -0.57, top + 0.03, 0.0, { ry: 0.05 });
      break;
    case 2: // rubber duck (debugging companion)
      kit.sphere('gloss', '#ffd84a', 0.05, 0.04, 0.06, -0.6, top + 0.04, 0.15, { seg: 12 });
      kit.sphere('gloss', '#ffd84a', 0.032, 0.032, 0.032, -0.6, top + 0.1, 0.12, { seg: 12 });
      kit.box('gloss', '#ff9a3c', 0.02, 0.012, 0.03, -0.6, top + 0.095, 0.085, { detail: true });
      break;
    case 3: // desk lamp
      kit.cyl('satin', PALETTE.graphite, 0.07, 0.07, 0.02, -0.6, top + 0.01, 0.2, { seg: 14 });
      kit.box('satin', PALETTE.graphite, 0.02, 0.32, 0.02, -0.6, top + 0.17, 0.2, { rx: 0.25 });
      kit.cyl('satin', PALETTE.mustard, 0.04, 0.08, 0.1, -0.6, top + 0.33, 0.12, { rx: -0.6, seg: 12 });
      break;
    default: // sticky notes + pen cup
      kit.box('matte', '#FEDA9B', 0.07, 0.002, 0.07, -0.45, top + 0.002, -0.2, { ry: 0.3, cast: false });
      kit.box('matte', '#ff9ec7', 0.07, 0.002, 0.07, -0.52, top + 0.004, -0.15, { ry: -0.2, cast: false });
      kit.cyl('satin', PALETTE.graphiteSoft, 0.04, 0.04, 0.1, -0.62, top + 0.05, 0.18, { seg: 10 });
      kit.cyl('satin', PALETTE.terracotta, 0.006, 0.006, 0.14, -0.61, top + 0.12, 0.18, { seg: 6, detail: true, cast: false });
      kit.cyl('satin', '#96C8FA', 0.006, 0.006, 0.14, -0.63, top + 0.12, 0.17, { seg: 6, detail: true, cast: false, rz: 0.15 });
  }
  // sticky note on monitor bezel
  if (d.slot % 3 === 0) kit.box('matte', '#FEDA9B', 0.06, 0.06, 0.004, 0.36, 1.12, 0.15, { cast: false, detail: true, ry: -0.2 });
  kit.pop();
}
export function sofa(kit: Kit): void {
  const s = { ...origin, w: 2.8, d: 0.95, yaw: 0 };
  kit.push(s.x, 0, s.z, s.yaw);
  const w = s.w;
  const d = s.d;
  const fab = PALETTE.teal;
  const fabLight = '#96C8FA';
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1])
    for (const z of [-d / 2 + 0.1, d / 2 - 0.1])
      kit.cyl('satin', PALETTE.walnut, 0.025, 0.03, 0.1, x, 0.05, z, { seg: 8, cast: false });
  kit.rbox('fabric', fab, w, 0.2, d, 0.05, 0, 0.2, 0);
  for (const x of [-0.6, 0.6]) {
    kit.rbox('fabric', fabLight, 1.12, 0.13, 0.72, 0.06, x, 0.36, 0.08);
    kit.rbox('fabric', fabLight, 1.1, 0.44, 0.2, 0.08, x, 0.6, -0.3, { rx: -0.14 });
  }
  kit.rbox('fabric', fab, w, 0.56, 0.18, 0.06, 0, 0.46, -d / 2 + 0.09);
  for (const x of [-w / 2 + 0.09, w / 2 - 0.09]) kit.rbox('fabric', fab, 0.18, 0.44, d, 0.07, x, 0.4, 0);
  // throw pillows
  kit.rbox('fabric', PALETTE.mustard, 0.34, 0.32, 0.12, 0.06, -0.92, 0.6, -0.15, { rx: -0.25, rz: 0.15, detail: true });
  kit.rbox('fabric', PALETTE.terracotta, 0.32, 0.3, 0.12, 0.06, 0.95, 0.6, -0.15, { rx: -0.25, rz: -0.2, detail: true });
  kit.pop();
}

export function armchair(kit: Kit, x: number, z: number, yaw: number, color: string): void {
  const s = 0.95;
  kit.push(x, 0, z, yaw);
  for (const lx of [-s / 2 + 0.1, s / 2 - 0.1])
    for (const lz of [-s / 2 + 0.1, s / 2 - 0.1])
      kit.cyl('satin', PALETTE.walnut, 0.022, 0.028, 0.12, lx, 0.06, lz, { seg: 8, cast: false });
  kit.rbox('fabric', color, s, 0.22, s, 0.06, 0, 0.22, 0);
  kit.rbox('fabric', color, s - 0.3, 0.12, s - 0.2, 0.05, 0, 0.37, 0.06);
  kit.rbox('fabric', color, s, 0.55, 0.18, 0.07, 0, 0.5, -s / 2 + 0.09, { rx: -0.08 });
  for (const lx of [-s / 2 + 0.08, s / 2 - 0.08]) kit.rbox('fabric', color, 0.16, 0.42, s, 0.07, lx, 0.38, 0);
  kit.pop();
}
export function coffeeTable(kit: Kit) {
  const t = { ...origin, w: 1.65, d: 0.8, h: 0.4 };
  kit.rbox('satin', PALETTE.walnut, t.w, 0.05, t.d, 0.02, t.x, t.h - 0.025, t.z);
  kit.box('satin', PALETTE.walnutDark, t.w - 0.15, 0.03, t.d - 0.15, t.x, 0.12, t.z, { cast: false });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      kit.cyl(
        'satin',
        PALETTE.walnutDark,
        0.025,
        0.02,
        t.h - 0.05,
        t.x + sx * (t.w / 2 - 0.08),
        (t.h - 0.05) / 2,
        t.z + sz * (t.d / 2 - 0.08),
        { seg: 8 },
      );
  kit.box('matte', PALETTE.teal, 0.3, 0.04, 0.22, t.x - 0.35, t.h + 0.02, t.z + 0.05, { ry: 0.2 });
  kit.box('matte', PALETTE.cream, 0.28, 0.035, 0.2, t.x - 0.35, t.h + 0.058, t.z + 0.05, { ry: 0.05 });
  kit.cyl('ceramic', PALETTE.terracotta, 0.04, 0.04, 0.09, t.x + 0.3, t.h + 0.045, t.z - 0.1, { seg: 12 });
  kit.cyl('ceramic', PALETTE.cream, 0.07, 0.05, 0.1, t.x + 0.05, t.h + 0.05, t.z + 0.12, { seg: 12, detail: true });
  kit.ico('foliage', PALETTE.foliage[0], 0.09, t.x + 0.05, t.h + 0.16, t.z + 0.12, { detail: true });
}
export function floorLamp(kit: Kit) {
  const l = origin;
  kit.cyl('satin', PALETTE.graphite, 0.17, 0.18, 0.03, l.x, 0.015, l.z, { seg: 18 });
  kit.cyl('metal', PALETTE.graphite, 0.014, 0.014, 1.5, l.x, 0.78, l.z, { seg: 8 });
  kit.cyl('fabric', PALETTE.cream, 0.15, 0.24, 0.3, l.x, 1.62, l.z, { seg: 18, cast: false });
  kit.sphere('glow', '#ffd9a0', 0.07, 0.07, 0.07, l.x, 1.53, l.z, { seg: 10 });
}
export function beanbag(kit: Kit, color: string) {
  const b = { ...origin, r: 0.45 };
  kit.sphere('fabric', color, b.r, b.r * 0.62, b.r, b.x, b.r * 0.55, b.z, { seg: 18 });
  kit.sphere('fabric', color, b.r * 0.75, b.r * 0.5, b.r * 0.55, b.x - 0.12, b.r * 0.95, b.z + 0.12, { seg: 14 });
}
export function meetingTable(kit: Kit) {
  const t = { ...origin, w: 3, d: 1.5, h: 0.74 };
  kit.rbox('satin', PALETTE.walnut, t.w, 0.05, t.d, 0.025, t.x, t.h - 0.025, t.z);
  for (const s of [-1, 1]) {
    kit.box('satin', PALETTE.graphite, 0.08, t.h - 0.05, t.d - 0.5, t.x + s * (t.w / 2 - 0.5), (t.h - 0.05) / 2, t.z);
    kit.box('satin', PALETTE.graphite, 0.3, 0.03, t.d - 0.3, t.x + s * (t.w / 2 - 0.5), 0.015, t.z, { cast: false });
  }
  // laptops / notebooks / water bottles on the table
  kit.box('satin', PALETTE.metal, 0.3, 0.015, 0.21, t.x - 0.9, t.h + 0.008, t.z + 0.25, { ry: 0.2, detail: true });
  kit.box('matte', PALETTE.mustard, 0.18, 0.012, 0.25, t.x + 0.4, t.h + 0.006, t.z - 0.3, { ry: -0.3, detail: true });
  kit.cyl('gloss', PALETTE.water, 0.03, 0.03, 0.2, t.x + 1.0, t.h + 0.1, t.z + 0.1, { seg: 10, detail: true });
  kit.cyl('ceramic', PALETTE.cream, 0.08, 0.06, 0.12, t.x, t.h + 0.06, t.z, { seg: 12 });
  kit.ico('foliage', PALETTE.foliage[2], 0.1, t.x, t.h + 0.18, t.z, { detail1: true });
}
export function fridge(kit: Kit) {
  const f = { ...origin, w: 0.8, d: 0.86, h: 1.95 };
  kit.rbox('satin', PALETTE.plasticWhite, f.w, f.h, f.d, 0.04, f.x, f.h / 2, f.z);
  kit.box('satin', '#cfd0cb', f.w - 0.02, 0.012, 0.01, f.x, f.h * 0.62, f.z + f.d / 2 + 0.002, { cast: false });
  kit.box('metal', PALETTE.chrome, 0.025, 0.35, 0.03, f.x - f.w / 2 + 0.08, f.h * 0.8, f.z + f.d / 2 + 0.02);
  kit.box('metal', PALETTE.chrome, 0.025, 0.45, 0.03, f.x - f.w / 2 + 0.08, f.h * 0.38, f.z + f.d / 2 + 0.02);
  kit.box('matte', '#FEDA9B', 0.07, 0.07, 0.004, f.x + 0.1, f.h * 0.75, f.z + f.d / 2 + 0.004, {
    cast: false,
    detail: true,
    rz: 0.1,
  });
  kit.box('matte', '#96C8FA', 0.09, 0.06, 0.004, f.x - 0.08, f.h * 0.7, f.z + f.d / 2 + 0.004, {
    cast: false,
    detail: true,
    rz: -0.08,
  });
}
export function stool(kit: Kit) {
  const s = origin;
  kit.cyl('satin', PALETTE.graphite, 0.18, 0.2, 0.025, s.x, 0.012, s.z, { seg: 16, cast: false });
  kit.cyl('metal', PALETTE.metal, 0.022, 0.022, 0.62, s.x, 0.32, s.z, { seg: 8 });
  kit.torus('metal', PALETTE.metal, 0.15, 0.01, s.x, 0.3, s.z, { rx: Math.PI / 2, cast: false, detail: true });
  kit.cyl('fabric', PALETTE.teal, 0.2, 0.19, 0.07, s.x, 0.63, s.z, { seg: 16 });
}
export function waterCooler(kit: Kit) {
  const w = origin;
  kit.rbox('satin', PALETTE.plasticWhite, 0.38, 1.0, 0.36, 0.03, w.x, 0.5, w.z);
  kit.box('satin', PALETTE.charcoal, 0.2, 0.16, 0.03, w.x, 0.78, w.z + 0.17, { cast: false });
  kit.box('glow', '#96C8FA', 0.03, 0.03, 0.01, w.x - 0.05, 0.82, w.z + 0.187, { cast: false });
  kit.box('glow', '#FF8A8A', 0.03, 0.03, 0.01, w.x + 0.05, 0.82, w.z + 0.187, { cast: false });
  kit.cyl('gloss', PALETTE.water, 0.15, 0.15, 0.42, w.x, 1.24, w.z, { seg: 18 });
  kit.cyl('gloss', PALETTE.water, 0.06, 0.15, 0.08, w.x, 1.49, w.z, { seg: 18 });
}
export function cafeTable(kit: Kit) {
  const t = { ...origin, r: 0.45 };
  kit.cyl('satin', PALETTE.oak, t.r, t.r, 0.04, t.x, 0.74, t.z, { seg: 24 });
  kit.cyl('metal', PALETTE.graphite, 0.03, 0.03, 0.7, t.x, 0.37, t.z, { seg: 8 });
  kit.cyl('metal', PALETTE.graphite, 0.22, 0.24, 0.025, t.x, 0.012, t.z, { seg: 18, cast: false });
  kit.cyl('gloss', '#cfe3dc', 0.03, 0.04, 0.14, t.x + 0.1, 0.83, t.z, { seg: 10, detail: true });
  kit.sphere('foliage', '#ffb36b', 0.04, 0.03, 0.04, t.x + 0.1, 0.94, t.z, { seg: 8, detail: true });
}
export function cafeChair(kit: Kit) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) kit.cyl('metal', PALETTE.graphite, 0.014, 0.014, 0.45, sx * 0.17, 0.225, sz * 0.17, { seg: 6 });
  kit.rbox('satin', PALETTE.sage, 0.42, 0.04, 0.42, 0.015, 0, 0.47, 0);
  kit.rbox('satin', PALETTE.sage, 0.42, 0.26, 0.03, 0.012, 0, 0.66, -0.2, { rx: -0.1 });
}
export function counter(kit: Kit, kind: string, variant = '') {
  const c = { ...origin, w: 0.96, h: 0.92, d: 0.8 };
  const front = c.z + c.d / 2;
  kit.box('satin', PALETTE.sage, c.w, c.h - 0.08, c.d - 0.04, c.x, (c.h - 0.08) / 2 + 0.04, c.z - 0.02);
  kit.box('satin', PALETTE.graphite, c.w - 0.04, 0.04, c.d - 0.1, c.x, 0.02, c.z - 0.06, { cast: false });
  kit.rbox('satin', PALETTE.oakLight, c.w + 0.04, 0.05, c.d + 0.03, 0.012, c.x, c.h - 0.025, c.z + 0.01);
  if (variant === 'drawers') {
    for (let i = 0; i < 3; i++) {
      const y = 0.19 + i * 0.26;
      kit.box('satin', PALETTE.lightBlue, 0.91, 0.24, 0.02, 0, y, 0.37);
      kit.box('metal', PALETTE.gold, 0.27, 0.026, 0.04, 0, y + 0.04, 0.39);
    }
  } else {
    // cabinet doors + handles
    const doors = 2;
    for (let i = 0; i < doors; i++) {
      const dx = c.x - c.w / 2 + (i + 0.5) * (c.w / doors);
      kit.box('satin', '#B3D9FF', c.w / doors - 0.03, c.h - 0.2, 0.012, dx, (c.h - 0.08) / 2 + 0.04, front - 0.035, {
        cast: false,
      });
      kit.box('metal', PALETTE.chrome, 0.012, 0.12, 0.02, dx + (i % 2 === 0 ? 0.22 : -0.22), c.h - 0.22, front - 0.02, {
        cast: false,
        detail: true,
      });
    }
  }
  // backsplash
  kit.box('ceramic', PALETTE.cream, c.w, 0.36, 0.02, c.x, c.h + 0.18, -c.d / 2, { cast: false });
  if (kind === 'counter_sink') {
    // sink + faucet
    kit.box('metal', PALETTE.metal, 0.55, 0.012, 0.4, 0, c.h + 0.001, c.z + 0.02, { cast: false });
    kit.box('metal', '#5f6663', 0.48, 0.006, 0.33, 0, c.h + 0.006, c.z + 0.02, { cast: false });
    kit.cyl('metal', PALETTE.chrome, 0.015, 0.015, 0.3, 0, c.h + 0.15, c.z - 0.2, { seg: 8 });
    kit.torus('metal', PALETTE.chrome, 0.08, 0.013, 0, c.h + 0.3, c.z - 0.12, { arc: Math.PI, ry: Math.PI / 2, cast: false });
  } else if (kind === 'coffee_machine') {
    const cm = 0;
    const cy = c.h;
    kit.rbox('satin', PALETTE.graphite, 0.4, 0.46, 0.38, 0.03, cm, cy + 0.23, c.z - 0.02);
    kit.rbox('metal', PALETTE.chrome, 0.32, 0.12, 0.02, 0.01, cm, cy + 0.38, 0.25 - 0.07);
    kit.box('satin', PALETTE.charcoal, 0.24, 0.2, 0.1, cm, cy + 0.14, 0.25 - 0.1, { cast: false });
    kit.box('metal', PALETTE.metal, 0.22, 0.015, 0.14, cm, cy + 0.02, 0.25 - 0.1, { cast: false });
    kit.cyl('ceramic', PALETTE.plasticWhite, 0.035, 0.03, 0.07, cm, cy + 0.06, 0.25 - 0.12, { seg: 12 });
    kit.cyl('satin', '#4a2f22', 0.11, 0.09, 0.14, cm - 0.06, cy + 0.53, c.z - 0.05, { seg: 14 });
    kit.sphere('glow', '#77DD77', 0.012, 0.012, 0.012, cm + 0.13, cy + 0.38, 0.25 - 0.058, { seg: 6 });
  }
}
export function bookshelf(kit: Kit): void {
  const b = { ...origin, w: 1.96, h: 2.2, d: 0.65 };
  const rng = mulberry32(21);
  const x0 = b.x - b.w / 2;
  kit.box('satin', PALETTE.walnutDark, b.w, b.h, 0.02, b.x, b.h / 2, b.z - b.d / 2 + 0.01);
  for (const sx of [x0 + 0.02, x0 + b.w - 0.02, b.x]) kit.box('satin', PALETTE.walnut, 0.04, b.h, b.d, sx, b.h / 2, b.z);
  const levels = [0.04, 0.48, 0.92, 1.36, 1.8, b.h - 0.02];
  for (const y of levels) kit.box('satin', PALETTE.walnut, b.w, 0.04, b.d, b.x, y, b.z);
  // books
  for (let li = 0; li < levels.length - 1; li++) {
    const yBase = levels[li] + 0.02;
    for (const half of [0, 1]) {
      let x = (half === 0 ? x0 + 0.05 : b.x + 0.03) + rng() * 0.05;
      const end = half === 0 ? b.x - 0.03 : x0 + b.w - 0.05;
      const gapAt = rng() < 0.6 ? x + 0.25 + rng() * 0.4 : Infinity;
      let gapDone = false;
      while (x < end - 0.03) {
        if (!gapDone && x > gapAt) {
          gapDone = true;
          // a little ornament in the gap
          const kind = Math.floor(rng() * 3);
          if (kind === 0) {
            kit.cyl('ceramic', PALETTE.cream, 0.05, 0.04, 0.08, x + 0.07, yBase + 0.04, b.z, { seg: 10, detail: true });
            kit.ico('foliage', PALETTE.foliage[Math.floor(rng() * 6)], 0.07, x + 0.07, yBase + 0.12, b.z, { detail: true });
          } else if (kind === 1) {
            kit.sphere('gloss', PALETTE.mustard, 0.06, 0.06, 0.06, x + 0.07, yBase + 0.06, b.z, { seg: 12, detail: true });
          } else {
            kit.box('matte', PALETTE.books[Math.floor(rng() * 12)], 0.2, 0.03, 0.16, x + 0.1, yBase + 0.015, b.z, {
              detail: true,
            });
            kit.box('matte', PALETTE.books[Math.floor(rng() * 12)], 0.18, 0.03, 0.15, x + 0.1, yBase + 0.045, b.z, {
              detail: true,
              ry: 0.1,
            });
          }
          x += 0.2;
          continue;
        }
        const bw = 0.03 + rng() * 0.04;
        const bh = 0.2 + rng() * 0.14;
        const tilt = rng() < 0.08 ? 0.18 : 0;
        kit.box(
          'matte',
          PALETTE.books[Math.floor(rng() * PALETTE.books.length)],
          bw,
          bh,
          0.2 + rng() * 0.08,
          x + bw / 2,
          yBase + bh / 2,
          b.z + 0.02,
          { rz: tilt, cast: false },
        );
        x += bw + 0.004 + (tilt ? 0.04 : 0);
      }
    }
  }
}

export function serverRack(kit: Kit): void {
  const r = { ...origin, w: 0.7, d: 0.8, h: 2 };
  kit.rbox('satin', PALETTE.charcoal, r.w, r.h, r.d, 0.02, r.x, r.h / 2, r.z);
  const front = r.z + r.d / 2;
  kit.box('satin', '#111311', r.w - 0.08, r.h - 0.12, 0.01, r.x, r.h / 2, front + 0.002, { cast: false });
  for (let i = 0; i < 8; i++) {
    const y = 0.2 + i * 0.21;
    kit.box('satin', PALETTE.graphiteSoft, r.w - 0.12, 0.16, 0.02, r.x, y, front + 0.01, { cast: false });
    for (let v = 0; v < 6; v++)
      kit.box('matte', '#202421', 0.012, 0.1, 0.004, r.x - 0.05 + v * 0.03, y, front + 0.021, { cast: false, detail: true });
  }
  // feet + cable
  kit.cyl('satin', PALETTE.graphite, 0.15, 0.15, 0.02, r.x, r.h + 0.01, r.z, { seg: 12, cast: false });
}
const POT_COLORS = [PALETTE.terracotta, PALETTE.plasticWhite, PALETTE.mustard, PALETTE.graphite, PALETTE.sage, PALETTE.clay];
// Escala calibrada para salas com 1 tile = 1 m e personagens ~1,9 m (proporcional ao 2D).
const SIZE_SCALE = { s: 1.15, m: 1.45, l: 1.85 } as const;

export function plant(kit: Kit, p: PlantPlacement): void {
  const k = SIZE_SCALE[p.size];
  const rng = mulberry32(Math.round(p.x * 100 + p.z * 7));
  const pot = POT_COLORS[p.variant % POT_COLORS.length];
  const fol = PALETTE.foliage;
  kit.push(p.x, 0, p.z, rng() * Math.PI * 2);
  const potH = 0.32 * k;
  const potR = 0.2 * k;
  switch (p.variant % 6) {
    case 0: {
      kit.cyl('ceramic', pot, potR, potR * 0.78, potH, 0, potH / 2, 0, { seg: 16 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        kit.ico(
          'foliage',
          fol[i % fol.length],
          0.17 * k,
          Math.cos(a) * 0.1 * k,
          potH + 0.2 * k + (i % 2) * 0.12 * k,
          Math.sin(a) * 0.1 * k,
          { detail1: true },
        );
      }
      kit.ico('foliage', fol[3], 0.2 * k, 0, potH + 0.38 * k, 0, { detail1: true });
      break;
    }
    case 1: {
      kit.cyl('ceramic', pot, potR, potR, potH, 0, potH / 2, 0, { seg: 16 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const h = (0.45 + rng() * 0.35) * k;
        kit.cyl(
          'foliage',
          fol[(i + 2) % fol.length],
          0.0,
          0.045 * k,
          h,
          Math.cos(a) * 0.07 * k,
          potH + h / 2,
          Math.sin(a) * 0.07 * k,
          { seg: 4, rx: Math.sin(a) * 0.15, rz: -Math.cos(a) * 0.15 },
        );
      }
      break;
    }
    case 2: {
      kit.cyl('fabric', PALETTE.mustard, potR, potR * 0.85, potH, 0, potH / 2, 0, { seg: 14 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const lean = 0.5 + rng() * 0.3;
        kit.sphere(
          'foliage',
          fol[i % fol.length],
          0.16 * k,
          0.03 * k,
          0.11 * k,
          Math.cos(a) * 0.2 * k,
          potH + 0.25 * k + rng() * 0.15 * k,
          Math.sin(a) * 0.2 * k,
          { seg: 8, ry: -a, rz: lean },
        );
        kit.cyl('foliage', fol[0], 0.008, 0.01, 0.3 * k, Math.cos(a) * 0.08 * k, potH + 0.12 * k, Math.sin(a) * 0.08 * k, {
          seg: 4,
          cast: false,
          detail: true,
          ry: -a,
          rz: 0.4,
        });
      }
      break;
    }
    case 3: {
      kit.rbox('satin', PALETTE.graphite, potR * 1.8, potH, potR * 1.8, 0.02, 0, potH / 2, 0);
      kit.ico('foliage', fol[4], 0.28 * k, 0, potH + 0.22 * k, 0, { detail1: true, sy: 0.85 });
      kit.ico('foliage', fol[5], 0.16 * k, 0.12 * k, potH + 0.38 * k, 0.05 * k, { detail1: true });
      break;
    }
    case 4: {
      kit.cyl('ceramic', pot, potR, potR * 0.8, potH, 0, potH / 2, 0, { seg: 16 });
      kit.cyl('satin', PALETTE.walnut, 0.02 * k, 0.03 * k, 0.9 * k, 0, potH + 0.45 * k, 0, { seg: 6 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rng();
        kit.ico(
          'foliage',
          fol[(i + 1) % fol.length],
          (0.18 + rng() * 0.06) * k,
          Math.cos(a) * 0.16 * k,
          potH + (0.85 + rng() * 0.35) * k,
          Math.sin(a) * 0.16 * k,
          { detail1: true },
        );
      }
      break;
    }
    default: {
      kit.cyl('ceramic', PALETTE.clay, potR, potR * 0.8, potH * 0.8, 0, potH * 0.4, 0, { seg: 16 });
      kit.cyl('foliage', '#6aa56a', 0.07 * k, 0.08 * k, 0.6 * k, 0, potH * 0.8 + 0.3 * k, 0, { seg: 10 });
      kit.sphere('foliage', '#6aa56a', 0.07 * k, 0.07 * k, 0.07 * k, 0, potH * 0.8 + 0.6 * k, 0, { seg: 10 });
      kit.cyl('foliage', '#78b078', 0.045 * k, 0.05 * k, 0.25 * k, 0.12 * k, potH * 0.8 + 0.35 * k, 0, { seg: 8, rz: -0.5 });
      kit.sphere('foliage', '#ff9ec7', 0.03 * k, 0.02 * k, 0.03 * k, 0, potH * 0.8 + 0.67 * k, 0, { seg: 8, detail: true });
    }
  }
  kit.pop();
}
export function pingPong(kit: Kit): void {
  const t = { ...origin, w: 2.74, d: 1.525 };
  const y = 0.76;
  kit.box('satin', '#5782AD', t.w, 0.03, t.d, t.x, y - 0.015, t.z);
  const lw = 0.02;
  kit.box('matte', '#f4f4ef', t.w, 0.002, lw, t.x, y + 0.001, t.z - t.d / 2 + lw / 2, { cast: false });
  kit.box('matte', '#f4f4ef', t.w, 0.002, lw, t.x, y + 0.001, t.z + t.d / 2 - lw / 2, { cast: false });
  kit.box('matte', '#f4f4ef', lw, 0.002, t.d, t.x - t.w / 2 + lw / 2, y + 0.001, t.z, { cast: false });
  kit.box('matte', '#f4f4ef', lw, 0.002, t.d, t.x + t.w / 2 - lw / 2, y + 0.001, t.z, { cast: false });
  kit.box('matte', '#f4f4ef', t.w, 0.002, 0.006, t.x, y + 0.001, t.z, { cast: false });
  kit.box('fabric', '#1d201e', 0.012, 0.15, t.d + 0.15, t.x, y + 0.075, t.z, { cast: false });
  kit.box('matte', '#f4f4ef', 0.014, 0.012, t.d + 0.15, t.x, y + 0.15, t.z, { cast: false });
  for (const s of [-1, 1])
    kit.cyl('metal', PALETTE.metal, 0.01, 0.01, 0.17, t.x, y + 0.08, t.z + s * (t.d / 2 + 0.075), { seg: 6 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1])
      kit.box(
        'satin',
        PALETTE.graphite,
        0.05,
        y - 0.03,
        0.05,
        t.x + sx * (t.w / 2 - 0.3),
        (y - 0.03) / 2,
        t.z + sz * (t.d / 2 - 0.2),
      );
    kit.box('satin', PALETTE.graphite, 0.04, 0.04, t.d - 0.4, t.x + sx * (t.w / 2 - 0.3), 0.15, t.z, { cast: false });
  }
}
const arcadeSkins = () => [
  { body: PALETTE.tealDark, art: PALETTE.mustard, screen: '#3f6fd6', marquee: '#ff9ec7', button: '#ff5f5f' },
  { body: PALETTE.graphiteSoft, art: PALETTE.terracotta, screen: '#7a5ad8', marquee: '#77DD77', button: '#ffd166' },
];

/** Arcade cabinet in its local frame: screen faces local +z, origin on the floor. */
export function arcade(kit: Kit, x: number, z: number, variant: number): void {
  const { w, d, h } = { w: 0.76, d: 0.68, h: 1.95 };
  const skin = arcadeSkins()[variant % arcadeSkins().length];
  kit.push(x, 0, z);
  // lower cabinet + kick plate
  kit.rbox('satin', skin.body, w, 0.98, d, 0.025, 0, 0.49, 0);
  kit.box('satin', PALETTE.charcoal, w - 0.04, 0.08, 0.02, 0, 0.05, d / 2 + 0.002, { cast: false });
  kit.box('glow', '#ffd166', 0.07, 0.025, 0.01, 0, 0.36, d / 2 + 0.006, { cast: false });
  // control deck (tilted towards the player)
  kit.rbox('satin', PALETTE.charcoal, w + 0.04, 0.07, 0.3, 0.02, 0, 1.0, d / 2 - 0.08, { rx: 0.22 });
  kit.cyl('metal', PALETTE.charcoal, 0.008, 0.008, 0.1, -0.15, 1.08, d / 2 - 0.06, { seg: 6, cast: false });
  kit.sphere('gloss', skin.button, 0.03, 0.03, 0.03, -0.15, 1.14, d / 2 - 0.06, { seg: 10, cast: false });
  for (let i = 0; i < 3; i++)
    kit.cyl('glow', i === 1 ? '#96C8FA' : skin.button, 0.022, 0.022, 0.02, 0.04 + i * 0.08, 1.05, d / 2 - 0.04 - (i % 2) * 0.04, {
      seg: 10,
      cast: false,
    });
  // upper cabinet with the screen recessed and tilted back
  kit.rbox('satin', skin.body, w, 0.86, d - 0.16, 0.025, 0, 1.47, -0.08);
  kit.box('satin', '#101211', w - 0.1, 0.5, 0.02, 0, 1.4, d / 2 - 0.16, { rx: -0.12, cast: false });
  kit.box('glow', skin.screen, w - 0.16, 0.42, 0.01, 0, 1.4, d / 2 - 0.145, { rx: -0.12, cast: false });
  kit.box('glow', '#ffffff', 0.08, 0.08, 0.004, -0.08, 1.45, d / 2 - 0.135, { rx: -0.12, cast: false, detail: true });
  kit.box('glow', '#ffd166', 0.18, 0.035, 0.004, 0.1, 1.32, d / 2 - 0.135, { rx: -0.12, cast: false, detail: true });
  // marquee + top
  kit.rbox('satin', skin.body, w + 0.02, 0.2, d - 0.08, 0.02, 0, h - 0.1, -0.04);
  kit.box('glow', skin.marquee, w - 0.1, 0.12, 0.01, 0, h - 0.1, d / 2 - 0.035, { cast: false });
  // side art stripes (both sides)
  for (const s of [-1, 1]) {
    kit.box('matte', skin.art, 0.004, 1.2, 0.08, s * (w / 2 + 0.002), 0.95, 0.12, { rx: 0.35, cast: false });
    kit.box('matte', PALETTE.cream, 0.004, 0.9, 0.04, s * (w / 2 + 0.002), 0.85, -0.05, { rx: 0.35, cast: false, detail: true });
  }
  kit.pop();
}
export function whiteboard(kit: Kit, w: number) {
  const b = { w: w - 0.1 };
  // board (white on both sides) + frame + marker tray
  kit.rbox('satin', PALETTE.metal, b.w + 0.04, 0.92, 0.04, 0.012, 0, 1.38, 0);
  kit.box('gloss', '#f7f7f4', b.w - 0.04, 0.86, 0.046, 0, 1.38, 0, { cast: false });
  kit.box('metal', PALETTE.metal, b.w - 0.1, 0.02, 0.08, 0, 0.93, 0.05, { cast: false });
  kit.box('matte', '#3b7dd8', 0.12, 0.018, 0.018, -0.3, 0.95, 0.06, { ry: 0.2, cast: false, detail: true });
  kit.box('matte', '#d84b3b', 0.12, 0.018, 0.018, -0.1, 0.95, 0.06, { ry: -0.1, cast: false, detail: true });
  // kanban columns of sticky notes (readable from the default camera)
  const face = 0.025;
  const notes = ['#FEDA9B', '#ff9ec7', '#96C8FA', '#a3e8a3'];
  const cols = [-0.42, 0, 0.42];
  cols.forEach((cx, ci) => {
    kit.box('matte', PALETTE.graphiteSoft, 0.3, 0.012, 0.003, cx, 1.74, face, { cast: false });
    const count = 3 - ci;
    for (let i = 0; i < count; i++) {
      const color = notes[(ci * 2 + i) % notes.length];
      kit.box('matte', color, 0.13, 0.13, 0.004, cx + (i % 2 === 0 ? -0.07 : 0.07), 1.58 - i * 0.17, face, {
        rz: (i - 1) * 0.06,
        cast: false,
      });
    }
  });
  for (const x of [-0.21, 0.21]) kit.box('matte', '#c9cbc6', 0.006, 0.7, 0.003, x, 1.38, face, { cast: false, detail: true });
  // a little chart on the "done" column
  kit.box('matte', '#2f9e44', 0.22, 0.012, 0.003, 0.42, 1.1, face, { rz: 0.35, cast: false, detail: true });
  kit.box('matte', '#2f9e44', 0.012, 0.16, 0.003, 0.32, 1.12, face, { cast: false, detail: true });
  kit.box('matte', '#2f9e44', 0.24, 0.012, 0.003, 0.43, 1.04, face, { cast: false, detail: true });
}

export function tv(k: Kit, w: number, h: number) {
  k.rbox('satin', PALETTE.charcoal, w + 0.08, h + 0.08, 0.09, 0.025, 0, 1.62, 0);
  k.box('gloss', PALETTE.screenOff, w, h, 0.01, 0, 1.62, 0.046);
}
export function poster(k: Kit, w: number, variant: number) {
  k.box('satin', PALETTE.walnut, w, 1.24, 0.04, 0, 1.62, 0);
  k.box('matte', PALETTE.cream, w - 0.07, 1.17, 0.01, 0, 1.62, 0.025);
  k.cyl('matte', PALETTE.yellow, 0.19, 0.19, 0.01, 0.13 * w, 1.83, 0.036, { rx: Math.PI / 2 });
  for (let i = 0; i < 3; i++)
    k.box('matte', PALETTE.books[(variant + i) % PALETTE.books.length], w * 0.76, 0.11, 0.01, 0, 1.23 + i * 0.14, 0.043, {
      rz: 0.08,
    });
}
export function clock(k: Kit) {
  k.cyl('metal', PALETTE.gold, 0.37, 0.37, 0.06, 0, 1.82, 0, { rx: Math.PI / 2, seg: 32 });
  k.cyl('matte', PALETTE.cream, 0.33, 0.33, 0.02, 0, 1.82, 0.035, { rx: Math.PI / 2, seg: 32 });
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    k.box('matte', PALETTE.graphite, 0.018, 0.05, 0.01, 0.29 * Math.sin(a), 1.82 + 0.29 * Math.cos(a), 0.05, { rz: -a });
  }
  k.box('matte', PALETTE.graphite, 0.027, 0.21, 0.015, 0, 1.92, 0.055);
  k.box('matte', PALETTE.graphite, 0.16, 0.03, 0.015, 0.08, 1.82, 0.055);
}
