import * as THREE from 'three';
import { getSoftParticleTexture } from './toonMaterials';

type Kind = 'hearts' | 'sparkle' | 'confetti' | 'feathers' | 'dust' | 'splash' | 'bubbles' | 'stars' | 'seeds' | 'spray';

interface Particle {
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  gravity: number;
  drag: number;
  life: number;
  maxLife: number;
  size: number;
  r: number; g: number; b: number;
  alpha: number;
  twinkle: number;
  swirl: number;
  phase: number;
}

const MAX_PARTICLES = 120;

const CONFETTI_COLORS = [0xff8066, 0xffd166, 0x45b6a5, 0xc9b8f0, 0xff9fc0, 0x7fb7d9];

/** Single-draw-call particle pool (THREE.Points + tiny shader) shared by hearts, sparkles, splashes and confetti. */
export class ParticlePool {
  readonly points: THREE.Points;
  private particles: Particle[] = [];
  private positions = new Float32Array(MAX_PARTICLES * 3);
  private sizes = new Float32Array(MAX_PARTICLES);
  private colors = new Float32Array(MAX_PARTICLES * 4);
  private cursor = 0;
  private activeCount = 0;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private tmpColor = new THREE.Color();

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0.6,
        life: 0, maxLife: 1, size: 0.15, r: 1, g: 1, b: 1, alpha: 0, twinkle: 0, swirl: 0, phase: 0,
      });
      this.positions[i * 3 + 1] = -999;
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('psize', new THREE.BufferAttribute(this.sizes, 1));
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(this.colors, 4));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: getSoftParticleTexture() },
        uScale: { value: 900 },
      },
      vertexShader: `
        attribute float psize;
        attribute vec4 pcolor;
        varying vec4 vColor;
        uniform float uScale;
        void main() {
          vColor = pcolor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = psize * uScale / max(0.2, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D map;
        varying vec4 vColor;
        void main() {
          vec4 t = texture2D(map, gl_PointCoord);
          gl_FragColor = vec4(vColor.rgb, vColor.a * t.a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.userData.noPick = true;
    this.points.raycast = () => {};
  }

  setViewportScale(scale: number): void {
    this.mat.uniforms.uScale.value = scale;
  }

  private emit(
    kind: Kind,
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    colorHex: number,
    opts: { size?: number; life?: number; gravity?: number; drag?: number; twinkle?: number; swirl?: number; alpha?: number } = {},
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    this.tmpColor.set(colorHex);
    const defaults: Record<Kind, { size: [number, number]; life: [number, number]; gravity: number; drag: number; alpha: number }> = {
      hearts: { size: [0.13, 0.22], life: [0.9, 1.4], gravity: -0.2, drag: 0.6, alpha: 1 },
      sparkle: { size: [0.08, 0.16], life: [0.5, 0.9], gravity: 0, drag: 0.9, alpha: 1 },
      confetti: { size: [0.1, 0.17], life: [1.1, 1.9], gravity: 2.4, drag: 0.8, alpha: 1 },
      feathers: { size: [0.14, 0.22], life: [1.4, 2.3], gravity: 0.18, drag: 0.7, alpha: 0.95 },
      dust: { size: [0.1, 0.17], life: [0.4, 0.7], gravity: 0.1, drag: 0.7, alpha: 0.75 },
      splash: { size: [0.07, 0.13], life: [0.45, 0.8], gravity: 3.2, drag: 0.9, alpha: 0.9 },
      bubbles: { size: [0.09, 0.16], life: [0.7, 1.2], gravity: -0.35, drag: 0.6, alpha: 0.8 },
      stars: { size: [0.12, 0.2], life: [0.8, 1.3], gravity: -0.05, drag: 0.8, alpha: 1 },
      seeds: { size: [0.05, 0.085], life: [0.4, 0.65], gravity: 2.2, drag: 0.8, alpha: 1 },
      spray: { size: [0.07, 0.13], life: [0.45, 0.8], gravity: -0.15, drag: 0.8, alpha: 0.8 },
    };
    const d = defaults[kind];
    const rnd = (range: [number, number]) => range[0] + Math.random() * (range[1] - range[0]);
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.gravity = opts.gravity ?? d.gravity;
    p.drag = opts.drag ?? d.drag;
    p.life = opts.life ?? rnd(d.life);
    p.maxLife = p.life;
    p.size = opts.size ?? rnd(d.size);
    p.r = this.tmpColor.r; p.g = this.tmpColor.g; p.b = this.tmpColor.b;
    p.alpha = opts.alpha ?? d.alpha;
    p.twinkle = opts.twinkle ?? (kind === 'sparkle' || kind === 'stars' ? 1 : 0);
    p.swirl = opts.swirl ?? 0;
    p.phase = Math.random() * Math.PI * 2;
  }

  burst(kind: Kind | string, x: number, y: number, z: number, count = 10, colorHex?: number): void {
    const k = kind as Kind;
    switch (k) {
      case 'hearts': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          this.emit('hearts', x + (Math.random() - 0.5) * 0.35, y + Math.random() * 0.25, z + (Math.random() - 0.5) * 0.2,
            Math.cos(a) * 0.25, 0.65 + Math.random() * 0.55, Math.sin(a) * 0.2,
            [0xff7d9c, 0xff9db5, 0xffd0dc, 0xff6b8e][Math.floor(Math.random() * 4)], { swirl: 0.7, alpha: 0.98 });
        }
        break;
      }
      case 'sparkle':
      case 'stars': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 0.2 + Math.random() * 0.55;
          this.emit('sparkle', x + Math.cos(a) * r * 0.5, y + Math.random() * 0.4, z + Math.sin(a) * r * 0.5,
            Math.cos(a) * 0.3, 0.25 + Math.random() * 0.45, Math.sin(a) * 0.3,
            colorHex ?? [0xffe27a, 0xfff3b0, 0xffffff, 0xffc857][Math.floor(Math.random() * 4)],
            { twinkle: 1, size: k === 'stars' ? 0.16 + Math.random() * 0.08 : 0.1 + Math.random() * 0.07 });
        }
        break;
      }
      case 'confetti': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 0.7 + Math.random() * 1.7;
          this.emit('confetti', x + (Math.random() - 0.5) * 0.3, y + Math.random() * 0.2, z + (Math.random() - 0.5) * 0.3,
            Math.cos(a) * sp, 1.8 + Math.random() * 2.2, Math.sin(a) * sp,
            CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)], { swirl: 0.4 });
        }
        break;
      }
      case 'feathers': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          this.emit('feathers', x + (Math.random() - 0.5) * 0.5, y + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.5,
            Math.cos(a) * 0.55, 0.35 + Math.random() * 0.5, Math.sin(a) * 0.55,
            [0xfff8ee, 0xe8eef5, 0xdfe9f0, 0xc9d9e6][Math.floor(Math.random() * 4)], { swirl: 1.1, alpha: 0.9 });
        }
        break;
      }
      case 'dust': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 0.3 + Math.random() * 0.5;
          this.emit('dust', x + Math.cos(a) * 0.15, y + 0.05, z + Math.sin(a) * 0.15,
            Math.cos(a) * sp, 0.2 + Math.random() * 0.3, Math.sin(a) * sp,
            [0xfff1d8, 0xf3e0c0, 0xe4cba4][Math.floor(Math.random() * 3)]);
        }
        break;
      }
      case 'splash': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 0.35 + Math.random() * 0.8;
          this.emit('splash', x + Math.cos(a) * 0.25, y + 0.12, z + Math.sin(a) * 0.25,
            Math.cos(a) * sp, 1.1 + Math.random() * 1.3, Math.sin(a) * sp,
            [0x9fe3ef, 0x6fd0e6, 0xc9f3fb, 0xffffff][Math.floor(Math.random() * 4)]);
        }
        break;
      }
      case 'bubbles':
      case 'spray': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          this.emit(k, x + (Math.random() - 0.5) * 0.5, y + Math.random() * 0.2, z + (Math.random() - 0.5) * 0.5,
            Math.cos(a) * 0.35, 0.35 + Math.random() * 0.55, Math.sin(a) * 0.35,
            [0xd9f6ff, 0xaee6f5, 0xffffff, 0xc3f0df][Math.floor(Math.random() * 4)]);
        }
        break;
      }
      case 'seeds': {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 0.5 + Math.random() * 1.2;
          this.emit('seeds', x, y, z, Math.cos(a) * sp, 1.2 + Math.random() * 1.3, Math.sin(a) * sp,
            colorHex ?? 0xd9b26f);
        }
        break;
      }
      default:
        break;
    }
  }

  update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    if (this.activeCount <= 0 && !this.particles.some((p) => p.active)) {
      // Nothing alive; keep arrays untouched.
      return;
    }
    let alive = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) {
        this.positions[i * 3 + 1] = -999;
        this.colors[i * 4 + 3] = 0;
        this.sizes[i] = 0;
        continue;
      }
      p.life -= step;
      if (p.life <= 0) {
        p.active = false;
        this.positions[i * 3 + 1] = -999;
        this.colors[i * 4 + 3] = 0;
        this.sizes[i] = 0;
        continue;
      }
      alive++;
      const damp = Math.exp(-p.drag * step);
      p.vx *= damp;
      p.vz *= damp;
      p.vy -= p.gravity * step;
      p.x += (p.vx + (p.swirl ? Math.sin(p.life * 5 + p.phase) * p.swirl * 0.25 : 0)) * step;
      p.y += p.vy * step;
      p.z += (p.vz + (p.swirl ? Math.cos(p.life * 4 + p.phase) * p.swirl * 0.18 : 0)) * step;
      const t = p.life / p.maxLife;
      const fadeIn = Math.min(1, (1 - t) * 8);
      let alpha = p.alpha * Math.min(1, t * 2.4) * fadeIn;
      if (p.twinkle > 0) alpha *= 0.55 + 0.45 * Math.abs(Math.sin(p.life * 14 + p.phase));
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.sizes[i] = p.size;
      this.colors[i * 4] = p.r;
      this.colors[i * 4 + 1] = p.g;
      this.colors[i * 4 + 2] = p.b;
      this.colors[i * 4 + 3] = alpha;
    }
    this.activeCount = alive;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.psize.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
