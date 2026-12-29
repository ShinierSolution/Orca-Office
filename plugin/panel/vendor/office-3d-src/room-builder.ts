/**
 * Mundo estático do modo 3D: salas, corredores, saída, paredes com recorte automático, placas, móveis e
 * telas. Reconstruído só quando a planta muda; por quadro, apenas o recorte e as telas são atualizados.
 */
import * as THREE from 'three';
import type { LabelTarget } from './characters';
import { buildRoomFurniture } from './furniture';
import { Kit } from './kit';
import { SHINIER_PALETTE } from './materials';
import { corridorRect3D, roomFloorRect3D, to3D, wallCutawayState } from './math';
import {
  blobShadowTexture, corridorFloorTexture, loadSafeLogoTexture, marbleFloorTexture, screenCanvasTexture,
} from './textures';
import type {
  Corridor3DSpec, Furniture3DSpec, FurnitureDynamicTargets, Office3DLayoutPayload, Room3DSpec, Theme3DSpec, WallSide,
} from './types';

export const WALL_HEIGHT = 2.6;
export const WALL_BASE = 0.22;
const WALL_THICKNESS = 0.2;
const DOOR_WIDTH = 2.4;
const DOOR_HEIGHT = 2.12;
const JAMB = 0.12;
const SLAB_TOP = -0.03;
const SLAB_DEPTH = 0.42;
/** Corredor um fio abaixo do piso das salas para as bordas não disputarem profundidade. */
const CORRIDOR_Y = -0.012;
/** Unidades 3D cobertas por uma repetição de cada textura de piso. */
const MARBLE_TILE = 4;
const CORRIDOR_TILE = 2;

const SIDES: readonly WallSide[] = ['north', 'south', 'east', 'west'];
const COLORS = {
  slab: '#314c6a',
  slabDeep: '#233850',
  wall: SHINIER_PALETTE.wall,
  baseboard: SHINIER_PALETTE.darkBlue,
  stripe: SHINIER_PALETTE.blue,
  cap: '#314c6a',
  jamb: SHINIER_PALETTE.beige,
  sill: SHINIER_PALETTE.blue,
  leaf: SHINIER_PALETTE.yellow,
};

/** Tipos que ficam pendurados na parede Norte e somem com ela no recorte. */
const WALL_ITEMS = new Set(['tv', 'clock', 'whiteboard', 'poster', 'shelf_wall']);
/** Móveis altos que esconderiam uma placa se encostados na parede Norte. */
const TALL_ITEMS = new Set(['bookshelf', 'fridge', 'vending_machine', 'server_rack', 'water_cooler', 'arcade', 'plant_tall']);
const FLAT_ITEMS = new Set(['rug']);

type Rect3D = ReturnType<typeof roomFloorRect3D>;
type Span = [from: number, to: number];

/** Placa que não pôde virar textura WebGL (logo em `file://`): o engine projeta um `<img>` sobre ela. */
export interface FallbackPlaque {
  id: string;
  src: string;
  alt: string;
  /** Centro da placa no mundo; ela é paralela ao eixo X e olha para o Sul. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  visible: boolean;
}

interface Screen {
  mesh: THREE.Mesh;
  seed: number;
  stationId?: string;
  roomId?: string;
}

const isWallItem = (item: Furniture3DSpec) => Boolean(item.parede) || WALL_ITEMS.has(item.tipo);

/** Trechos de [from, to] que sobram depois de abrir os vãos. */
export function solidSpans(from: number, to: number, openings: readonly Span[]): Span[] {
  const spans: Span[] = [];
  let cursor = from;
  for (const [start, end] of [...openings].sort((a, b) => a[0] - b[0])) {
    if (start > cursor) spans.push([cursor, Math.min(start, to)]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < to) spans.push([cursor, to]);
  return spans.filter(([start, end]) => end - start > 0.01);
}

/** Posição livre mais próxima de `center` para algo de largura `width`, ou null se não couber. */
export function findSlot(from: number, to: number, width: number, center: number, occupied: readonly Span[]): number | null {
  const min = from + width / 2 + 0.15;
  const max = to - width / 2 - 0.15;
  if (max < min) return null;
  const start = Math.min(max, Math.max(min, center));
  for (let step = 0; step <= max - min + 0.1; step += 0.1) {
    for (const x of step ? [start - step, start + step] : [start]) {
      if (x < min || x > max) continue;
      if (occupied.every(([a, b]) => x + width / 2 <= a || x - width / 2 >= b)) return x;
    }
  }
  return null;
}

/**
 * Alinha as peças de estação ao que o 2D desenha. No mosaico, `station` conta por worktree (duas mesas podem
 * ter o mesmo número) e a cadeira ocupa um ladrilho inteiro, meio ladrilho fora do eixo da mesa; aqui
 * `station` passa a ser o índice em `room.stations` e a cadeira fica centrada na mesa.
 */
export function alignStations(room: Pick<Room3DSpec, 'elements' | 'stations'>): Furniture3DSpec[] {
  const { elements, stations } = room;
  return elements.map((item) => {
    const center = item.x + item.w / 2;
    if (item.tipo === 'desk' || item.tipo === 'desk_back') {
      const index = stations.findIndex(({ x, y }) => Math.abs(x - center) < 1 && Math.abs(y - item.y - item.h) < 1);
      return index < 0 ? item : { ...item, station: index };
    }
    if (item.station === undefined || !item.tipo.includes('chair')) return item;
    const station = stations.find(({ x, y }) => Math.abs(x - center) <= 12 &&
      (Math.abs(item.y - y) < 4 || Math.abs(item.y + item.h * 2 - y) < 4));
    return station ? { ...item, x: station.x - item.w / 2 } : item;
  });
}

export class RoomBuilder {
  readonly group = new THREE.Group();
  /** Parte alta das paredes, uma por direção, com pivô no topo da mureta. */
  readonly wallGroups: Record<WallSide, THREE.Group>;

  /** Quadros, TVs e placas da parede Norte: não encolhem, apenas aparecem ou somem com ela. */
  private readonly northDecor = new THREE.Group();
  private readonly cut: Record<WallSide, number> = { north: 1, south: 0, east: 0, west: 1 };
  private readonly onAsyncChange: () => void;
  private readonly hitMaterial = new THREE.MeshBasicMaterial();
  private readonly screenMaterials = new Map<THREE.Texture, THREE.MeshBasicMaterial>();
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly box = new THREE.BoxGeometry(1, 1, 1);

  private hits: THREE.Object3D[] = [];
  private labels: LabelTarget[] = [];
  private screens: Screen[] = [];
  private plaques: FallbackPlaque[] = [];
  /** Recursos exclusivos da planta atual, liberados na próxima reconstrução. */
  private disposables: { dispose(): void }[] = [];
  private cancels: (() => void)[] = [];

  /** `onAsyncChange` avisa quando um logo termina de carregar e a cena precisa de novo quadro. */
  constructor(onAsyncChange: () => void = () => {}) {
    this.onAsyncChange = onAsyncChange;
    this.group.name = 'world';
    const wallGroup = (side: WallSide) => {
      const group = new THREE.Group();
      group.name = `walls:${side}`;
      group.position.y = WALL_BASE;
      return group;
    };
    this.wallGroups = { north: wallGroup('north'), south: wallGroup('south'), east: wallGroup('east'), west: wallGroup('west') };
    this.northDecor.name = 'walls:north:decor';
    this.applyCutaway();
  }

  build(payload: Office3DLayoutPayload): void {
    this.clear();
    const { theme, rooms } = payload;
    const fixed = new Kit({ detail: true, glow: 1 });
    const walls: Record<WallSide, Kit> = {
      north: new Kit({ detail: true, glow: 1 }),
      south: new Kit({ detail: true, glow: 1 }),
      east: new Kit({ detail: true, glow: 1 }),
      west: new Kit({ detail: true, glow: 1 }),
    };
    const shadows: THREE.Matrix4[] = [];

    for (const corridor of payload.corridors) {
      this.buildCorridor(fixed, corridorRect3D(corridor, rooms), this.isVertical(corridor));
    }
    this.buildExit(fixed, payload);
    for (const room of rooms) {
      const rect = roomFloorRect3D(room);
      this.buildFloor(fixed, rect);
      for (const side of SIDES) this.buildWall(fixed, walls[side], room, rect, side);
      this.buildFurniture(room, rect, shadows);
      this.buildPlaques(room, rect, theme);
      this.buildLabels(room);
      if (room.kind === 'support') this.buildSupportHit(room, rect);
    }

    this.addKit(fixed, this.group);
    for (const side of SIDES) {
      this.addKit(walls[side], this.wallGroups[side]);
      this.group.add(this.wallGroups[side]);
    }
    this.group.add(this.northDecor);
    this.addShadows(shadows);
  }

  /** Rebaixa suavemente as paredes voltadas para a lente. Devolve true enquanto houver movimento. */
  updateCutaway(cameraYawRad: number, dt: number, reducedMotion: boolean): boolean {
    const tall = wallCutawayState(cameraYawRad);
    const k = reducedMotion ? 1 : 1 - Math.exp(-9 * Math.max(0, dt));
    let changed = false;
    for (const side of SIDES) {
      const target = tall[side] ? 1 : 0;
      const delta = target - this.cut[side];
      if (delta === 0) continue;
      this.cut[side] = Math.abs(delta) < 0.004 ? target : this.cut[side] + delta * k;
      changed = true;
    }
    if (changed) this.applyCutaway();
    return changed;
  }

  /** Conteúdo dos monitores (por estação) e da TV da Sala do Chefe. */
  updateScreens(monitors: Record<string, string>, sofaOccupied: boolean, time: number): void {
    for (const { mesh, seed, stationId } of this.screens) {
      const mode = stationId === undefined ? (sofaOccupied ? 'show' : 'off') : monitors[stationId] ?? 'off';
      const material = this.screenMaterial(screenCanvasTexture(mode, time, seed));
      if (mesh.material !== material) mesh.material = material;
    }
  }

  getHitMeshes(): THREE.Object3D[] {
    return this.hits;
  }

  getLabelTargets(): LabelTarget[] {
    return this.labels;
  }

  getFallbackPlaques(): FallbackPlaque[] {
    const visible = this.northDecor.visible;
    for (const plaque of this.plaques) plaque.visible = visible;
    return this.plaques;
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
    this.hitMaterial.dispose();
    for (const material of this.screenMaterials.values()) material.dispose();
    this.screenMaterials.clear();
    this.plane.dispose();
    this.box.dispose();
  }

  // ---- infraestrutura ---------------------------------------------------------------------------

  private clear(): void {
    for (const cancel of this.cancels) cancel();
    for (const item of this.disposables) item.dispose();
    this.cancels = [];
    this.disposables = [];
    this.hits = [];
    this.labels = [];
    this.screens = [];
    this.plaques = [];
    for (const side of SIDES) this.wallGroups[side].clear();
    this.northDecor.clear();
    this.group.clear();
  }

  private track<T extends { dispose(): void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private addKit(kit: Kit, parent: THREE.Object3D): void {
    for (const mesh of kit.build()) parent.add(this.track(mesh));
  }

  private addHit(userData: Record<string, unknown>, x: number, y: number, z: number, w: number, h: number, d: number): void {
    const mesh = new THREE.Mesh(this.box, this.hitMaterial);
    // Invisível para o renderizador, mas o Raycaster continua a testá-lo.
    mesh.visible = false;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.userData = userData;
    this.group.add(mesh);
    this.hits.push(mesh);
  }

  private applyCutaway(): void {
    for (const side of SIDES) {
      const group = this.wallGroups[side];
      group.visible = this.cut[side] > 0.01;
      group.scale.y = Math.max(0.01, this.cut[side]);
    }
    this.northDecor.visible = this.cut.north > 0.75;
  }

  private screenMaterial(texture: THREE.Texture): THREE.MeshBasicMaterial {
    let material = this.screenMaterials.get(texture);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
      this.screenMaterials.set(texture, material);
    }
    return material;
  }

  // ---- pisos ------------------------------------------------------------------------------------

  /** Plano com UV em coordenadas do mundo: a mesma textura serve a salas de qualquer tamanho. */
  private addFloorPlane(rect: Rect3D, y: number, texture: THREE.Texture, tile: number, turned: boolean): void {
    const geometry = this.track(new THREE.PlaneGeometry(rect.w, rect.d).rotateX(-Math.PI / 2));
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const u = (position.getX(i) + rect.cx) / tile;
      const v = -(position.getZ(i) + rect.cz) / tile;
      uv.setXY(i, turned ? v : u, turned ? u : v);
    }
    const material = this.track(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75 }));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(rect.cx, y, rect.cz);
    this.group.add(mesh);
  }

  private addSlab(kit: Kit, rect: Rect3D, margin: number): void {
    const w = rect.w + margin * 2;
    const d = rect.d + margin * 2;
    const upper = SLAB_DEPTH * 0.4;
    kit.box('matte', COLORS.slab, w, upper, d, rect.cx, SLAB_TOP - upper / 2, rect.cz);
    const lower = SLAB_DEPTH - upper;
    kit.box('matte', COLORS.slabDeep, w - 0.12, lower, d - 0.12, rect.cx, SLAB_TOP - upper - lower / 2, rect.cz);
  }

  private buildFloor(kit: Kit, rect: Rect3D): void {
    this.addSlab(kit, rect, WALL_THICKNESS);
    this.addFloorPlane(rect, 0, marbleFloorTexture(), MARBLE_TILE, false);
  }

  private isVertical(corridor: Corridor3DSpec): boolean {
    const side = corridor.doors?.[0]?.side;
    return side ? side === 'north' || side === 'south' : corridor.h >= corridor.w;
  }

  private buildCorridor(kit: Kit, rect: Rect3D, vertical: boolean): void {
    this.addSlab(kit, rect, 0);
    // Listras sempre atravessadas em relação ao sentido da caminhada.
    this.addFloorPlane(rect, CORRIDOR_Y, corridorFloorTexture(), CORRIDOR_TILE, !vertical);
    const t = 0.14;
    for (const sign of [-1, 1]) {
      const w = vertical ? t : rect.w;
      const d = vertical ? rect.d : t;
      const x = vertical ? rect.cx + sign * (rect.w / 2 - t / 2) : rect.cx;
      const z = vertical ? rect.cz : rect.cz + sign * (rect.d / 2 - t / 2);
      kit.box('satin', COLORS.baseboard, w, WALL_BASE, d, x, WALL_BASE / 2, z);
      kit.box('satin', COLORS.stripe, vertical ? t + 0.03 : w, 0.035, vertical ? d : t + 0.03, x, WALL_BASE + 0.017, z);
    }
  }

  /** Corredor de saída para o Sul da Sala do Chefe, com capacho e portal aberto na ponta. */
  private buildExit(kit: Kit, { exit }: Office3DLayoutPayload): void {
    const rect = corridorRect3D(exit, []);
    this.buildCorridor(kit, rect, true);
    const end = rect.maxZ - 0.14;
    kit.box('matte', COLORS.jamb, 2, 0.02, 1, rect.cx, 0.012, end - 1);
    kit.box('matte', COLORS.leaf, 1.76, 0.02, 0.76, rect.cx, 0.02, end - 1);
    for (const sign of [-1, 1]) {
      const x = rect.cx + sign * (rect.w / 2 - 0.1);
      kit.box('satin', COLORS.jamb, 0.2, 0.62, 0.2, x, 0.31, end);
      kit.sphere('glow', COLORS.leaf, 0.09, 0.09, 0.09, x, 0.71, end);
    }
    kit.box('satin', COLORS.sill, rect.w - 0.28, 0.03, 0.16, rect.cx, 0.01, end);
  }

  // ---- paredes ----------------------------------------------------------------------------------

  private buildWall(fixed: Kit, tall: Kit, room: Room3DSpec, rect: Rect3D, side: WallSide): void {
    const horizontal = side === 'north' || side === 'south';
    const outward = side === 'north' || side === 'west' ? -1 : 1;
    const face = side === 'north' ? rect.minZ : side === 'south' ? rect.maxZ : side === 'west' ? rect.minX : rect.maxX;
    // As paredes ficam por fora do piso; Norte e Sul fecham os cantos.
    const from = horizontal ? rect.minX - WALL_THICKNESS : rect.minZ;
    const to = horizontal ? rect.maxX + WALL_THICKNESS : rect.maxZ;
    const center = face + (outward * WALL_THICKNESS) / 2;

    /** Caixa no referencial da parede: `a` ao longo dela, `c` perpendicular. */
    const put = (kit: Kit, color: string, a: Span, y: Span, c: number, thickness: number) => {
      const length = a[1] - a[0];
      const height = y[1] - y[0];
      const along = (a[0] + a[1]) / 2;
      const offset = kit === tall ? WALL_BASE : 0;
      kit.box('matte', color, horizontal ? length : thickness, height, horizontal ? thickness : length,
        horizontal ? along : c, (y[0] + y[1]) / 2 - offset, horizontal ? c : along);
    };

    const openings = room.doors.filter((door) => door.side === side).map((door): Span => {
      const point = to3D(room.x + door.x, room.y + door.y);
      const middle = horizontal ? point.x : point.z;
      return [Math.max(from, middle - DOOR_WIDTH / 2), Math.min(to, middle + DOOR_WIDTH / 2)];
    });

    for (const span of solidSpans(from, to, openings)) {
      put(fixed, COLORS.baseboard, span, [SLAB_TOP, WALL_BASE], center, WALL_THICKNESS);
      put(tall, COLORS.wall, span, [WALL_BASE, WALL_HEIGHT - 0.1], center, WALL_THICKNESS);
      put(tall, COLORS.stripe, span, [WALL_BASE, WALL_BASE + 0.14], center - outward * 0.012, WALL_THICKNESS);
      put(tall, COLORS.cap, span, [WALL_HEIGHT - 0.1, WALL_HEIGHT], center, WALL_THICKNESS + 0.04);
    }

    for (const [start, end] of openings) {
      put(tall, COLORS.wall, [start, end], [DOOR_HEIGHT + JAMB, WALL_HEIGHT - 0.1], center, WALL_THICKNESS);
      put(tall, COLORS.cap, [start, end], [WALL_HEIGHT - 0.1, WALL_HEIGHT], center, WALL_THICKNESS + 0.04);
      put(tall, COLORS.jamb, [start, end], [DOOR_HEIGHT, DOOR_HEIGHT + JAMB], center, WALL_THICKNESS + 0.08);
      for (const jamb of [[start, start + JAMB], [end - JAMB, end]] as Span[]) {
        put(fixed, COLORS.jamb, jamb, [SLAB_TOP, WALL_BASE], center, WALL_THICKNESS + 0.08);
        put(tall, COLORS.jamb, jamb, [WALL_BASE, DOOR_HEIGHT], center, WALL_THICKNESS + 0.08);
      }
      put(fixed, COLORS.sill, [start + JAMB, end - JAMB], [SLAB_TOP, 0.018], center, WALL_THICKNESS + 0.06);

      // Folha aberta a 90° para o lado de fora, rente à mureta do corredor.
      const leaf: Span = [start + JAMB, start + JAMB + 0.07];
      const length = (DOOR_WIDTH - JAMB * 2) / 2;
      const middle = face + outward * (WALL_THICKNESS + length / 2);
      put(fixed, COLORS.leaf, leaf, [0.02, WALL_BASE], middle, length);
      put(tall, COLORS.leaf, leaf, [WALL_BASE, DOOR_HEIGHT - 0.04], middle, length);
      const handle: Span = [leaf[1], leaf[1] + 0.05];
      put(tall, COLORS.jamb, handle, [1, 1.07], face + outward * (WALL_THICKNESS + length * 0.84), 0.14);
    }
  }

  // ---- móveis, telas e gaveteiros ----------------------------------------------------------------

  private buildFurniture(room: Room3DSpec, rect: Rect3D, shadows: THREE.Matrix4[]): void {
    const targets: FurnitureDynamicTargets = { monitors: [], tvs: [], cabinets: [] };
    const elements = alignStations(room);
    const floorKit = new Kit({ detail: true, glow: 1.15 });
    buildRoomFurniture(floorKit, { ...room, elements: elements.filter((item) => !isWallItem(item)) }, targets);
    this.addKit(floorKit, this.group);
    const wallKit = new Kit({ detail: true, glow: 1.15 });
    buildRoomFurniture(wallKit, { ...room, elements: elements.filter(isWallItem), cabinets: [] }, targets);
    this.addKit(wallKit, this.northDecor);

    const stations = new Map(room.stations.map((station) => [station.id, station]));
    for (const anchor of targets.monitors) {
      const mesh = this.addScreen(this.group, anchor, { stationId: anchor.stationId });
      const name = stations.get(anchor.stationId)?.name;
      mesh.userData = {
        hitKind: 'computer', stationId: anchor.stationId, tooltip: name ? `Computador de ${name}` : 'Computador',
      };
      this.hits.push(mesh);
    }
    for (const anchor of targets.tvs) this.addScreen(this.northDecor, anchor, { roomId: anchor.roomId });

    for (const cabinet of targets.cabinets) {
      this.addHit(
        { hitKind: 'cabinet', roomId: cabinet.roomId, cabinetIndex: cabinet.index, tooltip: `Abrir arquivos: ${cabinet.label}` },
        cabinet.x, cabinet.y, cabinet.z, cabinet.w, cabinet.h, cabinet.d,
      );
      this.labels.push({
        id: `cabinet:${room.id}:${cabinet.index}`, text: cabinet.label, kind: 'cabinet', priority: 1,
        x: cabinet.x, y: cabinet.y + cabinet.h / 2 + 0.12, z: cabinet.z, visible: Boolean(cabinet.label),
      });
    }

    const contact = (x: number, z: number, w: number, d: number) => {
      const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      matrix.premultiply(new THREE.Matrix4().makeScale(w * 1.35, 1, d * 1.35));
      shadows.push(matrix.setPosition(
        Math.min(rect.maxX, Math.max(rect.minX, x)), 0.024, Math.min(rect.maxZ, Math.max(rect.minZ, z)),
      ));
    };
    for (const item of [...elements.filter((el) => !isWallItem(el) && !FLAT_ITEMS.has(el.tipo)), ...room.cabinets]) {
      const { x, z } = to3D(room.x + item.x + item.w / 2, room.y + item.y + item.h / 2);
      const size = to3D(item.w, item.h);
      contact(x, z, size.x, size.z);
    }
  }

  private addScreen(
    parent: THREE.Object3D,
    anchor: { x: number; y: number; z: number; yaw: number; w: number; h: number; seed: number },
    owner: { stationId?: string; roomId?: string },
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.plane, this.screenMaterial(screenCanvasTexture('off', 0, anchor.seed)));
    // Um fio à frente do vidro para não disputar profundidade com o corpo do monitor.
    mesh.position.set(anchor.x + Math.sin(anchor.yaw) * 0.006, anchor.y, anchor.z + Math.cos(anchor.yaw) * 0.006);
    mesh.rotation.y = anchor.yaw;
    mesh.scale.set(anchor.w, anchor.h, 1);
    parent.add(mesh);
    this.screens.push({ mesh, seed: anchor.seed, ...owner });
    return mesh;
  }

  private addShadows(matrices: readonly THREE.Matrix4[]): void {
    if (!matrices.length) return;
    const material = this.track(new THREE.MeshBasicMaterial({
      color: '#000000', map: blobShadowTexture(), transparent: true, opacity: 0.26, depthWrite: false,
    }));
    const mesh = this.track(new THREE.InstancedMesh(this.plane, material, matrices.length));
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.computeBoundingSphere();
    mesh.renderOrder = 1;
    this.group.add(mesh);
  }

  private buildLabels(room: Room3DSpec): void {
    // Um nome por worktree, sobre a primeira mesa dela (como no 2D).
    const seen = new Set<string>();
    for (const station of room.stations) {
      if (seen.has(station.worktreeId) || !station.name) continue;
      seen.add(station.worktreeId);
      const { x, z } = to3D(room.x + station.x, room.y + station.y);
      this.labels.push({
        id: `station:${room.id}:${station.id}`, text: station.name, kind: 'station', priority: 2,
        // No piso, à frente da mesa ou da cadeira, para não cobrir quem está sentado.
        x, y: 0, z: z + (station.dir === 'up' ? 1.75 : 0.75), visible: true,
      });
    }
  }

  private buildSupportHit(room: Room3DSpec, rect: Rect3D): void {
    const userData = { hitKind: 'support', tooltip: 'Abrir menu de Suporte' };
    this.addHit(userData, rect.cx, -0.01, rect.cz, rect.w, 0.02, rect.d);
    for (const item of room.elements) {
      if (item.tipo !== 'reception_desk' && !item.tipo.startsWith('counter')) continue;
      const { x, z } = to3D(room.x + item.x + item.w / 2, room.y + item.y + item.h / 2);
      const size = to3D(item.w, item.h);
      this.addHit(userData, x, 0.55, z, size.x, 1.1, size.z);
    }
  }

  // ---- placas da parede Norte --------------------------------------------------------------------

  private buildPlaques(room: Room3DSpec, rect: Rect3D, theme: Theme3DSpec): void {
    const blocked: Span[] = room.doors.filter((door) => door.side === 'north').map((door) => {
      const { x } = to3D(room.x + door.x, 0);
      return [x - DOOR_WIDTH / 2 - 0.2, x + DOOR_WIDTH / 2 + 0.2];
    });
    const covered: Span[] = [];
    for (const item of room.elements) {
      const left = to3D(room.x + item.x, 0).x;
      const span: Span = [left - 0.1, left + to3D(item.w, 0).x + 0.1];
      if (isWallItem(item)) blocked.push(span);
      else if ((TALL_ITEMS.has(item.tipo) || item.tipo.startsWith('counter') || item.tipo === 'coffee_machine' || item.tipo === 'microwave') && to3D(0, room.y + item.y).z - rect.minZ < 1.2) covered.push(span);
    }

    /** Reserva um lugar na parede: primeiro sem móvel alto na frente, depois onde couber. */
    const reserve = (widths: readonly number[], center: number): { x: number; w: number } | null => {
      for (const obstacles of [[...blocked, ...covered], blocked]) {
        for (const w of widths) {
          const x = findSlot(rect.minX, rect.maxX, w, center, obstacles);
          if (x === null) continue;
          blocked.push([x - w / 2 - 0.12, x + w / 2 + 0.12]);
          return { x, w };
        }
      }
      return null;
    };

    if (room.kind === 'chief' || room.kind === 'support') {
      const hasProjectMark = Boolean(room.markLogoSrc || (room.markCanvas?.width && room.markCanvas.height));
      const src = hasProjectMark ? room.logoSrc : (room.logoSrc ?? theme.plaqueLogo);
      const slot = src ? reserve([2, 1.5, 1.1], rect.cx) : null;
      if (src && slot) this.addLogoPlaque(room, rect, src, slot.x, slot.w);
    }
    if (room.markLogoSrc) {
      const slot = reserve([1.75, 1.4, 1.05], rect.cx);
      if (slot) this.addLogoPlaque(room, rect, room.markLogoSrc, slot.x, slot.w);
    } else if (room.markCanvas?.width && room.markCanvas.height) {
      const slot = reserve([1.65, 1.35, 1.0], rect.cx);
      if (slot) this.addMarkPlaque(room.markCanvas, rect, slot.x, slot.w);
    }
    if (room.title) this.addTitlePlaque(room, rect, reserve);
  }

  /** Moldura de quadro na face interna da parede Norte; devolve a função que a redimensiona. */
  private addFrame(x: number, y: number, rect: Rect3D, w: number, h: number): (w: number, h: number) => void {
    const material = (color: string) => this.track(new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
    const border = new THREE.Mesh(this.box, material(COLORS.baseboard));
    const accent = new THREE.Mesh(this.box, material(SHINIER_PALETTE.gold));
    const board = new THREE.Mesh(this.box, material(SHINIER_PALETTE.background));
    border.position.set(x, y, rect.minZ + 0.025);
    accent.position.set(x, y, rect.minZ + 0.032);
    board.position.set(x, y, rect.minZ + 0.04);
    const resize = (width: number, height: number) => {
      border.scale.set(width + 0.22, height + 0.22, 0.055);
      accent.scale.set(width + 0.14, height + 0.14, 0.055);
      board.scale.set(width + 0.08, height + 0.08, 0.055);
    };
    resize(w, h);
    this.northDecor.add(border, accent, board);
    return resize;
  }

  private addPicture(texture: THREE.Texture, x: number, y: number, z: number, w: number, h: number): void {
    // As placas são sempre vistas de lado; sem isso o texto serrilha.
    texture.anisotropy = 8;
    const material = this.track(new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
    const mesh = new THREE.Mesh(this.plane, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, 1);
    this.northDecor.add(mesh);
  }

  /** Logo oficial sem distorção: a moldura se ajusta à proporção do arquivo, nunca o contrário. */
  private addLogoPlaque(room: Room3DSpec, rect: Rect3D, src: string, x: number, maxWidth: number): void {
    const maxHeight = 1.05;
    const y = 1.78;
    const z = rect.minZ + 0.072;
    const fit = (rawAspect: number) => {
      const aspect = Number.isFinite(rawAspect) && rawAspect > 0 ? rawAspect : 1;
      const w = Math.min(maxWidth, maxHeight * aspect);
      return { w, h: w / aspect };
    };
    const resize = this.addFrame(x, y, rect, maxHeight, maxHeight);
    let cancelled = false;
    this.cancels.push(() => { cancelled = true; });
    this.cancels.push(loadSafeLogoTexture(src, (texture, aspect) => {
      if (cancelled) {
        texture.dispose();
        return;
      }
      const { w, h } = fit(aspect);
      resize(w, h);
      this.addPicture(this.track(texture), x, y, z, w, h);
      this.onAsyncChange();
    }, (fallbackSrc) => {
      if (cancelled) return;
      // O <img> comum não sofre a restrição do WebGL; aqui ele só informa a proporção do arquivo.
      const probe = new Image();
      probe.onload = () => {
        if (cancelled) return;
        const { w, h } = fit(probe.naturalHeight > 0 ? probe.naturalWidth / probe.naturalHeight : 1);
        resize(w, h);
        this.plaques.push({ id: `logo:${room.id}`, src: fallbackSrc, alt: `Logo · ${room.title}`, x, y, z, w, h, visible: true });
        this.onAsyncChange();
      };
      probe.src = fallbackSrc;
    }));
  }

  private addMarkPlaque(source: HTMLCanvasElement, rect: Rect3D, x: number, size: number): void {
    const copy = document.createElement('canvas');
    copy.width = source.width;
    copy.height = source.height;
    const ctx = copy.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(source, 0, 0);
      // Um canvas contaminado falha aqui, antes de chegar ao WebGL.
      ctx.getImageData(0, 0, 1, 1);
    } catch {
      return;
    }
    const texture = this.track(new THREE.CanvasTexture(copy));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = copy.width <= 48 ? THREE.NearestFilter : THREE.LinearFilter;
    const rawAspect = copy.height > 0 ? copy.width / copy.height : 1;
    const aspect = Number.isFinite(rawAspect) && rawAspect > 0 ? rawAspect : 1;
    const maxHeight = 1.05;
    const w = Math.min(size, maxHeight * aspect);
    const h = w / aspect;
    this.addFrame(x, 1.78, rect, w, h);
    this.addPicture(texture, x, 1.78, rect.minZ + 0.072, w, h);
  }

  private addTitlePlaque(
    room: Room3DSpec, rect: Rect3D, reserve: (widths: readonly number[], center: number) => { x: number; w: number } | null,
  ): void {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const font = '600 56px system-ui, sans-serif';
    const height = 0.46;
    const px = 96;
    ctx.font = font;
    const natural = Math.min(4.6, ((ctx.measureText(room.title).width + 56) / px) * height);
    const slot = reserve([natural, 2.6, 1.8, 1.2].filter((w) => w <= natural), rect.minX + 0.4 + natural / 2);
    if (!slot) return;
    canvas.width = Math.round((slot.w / height) * px);
    canvas.height = px;
    // Mudar o tamanho do canvas limpa o contexto.
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SHINIER_PALETTE.graphiteSoft;
    ctx.fillRect(0, 0, canvas.width, px);
    ctx.fillStyle = COLORS.leaf;
    ctx.fillRect(0, px - 6, canvas.width, 6);
    ctx.fillStyle = SHINIER_PALETTE.background;
    const available = canvas.width - 32;
    let text = room.title;
    if (ctx.measureText(text).width > available) {
      const chars = [...text];
      while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > available) chars.pop();
      text = `${chars.join('')}…`;
    }
    ctx.fillText(text, canvas.width / 2, px / 2 - 1);
    const texture = this.track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    this.addPicture(texture, slot.x, 2.16, rect.minZ + 0.03, slot.w, height);
  }
}
