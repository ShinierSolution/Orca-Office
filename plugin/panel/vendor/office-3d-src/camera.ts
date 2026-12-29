/**
 * Câmera híbrida: ortográfica isométrica alinhada ao 2D (norte no topo, oeste à esquerda), com pan,
 * zoom no cursor, órbita opcional, modo seguir e conversão de ida e volta com a câmera do 2D.
 *
 * Convenções: `scale` tem o mesmo significado do 2D (px de tela por px do mundo 2D), portanto uma unidade
 * 3D ocupa `scale * TILE_PX` px de tela na horizontal. `yaw = 0` olha do Sul para o Norte; yaw positivo
 * desloca a lente para Leste.
 */
import * as THREE from 'three';
import { NORTH_WALL_PX, TILE_PX, to2D, to3D } from './math';
import type { CameraView2D } from './types';

export const DEFAULT_YAW = 0.68;
export const DEFAULT_PITCH = 0.6155;
export const MIN_PITCH = 0.22;
export const MAX_PITCH = 1.42;
/** Distância em px a partir da qual um clique vira arraste. */
export const DRAG_THRESHOLD = 4;

const MAX_SCALE = 3.6;
const ABSOLUTE_MIN_SCALE = 0.01;
const DISTANCE = 600;
const FAR = 1400;
const FRAME_MARGIN = 0.93;
/** Altura das paredes considerada ao enquadrar uma sala. */
const FRAME_HEIGHT = 2.6;
const ORBIT_SPEED = 0.008;
const PAN_KEY_PX = 48;

type Rect2D = { left: number; top: number; right: number; bottom: number };

interface CameraPose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  scale: number;
}

export interface CameraRigCallbacks {
  /** Clique primário limpo (sem arraste). */
  onClick(clientX: number, clientY: number): void;
  /** Clique secundário limpo (sem órbita). */
  onSecondaryClick(clientX: number, clientY: number): void;
  onPointerMove(clientX: number, clientY: number): void;
  onPointerLeave(): void;
  onDragChange(dragging: boolean): void;
  onChange(view: CameraView2D): void;
  onFollowBroken(): void;
}

interface DragState {
  id: number;
  mode: 'pan' | 'orbit';
  secondary: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Ângulo equivalente a `target` mais próximo de `from` (gira sempre pelo caminho curto). */
export function nearestAngle(from: number, target: number): number {
  const turn = Math.PI * 2;
  let delta = (target - from) % turn;
  if (delta > Math.PI) delta -= turn;
  if (delta < -Math.PI) delta += turn;
  return from + delta;
}

export class HybridCameraRig {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, FAR);

  private readonly element: HTMLElement;
  private readonly callbacks: CameraRigCallbacks;
  private readonly current: CameraPose = { x: 0, z: 0, yaw: DEFAULT_YAW, pitch: DEFAULT_PITCH, scale: 1 };
  private readonly goal: CameraPose = { ...this.current };
  private width = 1;
  private height = 1;
  private worldBounds: Rect2D | null = null;
  private worldRects: Rect2D[] = [];
  private drag: DragState | null = null;
  private following = false;
  private reducedMotion = false;

  constructor(element: HTMLElement, callbacks: CameraRigCallbacks) {
    this.element = element;
    this.callbacks = callbacks;
    element.addEventListener('pointerdown', this.handleDown);
    element.addEventListener('pointermove', this.handleHover);
    element.addEventListener('pointerleave', this.handleLeave);
    element.addEventListener('wheel', this.handleWheel, { passive: false });
    element.addEventListener('contextmenu', this.handleContextMenu);
    element.addEventListener('keydown', this.handleKey);
    this.apply();
  }

  // ---- estado -----------------------------------------------------------------------------------

  get yaw(): number {
    return this.current.yaw;
  }

  get scale(): number {
    return this.current.scale;
  }

  get dragging(): boolean {
    return Boolean(this.drag?.moved);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  /** Limites do mapa e, se houver, as áreas realmente ocupadas (enquadram melhor que a caixa inteira). */
  setWorldBounds(bounds: Rect2D, rects: readonly Rect2D[] = this.worldRects): void {
    this.worldBounds = { ...bounds };
    this.worldRects = [...rects];
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.apply();
  }

  /** Avança as transições. Devolve true se a câmera mudou neste quadro. */
  update(dt: number): boolean {
    const { current, goal } = this;
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-11 * Math.max(0, dt));
    let changed = false;
    for (const key of ['x', 'z', 'yaw', 'pitch', 'scale'] as const) {
      const delta = goal[key] - current[key];
      if (delta === 0) continue;
      const epsilon = key === 'scale' ? 1e-4 * current.scale : 1e-4;
      current[key] = Math.abs(delta) <= epsilon ? goal[key] : current[key] + delta * k;
      changed = true;
    }
    if (changed) this.commit();
    return changed;
  }

  // ---- ponte com a câmera 2D --------------------------------------------------------------------

  setCameraFrom2D(view: CameraView2D): void {
    if (![view.centerX, view.centerY, view.scale].every(Number.isFinite) || view.scale <= 0) return;
    const point = to3D(view.centerX, view.centerY);
    this.goal.x = this.current.x = point.x;
    this.goal.z = this.current.z = point.z;
    this.goal.scale = this.current.scale = clamp(view.scale, ABSOLUTE_MIN_SCALE, MAX_SCALE);
    this.commit();
  }

  getCameraAs2D(): CameraView2D {
    const center = to2D(this.current.x, this.current.z);
    return { centerX: center.x, centerY: center.y, scale: this.current.scale };
  }

  /** Caixa 2D que envolve a área do piso visível (o retângulo do minimapa). */
  getVisibleBounds2D(): Rect2D {
    const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const dx of [-0.5, 0.5]) {
      for (const dy of [-0.5, 0.5]) {
        const offset = this.screenToGround(dx * this.width, dy * this.height, this.current);
        const point = to2D(this.current.x + offset.x, this.current.z + offset.z);
        bounds.left = Math.min(bounds.left, point.x);
        bounds.right = Math.max(bounds.right, point.x);
        bounds.top = Math.min(bounds.top, point.y);
        bounds.bottom = Math.max(bounds.bottom, point.y);
      }
    }
    return bounds;
  }

  /** "Centralizar": volta ao ângulo padrão e enquadra uma sala pelo centro do piso caminhável. */
  centerOnRect2D(x: number, y: number, w: number, h: number): void {
    const strip = h > NORTH_WALL_PX * 2 ? NORTH_WALL_PX : 0;
    this.frame([{ left: x, top: y + strip, right: x + w, bottom: y + h }], 2.6);
  }

  /** "Visão geral": volta ao ângulo padrão e enquadra o mapa inteiro. */
  fitOverview2D(bounds: Rect2D): void {
    this.setWorldBounds(bounds);
    const inside = this.worldRects.filter((rect) => rect.left < bounds.right && rect.right > bounds.left &&
      rect.top < bounds.bottom && rect.bottom > bounds.top);
    this.frame(inside.length ? inside : [bounds], 1.8);
  }

  focusPoint2D(x: number, y: number, minScale = 0): void {
    this.breakFollow();
    const point = to3D(x, y);
    this.goal.x = point.x;
    this.goal.z = point.z;
    this.goal.scale = clamp(Math.max(this.goal.scale, minScale), this.minScale(), MAX_SCALE);
  }

  // ---- comandos ---------------------------------------------------------------------------------

  /** Zoom mantendo fixo o ponto do piso sob o cursor (ou o centro da tela). */
  zoomBy(multiplier: number, clientX?: number, clientY?: number): void {
    if (!Number.isFinite(multiplier) || multiplier <= 0) return;
    let px = 0;
    let py = 0;
    // Seguindo alguém, o zoom fica centrado no personagem para não brigar com o acompanhamento.
    if (clientX !== undefined && clientY !== undefined && !this.following) {
      const box = this.element.getBoundingClientRect();
      px = clientX - box.left - box.width / 2;
      py = clientY - box.top - box.height / 2;
    }
    const { current, goal } = this;
    const before = this.screenToGround(px, py, current);
    current.scale = goal.scale = clamp(current.scale * multiplier, this.minScale(), MAX_SCALE);
    const after = this.screenToGround(px, py, current);
    this.moveTarget(current.x + before.x - after.x, current.z + before.z - after.z);
    this.commit();
  }

  rotateBy(deltaDeg: number): void {
    this.goal.yaw += THREE.MathUtils.degToRad(deltaDeg);
    if (this.reducedMotion) this.update(0);
  }

  tiltBy(deltaDeg: number): void {
    this.goal.pitch = clamp(this.goal.pitch + THREE.MathUtils.degToRad(deltaDeg), MIN_PITCH, MAX_PITCH);
    if (this.reducedMotion) this.update(0);
  }

  resetAngle(): void {
    this.goal.yaw = nearestAngle(this.current.yaw, DEFAULT_YAW);
    this.goal.pitch = DEFAULT_PITCH;
    if (this.reducedMotion) this.update(0);
  }

  /** Modo seguir: chamado a cada quadro com a posição do personagem. */
  followWorldPos(x: number, z: number, dt: number): void {
    if (this.drag?.moved && this.drag.mode === 'pan') return;
    this.following = true;
    const { current, goal } = this;
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-5 * Math.max(0, dt));
    const nx = current.x + (x - current.x) * k;
    const nz = current.z + (z - current.z) * k;
    goal.x = nx;
    goal.z = nz;
    if (Math.abs(nx - current.x) + Math.abs(nz - current.z) < 1e-5) return;
    current.x = nx;
    current.z = nz;
    this.commit();
  }

  stopFollowing(): void {
    this.following = false;
  }

  /** Interrompe um arraste em andamento (troca de modo, perda de foco). */
  cancelInteraction(): void {
    this.endDrag();
  }

  dispose(): void {
    this.endDrag();
    const { element } = this;
    element.removeEventListener('pointerdown', this.handleDown);
    element.removeEventListener('pointermove', this.handleHover);
    element.removeEventListener('pointerleave', this.handleLeave);
    element.removeEventListener('wheel', this.handleWheel);
    element.removeEventListener('contextmenu', this.handleContextMenu);
    element.removeEventListener('keydown', this.handleKey);
  }

  // ---- matemática -------------------------------------------------------------------------------

  /** Deslocamento em px de tela (y para baixo) → deslocamento no plano do piso. */
  private screenToGround(dx: number, dy: number, pose: CameraPose): { x: number; z: number } {
    const ppu = pose.scale * TILE_PX;
    const right = dx / ppu;
    const forward = -dy / (ppu * Math.sin(pose.pitch));
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);
    return { x: right * cos - forward * sin, z: -right * sin - forward * cos };
  }

  /** Enquadramento de retângulos (com a altura das paredes) no ângulo padrão. */
  private framing(rects: readonly Rect2D[]): { x: number; z: number; scale: number } {
    const sin = Math.sin(DEFAULT_YAW);
    const cos = Math.cos(DEFAULT_YAW);
    const sinPitch = Math.sin(DEFAULT_PITCH);
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const rect of rects) {
      for (const px of [rect.left, rect.right]) {
        for (const py of [rect.top, rect.bottom]) {
          const { x, z } = to3D(px, py);
          const u = x * cos - z * sin;
          const v = -(x * sin + z * cos) * sinPitch;
          minU = Math.min(minU, u);
          maxU = Math.max(maxU, u);
          minV = Math.min(minV, v);
          // Só as paredes do fundo ficam altas; as da frente são rebaixadas pelo recorte.
          maxV = Math.max(maxV, v + (py === rect.top ? FRAME_HEIGHT * Math.cos(DEFAULT_PITCH) : 0));
        }
      }
    }
    const right = (minU + maxU) / 2;
    const forward = (minV + maxV) / 2 / sinPitch;
    const ppu = Math.min(this.width / (maxU - minU), this.height / (maxV - minV)) * FRAME_MARGIN;
    return { x: right * cos - forward * sin, z: -right * sin - forward * cos, scale: ppu / TILE_PX };
  }

  private frame(rects: readonly Rect2D[], maxScale: number): void {
    if (!rects.every((rect) => rect.right > rect.left && rect.bottom > rect.top)) return;
    this.breakFollow();
    const { x, z, scale } = this.framing(rects);
    this.goal.x = x;
    this.goal.z = z;
    this.goal.scale = clamp(scale, ABSOLUTE_MIN_SCALE, maxScale);
    this.resetAngle();
  }

  private minScale(): number {
    const rects = this.worldRects.length ? this.worldRects : this.worldBounds ? [this.worldBounds] : [];
    const overview = rects.length ? this.framing(rects).scale : 0.55;
    return Math.max(ABSOLUTE_MIN_SCALE, Math.min(0.55, overview * 0.85));
  }

  /** Move o alvo imediatamente, sem deixar o mapa sumir da tela. */
  private moveTarget(x: number, z: number): void {
    const bounds = this.worldBounds;
    if (bounds) {
      const min = to3D(bounds.left, bounds.top);
      const max = to3D(bounds.right, bounds.bottom);
      x = clamp(x, min.x, max.x);
      z = clamp(z, min.z, max.z);
    }
    this.goal.x = this.current.x = x;
    this.goal.z = this.current.z = z;
  }

  private commit(): void {
    this.apply();
    this.callbacks.onChange(this.getCameraAs2D());
  }

  private apply(): void {
    const { x, z, yaw, pitch, scale } = this.current;
    const { camera } = this;
    const ppu = scale * TILE_PX;
    camera.left = -this.width / 2 / ppu;
    camera.right = this.width / 2 / ppu;
    camera.top = this.height / 2 / ppu;
    camera.bottom = -this.height / 2 / ppu;
    camera.position.set(
      x + DISTANCE * Math.cos(pitch) * Math.sin(yaw),
      DISTANCE * Math.sin(pitch),
      z + DISTANCE * Math.cos(pitch) * Math.cos(yaw),
    );
    camera.lookAt(x, 0, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private breakFollow(): void {
    if (!this.following) return;
    this.following = false;
    this.callbacks.onFollowBroken();
  }

  private panByPixels(dx: number, dy: number): void {
    this.breakFollow();
    const offset = this.screenToGround(dx, dy, this.current);
    this.moveTarget(this.current.x - offset.x, this.current.z - offset.z);
    this.commit();
  }

  // ---- interação --------------------------------------------------------------------------------

  private readonly handleDown = (event: PointerEvent): void => {
    if (this.drag || (event.button !== 0 && event.button !== 2)) return;
    event.preventDefault();
    this.element.focus({ preventScroll: true });
    const secondary = event.button === 2;
    this.drag = {
      id: event.pointerId,
      mode: secondary || event.shiftKey ? 'orbit' : 'pan',
      secondary,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
    try {
      this.element.setPointerCapture(event.pointerId);
    } catch { /* Ponteiro sintético ou já liberado: os ouvintes da janela bastam. */ }
    // Na janela porque o #viewport do 2D também pode capturar o mesmo ponteiro.
    window.addEventListener('pointermove', this.handleDrag);
    window.addEventListener('pointerup', this.handleUp);
    window.addEventListener('pointercancel', this.handleCancel);
    window.addEventListener('blur', this.handleBlur);
  };

  private readonly handleDrag = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= DRAG_THRESHOLD) return;
      drag.moved = true;
      this.callbacks.onDragChange(true);
    }
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (drag.mode === 'pan') {
      this.panByPixels(dx, dy);
      return;
    }
    const { current, goal } = this;
    current.yaw = goal.yaw = current.yaw - dx * ORBIT_SPEED;
    current.pitch = goal.pitch = clamp(current.pitch + dy * ORBIT_SPEED * 0.6, MIN_PITCH, MAX_PITCH);
    this.commit();
  };

  private readonly handleUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    this.endDrag();
    if (drag.moved) return;
    if (drag.secondary) this.callbacks.onSecondaryClick(event.clientX, event.clientY);
    else this.callbacks.onClick(event.clientX, event.clientY);
  };

  private readonly handleCancel = (event: PointerEvent): void => {
    if (event.pointerId === this.drag?.id) this.endDrag();
  };

  private readonly handleBlur = (): void => this.endDrag();

  private endDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    window.removeEventListener('pointermove', this.handleDrag);
    window.removeEventListener('pointerup', this.handleUp);
    window.removeEventListener('pointercancel', this.handleCancel);
    window.removeEventListener('blur', this.handleBlur);
    try {
      this.element.releasePointerCapture(drag.id);
    } catch { /* A captura já terminou. */ }
    if (drag.moved) this.callbacks.onDragChange(false);
  }

  private readonly handleHover = (event: PointerEvent): void => {
    if (!this.drag) this.callbacks.onPointerMove(event.clientX, event.clientY);
  };

  private readonly handleLeave = (): void => this.callbacks.onPointerLeave();

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 400 : 1;
    this.zoomBy(clamp(Math.exp(-event.deltaY * unit * 0.0012), 0.75, 1.33), event.clientX, event.clientY);
  };

  private readonly handleContextMenu = (event: MouseEvent): void => event.preventDefault();

  private readonly handleKey = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.shiftKey) {
      if (event.key === 'ArrowUp') this.tiltBy(12);
      else if (event.key === 'ArrowDown') this.tiltBy(-12);
      else if (event.key === 'ArrowLeft') this.rotateBy(-22.5);
      else if (event.key === 'ArrowRight') this.rotateBy(22.5);
      else return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const pans: Record<string, [number, number]> = {
      ArrowLeft: [PAN_KEY_PX, 0],
      ArrowRight: [-PAN_KEY_PX, 0],
      ArrowUp: [0, PAN_KEY_PX],
      ArrowDown: [0, -PAN_KEY_PX],
    };
    const pan = pans[event.key];
    if (pan) this.panByPixels(pan[0], pan[1]);
    else if (event.key === 'PageUp') this.tiltBy(12);
    else if (event.key === 'PageDown') this.tiltBy(-12);
    else if (event.key === '+' || event.key === '=') this.zoomBy(1.25);
    else if (event.key === '-') this.zoomBy(0.8);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
}
