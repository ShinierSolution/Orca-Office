/**
 * Personagens do modo 3D: humanoides (agentes, Chefe, Suporte e estagiários), robôs e corujas.
 *
 * O office.js continua dono da simulação: aqui só se traduz posição, direção e pose de cada quadro em rigs
 * articulados. Rig e proporções adaptados de Agent Office 3D (MIT) — ver NOTICE.md.
 */
import * as THREE from 'three';
import { buildHat3D } from './hats';
import { mulberry32, to3D } from './math';
import { SHINIER_PALETTE } from './materials';
import { awaitingBadgeTexture, blobShadowTexture, providerEmblemTexture, ringTexture } from './textures';
import type { Actor3DState, BotVisual3D, CardinalDir, Intern3DState, Office3DFramePayload, Owl3DState } from './types';

// ---- proporções do rig (metros, em pé, virado para +Z) --------------------------------------------

const HIP_Y = 0.4;
const SHOULDER_Y = 0.84;
const SHOULDER_X = 0.215;
const NECK_Y = 0.93;
const HEAD_R = 0.26;
const HEAD_Y = 0.25;
const LEG_X = 0.088;
const ARM_LEN = 0.3;
const STANDING_HEIGHT = 1.44;

const HUMAN_SCALE = 1.32;
const INTERN_SCALE = HUMAN_SCALE * 0.58;
const ROBOT_SCALE = 1.2;
const SEAT_Y = 0.5;
const OWL_Y = 2.2;
/** Os pés do sprite 2D ficam na base do ladrilho; sentado, o corpo vai para o centro da cadeira. */
const SEAT_SHIFT = -5.5 / 16;
/** Taco: afasta um pouco o corpo da borda da mesa. */
const CUE_SHIFT = -4 / 16;
/** A órbita das corujas no 2D já vem erguida 22 px acima da mesa; no 3D a altura é real. */
const OWL_LIFT_PX = 22;

const YAW: Record<CardinalDir, number> = { down: 0, up: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 };
const SEATED_POSES = new Set(['work', 'sit', 'talk', 'watch', 'rest']);

const PANTS = ['#2f3a4a', '#344e68', '#4a3f35', '#283238', '#5a4b3c', '#3d4a5c'];
const SHOES = ['#152535', '#f2f1ec', '#5f3f2b', '#2b2f2c'];

export interface LabelTarget {
  id: string;
  text: string;
  x: number;
  y: number;
  z: number;
  visible: boolean;
  kind: 'chief' | 'support' | 'agent' | 'bot' | 'station' | 'cabinet';
  /** Rótulos de maior prioridade vencem quando se sobrepõem. */
  priority: number;
  highlighted?: boolean;
}

// ---- utilitários ----------------------------------------------------------------------------------

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

function damp(from: number, to: number, rate: number, dt: number, instant: boolean): number {
  return instant ? to : from + (to - from) * (1 - Math.exp(-rate * dt));
}

function dampAngle(from: number, to: number, rate: number, dt: number, instant: boolean): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return damp(from, from + delta, rate, dt, instant);
}

function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ (char.codePointAt(0) ?? 0), 16777619);
  return value >>> 0;
}

// ---- recursos compartilhados ----------------------------------------------------------------------

function createGeometries() {
  const leg = new THREE.CapsuleGeometry(0.068, 0.2, 4, 10).translate(0, -0.168, 0);
  const arm = new THREE.CapsuleGeometry(0.055, 0.17, 4, 8).translate(0, -0.14, 0);
  return {
    leg,
    arm,
    torso: new THREE.CapsuleGeometry(0.2, 0.18, 6, 16),
    belt: new THREE.CylinderGeometry(0.206, 0.2, 0.12, 16),
    sphere: new THREE.SphereGeometry(1, 16, 12),
    head: new THREE.SphereGeometry(HEAD_R, 28, 20),
    hairCap: new THREE.SphereGeometry(HEAD_R + 0.016, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
    smile: new THREE.TorusGeometry(0.032, 0.008, 6, 14, Math.PI),
    rim: new THREE.TorusGeometry(0.05, 0.008, 6, 16),
    box: new THREE.BoxGeometry(1, 1, 1),
    plane: new THREE.PlaneGeometry(1, 1),
    /** Taco ao longo de +Z, da empunhadura (z = 0) à ponta (z = 1,15). */
    cue: new THREE.CylinderGeometry(0.009, 0.02, 1.15, 8).rotateX(Math.PI / 2).translate(0, 0, 0.575),
    shell: new THREE.CapsuleGeometry(0.2, 0.12, 6, 18),
    robotHead: new THREE.CapsuleGeometry(0.21, 0.14, 6, 18).rotateZ(Math.PI / 2),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 16),
    cone: new THREE.ConeGeometry(1, 1, 8),
    hit: new THREE.CylinderGeometry(0.42, 0.42, 1, 8).translate(0, 0.5, 0),
  };
}

type Geometries = ReturnType<typeof createGeometries>;

/** Geometrias e materiais reaproveitados por todos os personagens (poucos programas, pouca memória). */
class CharacterAssets {
  readonly geo: Geometries = createGeometries();
  readonly shadow: THREE.MeshBasicMaterial;
  readonly ringSelected: THREE.MeshBasicMaterial;
  readonly ringHover: THREE.MeshBasicMaterial;
  readonly badge: THREE.SpriteMaterial;
  private readonly colors = new Map<string, THREE.MeshStandardMaterial>();
  private readonly glows = new Map<string, THREE.MeshBasicMaterial>();
  private readonly emblems = new Map<string, THREE.MeshBasicMaterial>();

  constructor() {
    const decal = (color: string, map: THREE.Texture, opacity: number) => new THREE.MeshBasicMaterial({
      color, map, opacity, transparent: true, depthWrite: false, toneMapped: false,
    });
    this.shadow = decal('#000000', blobShadowTexture(), 0.32);
    this.ringSelected = decal(SHINIER_PALETTE.yellow, ringTexture(), 0.95);
    this.ringHover = decal(SHINIER_PALETTE.blue, ringTexture(), 0.85);
    this.badge = new THREE.SpriteMaterial({
      map: awaitingBadgeTexture(), transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
    });
  }

  color(color: string, roughness = 0.7, metalness = 0): THREE.MeshStandardMaterial {
    const key = `${color}/${roughness}/${metalness}`;
    let material = this.colors.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.colors.set(key, material);
    }
    return material;
  }

  glow(color: string): THREE.MeshBasicMaterial {
    let material = this.glows.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      this.glows.set(color, material);
    }
    return material;
  }

  emblem(provider: string): THREE.MeshBasicMaterial {
    let material = this.emblems.get(provider);
    if (!material) {
      material = new THREE.MeshBasicMaterial({
        map: providerEmblemTexture(provider), transparent: true, depthWrite: false, toneMapped: false,
      });
      this.emblems.set(provider, material);
    }
    return material;
  }

  // As texturas pertencem ao cache de textures.ts, por isso só geometrias e materiais são liberados aqui.
  dispose(): void {
    for (const geometry of Object.values(this.geo)) geometry.dispose();
    for (const map of [this.colors, this.glows, this.emblems]) {
      for (const material of map.values()) material.dispose();
      map.clear();
    }
    for (const material of [this.shadow, this.ringSelected, this.ringHover, this.badge]) material.dispose();
  }
}

type Vec3 = readonly [number, number, number];

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec3 = [0, 0, 0],
  scale: Vec3 | number = 1,
  rotation: Vec3 = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  if (typeof scale === 'number') mesh.scale.setScalar(scale);
  else mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}

function addGroup(parent: THREE.Object3D, position: Vec3 = [0, 0, 0]): THREE.Group {
  const group = new THREE.Group();
  group.position.set(...position);
  parent.add(group);
  return group;
}

function addFloorDecal(parent: THREE.Object3D, assets: CharacterAssets, material: THREE.Material, y: number, size: number): THREE.Mesh {
  const mesh = addMesh(parent, assets.geo.plane, material, [0, y, 0], [size, size, 1], [-Math.PI / 2, 0, 0]);
  mesh.renderOrder = 2;
  return mesh;
}

function addHitbox(parent: THREE.Object3D, assets: CharacterAssets, width: number, height: number): THREE.Mesh {
  const mesh = addMesh(parent, assets.geo.hit, assets.shadow, [0, 0, 0], [width, height, width]);
  // Invisível para o renderizador, mas o Raycaster continua a testá-lo.
  mesh.visible = false;
  return mesh;
}

// ---- humanoide ------------------------------------------------------------------------------------

type HeldProp = 'none' | 'book' | 'tablet' | 'paper' | 'cue';

interface HumanoidLook {
  shirt: string;
  skin: string;
  hair: string;
  style?: number;
  provider?: string;
  hat?: Actor3DState['hat'];
}

interface HumanoidMotion {
  x: number;
  z: number;
  yaw: number;
  pose: string;
  moving: boolean;
  seated: boolean;
  held: HeldProp;
}

interface PoseValues {
  legL: number;
  legR: number;
  armLx: number;
  armLz: number;
  armRx: number;
  armRz: number;
  bodyY: number;
  bodyRx: number;
  bodyRy: number;
  bodyRz: number;
  headRx: number;
  headRy: number;
  headRz: number;
  eyes: number;
}

const POSE_KEYS = [
  'legL', 'legR', 'armLx', 'armLz', 'armRx', 'armRz', 'bodyY', 'bodyRx', 'bodyRy', 'bodyRz', 'headRx', 'headRy', 'headRz', 'eyes',
] as const;

function neutralPose(pose = {} as PoseValues): PoseValues {
  for (const key of POSE_KEYS) pose[key] = 0;
  pose.armLz = 0.08;
  pose.armRz = -0.08;
  pose.eyes = 1;
  return pose;
}

/** Curva da tacada: recuo lento, batida rápida e pausa. */
function cueStroke(t: number): number {
  const phase = (t % 2.4) / 2.4;
  if (phase < 0.55) return -0.16 * smooth(phase / 0.55);
  if (phase < 0.66) return lerp(-0.16, 0.14, smooth((phase - 0.55) / 0.11));
  return 0.14 * (1 - smooth((phase - 0.66) / 0.34));
}

type HairStyle = 'short' | 'curly' | 'bun' | 'long';
/** `look.style` do 2D: 0 = curto, 1 = volume no topo, 2 = comprido. O id escolhe a variação. */
const HAIR_BY_STYLE: HairStyle[][] = [['short', 'curly'], ['bun', 'short'], ['long', 'curly']];

/** Rig articulado comum a agentes, Chefe, Suporte e estagiários. */
class HumanoidRig {
  readonly root = new THREE.Group();
  readonly hit: THREE.Mesh;
  private readonly assets: CharacterAssets;
  private readonly scale: number;
  private readonly seed: number;
  private readonly figure: THREE.Group;
  private body!: THREE.Group;
  private torso!: THREE.Group;
  private legL!: THREE.Group;
  private legR!: THREE.Group;
  private armL!: THREE.Group;
  private armR!: THREE.Group;
  private head!: THREE.Group;
  private eyes: THREE.Group[] = [];
  private readonly props: Partial<Record<HeldProp, THREE.Group>> = {};
  private hat: THREE.Object3D | null = null;
  private lookKey = '';

  private placed = false;
  private x = 0;
  private z = 0;
  private yaw = 0;
  private sit = 0;
  private shift = 0;
  private walk = 0;
  private walkPhase = 0;
  private clock: number;
  private blinkIn: number;
  private readonly pose = neutralPose();
  private readonly goal = neutralPose();

  constructor(assets: CharacterAssets, id: string, scale: number) {
    this.assets = assets;
    this.scale = scale;
    this.seed = hash(id);
    this.clock = (this.seed % 1000) / 100;
    this.blinkIn = 1 + (this.seed % 300) / 100;
    addFloorDecal(this.root, assets, assets.shadow, 0.03, 0.95 * scale);
    this.figure = addGroup(this.root);
    this.figure.scale.setScalar(scale);
    this.hit = addHitbox(this.root, assets, scale, STANDING_HEIGHT * scale);
  }

  get worldX(): number {
    return this.x;
  }

  get worldZ(): number {
    return this.z + this.shift;
  }

  /** Altura do topo da cabeça (com chapéu, se houver) no mundo. */
  get topY(): number {
    return (STANDING_HEIGHT + (this.hat ? 0.22 : 0.03)) * this.scale + this.seatDrop() * smooth(this.sit);
  }

  setLook(look: HumanoidLook): void {
    const key = JSON.stringify([look.shirt, look.skin, look.hair, look.style, look.provider, look.hat]);
    if (key === this.lookKey) return;
    this.lookKey = key;
    this.clearFigure();
    this.build(look);
  }

  update(motion: HumanoidMotion, dt: number, still: boolean): void {
    const first = !this.placed;
    this.placed = true;
    const instant = still || first;
    const distance = first ? 0 : Math.hypot(motion.x - this.x, motion.z - this.z);
    this.x = motion.x;
    this.z = motion.z;
    this.yaw = first ? motion.yaw : dampAngle(this.yaw, motion.yaw, 16, dt, still);
    if (!still) this.clock += dt;

    const wantsSeat = motion.seated && !motion.moving;
    this.sit = damp(this.sit, wantsSeat ? 1 : 0, 12, dt, instant);
    const cueing = !motion.moving && motion.held === 'cue';
    this.shift = damp(this.shift, wantsSeat ? SEAT_SHIFT : cueing ? CUE_SHIFT : 0, 12, dt, instant);
    this.walk = damp(this.walk, motion.moving && !still ? 1 : 0, 12, dt, instant);
    // Cadência ligada à distância percorrida, com teto para as pernas não virarem borrão.
    this.walkPhase += Math.min((distance * 3.4) / this.scale, dt * 15);

    const goal = this.solvePose(motion, still);
    for (const key of POSE_KEYS) this.pose[key] = damp(this.pose[key], goal[key], 14, dt, instant);
    this.applyPose(motion, dt, still);
  }

  dispose(): void {
    this.clearFigure();
    this.root.removeFromParent();
  }

  private seatDrop(): number {
    return SEAT_Y + 0.05 - HIP_Y * this.scale;
  }

  private solvePose(motion: HumanoidMotion, still: boolean): PoseValues {
    const p = neutralPose(this.goal);
    const t = this.clock;
    const wave = (speed: number, offset = 0) => (still ? 0 : Math.sin(t * speed + offset));
    if (motion.moving) return p;
    switch (motion.pose) {
      case 'work':
        p.armLx = -1.15 + wave(17) * 0.08;
        p.armRx = -1.15 + wave(17, 1.7) * 0.08;
        p.armLz = -0.22;
        p.armRz = 0.22;
        p.bodyRx = 0.08;
        p.headRx = 0.1 + wave(1.3) * 0.03;
        break;
      case 'talk':
        p.armLx = -0.55 + wave(2.3) * 0.25;
        p.armRx = -0.75 + wave(3.1, 1) * 0.35;
        p.armLz = 0.2;
        p.armRz = -0.25 - Math.max(0, wave(1.7)) * 0.3;
        p.headRy = wave(0.8) * 0.35;
        p.headRx = wave(2.6) * 0.06;
        break;
      case 'watch':
        p.bodyRx = -0.12;
        p.armLx = p.armRx = -0.45;
        p.armLz = -0.18;
        p.armRz = 0.18;
        p.headRx = -0.04;
        p.headRy = wave(0.3) * 0.12;
        break;
      case 'rest':
        p.bodyRx = -0.12;
        p.armLx = p.armRx = 2.55;
        p.armLz = 0.45;
        p.armRz = -0.45;
        p.headRx = -0.12;
        p.eyes = 0.6;
        break;
      case 'sit':
        p.armLx = p.armRx = -0.6;
        p.armLz = -0.1;
        p.armRz = 0.1;
        p.headRy = wave(0.45) * 0.22;
        break;
      case 'cue':
        p.bodyRx = 0.62;
        p.headRx = -0.5;
        p.legL = -0.6;
        p.legR = -0.36;
        p.armLx = -1.75;
        p.armLz = -0.25;
        p.armRx = -0.75 - (still ? 0 : cueStroke(t) * 2);
        p.armRz = 0.02;
        break;
      case 'use':
        p.bodyRy = wave(1.4) * 0.08;
        p.bodyRz = wave(1.9) * 0.04;
        p.armLx = -1.2 + wave(9) * 0.1;
        p.armRx = -1.2 + wave(13, 0.8) * 0.12;
        p.armLz = -0.12 + wave(4) * 0.08;
        p.armRz = 0.12;
        p.headRx = 0.12;
        break;
      case 'read':
        p.armLx = p.armRx = -1.05;
        p.armLz = -0.3;
        p.armRz = 0.3;
        p.headRx = 0.32;
        p.headRy = wave(0.7) * 0.08;
        break;
      default:
        p.armLx = wave(0.9) * 0.04;
        p.armRx = -p.armLx;
        p.headRy = wave(0.37) * 0.25;
        p.bodyRz = wave(0.6) * 0.015;
    }
    if (motion.held === 'cue' && motion.pose !== 'cue') {
      p.armRx = -1.1;
      p.armRz = -0.32;
    } else if (motion.held !== 'none' && motion.held !== 'cue') {
      p.armLx = p.armRx = -1.05;
      p.armLz = -0.3;
      p.armRz = 0.3;
      p.headRx = 0.3;
    }
    return p;
  }

  private applyPose(motion: HumanoidMotion, dt: number, still: boolean): void {
    const p = this.pose;
    const sit = smooth(clamp01(this.sit));
    const walk = this.walk;
    const swing = Math.sin(this.walkPhase) * walk;

    this.root.position.set(this.x, 0, this.z + this.shift);
    this.root.rotation.y = this.yaw;
    const hop = Math.abs(Math.cos(this.walkPhase)) * 0.04 * walk;
    this.body.position.y = p.bodyY + hop + (sit * this.seatDrop()) / this.scale;
    this.body.rotation.set(p.bodyRx + 0.07 * walk, p.bodyRy, p.bodyRz + swing * 0.03);
    this.torso.scale.y = still ? 1 : 1 + Math.sin(this.clock * 2.1) * 0.012;
    this.legL.rotation.x = lerp(p.legL + swing * 0.62, -1.45, sit);
    this.legR.rotation.x = lerp(p.legR - swing * 0.62, -1.45, sit);
    this.armL.rotation.set(p.armLx - swing * 0.5, 0, p.armLz);
    this.armR.rotation.set(p.armRx + swing * 0.5, 0, p.armRz);
    this.head.rotation.set(p.headRx, p.headRy, p.headRz);

    let eyes = p.eyes;
    if (!still) {
      this.blinkIn -= dt;
      if (this.blinkIn < 0) eyes = 0.1;
      if (this.blinkIn < -0.13) this.blinkIn = 2.2 + Math.random() * 3.5;
    }
    for (const eye of this.eyes) eye.scale.y = eyes;

    const held = motion.moving && motion.held !== 'cue' ? 'none' : motion.held;
    this.showProp(held);
    const cue = held === 'cue' ? this.props.cue : undefined;
    if (cue) {
      if (motion.pose === 'cue' && !motion.moving) {
        cue.position.set(-0.17, 0.84, -0.12 + (still ? 0 : cueStroke(this.clock)));
        cue.rotation.set(0.06, 0.12, 0);
      } else {
        // Em pé ao lado do corpo, com a ponta para cima.
        cue.position.set(-0.33, 0.03, 0.24);
        cue.rotation.set(-Math.PI / 2, 0, 0);
      }
    }
    this.hit.scale.y = STANDING_HEIGHT * this.scale + sit * this.seatDrop();
  }

  private showProp(held: HeldProp): void {
    if (held !== 'none' && !this.props[held]) this.props[held] = this.buildProp(held);
    for (const [name, group] of Object.entries(this.props)) group.visible = name === held;
  }

  private buildProp(kind: Exclude<HeldProp, 'none'>): THREE.Group {
    const { assets } = this;
    const { geo } = assets;
    if (kind === 'cue') {
      const cue = addGroup(this.figure);
      addMesh(cue, geo.cue, assets.color('#e6cba4', 0.45));
      addMesh(cue, geo.cylinder, assets.color(SHINIER_PALETTE.walnut, 0.5), [0, 0, 0.15], [0.022, 0.32, 0.022], [Math.PI / 2, 0, 0]);
      addMesh(cue, geo.sphere, assets.color(SHINIER_PALETTE.darkBlue), [0, 0, 1.15], 0.011);
      return cue;
    }
    // Objetos seguros com as duas mãos na frente do peito.
    const prop = addGroup(this.body, [0, 0.72, 0.31]);
    prop.rotation.x = 0.75;
    if (kind === 'book') {
      for (const side of [-1, 1]) {
        const half = addGroup(prop);
        half.rotation.z = side * 0.22;
        addMesh(half, geo.box, assets.color('#923c24', 0.8), [side * 0.085, 0, 0], [0.17, 0.018, 0.22]);
        addMesh(half, geo.box, assets.color('#fff4df', 0.85), [side * 0.08, 0.015, 0], [0.15, 0.014, 0.2]);
      }
    } else if (kind === 'tablet') {
      addMesh(prop, geo.box, assets.color('#18233b', 0.35), [0, 0, 0], [0.32, 0.022, 0.23]);
      addMesh(prop, geo.box, assets.glow('#52cff5'), [0, 0.013, 0], [0.28, 0.006, 0.19]);
      addMesh(prop, geo.box, assets.glow('#dbfbff'), [-0.03, 0.017, -0.04], [0.16, 0.004, 0.025]);
    } else {
      addMesh(prop, geo.box, assets.color('#ffffff', 0.9), [0, 0, 0], [0.22, 0.008, 0.29]);
      for (const z of [-0.08, -0.03, 0.02]) {
        addMesh(prop, geo.box, assets.color('#698098', 0.9), [0, 0.006, z], [0.15, 0.003, 0.014]);
      }
    }
    return prop;
  }

  private clearFigure(): void {
    // hats.ts clona as geometrias de cada chapéu; as do corpo são compartilhadas e ficam vivas.
    this.hat?.traverse((node) => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (node instanceof THREE.Mesh) node.geometry.dispose();
    });
    this.hat = null;
    this.eyes = [];
    for (const key of Object.keys(this.props) as HeldProp[]) delete this.props[key];
    this.figure.clear();
  }

  private build(look: HumanoidLook): void {
    const { assets, figure } = this;
    const { geo } = assets;
    const random = mulberry32(this.seed ^ 0x9e3779b9);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
    const pants = assets.color(pick(PANTS), 0.85);
    const shoes = assets.color(pick(SHOES), 0.6);
    const shirt = assets.color(look.shirt, 0.75);
    const skin = assets.color(look.skin, 0.6);
    const dark = assets.color('#1b1d1c', 0.35);
    const white = assets.color('#ffffff', 0.3);
    const cheek = assets.color('#f0968a', 0.8);

    this.body = addGroup(figure);
    const leg = (x: number) => {
      const group = addGroup(this.body, [x, HIP_Y, 0]);
      addMesh(group, geo.leg, pants);
      addMesh(group, geo.sphere, shoes, [0, -0.33, 0.035], [0.075, 0.05, 0.11]);
      return group;
    };
    this.legL = leg(LEG_X);
    this.legR = leg(-LEG_X);

    this.torso = addGroup(this.body, [0, 0.37, 0]);
    addMesh(this.torso, geo.torso, shirt, [0, 0.29, 0], [1, 1, 0.86]);
    addMesh(this.torso, geo.belt, pants, [0, 0.06, 0], [1, 1, 0.86]);
    if (look.provider) {
      const emblem = assets.emblem(look.provider);
      addMesh(this.torso, geo.plane, emblem, [0, 0.32, 0.178], 0.19).renderOrder = 1;
      addMesh(this.torso, geo.plane, emblem, [0, 0.32, -0.178], 0.19, [0, Math.PI, 0]).renderOrder = 1;
    }

    const arm = (x: number) => {
      const group = addGroup(this.body, [x, SHOULDER_Y, 0]);
      addMesh(group, geo.arm, shirt);
      addMesh(group, geo.sphere, skin, [0, -ARM_LEN, 0], 0.06);
      return group;
    };
    this.armL = arm(SHOULDER_X);
    this.armR = arm(-SHOULDER_X);

    this.head = addGroup(this.body, [0, NECK_Y, 0]);
    const face = addGroup(this.head, [0, HEAD_Y, 0]);
    addMesh(face, geo.head, skin, [0, 0, 0], [1, 0.95, 0.96]);
    for (const x of [0.09, -0.09]) {
      const eye = addGroup(face, [x, 0.035, HEAD_R * 0.93]);
      addMesh(eye, geo.sphere, dark, [0, 0, 0], [0.036, 0.05, 0.02]);
      addMesh(eye, geo.sphere, white, [0.011, 0.018, 0.016], 0.011);
      this.eyes.push(eye);
      addMesh(face, geo.sphere, cheek, [Math.sign(x) * 0.15, -0.04, HEAD_R * 0.84], [0.04, 0.024, 0.012]);
    }
    addMesh(face, geo.smile, dark, [0, -0.06, HEAD_R * 0.95], 1, [0, 0, Math.PI]);

    this.hat = look.hat ? buildHat3D(look.hat) : null;
    if (this.hat) face.add(this.hat);
    const style = HAIR_BY_STYLE[look.style ?? this.seed % HAIR_BY_STYLE.length] ?? HAIR_BY_STYLE[0];
    this.buildHair(face, pick(style), assets.color(look.hair, 0.8), Boolean(this.hat));
    if (!this.hat && random() < 0.25) {
      const glasses = addGroup(face, [0, 0.035, HEAD_R * 0.99]);
      for (const x of [0.09, -0.09]) addMesh(glasses, geo.rim, dark, [x, 0, 0]);
      addMesh(glasses, geo.box, dark, [0, 0, 0], [0.08, 0.01, 0.01]);
    }
  }

  private buildHair(face: THREE.Group, style: HairStyle, material: THREE.Material, underHat: boolean): void {
    const { geo } = this.assets;
    addMesh(face, geo.hairCap, material, [0, 0, 0], 1, [-0.5, 0, 0]);
    if (style === 'long') addMesh(face, geo.sphere, material, [0, -0.12, -0.12], [0.25, 0.26, 0.16]);
    // Coque e cachos atravessariam a copa do chapéu.
    if (underHat) return;
    if (style === 'bun') addMesh(face, geo.sphere, material, [0, 0.25, -0.1], 0.1);
    if (style === 'curly') {
      for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * Math.PI * 2;
        addMesh(face, geo.sphere, material, [Math.cos(angle) * 0.17, 0.19, Math.sin(angle) * 0.17 - 0.03], 0.085);
      }
    }
  }
}

// ---- agentes, Chefe e Suporte ---------------------------------------------------------------------

interface ActorView {
  readonly root: THREE.Group;
  readonly hit: THREE.Mesh;
  state: Actor3DState;
  sync(actor: Actor3DState, time: number, dt: number, still: boolean): void;
  setHovered(hovered: boolean): void;
  position(): { x: number; z: number };
  labelY(): number;
  dispose(): void;
}

class Character3D implements ActorView {
  state: Actor3DState;
  private readonly rig: HumanoidRig;
  private readonly badge: THREE.Sprite;
  private readonly ringSelected: THREE.Mesh;
  private readonly ringHover: THREE.Mesh;
  private hovered = false;

  constructor(assets: CharacterAssets, actor: Actor3DState) {
    this.state = actor;
    this.rig = new HumanoidRig(assets, actor.rawId, HUMAN_SCALE);
    this.ringSelected = addFloorDecal(this.rig.root, assets, assets.ringSelected, 0.036, 1.6);
    this.ringHover = addFloorDecal(this.rig.root, assets, assets.ringHover, 0.034, 1.45);
    this.badge = new THREE.Sprite(assets.badge);
    this.badge.renderOrder = 10;
    this.badge.visible = false;
    this.rig.root.add(this.badge);
  }

  get root(): THREE.Group {
    return this.rig.root;
  }

  get hit(): THREE.Mesh {
    return this.rig.hit;
  }

  sync(actor: Actor3DState, time: number, dt: number, still: boolean): void {
    this.state = actor;
    const { rig } = this;
    rig.root.visible = !actor.offsite;
    rig.setLook({
      shirt: actor.shirtColor || actor.look.shirt,
      skin: actor.look.skin,
      hair: actor.look.hair,
      style: actor.look.style,
      provider: actor.provider,
      hat: actor.hat,
    });
    const { x, z } = to3D(actor.x, actor.y);
    const cue = actor.prop === 'cue' || actor.pose === 'cue';
    rig.update({
      x,
      z,
      yaw: YAW[actor.dir] ?? 0,
      pose: actor.pose,
      moving: actor.moving,
      seated: actor.seated || SEATED_POSES.has(actor.pose),
      held: cue ? 'cue' : actor.pose === 'read' || actor.prop === 'book' ? 'book' : 'none',
    }, dt, still);

    // Chefe e Suporte não são agentes clicáveis: só mostram a descrição.
    rig.hit.userData = actor.kind === 'agent'
      ? { hitKind: 'agent', agentId: actor.rawId, tooltip: actor.description }
      : { hitKind: 'static', tooltip: actor.description };
    this.badge.visible = Boolean(actor.awaiting);
    if (actor.awaiting) {
      this.badge.position.y = rig.topY + 0.34 + (still ? 0 : Math.sin(time / 330) * 0.06);
      this.badge.scale.set(0.5, 0.5, 1);
    }
    const pulse = still ? 0 : Math.sin(time / 250) * 0.06;
    this.ringSelected.visible = Boolean(actor.selected);
    this.ringSelected.scale.set(1.6 + pulse, 1.6 + pulse, 1);
    this.updateHover();
  }

  setHovered(hovered: boolean): void {
    this.hovered = hovered;
    this.updateHover();
  }

  position(): { x: number; z: number } {
    return { x: this.rig.worldX, z: this.rig.worldZ };
  }

  labelY(): number {
    return this.rig.topY + (this.state.awaiting ? 0.72 : 0.14);
  }

  dispose(): void {
    this.rig.dispose();
  }

  private updateHover(): void {
    this.ringHover.visible = this.hovered && !this.state.selected && this.state.kind === 'agent';
  }
}

// ---- estagiários ----------------------------------------------------------------------------------

class Intern3D {
  readonly rig: HumanoidRig;

  constructor(assets: CharacterAssets, intern: Intern3DState) {
    // A semente do dono mantém calça e penteado iguais aos dele.
    this.rig = new HumanoidRig(assets, intern.ownerId, INTERN_SCALE);
  }

  sync(intern: Intern3DState, dt: number, still: boolean): void {
    this.rig.setLook({ shirt: intern.shirtColor, skin: intern.skin, hair: intern.hair, provider: intern.provider });
    const { x, z } = to3D(intern.x, intern.y);
    const held = intern.prop === 'tablet' || intern.prop === 'book' || intern.prop === 'paper' ? intern.prop : 'none';
    this.rig.update({
      x, z, yaw: YAW[intern.dir] ?? 0, pose: intern.pose, moving: intern.moving, seated: intern.seated, held,
    }, dt, still);
    this.rig.hit.userData = { hitKind: 'static', tooltip: intern.description };
  }

  dispose(): void {
    this.rig.dispose();
  }
}

// ---- robôs ----------------------------------------------------------------------------------------

const VISOR_PX = 128;

/** Visor do robô: imagem escolhida, emoji, código do mascote ou inicial, sempre em canvas próprio. */
class VisorTexture {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private readonly image = new Image();
  private key = '';
  private disposed = false;

  constructor() {
    this.canvas.width = this.canvas.height = VISOR_PX;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  sync(visual: BotVisual3D | undefined, name: string): void {
    const key = JSON.stringify([visual, name]);
    if (key === this.key) return;
    this.key = key;
    this.drawSymbol(visual, name);
    if (visual?.kind !== 'image' || !visual.src) return;
    this.image.onload = () => {
      if (!this.disposed && key === this.key) this.drawImage(visual, name);
    };
    this.image.src = visual.src;
  }

  dispose(): void {
    this.disposed = true;
    this.image.onload = null;
    this.texture.dispose();
  }

  private context(): CanvasRenderingContext2D | null {
    return this.canvas.getContext('2d');
  }

  private drawSymbol(visual: BotVisual3D | undefined, name: string): void {
    const ctx = this.context();
    if (!ctx) return;
    const emoji = visual?.kind === 'emoji' ? visual.emoji : undefined;
    // Emblemas do 2D chegam com o texto pronto em `label`; `code` é o código do mascote.
    const label = (visual as (BotVisual3D & { label?: string }) | undefined)?.label;
    const symbol = visual?.text ?? label ?? visual?.code?.slice(0, 2);
    const initial = [...(visual?.name ?? name).trim()][0];
    const text = emoji ?? (symbol || initial || '?').toUpperCase();
    ctx.fillStyle = visual?.bg ?? visual?.color ?? (emoji ? '#e8f4ff' : SHINIER_PALETTE.graphite);
    ctx.fillRect(0, 0, VISOR_PX, VISOR_PX);
    ctx.fillStyle = visual?.fg ?? '#F5F2EE';
    ctx.font = emoji ? '84px sans-serif' : `bold ${[...text].length > 1 ? 62 : 84}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, VISOR_PX / 2, VISOR_PX / 2 + 5, VISOR_PX - 12);
    this.texture.needsUpdate = true;
  }

  private drawImage(visual: BotVisual3D, name: string): void {
    const ctx = this.context();
    const { naturalWidth, naturalHeight } = this.image;
    if (!ctx || !naturalWidth || !naturalHeight) return;
    // Imagem de outra origem contaminaria o canvas e derrubaria o upload: testa antes numa cópia.
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    const probeCtx = probe.getContext('2d');
    try {
      probeCtx?.drawImage(this.image, 0, 0, 1, 1);
      probeCtx?.getImageData(0, 0, 1, 1);
    } catch {
      this.drawSymbol({ ...visual, kind: 'emblem' }, name);
      return;
    }
    ctx.fillStyle = visual.bg ?? '#F5F2EE';
    ctx.fillRect(0, 0, VISOR_PX, VISOR_PX);
    const ratio = VISOR_PX / Math.max(naturalWidth, naturalHeight);
    const w = naturalWidth * ratio;
    const h = naturalHeight * ratio;
    ctx.drawImage(this.image, (VISOR_PX - w) / 2, (VISOR_PX - h) / 2, w, h);
    this.texture.needsUpdate = true;
  }
}

function ledColor(state: string | undefined): string {
  switch (state) {
    case 'working': return '#8ff4c5';
    case 'asking':
    case 'waiting':
    case 'blocked': return SHINIER_PALETTE.yellow;
    case 'error': return '#ff6b6b';
    default: return SHINIER_PALETTE.blue;
  }
}

class Robot3D implements ActorView {
  readonly root = new THREE.Group();
  readonly hit: THREE.Mesh;
  state: Actor3DState;
  private readonly assets: CharacterAssets;
  private readonly body: THREE.Group;
  private readonly head: THREE.Group;
  private readonly wheels: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private readonly led: THREE.Mesh;
  private readonly ringSelected: THREE.Mesh;
  private readonly ringHover: THREE.Mesh;
  private readonly visor = new VisorTexture();
  private readonly visorMaterial: THREE.MeshBasicMaterial;
  private placed = false;
  private x = 0;
  private z = 0;
  private yaw = 0;
  private walk = 0;
  private roll = 0;
  private hovered = false;

  constructor(assets: CharacterAssets, actor: Actor3DState) {
    this.assets = assets;
    this.state = actor;
    const { geo } = assets;
    const blue = assets.color(SHINIER_PALETTE.darkBlue, 0.35, 0.35);
    const light = assets.color(SHINIER_PALETTE.blue, 0.3, 0.3);
    const dark = assets.color(SHINIER_PALETTE.graphite, 0.5, 0.2);
    addFloorDecal(this.root, assets, assets.shadow, 0.03, 1.15);
    this.ringSelected = addFloorDecal(this.root, assets, assets.ringSelected, 0.036, 1.6);
    this.ringHover = addFloorDecal(this.root, assets, assets.ringHover, 0.034, 1.45);
    const figure = addGroup(this.root);
    figure.scale.setScalar(ROBOT_SCALE);

    for (const side of [1, -1]) {
      const leg = addGroup(figure, [side * 0.12, 0.3, 0]);
      addMesh(leg, geo.cylinder, dark, [0, -0.08, 0], [0.04, 0.2, 0.04]);
      const wheel = addGroup(leg, [0, -0.21, 0]);
      addMesh(wheel, geo.cylinder, dark, [0, 0, 0], [0.09, 0.075, 0.09], [0, 0, Math.PI / 2]);
      // Raios fora do centro: sem eles não dá para ver a roda girar.
      for (const y of [-0.05, 0.05]) addMesh(wheel, geo.box, light, [side * 0.038, y, 0], [0.008, 0.035, 0.035]);
      this.legs.push(leg);
      this.wheels.push(wheel);
    }

    this.body = addGroup(figure, [0, 0.52, 0]);
    addMesh(this.body, geo.shell, blue, [0, 0, 0], [1, 1, 0.85]);
    addMesh(this.body, geo.box, light, [0, 0.02, 0.165], [0.18, 0.12, 0.02]);
    for (const x of [-0.045, 0, 0.045]) addMesh(this.body, geo.sphere, assets.glow(SHINIER_PALETTE.yellow), [x, 0.02, 0.178], 0.013);
    for (const side of [1, -1]) {
      const arm = addGroup(this.body, [side * 0.225, 0.08, 0]);
      addMesh(arm, geo.sphere, light, [0, 0, 0], 0.055);
      addMesh(arm, geo.cylinder, blue, [side * 0.01, -0.1, 0], [0.034, 0.18, 0.034]);
      addMesh(arm, geo.sphere, light, [side * 0.01, -0.2, 0], 0.05);
      this.arms.push(arm);
    }

    this.head = addGroup(figure, [0, 0.96, 0]);
    addMesh(this.head, geo.robotHead, blue);
    addMesh(this.head, geo.box, dark, [0, 0, 0.19], [0.34, 0.32, 0.05]);
    this.visorMaterial = new THREE.MeshBasicMaterial({ map: this.visor.texture, toneMapped: false });
    addMesh(this.head, geo.plane, this.visorMaterial, [0, 0, 0.217], [0.29, 0.29, 1]);
    for (const side of [1, -1]) addMesh(this.head, geo.cylinder, light, [side * 0.285, 0, 0], [0.07, 0.05, 0.07], [0, 0, Math.PI / 2]);
    addMesh(this.head, geo.cylinder, dark, [0, 0.27, 0], [0.012, 0.16, 0.012]);
    this.led = addMesh(this.head, geo.sphere, assets.glow(ledColor(actor.state)), [0, 0.37, 0], 0.042);
    this.hit = addHitbox(this.root, assets, ROBOT_SCALE, 1.36 * ROBOT_SCALE);
  }

  sync(actor: Actor3DState, time: number, dt: number, still: boolean): void {
    this.state = actor;
    const first = !this.placed;
    this.placed = true;
    const { x, z } = to3D(actor.x, actor.y);
    const distance = first ? 0 : Math.hypot(x - this.x, z - this.z);
    this.x = x;
    this.z = z;
    this.yaw = first ? YAW[actor.dir] ?? 0 : dampAngle(this.yaw, YAW[actor.dir] ?? 0, 12, dt, still);
    this.walk = damp(this.walk, actor.moving && !still ? 1 : 0, 10, dt, first || still);
    this.root.visible = !actor.offsite;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = this.yaw;

    if (!still) this.roll += Math.min(distance / (0.09 * ROBOT_SCALE), dt * 16);
    const swing = Math.sin(time / 110) * this.walk;
    this.wheels.forEach((wheel) => { wheel.rotation.x = this.roll; });
    this.legs.forEach((leg, i) => { leg.rotation.x = (i ? -1 : 1) * swing * 0.14; });
    this.arms.forEach((arm, i) => { arm.rotation.x = (i ? 1 : -1) * swing * 0.5; });
    const breathe = still ? 0 : Math.sin(time / 480 + x);
    this.body.position.y = 0.52 + breathe * 0.008;
    this.body.rotation.x = this.walk * 0.08;
    this.head.position.y = 0.96 + breathe * 0.014;
    this.head.rotation.set(0, still ? 0 : Math.sin(time / 1700 + z) * 0.2 * (1 - this.walk), swing * 0.04);
    this.led.material = this.assets.glow(ledColor(actor.state));
    this.led.scale.setScalar(actor.state === 'working' && !still ? 0.042 + Math.abs(Math.sin(time / 260)) * 0.014 : 0.042);

    this.visor.sync(actor.botVisual, actor.label);
    this.hit.userData = { hitKind: 'bot', botId: actor.rawId, tooltip: actor.description };
    this.ringSelected.visible = Boolean(actor.selected);
    this.updateHover();
  }

  setHovered(hovered: boolean): void {
    this.hovered = hovered;
    this.updateHover();
  }

  position(): { x: number; z: number } {
    return { x: this.x, z: this.z };
  }

  labelY(): number {
    return 1.42 * ROBOT_SCALE + 0.12;
  }

  dispose(): void {
    this.visor.dispose();
    this.visorMaterial.dispose();
    this.root.removeFromParent();
  }

  private updateHover(): void {
    this.ringHover.visible = this.hovered && !this.state.selected;
  }
}

// ---- corujas --------------------------------------------------------------------------------------

/** Ângulo das asas por quadro do sprite 2D: para cima, abertas e para baixo. */
const WING_ANGLES = [0.85, 0.1, -0.6];

class Owl3D {
  readonly root = new THREE.Group();
  readonly hit: THREE.Mesh;
  private readonly wings: THREE.Group[] = [];
  private placed = false;
  private angle = WING_ANGLES[1];

  constructor(assets: CharacterAssets) {
    const { geo } = assets;
    const blue = assets.color('#5782AD', 0.85);
    const wingMaterial = assets.color('#96C8FA', 0.85);
    const gold = assets.color('#AE8E3E', 0.7);
    const dark = assets.color('#24364F', 0.35);
    const face = assets.color('#FEDA9B', 0.8);
    addMesh(this.root, geo.sphere, blue, [0, 0, 0], [0.2, 0.24, 0.19]);
    addMesh(this.root, geo.sphere, assets.color('#B3D9FF', 0.85), [0, -0.05, 0.06], [0.145, 0.17, 0.15]);
    const head = addGroup(this.root, [0, 0.24, 0.02]);
    addMesh(head, geo.sphere, blue, [0, 0, 0], [0.19, 0.165, 0.17]);
    for (const side of [1, -1]) {
      addMesh(head, geo.sphere, face, [side * 0.07, 0, 0.115], [0.085, 0.09, 0.065]);
      addMesh(head, geo.sphere, dark, [side * 0.07, 0.012, 0.17], [0.034, 0.04, 0.02]);
      addMesh(head, geo.cone, gold, [side * 0.115, 0.16, 0], [0.04, 0.12, 0.04], [0, 0, -side * 0.35]);
      addMesh(this.root, geo.sphere, gold, [side * 0.07, -0.24, 0.06], [0.03, 0.03, 0.05]);
      const wing = addGroup(this.root, [side * 0.15, 0.08, -0.02]);
      addMesh(wing, geo.sphere, wingMaterial, [side * 0.19, 0, 0], [0.21, 0.028, 0.12]);
      addMesh(wing, geo.sphere, blue, [side * 0.33, -0.004, -0.02], [0.1, 0.024, 0.09]);
      this.wings.push(wing);
    }
    addMesh(head, geo.cone, gold, [0, -0.03, 0.19], [0.026, 0.07, 0.026], [Math.PI * 0.72, 0, 0]);
    this.root.scale.setScalar(1.15);
    this.hit = addMesh(this.root, geo.sphere, assets.shadow, [0, 0.08, 0], 0.4);
    this.hit.visible = false;
  }

  sync(owl: Owl3DState, time: number, dt: number, still: boolean): void {
    const { x, z } = to3D(owl.x, owl.y + OWL_LIFT_PX);
    const dx = x - this.root.position.x;
    const dz = z - this.root.position.z;
    // Olha para onde voa; parada (ou no primeiro quadro), usa o lado do sprite.
    const flying = this.placed && !still && Math.hypot(dx, dz) > 1e-4;
    const yaw = flying ? Math.atan2(dx, dz) : owl.facing === 'left' ? -Math.PI / 2 : Math.PI / 2;
    const instant = !this.placed || still;
    this.root.position.set(x, OWL_Y + (still ? 0 : Math.sin(time / 420 + x) * 0.06), z);
    this.root.rotation.y = dampAngle(this.root.rotation.y, yaw, 8, dt, instant);
    this.angle = damp(this.angle, still ? WING_ANGLES[1] : WING_ANGLES[owl.frame] ?? WING_ANGLES[1], 22, dt, instant);
    this.wings.forEach((wing, i) => { wing.rotation.z = (i ? -1 : 1) * this.angle; });
    this.hit.userData = { hitKind: 'static', tooltip: owl.description };
    this.placed = true;
  }

  dispose(): void {
    this.root.removeFromParent();
  }
}

// ---- gerente dos pools ----------------------------------------------------------------------------

/** Atualiza um pool por id: cria os novos, sincroniza os existentes e descarta os que sumiram. */
function syncPool<S extends { id: string }, V extends { dispose(): void }>(
  pool: Map<string, V>, states: readonly S[], create: (state: S) => V, sync: (view: V, state: S) => void,
): void {
  const keep = new Set<string>();
  for (const state of states) {
    keep.add(state.id);
    let view = pool.get(state.id);
    if (!view) {
      view = create(state);
      pool.set(state.id, view);
    }
    sync(view, state);
  }
  for (const [id, view] of pool) {
    if (keep.has(id)) continue;
    view.dispose();
    pool.delete(id);
  }
}

export class CharacterManager {
  readonly group = new THREE.Group();
  private readonly assets = new CharacterAssets();
  private readonly actors = new Map<string, ActorView>();
  private readonly interns = new Map<string, Intern3D>();
  private readonly owls = new Map<string, Owl3D>();
  private hovered: string | null = null;

  constructor() {
    this.group.name = 'characters';
  }

  /** `time` em ms (relógio do painel) e `elapsed` em segundos desde o último quadro. */
  syncFrame(payload: Office3DFramePayload, time: number, elapsed: number, reducedMotion: boolean): void {
    const { assets, group } = this;
    const dt = Math.min(Math.max(elapsed, 0), 0.1);
    syncPool(this.actors, payload.actors, (actor): ActorView => {
      const view = actor.kind === 'bot' ? new Robot3D(assets, actor) : new Character3D(assets, actor);
      group.add(view.root);
      return view;
    }, (view, actor) => view.sync(actor, time, dt, reducedMotion));
    syncPool(this.interns, payload.interns, (intern) => {
      const view = new Intern3D(assets, intern);
      group.add(view.rig.root);
      return view;
    }, (view, intern) => view.sync(intern, dt, reducedMotion));
    syncPool(this.owls, payload.owls, () => {
      const view = new Owl3D(assets);
      group.add(view.root);
      return view;
    }, (view, owl) => view.sync(owl, time, dt, reducedMotion));
    for (const view of this.actors.values()) view.setHovered(view.state.rawId === this.hovered);
  }

  /** Destaca com anel o agente ou robô sob o cursor (`null` limpa). */
  setHovered(rawId: string | null): void {
    if (rawId === this.hovered) return;
    this.hovered = rawId;
    for (const view of this.actors.values()) view.setHovered(view.state.rawId === rawId);
  }

  getHitMeshes(): THREE.Object3D[] {
    const meshes: THREE.Object3D[] = [];
    for (const view of this.actors.values()) if (!view.state.offsite) meshes.push(view.hit);
    for (const view of this.interns.values()) meshes.push(view.rig.hit);
    for (const view of this.owls.values()) meshes.push(view.hit);
    return meshes;
  }

  getLabelTargets(): LabelTarget[] {
    const targets: LabelTarget[] = [];
    for (const [id, view] of this.actors) {
      const { state } = view;
      const highlighted = Boolean(state.selected) || state.rawId === this.hovered;
      const { x, z } = view.position();
      targets.push({
        id: `actor:${id}`,
        text: state.label,
        x,
        y: view.labelY(),
        z,
        visible: !state.offsite && Boolean(state.label) && (highlighted || !state.labelHidden),
        kind: state.kind,
        priority: highlighted ? 5 : state.awaiting ? 4 : 3,
        highlighted,
      });
    }
    return targets;
  }

  /** Posição no piso de um ator visível, para o modo Seguir. Aceita o id original ou o do payload. */
  getActorWorldPos(rawId: string): { x: number; z: number } | null {
    let view = this.actors.get(rawId);
    if (!view) for (const candidate of this.actors.values()) if (candidate.state.rawId === rawId) view = candidate;
    return view && !view.state.offsite ? view.position() : null;
  }

  dispose(): void {
    for (const pool of [this.actors, this.interns, this.owls]) {
      for (const view of pool.values()) view.dispose();
      pool.clear();
    }
    this.assets.dispose();
    this.group.removeFromParent();
  }
}
