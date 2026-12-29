/**
 * Contratos compartilhados entre office.js (2D) e o motor 3D procedural (Three.js puro).
 * Mantém a separação entre geometria/ativos (assets) e cena/personagens/câmera (engine).
 */

export type CardinalDir = 'up' | 'down' | 'left' | 'right';
export type WallSide = 'north' | 'south' | 'east' | 'west';
export type RoomKind = 'chief' | 'support' | 'project' | 'passage';

export interface HatDescriptor3D {
  version?: number;
  shape?: string;
  pixels: string[];
  palette?: Record<string, string>;
}

export interface Door3DSpec {
  side: WallSide;
  /** Coordenada local em px 2D relativa à origem da sala. */
  x: number;
  y: number;
}

export interface Furniture3DSpec {
  tipo: string;
  variante?: string;
  /** Coordenadas locais em px 2D relativas à origem da sala (já no plano do interior). */
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  dir?: string;
  assento?: boolean;
  parede?: boolean;
  wallY?: number;
  offsetY?: number;
  station?: number;
}

export interface Station3DSpec {
  id: string;
  worktreeId: string;
  name: string;
  /** Coordenadas locais em px 2D da estação/mesa. */
  x: number;
  y: number;
  dir: string;
  mode: string;
}

export interface Cabinet3DSpec {
  index: number;
  label: string;
  /** Retângulo local em px 2D relativo à origem da sala. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Room3DSpec {
  id: string;
  kind: RoomKind;
  title: string;
  /** Retângulo da sala no mundo 2D em pixels (x, y, w, h). */
  x: number;
  y: number;
  w: number;
  h: number;
  seed: number;
  doors: Door3DSpec[];
  elements: Furniture3DSpec[];
  stations: Station3DSpec[];
  cabinets: Cabinet3DSpec[];
  sofaOccupied: boolean;
  logoSrc?: string;
  markLogoSrc?: string;
  markCanvas?: HTMLCanvasElement | null;
}

export interface Corridor3DSpec {
  /** Em tiles 2D (1 tile = 16 px). */
  x: number;
  y: number;
  w: number;
  h: number;
  from?: string;
  to?: string;
  doors?: { roomId: string; side: WallSide; x: number; y: number }[];
}

export interface Theme3DSpec {
  mapBg: string;
  plaqueLogo: string;
  name: string;
  reducedMotion: boolean;
}

export interface Office3DLayoutPayload {
  bounds: { left: number; top: number; right: number; bottom: number };
  corridors: Corridor3DSpec[];
  exit: { x: number; y: number; w: number; h: number };
  rooms: Room3DSpec[];
  theme: Theme3DSpec;
}

export interface BotVisual3D {
  kind: string;
  src?: string;
  emoji?: string;
  name?: string;
  color?: string;
  code?: string;
  bg?: string;
  fg?: string;
  text?: string;
}

export interface Actor3DState {
  id: string;
  rawId: string;
  kind: 'chief' | 'support' | 'agent' | 'bot';
  /** Coordenadas globais no mundo 2D em pixels. */
  x: number;
  y: number;
  dir: CardinalDir;
  pose: string;
  moving: boolean;
  seated: boolean;
  offsite: boolean;
  label: string;
  description: string;
  look: { shirt: string; skin: string; hair: string; style?: number };
  shirtColor: string;
  provider?: string;
  hat?: string | HatDescriptor3D | null;
  state?: string;
  awaiting?: boolean;
  prop?: string;
  selected?: boolean;
  labelHidden?: boolean;
  botVisual?: BotVisual3D;
}

export interface Intern3DState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  dir: CardinalDir;
  pose: string;
  moving: boolean;
  seated: boolean;
  prop: string;
  shirtColor: string;
  skin: string;
  hair: string;
  provider?: string;
  description: string;
}

export interface Owl3DState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  facing: 'left' | 'right';
  frame: number;
  description: string;
}

export interface Office3DFramePayload {
  time: number;
  elapsed: number;
  actors: Actor3DState[];
  interns: Intern3DState[];
  owls: Owl3DState[];
  monitors: Record<string, string>;
  sofaOccupied: boolean;
  followActorId?: string | null;
}

export interface CameraView2D {
  centerX: number;
  centerY: number;
  scale: number;
}

export interface Office3DHandlers {
  onAgentClick(agentId: string): void;
  onBotClick(botId: string): void;
  onBotContextMenu(botId: string, clientX: number, clientY: number): void;
  onCabinetClick(roomId: string, cabinetIndex: number): void;
  onSupportRoomClick(): void;
  onComputerClick(stationId: string): void;
  onEmptyClick(): void;
  onHoverChange(tooltip: string | null, cursor: string): void;
  onCameraChange?(view: CameraView2D): void;
  onFollowBroken?(): void;
  onWebGLFallback?(reason: string): void;
}

export interface DynamicMonitorAnchor {
  stationId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  seed: number;
}

export interface DynamicTvAnchor {
  roomId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  seed: number;
}

export interface DynamicCabinetAnchor {
  roomId: string;
  index: number;
  label: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface FurnitureDynamicTargets {
  monitors: DynamicMonitorAnchor[];
  tvs: DynamicTvAnchor[];
  cabinets: DynamicCabinetAnchor[];
}

export interface Office3DController {
  syncLayout(payload: Office3DLayoutPayload): void;
  syncFrame(payload: Office3DFramePayload): void;
  setActive(active: boolean): void;
  setTheme(theme: Theme3DSpec): void;
  setCameraFrom2D(view: CameraView2D): void;
  getCameraAs2D(): CameraView2D;
  getVisibleBounds2D(): { left: number; top: number; right: number; bottom: number } | null;
  centerOnRect2D(x: number, y: number, w: number, h: number): void;
  fitOverview2D(bounds: { left: number; top: number; right: number; bottom: number }): void;
  focusPoint2D(x: number, y: number, minScale?: number): void;
  zoomBy(multiplier: number, clientX?: number, clientY?: number): void;
  rotateBy(deltaDeg: number): void;
  tiltBy(deltaDeg: number): void;
  resetAngle(): void;
  resize(): void;
  dispose(): void;
}
