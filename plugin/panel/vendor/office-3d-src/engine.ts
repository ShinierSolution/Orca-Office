/**
 * Controlador principal do modo 3D. Recebe planta e estado do office.js, desenha em WebGL e devolve as
 * interações por callbacks. Nada aqui guarda regra de negócio: agentes, rotas e menus continuam no 2D.
 */
import * as THREE from 'three';
import { HybridCameraRig } from './camera';
import { CharacterManager, type LabelTarget } from './characters';
import { SHINIER_PALETTE } from './materials';
import { NORTH_WALL_PX, TILE_PX } from './math';
import { RoomBuilder, type FallbackPlaque } from './room-builder';
import type {
  CameraView2D, Office3DController, Office3DFramePayload, Office3DHandlers, Office3DLayoutPayload, Theme3DSpec,
} from './types';

/** Mesmo limite do 2D (agent-geometry.js): abaixo dele os nomes viram ruído. */
export const LABEL_MIN_ZOOM = 0.9;
/** Gaveteiros são muitos e pequenos; seus nomes só ajudam de perto. */
const CABINET_LABEL_MIN_ZOOM = 1.4;
const MAX_PIXEL_RATIO = 2;
/** Com o cursor parado, personagens continuam passando por baixo dele. */
const HOVER_REFRESH_MS = 140;
const LABEL_LINE_PX = 17;
const PLAQUE_PX = 128;

/** Alvo de interação gravado em `userData` pelos construtores da cena. */
interface HitData {
  hitKind: 'agent' | 'bot' | 'cabinet' | 'support' | 'computer' | 'static';
  tooltip?: string;
  agentId?: string;
  botId?: string;
  roomId?: string;
  cabinetIndex?: number;
  stationId?: string;
}

interface LabelNode {
  element: HTMLDivElement;
  text: string;
  style: string;
  transform: string;
  width: number;
  shown: boolean;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function isWebGLAvailable(): boolean {
  try {
    if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') return false;
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return false;
    // Libera já o contexto de teste: os navegadores limitam quantos ficam vivos.
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function overlay(className: string): HTMLDivElement {
  const element = document.createElement('div');
  element.className = className;
  Object.assign(element.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none' });
  return element;
}

const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

class Office3DEngine implements Office3DController {
  private readonly container: HTMLElement;
  private readonly handlers: Office3DHandlers;
  private readonly canvas: HTMLCanvasElement;
  private readonly labelLayer = overlay('office-3d-labels');
  private readonly plaqueLayer = overlay('office-3d-plaques');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly background = new THREE.Color('#1c1827');
  private readonly rig: HybridCameraRig;
  private readonly rooms: RoomBuilder;
  private readonly characters: CharacterManager;
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver | null;
  private readonly labelNodes = new Map<string, LabelNode>();
  private readonly plaqueNodes = new Map<string, HTMLImageElement>();
  private readonly projected = new THREE.Vector3();

  private width = 1;
  private height = 1;
  private active = false;
  private disposed = false;
  private failed = false;
  private dirty = true;
  private cameraPlaced = false;
  private raf = 0;
  private lastFrameAt = 0;
  private layout: Office3DLayoutPayload | null = null;
  private frame: Office3DFramePayload | null = null;
  private reducedMotion = false;
  /** Quem está sendo seguido e quem o usuário soltou com um arraste (até o office.js atualizar). */
  private releasedFollowId: string | null = null;
  private pointer: { x: number; y: number } | null = null;
  private pointerMoved = false;
  private hoverCheckedAt = 0;
  private hoverTooltip: string | null = null;
  private hoverCursor = '';

  constructor(container: HTMLElement, handlers: Office3DHandlers) {
    this.container = container;
    this.handlers = handlers;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'office-3d-canvas';
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'application');
    this.canvas.setAttribute('aria-label', 'Escritório em 3D: arraste para mover, roda para zoom, botão direito para girar');
    Object.assign(this.canvas.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', outline: 'none', touchAction: 'none',
    });
    // Lança se o WebGL não puder iniciar; createOffice3D traduz isso no fallback para o 2D.
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.scene.background = this.background;
    this.addLights();

    this.rooms = new RoomBuilder(this.invalidate);
    this.characters = new CharacterManager();
    this.scene.add(this.rooms.group, this.characters.group);
    this.rig = new HybridCameraRig(this.canvas, {
      onClick: this.handleClick,
      onSecondaryClick: this.handleSecondaryClick,
      onPointerMove: (x, y) => {
        this.pointer = { x, y };
        this.pointerMoved = true;
      },
      onPointerLeave: () => {
        this.pointer = null;
        this.setHover(null, null, 'grab');
      },
      onDragChange: (dragging) => {
        this.pointerMoved = true;
        this.setHover(null, null, dragging ? 'grabbing' : 'grab');
      },
      onChange: (view) => {
        this.dirty = true;
        this.handlers.onCameraChange?.(view);
      },
      onFollowBroken: () => {
        this.releasedFollowId = this.frame?.followActorId ?? null;
        this.handlers.onFollowBroken?.();
      },
    });

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    container.append(this.canvas, this.plaqueLayer, this.labelLayer);
    this.resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.resize());
    this.resizeObserver?.observe(container);
    this.setVisible(false);
    this.resize();
  }

  // ---- dados vindos do office.js ----------------------------------------------------------------

  syncLayout(payload: Office3DLayoutPayload): void {
    if (this.disposed) return;
    this.layout = payload;
    this.applyTheme(payload.theme);
    this.rooms.build(payload);
    const { exit } = payload;
    this.rig.setWorldBounds(payload.bounds, [
      ...payload.rooms.map(({ x, y, w, h }) => ({ left: x, top: y + NORTH_WALL_PX, right: x + w, bottom: y + h })),
      { left: exit.x * TILE_PX, top: exit.y * TILE_PX, right: (exit.x + exit.w) * TILE_PX, bottom: (exit.y + exit.h) * TILE_PX },
    ]);
    if (!this.cameraPlaced) this.fitOverview2D(payload.bounds);
    this.dirty = true;
  }

  syncFrame(payload: Office3DFramePayload): void {
    this.frame = payload;
    // Em 2D guarda só o último estado: nada é animado nem desenhado.
    if (this.active) this.applyFrame(payload);
  }

  setTheme(theme: Theme3DSpec): void {
    if (this.disposed) return;
    const previous = this.layout?.theme;
    this.applyTheme(theme);
    if (!this.layout) return;
    this.layout = { ...this.layout, theme };
    // Só o logo faz parte da geometria; fundo e movimento mudam sem reconstruir o mapa.
    if (previous?.plaqueLogo !== theme.plaqueLogo) this.rooms.build(this.layout);
  }

  setActive(active: boolean): void {
    if (this.disposed || active === this.active || (active && this.failed)) return;
    this.active = active;
    this.setVisible(active);
    if (active) {
      this.resize();
      if (this.frame) this.applyFrame(this.frame);
      this.dirty = true;
      this.lastFrameAt = performance.now();
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.rig.cancelInteraction();
    this.pointer = null;
    this.setHover(null, null, '');
  }

  // ---- câmera -----------------------------------------------------------------------------------

  setCameraFrom2D(view: CameraView2D): void {
    this.cameraPlaced = true;
    this.rig.setCameraFrom2D(view);
  }

  getCameraAs2D(): CameraView2D {
    return this.rig.getCameraAs2D();
  }

  getVisibleBounds2D(): { left: number; top: number; right: number; bottom: number } | null {
    return this.layout ? this.rig.getVisibleBounds2D() : null;
  }

  centerOnRect2D(x: number, y: number, w: number, h: number): void {
    this.cameraPlaced = true;
    this.rig.centerOnRect2D(x, y, w, h);
  }

  fitOverview2D(bounds: { left: number; top: number; right: number; bottom: number }): void {
    this.cameraPlaced = true;
    this.rig.fitOverview2D(bounds);
  }

  focusPoint2D(x: number, y: number, minScale?: number): void {
    this.cameraPlaced = true;
    this.rig.focusPoint2D(x, y, minScale);
  }

  zoomBy(multiplier: number, clientX?: number, clientY?: number): void {
    this.rig.zoomBy(multiplier, clientX, clientY);
  }

  rotateBy(deltaDeg: number): void {
    this.rig.rotateBy(deltaDeg);
  }

  tiltBy(deltaDeg: number): void {
    this.rig.tiltBy(deltaDeg);
  }

  resetAngle(): void {
    this.rig.resetAngle();
  }

  resize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    // Contêiner oculto mede zero: mantém o último tamanho válido.
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    if (width === this.width && height === this.height && ratio === this.renderer.getPixelRatio()) return;
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.rig.resize(width, height);
    this.dirty = true;
    // Mudar o tamanho limpa o canvas; redesenha já para não piscar.
    if (this.active) this.render();
  }

  dispose(): void {
    if (this.disposed) return;
    this.setActive(false);
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.rig.dispose();
    this.characters.dispose();
    this.rooms.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.labelNodes.clear();
    this.plaqueNodes.clear();
    for (const element of [this.canvas, this.plaqueLayer, this.labelLayer]) element.remove();
  }

  // ---- cena e quadro ----------------------------------------------------------------------------

  private addLights(): void {
    const sky = new THREE.HemisphereLight('#eef6ff', '#e8dfd0', 1.75);
    const key = new THREE.DirectionalLight('#fffdf8', 1.7);
    key.position.set(4, 14, 9);
    const fill = new THREE.DirectionalLight('#b3d9ff', 0.55);
    fill.position.set(10, 6, -4);
    this.scene.add(sky, key, fill);
  }

  private applyTheme(theme: Theme3DSpec): void {
    this.reducedMotion = theme.reducedMotion;
    this.rig.setReducedMotion(theme.reducedMotion);
    if (theme.mapBg) this.background.set(theme.mapBg);
    this.dirty = true;
  }

  private applyFrame(payload: Office3DFramePayload): void {
    if (this.disposed) return;
    this.characters.syncFrame(payload, payload.time, payload.elapsed, this.reducedMotion);
    this.rooms.updateScreens(payload.monitors, payload.sofaOccupied, this.reducedMotion ? 0 : payload.time);
    this.dirty = true;
  }

  private readonly invalidate = (): void => {
    this.dirty = true;
  };

  private setVisible(visible: boolean): void {
    for (const element of [this.canvas, this.plaqueLayer, this.labelLayer]) element.style.display = visible ? 'block' : 'none';
  }

  private readonly tick = (now: number): void => {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(Math.max(now - this.lastFrameAt, 0) / 1000, 0.1);
    this.lastFrameAt = now;
    this.updateFollow(dt);
    this.rig.update(dt);
    if (this.rooms.updateCutaway(this.rig.yaw, dt, this.reducedMotion)) this.dirty = true;
    this.refreshHover(now);
    if (this.dirty) this.render();
  };

  private updateFollow(dt: number): void {
    const id = this.frame?.followActorId ?? null;
    if (id !== this.releasedFollowId) this.releasedFollowId = null;
    const target = id && id !== this.releasedFollowId ? this.characters.getActorWorldPos(id) : null;
    if (target) this.rig.followWorldPos(target.x, target.z, dt);
    else this.rig.stopFollowing();
  }

  private render(): void {
    if (this.failed) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.rig.camera);
    this.updateLabels();
    this.updatePlaques();
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.fail('O contexto WebGL foi perdido.');
  };

  private fail(reason: string): void {
    if (this.failed) return;
    this.failed = true;
    this.setActive(false);
    this.handlers.onWebGLFallback?.(reason);
  }

  // ---- interação --------------------------------------------------------------------------------

  /** Alvos sob o cursor, do mais próximo da lente ao mais distante. */
  private pick(clientX: number, clientY: number): HitData[] {
    const box = this.canvas.getBoundingClientRect();
    if (!box.width || !box.height) return [];
    const ndc = new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2);
    this.raycaster.setFromCamera(ndc, this.rig.camera);
    const meshes = [...this.characters.getHitMeshes(), ...this.rooms.getHitMeshes()];
    return this.raycaster.intersectObjects(meshes, false).map(({ object }) => object.userData as HitData);
  }

  private readonly handleClick = (clientX: number, clientY: number): void => {
    // Quem só tem descrição (Chefe, estagiários, corujas) deixa o clique passar para o que está atrás.
    const hit = this.pick(clientX, clientY).find(({ hitKind }) => hitKind !== 'static');
    const { handlers } = this;
    if (hit?.hitKind === 'agent' && hit.agentId !== undefined) handlers.onAgentClick(hit.agentId);
    else if (hit?.hitKind === 'bot' && hit.botId !== undefined) handlers.onBotClick(hit.botId);
    else if (hit?.hitKind === 'cabinet' && hit.roomId !== undefined && hit.cabinetIndex !== undefined) {
      handlers.onCabinetClick(hit.roomId, hit.cabinetIndex);
    } else if (hit?.hitKind === 'computer' && hit.stationId !== undefined) handlers.onComputerClick(hit.stationId);
    else if (hit?.hitKind === 'support') handlers.onSupportRoomClick();
    else handlers.onEmptyClick();
  };

  private readonly handleSecondaryClick = (clientX: number, clientY: number): void => {
    const hit = this.pick(clientX, clientY).find(({ hitKind }) => hitKind !== 'static');
    if (hit?.hitKind === 'bot' && hit.botId !== undefined) this.handlers.onBotContextMenu(hit.botId, clientX, clientY);
  };

  private refreshHover(now: number): void {
    if (!this.pointer || this.rig.dragging) return;
    if (!this.pointerMoved && now - this.hoverCheckedAt < HOVER_REFRESH_MS) return;
    this.pointerMoved = false;
    this.hoverCheckedAt = now;
    const hits = this.pick(this.pointer.x, this.pointer.y);
    const target = hits.find(({ hitKind }) => hitKind !== 'static');
    this.setHover(target?.agentId ?? target?.botId ?? null, hits[0]?.tooltip || null, target ? 'pointer' : 'grab');
  }

  private setHover(rawId: string | null, tooltip: string | null, cursor: string): void {
    this.characters.setHovered(rawId);
    if (tooltip === this.hoverTooltip && cursor === this.hoverCursor) return;
    this.hoverTooltip = tooltip;
    this.hoverCursor = cursor;
    this.canvas.style.cursor = cursor;
    this.dirty = true;
    this.handlers.onHoverChange(tooltip, cursor);
  }

  // ---- rótulos e placas em HTML -----------------------------------------------------------------

  private toScreen(x: number, y: number, z: number): { x: number; y: number } {
    this.projected.set(x, y, z).project(this.rig.camera);
    return { x: ((this.projected.x + 1) / 2) * this.width, y: ((1 - this.projected.y) / 2) * this.height };
  }

  private updateLabels(): void {
    const { scale } = this.rig;
    const targets = scale < LABEL_MIN_ZOOM ? [] : [...this.characters.getLabelTargets(), ...this.rooms.getLabelTargets()]
      .filter(({ kind, visible }) => visible && (kind !== 'cabinet' || scale >= CABINET_LABEL_MIN_ZOOM))
      .sort((a, b) => b.priority - a.priority);
    const shown = new Set<string>();
    const used: Box[] = [];
    for (const target of targets) {
      const point = this.toScreen(target.x, target.y, target.z);
      if (point.x < 0 || point.x > this.width || point.y < 0 || point.y > this.height + LABEL_LINE_PX) continue;
      const node = this.labelNode(target);
      const box: Box = {
        left: point.x - node.width / 2, right: point.x + node.width / 2, top: point.y - LABEL_LINE_PX, bottom: point.y,
      };
      const crowded = () => used.some((other) => overlaps(other, box));
      // Nomes de pessoas sobem até três linhas; mesas e gaveteiros cedem o lugar.
      for (let i = 0; i < 3 && target.priority >= 3 && crowded(); i++) {
        box.top -= LABEL_LINE_PX;
        box.bottom -= LABEL_LINE_PX;
      }
      if (target.priority < 3 && crowded()) continue;
      used.push(box);
      shown.add(target.id);
      const transform = `translate(${Math.round(point.x)}px,${Math.round(box.bottom)}px) translate(-50%,-100%)`;
      if (node.transform !== transform) {
        node.transform = transform;
        node.element.style.transform = transform;
      }
      if (!node.shown) {
        node.shown = true;
        node.element.style.display = 'block';
      }
    }
    const alive = new Set(targets.map(({ id }) => id));
    for (const [id, node] of this.labelNodes) {
      if (shown.has(id)) continue;
      if (node.shown) {
        node.shown = false;
        node.element.style.display = 'none';
      }
      // Fora da faixa de zoom os nós ficam guardados; senão, somem com o dono.
      if (targets.length && !alive.has(id)) {
        node.element.remove();
        this.labelNodes.delete(id);
      }
    }
  }

  private labelNode(target: LabelTarget): LabelNode {
    let node = this.labelNodes.get(target.id);
    if (!node) {
      const element = document.createElement('div');
      Object.assign(element.style, {
        position: 'absolute', left: '0', top: '0', maxWidth: '150px', padding: '1px 6px', borderRadius: '4px',
        font: '600 10.5px/14px system-ui, sans-serif', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        display: 'none',
      });
      this.labelLayer.append(element);
      node = { element, text: '', style: '', transform: '', width: 0, shown: false };
      this.labelNodes.set(target.id, node);
    }
    if (node.text !== target.text) {
      node.text = target.text;
      node.element.textContent = target.text;
      // Estimativa em vez de offsetWidth: medir o DOM a cada quadro forçaria reflow.
      node.width = Math.min(150, [...target.text].length * 6.2 + 14);
    }
    const style = `${target.kind}/${Boolean(target.highlighted)}`;
    if (node.style !== style) {
      node.style = style;
      const quiet = target.kind === 'station' || target.kind === 'cabinet';
      node.element.className = `office-3d-label office-3d-label-${target.kind}${target.highlighted ? ' is-highlighted' : ''}`;
      Object.assign(node.element.style, {
        background: target.highlighted ? SHINIER_PALETTE.yellow : quiet ? 'rgba(245,242,238,0.88)' : 'rgba(36,57,78,0.88)',
        color: target.highlighted || quiet ? SHINIER_PALETTE.graphite : SHINIER_PALETTE.background,
        zIndex: String(target.priority),
      });
    }
    return node;
  }

  /** Projeta os logos que o WebGL recusou (`file://`) sobre a moldura 3D, com a mesma inclinação. */
  private updatePlaques(): void {
    const plaques = this.rooms.getFallbackPlaques();
    const keep = new Set(plaques.map(({ id }) => id));
    for (const [id, image] of this.plaqueNodes) {
      if (keep.has(id)) continue;
      image.remove();
      this.plaqueNodes.delete(id);
    }
    for (const plaque of plaques) {
      const image = this.plaqueNode(plaque);
      image.style.display = plaque.visible ? 'block' : 'none';
      if (!plaque.visible) continue;
      const { x, y, z, w, h } = plaque;
      const width = w * PLAQUE_PX;
      const height = h * PLAQUE_PX;
      const origin = this.toScreen(x - w / 2, y + h / 2, z);
      const right = this.toScreen(x + w / 2, y + h / 2, z);
      const down = this.toScreen(x - w / 2, y - h / 2, z);
      image.style.width = `${width}px`;
      image.style.height = `${height}px`;
      // Em projeção ortográfica um retângulo vira paralelogramo: a matriz 2D é exata.
      image.style.transform = `matrix(${[
        (right.x - origin.x) / width, (right.y - origin.y) / width,
        (down.x - origin.x) / height, (down.y - origin.y) / height,
        origin.x, origin.y,
      ].map((value) => value.toFixed(5)).join(',')})`;
    }
  }

  private plaqueNode(plaque: FallbackPlaque): HTMLImageElement {
    let image = this.plaqueNodes.get(plaque.id);
    if (!image) {
      image = document.createElement('img');
      image.className = 'office-3d-plaque';
      image.draggable = false;
      Object.assign(image.style, {
        position: 'absolute', left: '0', top: '0', maxWidth: 'none', transformOrigin: '0 0', objectFit: 'contain',
      });
      this.plaqueLayer.append(image);
      this.plaqueNodes.set(plaque.id, image);
    }
    if (image.getAttribute('src') !== plaque.src) image.src = plaque.src;
    image.alt = plaque.alt;
    return image;
  }
}

/**
 * Cria o motor dentro de `container` (que precisa ter `position` diferente de `static`), começando pausado:
 * chame `setActive(true)` para desenhar. Se o WebGL não iniciar, avisa `onWebGLFallback` e lança o erro.
 */
export function createOffice3D(container: HTMLElement, handlers: Office3DHandlers): Office3DController {
  try {
    return new Office3DEngine(container, handlers);
  } catch (error) {
    handlers.onWebGLFallback?.(error instanceof Error ? error.message : 'WebGL indisponível neste ambiente.');
    throw error;
  }
}
