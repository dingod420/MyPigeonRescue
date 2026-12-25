import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clamp } from '../state/factories';
import { easeInOutCubic, lerp } from './toonMaterials';

export type CameraPreset = {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  minDistance: number;
  maxDistance: number;
  minPolar: number;
  maxPolar: number;
  targetMin: [number, number]; // x,z bounds for panning target
  targetMax: [number, number];
};

export const ROOM_CAMERAS: Record<string, CameraPreset> = {
  play: {
    position: [0.3, 7.4, 10.9],
    target: [0, 0.45, -0.55],
    fov: 40,
    minDistance: 5.5,
    maxDistance: 19,
    minPolar: 0.38,
    maxPolar: 1.36,
    targetMin: [-2.5, -3.0],
    targetMax: [2.5, 2.6],
  },
  decorate: {
    position: [0, 11.0, 8.4],
    target: [0, 0.1, 0.1],
    fov: 40,
    minDistance: 6.5,
    maxDistance: 21,
    minPolar: 0.18,
    maxPolar: 1.1,
    targetMin: [-3.2, -3.4],
    targetMax: [3.2, 3.2],
  },
  bench: {
    position: [-1.55, 2.5, 0.35],
    target: [-4.05, 1.38, -3.95],
    fov: 31,
    minDistance: 2.0,
    maxDistance: 9.5,
    minPolar: 0.4,
    maxPolar: 1.5,
    targetMin: [-4.8, -4.8],
    targetMax: [-1.6, -2.0],
  },
  door: {
    position: [1.2, 2.8, 0.2],
    target: [4.0, 1.2, -4.05],
    fov: 34,
    minDistance: 2.2,
    maxDistance: 11,
    minPolar: 0.35,
    maxPolar: 1.45,
    targetMin: [0.8, -4.8],
    targetMax: [4.8, -2.2],
  },
};

export const CITY_CAMERA: CameraPreset = {
  position: [0.2, 5.4, 10.6],
  target: [0, 0.35, 0.15],
  fov: 42,
  minDistance: 2.8,
  maxDistance: 17,
  minPolar: 0.34,
  maxPolar: 1.42,
  targetMin: [-4.8, -2.8],
  targetMax: [4.8, 2.6],
};

export type InspectBounds = {
  targetMin: [number, number];
  targetMax: [number, number];
  targetYMin: number;
  targetYMax: number;
  /** Optional camera keep-out (the room uses it to stay on the open side; the city leaves the plaza open). */
  camClamp?: { minX?: number; minZ?: number; minY?: number; maxY?: number };
};

/** Room close-up bounds: wide enough to orbit a floor bird, kept inside the open sides of the room. */
const ROOM_INSPECT_BOUNDS: InspectBounds = {
  targetMin: [-4.1, -4.1],
  targetMax: [4.1, 4.1],
  targetYMin: 0.3,
  targetYMax: 1.4,
  camClamp: { minX: -4.45, minZ: -4.45, minY: 0.22, maxY: 5.5 },
};

interface CameraTween {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromFov: number;
  toFov: number;
  elapsed: number;
  duration: number;
  resolve?: () => void;
}

export interface SceneManagerStats {
  drawCalls: number;
  triangles: number;
  webgl2: boolean;
}

/**
 * Owns the WebGL renderer, camera, orbit controls and camera tweens.
 * Uses Three.js r160 so WebGL2 is preferred and WebGL1 is used automatically when WebGL2 is unavailable.
 */
export class SceneManager {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly webgl2: boolean;
  reducedMotion = false;

  private activeScene: THREE.Scene | null = null;
  private preset: CameraPreset = ROOM_CAMERAS.play;
  private tween: CameraTween | null = null;
  private inspectActive = false;
  private inspectBase: CameraPreset | null = null;
  private inspectBounds: InspectBounds | null = null;
  private controlsAllowed = true;
  private rotateAllowed = true;
  private boundResize = () => this.resize();
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private resizeListeners = new Set<(w: number, h: number) => void>();
  private contextLost = false;
  private lastW = 0;
  private lastH = 0;
  private viewShift = 0;
  private quality = 1;
  private projectVec = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // Three r160 prefers WebGL2 and falls back to WebGL1 internally when needed.
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.webgl2 = this.renderer.capabilities.isWebGL2;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0xbfe8f6, 1);

    this.camera = new THREE.PerspectiveCamera(this.preset.fov, 1, 0.1, 80);
    this.camera.position.set(...this.preset.position);
    this.controls = new OrbitControls(this.camera, canvas);
    this.applyPresetToControls(this.preset);
    this.controls.target.set(...this.preset.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.72;
    this.controls.screenSpacePanning = false;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    // Pinch zoom + two-finger orbit work in every tool mode; one finger orbits only when rotate is allowed.
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.update();

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('orientationchange', this.boundResize);
    if (typeof window !== 'undefined' && (window as any).visualViewport) {
      (window as any).visualViewport.addEventListener('resize', this.boundResize);
    }
    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);
    this.resize();
  }

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.resize();
  };

  get isContextLost(): boolean {
    return this.contextLost;
  }

  private applyPresetToControls(p: CameraPreset): void {
    this.controls.minDistance = p.minDistance;
    this.controls.maxDistance = p.maxDistance;
    this.controls.minPolarAngle = p.minPolar;
    this.controls.maxPolarAngle = p.maxPolar;
  }

  setReducedMotion(flag: boolean): void {
    this.reducedMotion = flag;
    this.controls.enableDamping = !flag;
    if (flag && this.tween) this.finishTween();
  }

  onResize(cb: (w: number, h: number) => void): () => void {
    this.resizeListeners.add(cb);
    return () => this.resizeListeners.delete(cb);
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth || 1);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight || 1);
    if (width === this.lastW && height === this.lastH) return;
    this.lastW = width;
    this.lastH = height;
    this.applyPixelRatio();
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.applyViewShift();
    for (const cb of this.resizeListeners) cb(width, height);
  }

  /** Auto-quality: render scale from 0.6 (fast) to 1 (full), so touch play stays smooth on slower phones. */
  setQuality(scale: number): void {
    const next = Math.max(0.6, Math.min(1, scale));
    if (Math.abs(next - this.quality) < 0.005) return;
    this.quality = next;
    this.applyPixelRatio();
  }

  get qualityScale(): number {
    return this.quality;
  }

  private applyPixelRatio(): void {
    const base = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(Math.max(0.75, base * this.quality));
  }

  /**
   * Shift the rendered frustum up (positive fraction of screen height) without moving the camera,
   * so bottom sheets (Care Bench, capture, fegg) never hide the 3D subject. 0 restores normal framing.
   */
  setViewShift(fraction: number): void {
    this.viewShift = fraction;
    this.applyViewShift();
  }

  private applyViewShift(): void {
    const w = Math.max(1, this.lastW || this.canvas.clientWidth || window.innerWidth || 1);
    const h = Math.max(1, this.lastH || this.canvas.clientHeight || window.innerHeight || 1);
    if (Math.abs(this.viewShift) < 0.002) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, 0, this.viewShift * h, w, h);
    this.camera.updateProjectionMatrix();
  }

  setScene(scene: THREE.Scene, preset: CameraPreset = CITY_CAMERA, snap = true): void {
    if (this.viewShift !== 0) this.setViewShift(0);
    this.inspectActive = false;
    this.inspectBase = null;
    this.inspectBounds = null;
    this.activeScene = scene;
    this.preset = preset;
    this.applyPresetToControls(preset);
    if (snap) {
      this.snapCamera(preset.position, preset.target, preset.fov);
    } else {
      this.tweenCamera(preset.position, preset.target, 0.55, preset.fov);
    }
  }

  get scene(): THREE.Scene | null {
    return this.activeScene;
  }

  /** Enable/disable all orbit controls (e.g. while a modal is open). */
  setControlsEnabled(enabled: boolean): void {
    this.controlsAllowed = enabled;
    this.applyControlsState();
  }

  /** Enable single-finger/left-drag orbit while keeping pinch zoom and two-finger pan. */
  setRotateEnabled(enabled: boolean): void {
    this.rotateAllowed = enabled;
    this.applyControlsState();
  }

  private applyControlsState(): void {
    this.controls.enabled = this.controlsAllowed && !this.tween;
    this.controls.enableRotate = this.rotateAllowed;
  }

  private applyPreset(p: CameraPreset): void {
    this.preset = p;
    this.applyPresetToControls(p);
  }

  snapCamera(position: [number, number, number], target: [number, number, number], fov?: number): void {
    if (fov != null) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(position[0], position[1], position[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    this.camera.lookAt(this.controls.target);
    this.tween = null;
    this.applyControlsState();
    this.controls.update();
  }

  tweenCamera(position: [number, number, number], target: [number, number, number], duration = 0.55, fov?: number): Promise<void> {
    this.applyPreset(this.preset);
    if (this.reducedMotion || duration <= 0) {
      this.snapCamera(position, target, fov);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.tween = {
        fromPos: this.camera.position.clone(),
        toPos: new THREE.Vector3(...position),
        fromTarget: this.controls.target.clone(),
        toTarget: new THREE.Vector3(...target),
        fromFov: this.camera.fov,
        toFov: fov ?? this.preset.fov,
        elapsed: 0,
        duration,
        resolve,
      };
      this.applyControlsState();
    });
  }

  private finishTween(): void {
    if (!this.tween) return;
    const t = this.tween;
    this.camera.position.copy(t.toPos);
    this.controls.target.copy(t.toTarget);
    this.camera.fov = t.toFov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.controls.target);
    const resolve = t.resolve;
    this.tween = null;
    this.applyControlsState();
    this.controls.update();
    resolve?.();
  }

  /** Switch to a named camera preset (room zones / city). */
  goToPreset(preset: CameraPreset, duration = 0.55): Promise<void> {
    this.applyPreset(preset);
    return this.tweenCamera(preset.position, preset.target, duration, preset.fov);
  }

  /** Reset camera to the current preset quickly. */
  resetCamera(duration = 0.45): Promise<void> {
    return this.goToPreset(this.preset, duration);
  }

  /** Snap to a world point (e.g. tapping a bird) with a gentle eye-level focus glide. */
  focusOn(point: { x: number; y: number; z: number }, opts: { distance?: number; height?: number; duration?: number } = {}): Promise<void> {
    const distance = opts.distance ?? 3.6;
    const height = opts.height ?? 1.7;
    // Keep the current orbit azimuth so the focus glide feels continuous.
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    dir.y = 0;
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    const target = new THREE.Vector3(point.x, point.y + 0.38, point.z);
    const pos = new THREE.Vector3(point.x + dir.x * distance, point.y + height, point.z + dir.z * distance);
    // Respect target clamp box softly.
    target.x = clamp(target.x, this.preset.targetMin[0] - 1.0, this.preset.targetMax[0] + 1.0);
    target.z = clamp(target.z, this.preset.targetMin[1] - 1.0, this.preset.targetMax[1] + 1.0);
    return this.tweenCamera([pos.x, pos.y, pos.z], [target.x, target.y, target.z], opts.duration ?? 0.55);
  }

  /**
   * Glide close to a bird and let the player orbit and zoom around it for a good look.
   * Orbit limits are widened while inspecting and restored by endInspect().
   */
  beginInspect(
    point: { x: number; y: number; z: number },
    opts: { distance?: number; height?: number; duration?: number; maxDistance?: number; bounds?: InspectBounds } = {},
  ): Promise<void> {
    const bounds = opts.bounds ?? ROOM_INSPECT_BOUNDS;
    if (!this.inspectActive) this.inspectBase = this.preset;
    this.inspectActive = true;
    this.inspectBounds = bounds;
    const inspectPreset: CameraPreset = {
      position: this.preset.position.slice() as [number, number, number],
      target: this.preset.target.slice() as [number, number, number],
      fov: 36,
      minDistance: 0.9,
      maxDistance: opts.maxDistance ?? 4.8,
      minPolar: 0.16,
      maxPolar: 1.5,
      targetMin: bounds.targetMin,
      targetMax: bounds.targetMax,
    };
    this.preset = inspectPreset;
    this.rotateAllowed = true;
    // Portrait phones have a narrow field of view, so step back a little to keep the whole bird in frame.
    const narrow = (this.camera.aspect || 1) < 0.8;
    const distance = (opts.distance ?? 2.15) * (narrow ? 1.55 : 1);
    const height = (opts.height ?? 0.62) * (narrow ? 1.25 : 1);
    // Keep the current side of the bird so the camera glides forward instead of swinging around it.
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    dir.y = 0;
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    const tx = clamp(point.x, bounds.targetMin[0], bounds.targetMax[0]);
    const tz = clamp(point.z, bounds.targetMin[1], bounds.targetMax[1]);
    const ty = clamp(point.y, bounds.targetYMin, bounds.targetYMax);
    const pos = new THREE.Vector3(tx + dir.x * distance, ty + height, tz + dir.z * distance);
    return this.tweenCamera([pos.x, pos.y, pos.z], [tx, ty, tz], opts.duration ?? 0.6, inspectPreset.fov);
  }

  /** Keep the close-up centred while the inspected bird walks or hops (camera keeps its orbit offset). */
  trackInspect(point: { x: number; y: number; z: number }): void {
    if (!this.inspectActive || this.tween) return;
    const b = this.inspectBounds ?? ROOM_INSPECT_BOUNDS;
    const tx = clamp(point.x, b.targetMin[0], b.targetMax[0]);
    const ty = clamp(point.y, b.targetYMin, b.targetYMax);
    const tz = clamp(point.z, b.targetMin[1], b.targetMax[1]);
    const dx = (tx - this.controls.target.x) * 0.2;
    const dy = (ty - this.controls.target.y) * 0.2;
    const dz = (tz - this.controls.target.z) * 0.2;
    if (dx * dx + dy * dy + dz * dz < 1e-8) return;
    this.controls.target.x += dx; this.controls.target.y += dy; this.controls.target.z += dz;
    this.camera.position.x += dx; this.camera.position.y += dy; this.camera.position.z += dz;
  }

  /** Leave the close-up view and put the normal room orbit limits back. */
  endInspect(): void {
    if (!this.inspectActive) return;
    this.inspectActive = false;
    const base = this.inspectBase ?? this.preset;
    this.inspectBase = null;
    this.inspectBounds = null;
    this.preset = base;
    this.applyPresetToControls(base);
  }

  get isInspecting(): boolean {
    return this.inspectActive;
  }

  /** Step zoom for the on-screen + / − buttons and keyboard. */
  zoomBy(factor: number): void {
    if (!this.controls.enabled || this.tween) return;
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const len = clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(len);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  update(dt: number): void {
    const step = clamp(dt, 0, 0.1);
    if (this.tween) {
      const t = this.tween;
      t.elapsed += step;
      const k = easeInOutCubic(clamp(t.elapsed / t.duration, 0, 1));
      this.camera.position.lerpVectors(t.fromPos, t.toPos, k);
      this.controls.target.lerpVectors(t.fromTarget, t.toTarget, k);
      this.camera.fov = lerp(t.fromFov, t.toFov, k);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.controls.target);
      if (t.elapsed >= t.duration) this.finishTween();
      return;
    }
    if (this.controls.enabled) {
      this.controls.update();
      // Clamp the pan target inside the scene so the camera never drifts through outer walls.
      const t = this.controls.target;
      t.x = clamp(t.x, this.preset.targetMin[0], this.preset.targetMax[0]);
      t.z = clamp(t.z, this.preset.targetMin[1], this.preset.targetMax[1]);
      t.y = clamp(t.y, 0.0, this.inspectActive ? (this.inspectBounds ?? ROOM_INSPECT_BOUNDS).targetYMax : 2.2);
      if (this.inspectActive) {
        // Close-up: keep the camera inside the open side of the scene (room walls, city ground).
        const p = this.camera.position;
        const cc = (this.inspectBounds ?? ROOM_INSPECT_BOUNDS).camClamp;
        if (cc) {
          if (cc.minX != null) p.x = Math.max(p.x, cc.minX);
          if (cc.minZ != null) p.z = Math.max(p.z, cc.minZ);
          p.y = clamp(p.y, cc.minY ?? 0.22, cc.maxY ?? 5.5);
        }
      }
    }
  }

  render(): SceneManagerStats {
    if (!this.activeScene || this.contextLost) return { drawCalls: 0, triangles: 0, webgl2: this.webgl2 };
    this.renderer.render(this.activeScene, this.camera);
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      webgl2: this.webgl2,
    };
  }

  // ---- Picking helpers -------------------------------------------------------------

  setRayFromScreen(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
  }

  pickAll(clientX: number, clientY: number, objects?: THREE.Object3D[]): THREE.Intersection[] {
    this.setRayFromScreen(clientX, clientY);
    const roots = objects ?? (this.activeScene ? this.activeScene.children : []);
    const hits = this.raycaster.intersectObjects(roots, true);
    return hits.filter((h) => !h.object.userData?.noPick && !h.object.userData?.isOutline);
  }

  /** Intersect a horizontal plane at the given world Y. */
  pickGround(clientX: number, clientY: number, planeY = 0): THREE.Vector3 | null {
    this.setRayFromScreen(clientX, clientY);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    const out = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(plane, out);
    return hit ? out : null;
  }

  /** Project a world position to CSS pixels relative to the canvas. */
  project(world: { x: number; y: number; z: number }): { x: number; y: number; visible: boolean } {
    // v1.8: the canvas fills the fixed #app viewport, so use the cached size instead of a layout read every frame.
    const v = this.projectVec.set(world.x, world.y, world.z).project(this.camera);
    const w = this.lastW || this.canvas.clientWidth || window.innerWidth || 1;
    const h = this.lastH || this.canvas.clientHeight || window.innerHeight || 1;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z > -1 && v.z < 1,
    };
  }

  /** Find the nearest ancestor carrying userData.birdId (or other key). */
  static ancestorData(hit: THREE.Intersection, key: string): unknown {
    let obj: THREE.Object3D | null = hit.object;
    while (obj) {
      if (obj.userData && obj.userData[key] !== undefined) return obj.userData[key];
      obj = obj.parent;
    }
    return undefined;
  }

  dispose(): void {
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('orientationchange', this.boundResize);
    if (typeof window !== 'undefined' && (window as any).visualViewport) {
      (window as any).visualViewport.removeEventListener('resize', this.boundResize);
    }
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.controls.dispose();
    this.renderer.dispose();
  }
}

export { ROOM_CAMERAS as RoomCameras };
