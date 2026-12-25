import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MORPHS } from '../data/breeds';
import type { BirdSex, LifeStage, MorphId, Pigeon } from '../state/types';
import { cereTexture, eyeTexture, neckTexture, plumageTexture, wrapTexture } from './plumageCanvas';
import {
  INK_OUTLINE_MATERIAL,
  PALETTE,
  addOutline,
  disposeTree,
  flatMat,
  makeBlobShadow,
  toonMat,
  type ToonMatOptions,
} from './toonMaterials';

export type PigeonAnimState =
  | 'idle'
  | 'walk'
  | 'hop_limp'
  | 'peck'
  | 'drink'
  | 'wing_bath_flop'
  | 'pancake_loaf'
  | 'bow_spin'
  | 'wing_slap'
  | 'carry_twig'
  | 'perch_sleep'
  | 'perch_wing_dry'
  | 'squab_beg'
  | 'triage_hold'
  | 'fly_loop'
  // v1.9 fun animations: idle head-tilt antic, per-attitude happy dance, name-call hop
  | 'quirk_tilt'
  | 'happy_dance'
  | 'rename_hop'
  // v1.15 fun animations: bird-to-bird moments and toy reactions
  | 'preen'
  | 'shoulder_nudge'
  | 'food_share'
  | 'tug_play'
  | 'spar_play'
  | 'hideout_peek'
  | 'window_peek'
  // v1.18 weather joy
  | 'rain_bathe'
  | 'sunbathe'
  | 'snow_puff'
  // v1.19 egg and squab cuteness
  | 'squab_peek'
  | 'first_hop'
  // v1.20 Care Bench acting
  | 'bench_flinch'
  | 'bench_relaxed'
  | 'bench_proud'
  // v1.22 release flight
  | 'release_takeoff'
  // v1.24 city birds: glance at the player, quick startled hop
  | 'glance'
  | 'hop_quick';

export const PIGEON_ANIM_STATES: PigeonAnimState[] = [
  'idle', 'walk', 'hop_limp', 'peck', 'drink', 'wing_bath_flop', 'pancake_loaf', 'bow_spin',
  'wing_slap', 'carry_twig', 'perch_sleep', 'perch_wing_dry', 'squab_beg', 'triage_hold', 'fly_loop',
  'quirk_tilt', 'happy_dance', 'rename_hop',
  'preen', 'shoulder_nudge', 'food_share', 'tug_play', 'spar_play', 'hideout_peek', 'window_peek',
  'rain_bathe', 'sunbathe', 'snow_puff',
  'squab_peek', 'first_hop',
  'bench_flinch', 'bench_relaxed', 'bench_proud',
  'release_takeoff',
  'glance', 'hop_quick',
];

export interface PigeonRigOptions {
  morph: MorphId;
  variant?: number;
  seed?: number;
}

function fanGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array([
    // base left, base right, left tip, right tip, center tip, ridge center
    0.0, 0.0, 0.0,
    -0.11, 0.01, -0.01,
    0.11, 0.01, -0.01,
    -0.26, -0.035, -0.38,
    0.26, -0.035, -0.38,
    0.0, 0.0, -0.5,
    0.0, 0.055, -0.36,
  ]);
  const idx = [0, 1, 6, 1, 3, 6, 3, 5, 6, 5, 4, 6, 4, 2, 6, 2, 0, 6];
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function sph(radius: number, w = 14, h = 10): THREE.SphereGeometry {
  return new THREE.SphereGeometry(radius, w, h);
}

function cone(radius: number, height: number, seg = 8): THREE.ConeGeometry {
  return new THREE.ConeGeometry(radius, height, seg);
}

function cyl(radiusTop: number, radiusBottom: number, height: number, seg = 10, open = false): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(radiusTop, radiusBottom, height, seg, 1, open);
}

/** Bake a transform into a geometry clone so several static parts can merge into one draw call. */
function bakedGeo(
  geo: THREE.BufferGeometry,
  pos: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
  rot?: [number, number, number],
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))),
    new THREE.Vector3(...scale),
  );
  return geo.clone().applyMatrix4(m);
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Strip index groups / extra attributes that would block merging, then merge.
  const clean = parts.map((g) => {
    g.deleteAttribute('tangent');
    g.clearGroups();
    return g;
  });
  return mergeGeometries(clean, false) ?? clean[0];
}

/**
 * Modular articulated cel-shaded pigeon rig.
 * GLB-swappable: scenes and AI only touch setAnimState / update / root.
 *
 * Hierarchy: root -> visual -> (blobShadow, halo, legs, bodyGroup -> body, wings, tail, headGroup -> beak/jaw/eyes/overlays).
 */
export class PigeonRig {
  readonly root = new THREE.Group();
  readonly visual = new THREE.Group();
  readonly morph: MorphId;
  readonly variant: number;
  readonly seed: number;

  // Animation
  animState: PigeonAnimState = 'idle';
  private animTime = 0;
  private time = 0;
  lifeStage: LifeStage = 'adult';

  // Materials (per-rig; shared textures are cached in plumageCanvas)
  private bodyMat: THREE.MeshToonMaterial;
  private wingMat: THREE.MeshToonMaterial;
  private tailMat: THREE.MeshToonMaterial;
  private headMat: THREE.MeshToonMaterial;
  private neckMat: THREE.MeshToonMaterial;
  private beakMat: THREE.MeshToonMaterial;
  private chestMat: THREE.MeshToonMaterial;
  private legMat: THREE.MeshToonMaterial;
  private wrapMat: THREE.MeshToonMaterial;
  private idClipMat: THREE.MeshToonMaterial;
  private eyeMat: THREE.MeshBasicMaterial;
  private foamMat: THREE.MeshToonMaterial;
  private fuzzMat: THREE.MeshToonMaterial;
  private fuzzPinkMat: THREE.MeshToonMaterial;
  private plaqueMat: THREE.MeshToonMaterial;
  private gauzeMat: THREE.MeshToonMaterial;
  private metalMat: THREE.MeshToonMaterial;
  private metalDarkMat: THREE.MeshToonMaterial;
  private haloMat: THREE.MeshBasicMaterial;

  // Core parts
  private bodyGroup = new THREE.Group();
  private legsGroup = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();
  private wingMeshL!: THREE.Mesh;
  private wingMeshR!: THREE.Mesh;
  private tailPivot = new THREE.Group();
  private headGroup = new THREE.Group();
  private headMesh!: THREE.Mesh;
  private neckMesh!: THREE.Mesh;
  private eyeL!: THREE.Mesh;
  private eyeR!: THREE.Mesh;
  private lidL!: THREE.Mesh;
  private lidR!: THREE.Mesh;
  private jawPivot = new THREE.Group();
  private beakPivot = new THREE.Group();
  private plaqueGroup = new THREE.Group();
  private plaqueMeshes: THREE.Mesh[] = [];
  private cheekL!: THREE.Mesh;
  private cheekR!: THREE.Mesh;
  private chestPuff!: THREE.Mesh;
  private hoodGroup = new THREE.Group();
  private crestGroup = new THREE.Group();
  // v1.4 fancy trait groups (toggled per morph in setMorph)
  private owlGroup = new THREE.Group();
  private pouterGroup = new THREE.Group();
  private trumpeterGroup = new THREE.Group();
  private capuchineGroup = new THREE.Group();
  private silkyGroup = new THREE.Group();
  private slipperL = new THREE.Group();
  private slipperR = new THREE.Group();
  private accentMat: THREE.MeshToonMaterial;
  private frillGroup = new THREE.Group();
  private fuzzGroup = new THREE.Group();
  private fuzzMeshes: THREE.Mesh[] = [];
  private wingSleeve!: THREE.Mesh;
  private legWrapGroup = new THREE.Group();
  private stringOverlay = new THREE.Group();
  private legBandGroup = new THREE.Group();
  private idClipGroup = new THREE.Group();
  private gauzeMesh!: THREE.Mesh;
  // v1.38: new city rescue case overlays — cloudy eye lenses, pecked scalp patch, crop puff.
  private eyeCloudL!: THREE.Mesh;
  private eyeCloudR!: THREE.Mesh;
  private scalpPatch!: THREE.Mesh;
  private cropPuff!: THREE.Mesh;
  private dartGroup = new THREE.Group();
  // v1.30 painted event-release overlays: bright pink / blue paint blobs that fade as they wash
  private paintPinkGroup = new THREE.Group();
  private paintBlueGroup = new THREE.Group();
  private paintMats: THREE.MeshToonMaterial[] = [];
  private paintFade = 1;
  private halo!: THREE.Mesh;
  private blobShadow!: THREE.Mesh;

  // Stage/bone bases
  private stageRootScale = 0.82;
  private headStageScale = new THREE.Vector3(1, 1, 1);
  // v1.16: very subtle sex difference. Males are a touch larger in the body, head and neck.
  private sexScale = 1;
  private sexHeadScale = 1;
  private tailBaseScale = new THREE.Vector3(1, 1, 1);

  // Visible state flags derived from Pigeon
  private flags = {
    wingDroop: false,
    wrappedWing: false,
    wrappedLeg: false,
    legTucked: false,
    stringfoot: false,
    canker: false,
    cankerOpen: false,
    respiratory: false,
    wobble: false,
    gauze: false,
    dart: false,
    paint: 'none' as 'none' | 'pink' | 'blue',
    squint: false,
    hasBand: false,
    hasClip: false,
  };
  private haloPulse = false;

  constructor(opts: PigeonRigOptions) {
    this.morph = opts.morph;
    this.variant = (opts.variant ?? 0) % 3;
    this.seed = opts.seed ?? Math.random() * 10;

    this.root.name = 'PigeonRig';
    this.root.add(this.visual);

    const def = MORPHS[this.morph] ?? MORPHS.blue_bar;
    const plumage = plumageTexture(this.morph, this.variant);
    this.bodyMat = toonMat(0xffffff, { map: plumage });
    this.wingMat = this.bodyMat;
    this.tailMat = toonMat(0xffffff, { map: plumage, side: THREE.DoubleSide });
    this.neckMat = toonMat(0xffffff, { map: neckTexture(this.morph) });
    this.headMat = this.neckMat;
    this.beakMat = toonMat(0xffffff, { map: cereTexture(def.accent) });
    this.chestMat = toonMat(def.base);
    this.accentMat = toonMat(0x4b4650);
    this.legMat = toonMat(0xe98a86);
    this.wrapMat = toonMat(0xffffff, { map: wrapTexture('teal_stars') });
    this.idClipMat = toonMat(0xff6f61);
    this.eyeMat = new THREE.MeshBasicMaterial({ map: eyeTexture() });
    this.foamMat = toonMat(0xfff3df);
    this.fuzzMat = toonMat(0xffdd7a);
    this.fuzzPinkMat = toonMat(0xf6b6a8);
    this.plaqueMat = toonMat(0xffe27a);
    this.gauzeMat = toonMat(0xfff4e2);
    this.metalMat = toonMat(0xdfe5ea, { emissive: 0x9aa4ad, emissiveIntensity: 0.12 });
    this.metalDarkMat = toonMat(0x707a85);
    this.haloMat = flatMat(0xffb347, { transparent: true, opacity: 0.88, depthWrite: false });

    this.buildShadowAndHalo();
    this.buildLegs();
    this.buildBody();
    this.buildHead();
    this.buildOverlays();
    this.buildAddons();
    this.buildFuzz();

    this.setMorph(this.morph);
    this.setLifeStage('adult');
  }

  private outline(mesh: THREE.Mesh, thickness = 0.065): THREE.Mesh {
    return addOutline(mesh, thickness);
  }

  private buildShadowAndHalo(): void {
    this.blobShadow = makeBlobShadow(0.44, 0.18);
    this.blobShadow.raycast = () => {};
    this.visual.add(this.blobShadow);

    const ring = new THREE.TorusGeometry(0.52, 0.036, 8, 36);
    this.halo = new THREE.Mesh(ring, this.haloMat);
    this.halo.rotation.x = Math.PI / 2;
    this.halo.position.y = 0.022;
    this.halo.visible = false;
    this.halo.raycast = () => {};
    this.halo.renderOrder = 2;
    this.visual.add(this.halo);
  }

  private buildLegs(): void {
    this.legsGroup.position.set(0, 0, 0);
    this.visual.add(this.legsGroup);

    const makeLeg = (side: 'L' | 'R'): THREE.Group => {
      const g = new THREE.Group();
      // Shaft + foot + two forward toes merged into one mesh: saves 6 draw calls per bird.
      const legGeo = mergeParts([
        bakedGeo(cyl(0.026, 0.03, 0.22, 8), [0, -0.11, 0]),
        bakedGeo(sph(1, 10, 7), [0, -0.225, 0.055], [0.088, 0.026, 0.12]),
        bakedGeo(sph(1, 8, 6), [-0.042, -0.228, 0.15], [0.025, 0.02, 0.07]),
        bakedGeo(sph(1, 8, 6), [0.042, -0.228, 0.15], [0.025, 0.02, 0.07]),
      ]);
      g.add(new THREE.Mesh(legGeo, this.legMat));
      g.userData.side = side;
      return g;
    };
    this.legL = makeLeg('L');
    this.legR = makeLeg('R');
    this.legL.position.set(-0.115, 0.26, 0.02);
    this.legR.position.set(0.115, 0.26, 0.02);
    this.legsGroup.add(this.legL, this.legR);

    // ID clip band (left leg)
    const clip = new THREE.Mesh(cyl(0.043, 0.043, 0.045, 10, true), this.idClipMat);
    clip.position.set(0, -0.155, 0);
    this.idClipGroup.add(clip);
    this.idClipGroup.visible = false;
    this.legL.add(this.idClipGroup);

    // Metallic / stamped rescue band (right leg)
    const band = new THREE.Mesh(cyl(0.043, 0.043, 0.05, 12, true), this.metalMat);
    band.position.set(0, -0.135, 0);
    this.legBandGroup.add(band);
    const bandStripe = new THREE.Mesh(cyl(0.0455, 0.0455, 0.013, 12, true), this.metalDarkMat);
    bandStripe.position.set(0, -0.135, 0);
    this.legBandGroup.add(bandStripe);
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.012), this.metalMat);
    tag.position.set(0.036, -0.135, 0.025);
    tag.rotation.y = 0.45;
    this.legBandGroup.add(tag);
    this.legBandGroup.visible = false;
    this.legR.add(this.legBandGroup);

    // Trumpeter fluffy foot slippers (visible only for trumpeter)
    for (const [grp, leg] of [[this.slipperL, this.legL], [this.slipperR, this.legR]] as Array<[THREE.Group, THREE.Group]>) {
      const main = new THREE.Mesh(sph(1, 12, 8), this.chestMat);
      main.scale.set(0.135, 0.09, 0.2);
      main.position.set(0, -0.2, 0.08);
      this.outline(main, 0.06);
      grp.add(main);
      for (const tx of [-1, 1]) {
        const toe = new THREE.Mesh(sph(1, 10, 7), this.chestMat);
        toe.scale.set(0.075, 0.062, 0.1);
        toe.position.set(tx * 0.045, -0.205, 0.2);
        this.outline(toe, 0.055);
        grp.add(toe);
      }
      const cuff = new THREE.Mesh(sph(1, 10, 7), this.chestMat);
      cuff.scale.set(0.11, 0.065, 0.12);
      cuff.position.set(0, -0.14, 0.035);
      this.outline(cuff, 0.055);
      grp.add(cuff);
      grp.visible = false;
      leg.add(grp);
    }

    // Stringfoot fiber loops (untreated tell; non-gore)
    const loopData: Array<{ r: number; y: number; z: number; color: number; x?: number }> = [
      { r: 0.085, y: -0.2, z: 0.075, color: 0x39b9a8 },
      { r: 0.07, y: -0.226, z: 0.11, color: 0xf26d8f, x: 0.01 },
      { r: 0.052, y: -0.165, z: 0.025, color: 0xfff0c7 },
      { r: 0.092, y: -0.195, z: 0.1, color: 0xffc857, x: -0.01 },
    ];
    for (const l of loopData) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(l.r, 0.013, 6, 18), flatMat(l.color));
      m.rotation.x = Math.PI / 2;
      m.rotation.z = l.r * 3.1;
      m.position.set(l.x ?? 0, l.y, l.z);
      this.stringOverlay.add(m);
    }
    // mild rosy swelling hint (translucent puff over toes)
    const puff = new THREE.Mesh(sph(1, 10, 7), flatMat(0xf08d8d, { transparent: true, opacity: 0.36, depthWrite: false }));
    puff.scale.set(0.1, 0.045, 0.125);
    puff.position.set(0, -0.215, 0.08);
    this.stringOverlay.add(puff);
    this.stringOverlay.visible = false;
    this.legR.add(this.stringOverlay);

    // Leg splint + spiral wrap (treated Injured Leg, visible until unwrap)
    const splint = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.21, 0.026), this.foamMat);
    splint.position.set(0, -0.085, 0.045);
    splint.rotation.x = 0.05;
    this.legWrapGroup.add(splint);
    this.outline(splint, 0.08);
    for (let i = 0; i < 4; i++) {
      const bandRing = new THREE.Mesh(cyl(0.05, 0.05, 0.042, 10, true), this.wrapMat);
      bandRing.position.set(0, -0.03 - i * 0.05, 0.002);
      bandRing.rotation.z = 0.16;
      this.legWrapGroup.add(bandRing);
    }
    this.legWrapGroup.visible = false;
    this.legR.add(this.legWrapGroup);
  }

  private buildBody(): void {
    this.bodyGroup.position.set(0, 0, 0);
    this.visual.add(this.bodyGroup);

    const body = new THREE.Mesh(sph(1, 18, 12), this.bodyMat);
    body.scale.set(0.35, 0.295, 0.45);
    body.position.set(0, 0.365, 0);
    body.rotation.x = -0.06;
    this.outline(body, 0.055);
    this.bodyGroup.add(body);

    // Lahore plump chest contour (toggled by breed addon)
    this.chestPuff = new THREE.Mesh(sph(1, 14, 10), this.chestMat);
    this.chestPuff.scale.set(0.275, 0.255, 0.25);
    this.chestPuff.position.set(0, 0.36, 0.19);
    this.chestPuff.visible = false;
    this.outline(this.chestPuff, 0.055);
    this.bodyGroup.add(this.chestPuff);

    // Brunner Pouter inflatable neck balloon (pulses softly in update)
    const cropMain = new THREE.Mesh(sph(1, 16, 12), this.chestMat);
    cropMain.scale.set(0.27, 0.275, 0.255);
    cropMain.position.set(0, 0.5, 0.25);
    this.outline(cropMain, 0.06);
    this.pouterGroup.add(cropMain);
    const cropTop = new THREE.Mesh(sph(1, 12, 9), this.chestMat);
    cropTop.scale.set(0.16, 0.15, 0.15);
    cropTop.position.set(0, 0.64, 0.3);
    this.outline(cropTop, 0.055);
    this.pouterGroup.add(cropTop);
    const cropSeam = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.018, 6, 16), this.accentMat);
    cropSeam.position.set(0, 0.5, 0.46);
    this.pouterGroup.add(cropSeam);
    this.pouterGroup.visible = false;
    this.bodyGroup.add(this.pouterGroup);

    // Wings
    this.wingMeshL = new THREE.Mesh(sph(1, 14, 10), this.wingMat);
    this.wingMeshL.scale.set(0.078, 0.225, 0.335);
    this.wingMeshL.position.set(0, -0.12, -0.09);
    this.wingMeshL.rotation.x = 0.06;
    this.outline(this.wingMeshL, 0.075);
    this.wingL.add(this.wingMeshL);
    this.wingL.position.set(-0.31, 0.44, 0.02);

    this.wingMeshR = new THREE.Mesh(sph(1, 14, 10), this.wingMat);
    this.wingMeshR.scale.set(0.078, 0.225, 0.335);
    this.wingMeshR.position.set(0, -0.12, -0.09);
    this.wingMeshR.rotation.x = 0.06;
    this.outline(this.wingMeshR, 0.075);
    this.wingR.add(this.wingMeshR);
    this.wingR.position.set(0.31, 0.44, 0.02);
    this.bodyGroup.add(this.wingL, this.wingR);

    // Tail fan
    const tail = new THREE.Mesh(fanGeometry(), this.tailMat);
    this.tailPivot.add(tail);
    this.tailPivot.position.set(0, 0.405, -0.365);
    this.tailPivot.rotation.x = 0.22;
    this.bodyGroup.add(this.tailPivot);

    // Show-Grade Silky Fantail: cloud-like ruffled puffs around the big tail fan
    const silkyPuffs: Array<[number, number, number, number, number, number]> = [
      [0, 0.03, -0.34, 0.19, 0.11, 0.16],
      [-0.2, 0.02, -0.22, 0.13, 0.1, 0.16],
      [0.2, 0.02, -0.22, 0.13, 0.1, 0.16],
      [-0.3, 0.0, -0.06, 0.11, 0.09, 0.14],
      [0.3, 0.0, -0.06, 0.11, 0.09, 0.14],
      [0, 0.02, -0.1, 0.17, 0.1, 0.17],
    ];
    for (const [x, y, z, sx, sy, sz] of silkyPuffs) {
      const puff = new THREE.Mesh(sph(1, 10, 8), this.chestMat);
      puff.scale.set(sx, sy, sz);
      puff.position.set(x, y, z);
      this.outline(puff, 0.055);
      this.silkyGroup.add(puff);
    }
    this.silkyGroup.visible = false;
    this.tailPivot.add(this.silkyGroup);

    // Treat wrap sleeve on the left wing (visible only while wrapped)
    this.wingSleeve = new THREE.Mesh(sph(1, 14, 10), this.wrapMat);
    this.wingSleeve.scale.set(0.094, 0.24, 0.352);
    this.wingSleeve.position.set(0, -0.12, -0.09);
    this.wingSleeve.rotation.x = 0.06;
    this.outline(this.wingSleeve, 0.055);
    this.wingSleeve.visible = false;
    this.wingL.add(this.wingSleeve);

    // Frillback curls (3 per wing)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const curl = new THREE.Mesh(sph(1, 8, 6), this.wingMat);
        curl.scale.set(0.085, 0.1, 0.105);
        curl.position.set(side * 0.06, -0.07 - i * 0.09, 0.03 - i * 0.055);
        this.frillGroup.add(curl);
      }
    }
    this.frillGroup.visible = false;
    this.wingL.add(this.frillGroup);
    // Mirror curls on the right wing using shared geometry clones
    const frillR = new THREE.Group();
    for (const child of this.frillGroup.children) {
      const c = new THREE.Mesh((child as THREE.Mesh).geometry, this.wingMat);
      c.scale.copy(child.scale);
      c.position.set(-child.position.x, child.position.y, child.position.z);
      frillR.add(c);
    }
    frillR.visible = false;
    this.wingR.add(frillR);
    this.frillGroup.userData.mirror = frillR;
  }

  private buildHead(): void {
    this.headGroup.position.set(0, 0.62, 0.24);
    this.bodyGroup.add(this.headGroup);

    // Neck + head share one texture, so they merge into a single mesh + outline.
    const headGeo = mergeParts([
      bakedGeo(sph(1, 14, 10), [0, -0.035, -0.03], [0.2, 0.21, 0.21]),
      bakedGeo(sph(1, 18, 12), [0, 0.06, 0.02], [0.235, 0.235, 0.24]),
    ]);
    this.headMesh = new THREE.Mesh(headGeo, this.headMat);
    this.outline(this.headMesh, 0.065);
    this.headGroup.add(this.headMesh);
    this.neckMesh = this.headMesh;

    // Eyes: blink and sleep always animate both eyes together, so one merged eye mesh is enough.
    const eyeGeo = mergeParts([
      bakedGeo(sph(0.06, 12, 10), [-0.147, 0.115, 0.185], [1, 1, 0.62]),
      bakedGeo(sph(0.06, 12, 10), [0.147, 0.115, 0.185], [1, 1, 0.62]),
    ]);
    this.eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    this.eyeR = this.eyeL;
    this.headGroup.add(this.eyeL);

    // Squinted eyelids (non-gore tells for canker / respiratory / sleep)
    const lidGeo = sph(1, 10, 7);
    this.lidL = new THREE.Mesh(lidGeo, this.headMat);
    this.lidL.scale.set(0.075, 0.06, 0.06);
    this.lidL.position.set(-0.147, 0.145, 0.195);
    this.lidR = this.lidL.clone();
    this.lidR.position.x = 0.147;
    this.lidL.visible = false;
    this.lidR.visible = false;
    this.headGroup.add(this.lidL, this.lidR);

    // v1.38: cloudy eye lenses. Partial blindness clouds only the bird's LEFT eye (-x); blindness clouds both.
    // Non-graphic milky-white domes that sit just in front of the eye mesh.
    const cloudMat = toonMat(0xe8eef6);
    this.eyeCloudL = new THREE.Mesh(sph(1, 10, 8), cloudMat);
    this.eyeCloudL.scale.set(0.064, 0.064, 0.03);
    this.eyeCloudL.position.set(-0.147, 0.115, 0.224);
    this.eyeCloudL.raycast = () => {};
    this.eyeCloudL.visible = false;
    this.eyeCloudR = this.eyeCloudL.clone();
    this.eyeCloudR.position.x = 0.147;
    this.eyeCloudR.visible = false;
    this.headGroup.add(this.eyeCloudL, this.eyeCloudR);

    // v1.38: pecked scalp patch for untreated bullied_scalp — a soft rosy bald patch on the crown.
    this.scalpPatch = new THREE.Mesh(sph(1, 12, 8), toonMat(0xf0a69c));
    this.scalpPatch.scale.set(0.115, 0.034, 0.135);
    this.scalpPatch.position.set(0, 0.283, -0.055);
    this.scalpPatch.raycast = () => {};
    this.scalpPatch.visible = false;
    this.headGroup.add(this.scalpPatch);

    // Beak group + articulated lower jaw
    this.beakPivot.position.set(0, 0.035, 0.2);
    this.headGroup.add(this.beakPivot);

    // Upper beak + cere share one material and one pivot: merge into a single mesh + outline.
    const upper = new THREE.Mesh(
      mergeParts([
        bakedGeo(cone(0.082, 0.175, 9), [0, 0.018, 0.105], [1, 1, 1], [Math.PI / 2, 0, 0]),
        bakedGeo(sph(1, 12, 8), [0, 0.085, -0.01], [0.085, 0.045, 0.065]),
      ]),
      this.beakMat,
    );
    this.outline(upper, 0.075);
    this.beakPivot.add(upper);

    this.jawPivot.position.set(0, -0.035, 0.015);
    this.jawPivot.rotation.x = 0.03;
    const lower = new THREE.Mesh(cone(0.058, 0.14, 8), this.beakMat);
    lower.rotation.x = Math.PI / 2;
    lower.position.set(0, -0.036, 0.082);
    this.jawPivot.add(lower);
    this.beakPivot.add(this.jawPivot);

    // Canker plaque spots inside the mouth (visible when jaw opens; non-gore)
    for (const p of [
      { x: 0, y: 0.006, z: 0.075, sx: 0.04, sy: 0.026, sz: 0.048 },
      { x: -0.043, y: 0.02, z: 0.046, sx: 0.026, sy: 0.02, sz: 0.032 },
      { x: 0.043, y: 0.022, z: 0.046, sx: 0.026, sy: 0.02, sz: 0.032 },
    ]) {
      const spot = new THREE.Mesh(sph(1, 8, 6), this.plaqueMat);
      spot.scale.set(p.sx, p.sy, p.sz);
      spot.position.set(p.x, p.y, p.z);
      this.plaqueGroup.add(spot);
      this.plaqueMeshes.push(spot);
    }
    this.plaqueGroup.visible = false;
    this.beakPivot.add(this.plaqueGroup);

    // Canker cheek puffs
    this.cheekL = new THREE.Mesh(sph(1, 10, 8), this.chestMat);
    this.cheekL.scale.set(0.108, 0.094, 0.108);
    this.cheekL.position.set(-0.158, -0.005, 0.07);
    this.cheekR = this.cheekL.clone();
    this.cheekR.position.x = 0.158;
    this.cheekL.visible = false;
    this.cheekR.visible = false;
    this.headGroup.add(this.cheekL, this.cheekR);

    // Jacobin hood ruff + peak
    const ruff = new THREE.Mesh(sph(1, 14, 10), this.chestMat);
    ruff.scale.set(0.275, 0.3, 0.245);
    ruff.position.set(0, -0.045, -0.045);
    this.outline(ruff, 0.06);
    this.hoodGroup.add(ruff);
    const peak = new THREE.Mesh(sph(1, 10, 8), this.chestMat);
    peak.scale.set(0.105, 0.135, 0.15);
    peak.position.set(0, 0.205, -0.055);
    peak.rotation.x = -0.45;
    this.outline(peak, 0.06);
    this.hoodGroup.add(peak);
    this.hoodGroup.visible = false;
    this.headGroup.add(this.hoodGroup);

    // Archangel sleek crest
    const crest = new THREE.Mesh(cone(0.085, 0.17, 8), this.chestMat);
    crest.position.set(0, 0.29, -0.015);
    crest.rotation.x = -0.38;
    this.outline(crest, 0.065);
    this.crestGroup.add(crest);
    this.crestGroup.visible = false;
    this.headGroup.add(this.crestGroup);

    // Old German Owl: rounded pale shell crest + throat rosette frill
    const owlCrest = new THREE.Mesh(sph(1, 12, 9), this.accentMat);
    owlCrest.scale.set(0.15, 0.075, 0.2);
    owlCrest.position.set(0, 0.25, -0.03);
    this.outline(owlCrest, 0.06);
    this.owlGroup.add(owlCrest);
    for (const sx of [-1, 1]) {
      const lobe = new THREE.Mesh(sph(1, 8, 7), this.accentMat);
      lobe.scale.set(0.08, 0.055, 0.13);
      lobe.position.set(sx * 0.07, 0.215, 0.03);
      this.outline(lobe, 0.055);
      this.owlGroup.add(lobe);
      const rosette = new THREE.Mesh(sph(1, 9, 7), this.chestMat);
      rosette.scale.set(0.095, 0.115, 0.085);
      rosette.position.set(sx * 0.125, -0.095, 0.125);
      this.outline(rosette, 0.055);
      this.owlGroup.add(rosette);
    }
    const bib = new THREE.Mesh(sph(1, 9, 7), this.chestMat);
    bib.scale.set(0.09, 0.112, 0.07);
    bib.position.set(0, -0.145, 0.145);
    this.outline(bib, 0.055);
    this.owlGroup.add(bib);
    this.owlGroup.visible = false;
    this.headGroup.add(this.owlGroup);

    // Capuchine Nun: fitted dark cap hood + shell crest
    const cap = new THREE.Mesh(sph(1, 14, 10), this.accentMat);
    cap.scale.set(0.248, 0.215, 0.255);
    cap.position.set(0, 0.085, -0.045);
    this.outline(cap, 0.06);
    this.capuchineGroup.add(cap);
    const capBrim = new THREE.Mesh(sph(1, 10, 7), this.accentMat);
    capBrim.scale.set(0.16, 0.045, 0.09);
    capBrim.position.set(0, 0.205, 0.105);
    this.capuchineGroup.add(capBrim);
    for (const sx of [-1, 0, 1]) {
      const shell = new THREE.Mesh(sph(1, 8, 7), this.accentMat);
      shell.scale.set(sx === 0 ? 0.085 : 0.06, 0.075, 0.13);
      shell.position.set(sx * 0.07, 0.28, -0.02);
      shell.rotation.x = -0.25;
      this.outline(shell, 0.05);
      this.capuchineGroup.add(shell);
    }
    this.capuchineGroup.visible = false;
    this.headGroup.add(this.capuchineGroup);

    // Bokhara Trumpeter: big rounded pompadour crest with side curls
    const pompadour = new THREE.Mesh(sph(1, 14, 10), this.chestMat);
    pompadour.scale.set(0.25, 0.175, 0.25);
    pompadour.position.set(0, 0.27, -0.03);
    this.outline(pompadour, 0.06);
    this.trumpeterGroup.add(pompadour);
    for (const sx of [-1, 1]) {
      const curl = new THREE.Mesh(sph(1, 9, 7), this.chestMat);
      curl.scale.set(0.115, 0.105, 0.135);
      curl.position.set(sx * 0.165, 0.22, -0.02);
      this.outline(curl, 0.055);
      this.trumpeterGroup.add(curl);
    }
    const trail = new THREE.Mesh(sph(1, 9, 7), this.chestMat);
    trail.scale.set(0.17, 0.105, 0.15);
    trail.position.set(0, 0.19, -0.21);
    this.outline(trail, 0.055);
    this.trumpeterGroup.add(trail);
    this.trumpeterGroup.visible = false;
    this.headGroup.add(this.trumpeterGroup);
  }

  private buildOverlays(): void {
    // Small gauze pad marker for Wave 2 puncture teaching event (non-graphic)
    this.gauzeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.11), this.gauzeMat);
    this.gauzeMesh.position.set(0.25, 0.51, 0.1);
    this.gauzeMesh.rotation.z = -0.3;
    this.gauzeMesh.visible = false;
    this.bodyGroup.add(this.gauzeMesh);
    // v1.27: small non-graphic dart stuck at the wing/body — thin shaft + bright flight, no gore.
    const dartShaftMat = toonMat(0xd9e2ea);
    const dartFlightMat = toonMat(0xff8a3c);
    const dartShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), dartShaftMat);
    dartShaft.position.y = 0.15;
    const dartFlight = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 4), dartFlightMat);
    dartFlight.position.y = 0.36;
    dartFlight.rotation.x = Math.PI;
    dartFlight.rotation.y = Math.PI / 4;
    const dartTip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), dartFlightMat);
    dartTip.position.y = 0.005;
    this.dartGroup.add(dartShaft, dartFlight, dartTip);
    this.dartGroup.position.set(0.26, 0.44, 0.02);
    this.dartGroup.rotation.set(0.1, 0, -0.95);
    this.dartGroup.visible = false;
    this.dartGroup.traverse((o) => { o.raycast = () => {}; });
    this.bodyGroup.add(this.dartGroup);
    // v1.30: bright event paint — soft cel-shaded pink or blue patches that fade away with a gentle wash.
    // Placed on the outer feather surface so the blotches read clearly from the front, side and above.
    const paintPatchSpecs = [
      { x: 0.03, y: 0.66, z: -0.06, sx: 0.16, sy: 0.05, sz: 0.15 }, // back (seen from above)
      { x: -0.4, y: 0.36, z: -0.07, sx: 0.045, sy: 0.1, sz: 0.13 }, // left wing
      { x: 0.4, y: 0.36, z: -0.07, sx: 0.045, sy: 0.1, sz: 0.13 }, // right wing
      { x: -0.07, y: 0.36, z: 0.45, sx: 0.13, sy: 0.11, sz: 0.05 }, // breast
      { x: 0.17, y: 0.28, z: 0.37, sx: 0.09, sy: 0.08, sz: 0.05 }, // belly side
      { x: 0.0, y: 0.46, z: -0.43, sx: 0.1, sy: 0.06, sz: 0.05 }, // tail base
    ];
    for (const [group, color] of [[this.paintPinkGroup, 0xff6fae], [this.paintBlueGroup, 0x3f8cff]] as const) {
      const mat = toonMat(color, { transparent: true, opacity: 0.92, depthWrite: false });
      this.paintMats.push(mat);
      for (const s of paintPatchSpecs) {
        const patch = new THREE.Mesh(sph(1, 10, 7), mat);
        patch.scale.set(s.sx, s.sy, s.sz);
        patch.position.set(s.x, s.y, s.z);
        patch.raycast = () => {};
        group.add(patch);
      }
      group.visible = false;
      this.bodyGroup.add(group);
    }
    // v1.38: swollen crop puff for untreated crop_blockage — a soft pale puff on the upper breast.
    this.cropPuff = new THREE.Mesh(sph(1, 12, 9), toonMat(0xffe9d6));
    this.cropPuff.scale.set(0.115, 0.095, 0.08);
    this.cropPuff.position.set(0, 0.56, 0.3);
    this.cropPuff.raycast = () => {};
    this.cropPuff.visible = false;
    this.bodyGroup.add(this.cropPuff);
  }

  private buildAddons(): void {
    // Addons are built above; nothing extra needed.
  }

  private buildFuzz(): void {
    this.visual.add(this.fuzzGroup);
    const specs = [
      { x: 0, y: 0.49, z: 0, sx: 0.3, sy: 0.2, sz: 0.36, pink: false },
      { x: -0.25, y: 0.42, z: 0.02, sx: 0.14, sy: 0.14, sz: 0.16, pink: false },
      { x: 0.25, y: 0.42, z: 0.02, sx: 0.14, sy: 0.14, sz: 0.16, pink: false },
      { x: -0.15, y: 0.31, z: 0.22, sx: 0.15, sy: 0.12, sz: 0.15, pink: true },
      { x: 0.15, y: 0.31, z: 0.22, sx: 0.15, sy: 0.12, sz: 0.15, pink: true },
      { x: -0.18, y: 0.46, z: -0.22, sx: 0.17, sy: 0.16, sz: 0.18, pink: false },
      { x: 0.18, y: 0.46, z: -0.22, sx: 0.17, sy: 0.16, sz: 0.18, pink: false },
      { x: 0, y: 0.67, z: 0.33, sx: 0.13, sy: 0.1, sz: 0.12, pink: false },
    ];
    for (const s of specs) {
      const f = new THREE.Mesh(sph(1, 10, 7), s.pink ? this.fuzzPinkMat : this.fuzzMat);
      f.scale.set(s.sx, s.sy, s.sz);
      f.position.set(s.x, s.y, s.z);
      f.raycast = () => {};
      this.fuzzGroup.add(f);
      this.fuzzMeshes.push(f);
    }
    this.fuzzGroup.visible = false;
  }

  // ---- Public data sync --------------------------------------------------------------

  setBird(bird: Pigeon): void {
    if (bird.morph !== this.morph) {
      // Morph is fixed per rig instance. Scenes create a new rig when a bird's morph changes.
    }
    this.setSex(bird.sex);
    this.setLifeStage(bird.lifeStage);
    const wrappedWing = bird.ailment === 'wing_injury' && bird.treatmentStage > 0 && !!bird.wrapStyleId;
    const wrappedLeg = bird.ailment === 'leg_injury' && bird.treatmentStage > 0 && !!bird.wrapStyleId;
    const wingDroop =
      !wrappedWing &&
      ((bird.ailment === 'wing_injury' && bird.treatmentStage <= 0) ||
        (bird.ailment === 'blow_dart' && bird.treatmentStage <= 0) ||
        (bird.hasPermanentDisability && bird.disabilityType === 'wing_droop'));
    const legTucked = bird.ailment === 'leg_injury' && bird.treatmentStage <= 0;
    const stringfoot = bird.ailment === 'stringfoot' && bird.treatmentStage <= 0;
    const canker = bird.ailment === 'canker';
    const respiratory = bird.ailment === 'respiratory_fluffed';
    const wobble = bird.ailment === 'pmv_wobble' || (bird.hasPermanentDisability && bird.disabilityType === 'wobble');
    // v1.38: hawk-attack shallow scratches get the small gauze pad too.
    const gauze = bird.ailment === 'puncture_vet' || (bird.ailment === 'hawk_attack' && bird.treatmentStage <= 0);
    const dart = bird.ailment === 'blow_dart' && bird.treatmentStage <= 0;
    // v1.38: cloudy eye lenses — untreated cases, and forever when the vision loss is a permanent disability.
    const eyeCloud: 'none' | 'left' | 'both' =
      (bird.ailment === 'partial_blind' && bird.treatmentStage <= 0) || (bird.hasPermanentDisability && bird.disabilityType === 'partial_blind')
        ? 'left'
        : (bird.ailment === 'blind' && bird.treatmentStage <= 0) || (bird.hasPermanentDisability && bird.disabilityType === 'blind')
          ? 'both'
          : 'none';
    const scalpPatch = bird.ailment === 'bullied_scalp' && bird.treatmentStage <= 0;
    const cropPuff = bird.ailment === 'crop_blockage' && bird.treatmentStage <= 0;
    // v1.30: paint shows until the gentle wash is done (treatment starts after the wash).
    const paint: 'none' | 'pink' | 'blue' = bird.ailment === 'event_painted' && bird.treatmentStage <= 0 ? (bird.paintColor === 'blue' ? 'blue' : 'pink') : 'none';
    const hasBand = bird.hasRescueLegBand || bird.ailment === 'banded_lost';
    const hasClip = !!bird.idBandColor;

    this.flags.wingDroop = wingDroop;
    this.flags.wrappedWing = wrappedWing;
    this.flags.wrappedLeg = wrappedLeg;
    this.flags.legTucked = legTucked;
    this.flags.stringfoot = stringfoot;
    this.flags.canker = canker;
    this.flags.respiratory = respiratory;
    this.flags.wobble = wobble;
    this.flags.gauze = gauze;
    this.flags.dart = dart;
    if (paint !== this.flags.paint) this.paintFade = 1;
    this.flags.paint = paint;
    this.flags.squint = respiratory || (canker && bird.treatmentStage < 2) || wobble;
    this.flags.hasBand = hasBand;
    this.flags.hasClip = hasClip;

    this.stringOverlay.visible = stringfoot;
    this.wingSleeve.visible = wrappedWing;
    if (wrappedWing) {
      const style = bird.wrapStyleId ?? 'teal_stars';
      this.wrapMat.map = wrapTexture(style);
      this.wrapMat.needsUpdate = true;
    }
    this.legWrapGroup.visible = wrappedLeg;
    if (wrappedLeg) {
      this.wrapMat.map = wrapTexture(bird.wrapStyleId ?? 'teal_stars');
      this.wrapMat.needsUpdate = true;
    }
    this.legBandGroup.visible = hasBand;
    this.idClipGroup.visible = hasClip;
    if (hasClip && bird.idBandColor) this.idClipMat.color.set(bird.idBandColor);

    this.cheekL.visible = canker;
    this.cheekR.visible = canker;
    this.plaqueGroup.visible = canker;
    const spotsToShow = bird.treatmentStage >= 2 ? 1 : 3;
    this.plaqueMeshes.forEach((m, i) => (m.visible = i < spotsToShow));
    this.gauzeMesh.visible = gauze;
    this.eyeCloudL.visible = eyeCloud !== 'none';
    this.eyeCloudR.visible = eyeCloud === 'both';
    this.scalpPatch.visible = scalpPatch;
    this.cropPuff.visible = cropPuff;
    this.dartGroup.visible = dart;
    this.applyPaintFade();
    this.lidL.visible = this.flags.squint && this.animState !== 'perch_sleep';
    this.lidR.visible = this.flags.squint && this.animState !== 'perch_sleep';

    // Canker swallows etc. handled in update; squint + open jaw currently shown for active canker.
    this.flags.cankerOpen = canker;
  }

  /** v1.30: fade event paint: 1 = full bright paint, 0 = washed off so the real plumage shows. */
  setPaintFade(fade: number): void {
    this.paintFade = Math.max(0, Math.min(1, fade));
    this.applyPaintFade();
  }

  private applyPaintFade(): void {
    const mode = this.flags.paint;
    const show = mode !== 'none' && this.paintFade > 0.02;
    this.paintPinkGroup.visible = show && mode === 'pink';
    this.paintBlueGroup.visible = show && mode === 'blue';
    for (const m of this.paintMats) m.opacity = 0.92 * this.paintFade;
  }

  /** v1.16: a very subtle size difference, easy to miss: males are a little larger, females a little slimmer. */
  setSex(sex: BirdSex | undefined): void {
    const male = sex === 'male';
    this.sexScale = male ? 1.03 : 1;
    this.sexHeadScale = male ? 1.06 : 1;
    this.root.scale.setScalar(this.stageRootScale * this.sexScale);
  }

  setLifeStage(stage: LifeStage): void {
    if (this.lifeStage === stage && this.flags.hasClip !== undefined) {
      // still allow re-applying scale/material below if called from constructor paths
    }
    this.lifeStage = stage;
    const def = MORPHS[this.morph] ?? MORPHS.blue_bar;
    if (stage === 'squab') {
      this.stageRootScale = 0.4;
      this.headStageScale.set(1.18, 1.18, 1.18);
      this.fuzzGroup.visible = true;
      this.fuzzMeshes.forEach((m) => (m.visible = true));
      this.bodyMat.map = null;
      this.wingMat.map = null;
      this.tailMat.map = null;
      this.headMat.map = null;
      this.bodyMat.color.set(0xffdf82);
      this.wingMat.color.set(0xffe7a2);
      this.tailMat.color.set(0xffdf82);
      this.headMat.color.set(0xffe7a6);
      this.headMat.needsUpdate = true;
      this.wingMeshL.visible = true;
      this.wingMeshR.visible = true;
      this.wingL.scale.set(0.55, 0.55, 0.55);
      this.wingR.scale.set(0.55, 0.55, 0.55);
      this.beakPivot.scale.set(0.72, 0.72, 0.72);
      this.bodyMat.needsUpdate = true;
      this.wingMat.needsUpdate = true;
      this.tailMat.needsUpdate = true;
    } else if (stage === 'fledgling') {
      this.stageRootScale = 0.58;
      this.headStageScale.set(1.05, 1.05, 1.05);
      this.fuzzGroup.visible = true;
      this.fuzzMeshes.forEach((m, i) => (m.visible = i < 4));
      this.restoreAdultMaterials();
      this.beakPivot.scale.set(0.88, 0.88, 0.88);
      this.wingL.scale.set(0.82, 0.82, 0.86);
      this.wingR.scale.set(0.82, 0.82, 0.86);
    } else {
      this.stageRootScale = 0.82;
      this.headStageScale.set(1, 1, 1);
      this.fuzzGroup.visible = false;
      this.restoreAdultMaterials();
      this.beakPivot.scale.set(1, 1, 1);
      this.wingL.scale.set(1, 1, 1);
      this.wingR.scale.set(1, 1, 1);
    }
    this.root.scale.setScalar(this.stageRootScale * this.sexScale);
    void def;
  }

  private restoreAdultMaterials(): void {
    const def = MORPHS[this.morph] ?? MORPHS.blue_bar;
    const plumage = plumageTexture(this.morph, this.variant);
    this.bodyMat.map = plumage;
    this.wingMat.map = plumage;
    this.tailMat.map = plumage;
    this.headMat.map = neckTexture(this.morph);
    this.bodyMat.color.set(0xffffff);
    this.wingMat.color.set(0xffffff);
    this.tailMat.color.set(0xffffff);
    this.headMat.color.set(0xffffff);
    this.bodyMat.needsUpdate = true;
    this.wingMat.needsUpdate = true;
    this.tailMat.needsUpdate = true;
    this.headMat.needsUpdate = true;
    this.chestMat.color.set(def.base);
  }

  setMorph(morph: MorphId): void {
    const def = MORPHS[morph] ?? MORPHS.blue_bar;
    // Set base colors for addon meshes; textures were assigned for the constructor morph.
    const hooded = morph === 'jacobin' || morph === 'oriental_frill';
    const paleChest = hooded || morph === 'capuchine' || morph === 'silky_fantail' || morph === 'trumpeter';
    this.chestMat.color.set(paleChest ? '#f4f0eb' : def.base);
    this.chestMat.needsUpdate = true;
    this.beakMat.map = cereTexture(def.accent);
    this.beakMat.needsUpdate = true;
    this.accentMat.color.set(morph === 'capuchine' ? '#47424f' : morph === 'old_german_owl' ? '#e6e0e9' : morph === 'pouter' ? '#e3d5c2' : '#8a6a4e');
    this.accentMat.needsUpdate = true;
    this.hoodGroup.visible = hooded;
    this.crestGroup.visible = morph === 'archangel';
    this.chestPuff.visible = morph === 'lahore' || morph === 'king' || morph === 'runt';
    const frilled = morph === 'frillback' || morph === 'oriental_frill';
    this.frillGroup.visible = frilled;
    const frillR = this.frillGroup.userData.mirror as THREE.Group | undefined;
    if (frillR) frillR.visible = frilled;
    // v1.4 fancy trait meshes: one dedicated group per breed, hidden for all other morphs.
    this.owlGroup.visible = morph === 'old_german_owl';
    this.pouterGroup.visible = morph === 'pouter';
    this.trumpeterGroup.visible = morph === 'trumpeter';
    this.slipperL.visible = morph === 'trumpeter';
    this.slipperR.visible = morph === 'trumpeter';
    this.capuchineGroup.visible = morph === 'capuchine';
    this.silkyGroup.visible = morph === 'silky_fantail';
    if (morph === 'fantail') this.tailBaseScale.set(1.95, 1.15, 1.5);
    else if (morph === 'silky_fantail') this.tailBaseScale.set(2.2, 1.3, 1.75);
    else if (morph === 'modena' || morph === 'roller') this.tailBaseScale.set(1.3, 1.2, 1.15);
    else if (hooded) this.tailBaseScale.set(1.15, 1.05, 1.05);
    else if (morph === 'lahore' || morph === 'king' || morph === 'runt') this.tailBaseScale.set(1.08, 1.05, 1.0);
    else this.tailBaseScale.set(1, 1, 1);
    if (this.lifeStage !== 'squab') this.restoreAdultMaterials();
  }

  setAnimState(state: PigeonAnimState): void {
    if (this.animState !== state) {
      this.animState = state;
      this.animTime = 0;
    }
  }

  private danceStyle = 'chill';

  /** v1.9: pick the happy-dance move for a bird's attitude. */
  setDanceStyle(style: string): void {
    this.danceStyle = style;
  }

  setHalo(visible: boolean, color = 0xffb347): void {
    this.haloPulse = visible;
    this.halo.visible = visible;
    this.haloMat.color.set(color);
  }

  /** Call after changing animState to re-evaluate eyelid visibility. */
  private syncEyelidsForState(): void {
    const sleeping = this.animState === 'perch_sleep';
    this.lidL.visible = this.flags.squint && !sleeping;
    this.lidR.visible = this.flags.squint && !sleeping;
  }

  // ---- Per-frame procedural animation ------------------------------------------------

  update(dt: number): void {
    const clamped = Math.min(Math.max(dt, 0), 0.1);
    this.time += clamped;
    this.animTime += clamped;
    const t = this.time + this.seed;
    const at = this.animTime;
    const stageT = this.lifeStage === 'squab' ? 0.5 : this.lifeStage === 'fledgling' ? 0.75 : 1;

    // Reset base pose every frame.
    this.visual.rotation.set(0, 0, 0);
    this.visual.position.set(0, 0, 0);
    this.bodyGroup.position.set(0, 0, 0);
    this.bodyGroup.rotation.set(0, 0, 0);
    const fluff = this.flags.respiratory ? 1.22 : 1;
    this.bodyGroup.scale.set(this.flags.respiratory ? 1.14 : 1, this.flags.respiratory ? 1.2 : 1, this.flags.respiratory ? 1.12 : 1);
    if (this.pouterGroup.visible) this.pouterGroup.scale.setScalar(1 + Math.sin(t * 1.7) * 0.04);
    else this.pouterGroup.scale.setScalar(1);
    this.headGroup.position.set(0, 0.62, 0.24);
    this.headGroup.rotation.set(0, 0, 0);
    this.headGroup.scale.copy(this.headStageScale).multiplyScalar(this.sexHeadScale);
    this.beakPivot.position.set(0, 0.035, 0.2);
    this.beakPivot.rotation.set(0, 0, 0);
    this.jawPivot.rotation.set(0.03, 0, 0);
    this.tailPivot.rotation.set(0.22, 0, 0);
    this.tailPivot.scale.copy(this.tailBaseScale).multiplyScalar(stageT);
    this.wingL.position.set(-0.31, 0.44, 0.02);
    this.wingL.rotation.set(0.03, 0, 0.1);
    this.wingR.position.set(0.31, 0.44, 0.02);
    this.wingR.rotation.set(0.03, 0, -0.1);
    if (this.lifeStage !== 'squab') {
      this.wingL.scale.set(1, 1, 1);
      this.wingR.scale.set(1, 1, 1);
      if (this.lifeStage === 'fledgling') {
        this.wingL.scale.set(0.82, 0.82, 0.86);
        this.wingR.scale.set(0.82, 0.82, 0.86);
      }
    }
    this.legsGroup.position.set(0, 0, 0);
    this.legL.position.set(-0.115, 0.26, 0.02);
    this.legL.rotation.set(0, 0, 0);
    this.legL.scale.set(1, 1, 1);
    this.legR.position.set(0.115, 0.26, 0.02);
    this.legR.rotation.set(0, 0, 0);
    this.legR.scale.set(1, 1, 1);
    this.eyeL.scale.set(1, 1, 1);
    this.eyeR.scale.set(1, 1, 1);
    this.metalMat.emissiveIntensity = 0.12;
    this.eyeL.visible = true;
    this.eyeR.visible = true;

    // Squabs default to the begging pose when no state has been set.
    let state = this.animState;
    if (this.lifeStage === 'squab' && state === 'idle') state = 'squab_beg';

    switch (state) {
      case 'idle': {
        this.bodyGroup.position.y = Math.sin(t * 2.2) * 0.008;
        this.headGroup.rotation.x = Math.sin(t * 1.6) * 0.055;
        this.headGroup.rotation.z = Math.sin(t * 1.1 + 0.7) * 0.07;
        this.headGroup.position.y += Math.sin(t * 2.1) * 0.006;
        this.tailPivot.rotation.x += Math.sin(t * 1.4) * 0.025;
        this.wingL.rotation.z += Math.sin(t * 1.8) * 0.015;
        this.wingR.rotation.z -= Math.sin(t * 1.8) * 0.015;
        break;
      }
      case 'walk': {
        const swing = Math.sin(t * 10.5) * 0.55;
        this.legL.rotation.x = swing;
        this.legR.rotation.x = -swing;
        this.bodyGroup.position.y = Math.abs(Math.sin(t * 10.5)) * 0.018;
        this.bodyGroup.rotation.z = Math.sin(t * 10.5) * 0.03;
        this.headGroup.rotation.x = 0.07 + Math.sin(t * 10.5) * 0.045;
        this.headGroup.position.z += Math.sin(t * 10.5 + 0.4) * 0.018;
        this.tailPivot.rotation.x += 0.05 + Math.sin(t * 10.5) * 0.03;
        break;
      }
      case 'hop_limp': {
        const ph = Math.abs(Math.sin(t * 8.2));
        this.bodyGroup.position.y = ph * 0.07;
        this.bodyGroup.rotation.z = Math.sin(t * 8.2) * 0.07;
        this.legR.rotation.x = -0.55;
        this.legR.position.y = 0.3;
        this.legR.position.z = 0.03;
        this.legL.rotation.x = Math.sin(t * 8.2) * 0.32;
        this.headGroup.rotation.x = 0.11 + Math.sin(t * 8.2) * 0.04;
        this.tailPivot.rotation.x += 0.08;
        break;
      }
      case 'peck': {
        this.bodyGroup.rotation.x = 0.1;
        this.headGroup.position.set(0, 0.5 + Math.sin(t * 10) * 0.03, 0.34);
        this.headGroup.rotation.x = 0.86 + Math.sin(t * 10) * 0.16;
        this.tailPivot.rotation.x = 0.4;
        this.jawPivot.rotation.x = 0.1 + Math.max(0, Math.sin(t * 10)) * 0.12;
        break;
      }
      case 'drink': {
        this.bodyGroup.rotation.x = 0.13;
        this.headGroup.position.set(0, 0.45 + Math.sin(t * 12) * 0.012, 0.37);
        this.headGroup.rotation.x = 1.05 + Math.sin(t * 12) * 0.05;
        this.tailPivot.rotation.x = 0.42;
        this.jawPivot.rotation.x = 0.16;
        break;
      }
      case 'wing_bath_flop': {
        this.bodyGroup.rotation.x = -0.05;
        this.bodyGroup.rotation.z = Math.sin(t * 16) * 0.13;
        this.bodyGroup.position.y = Math.abs(Math.sin(t * 14)) * 0.035;
        this.wingL.rotation.set(-0.22, 0, -1.05 + Math.sin(t * 18) * 0.35);
        this.wingR.rotation.set(-0.22, 0, 1.05 - Math.sin(t * 18) * 0.35);
        this.tailPivot.rotation.x = 0.4;
        this.tailPivot.rotation.z = Math.sin(t * 16) * 0.22;
        this.headGroup.rotation.z = Math.sin(t * 14) * 0.12;
        this.headGroup.rotation.x = 0.1;
        break;
      }
      case 'fly_loop': {
        // Wave 3: aviary joy flight. Big wing beats, tucked feet, level tail and a small happy bob.
        const beat = Math.sin(t * 20);
        this.bodyGroup.position.y = Math.sin(t * 20 + 0.8) * 0.035;
        this.bodyGroup.rotation.x = -0.2 + Math.sin(t * 6.3) * 0.05;
        this.wingL.position.set(-0.33, 0.5, 0.02);
        this.wingL.rotation.set(-0.12, 0.12, -1.05 + beat * 0.62);
        this.wingR.position.set(0.33, 0.5, 0.02);
        this.wingR.rotation.set(-0.12, -0.12, 1.05 - beat * 0.62);
        this.tailPivot.rotation.x = 0.34 + Math.sin(t * 6.3) * 0.06;
        this.headGroup.rotation.x = -0.16;
        this.headGroup.position.set(0, 0.6, 0.3);
        this.legL.position.set(-0.1, 0.2, -0.02);
        this.legL.rotation.x = 0.95;
        this.legR.position.set(0.1, 0.2, -0.02);
        this.legR.rotation.x = 0.95;
        break;
      }
      case 'release_takeoff': {
        // v1.22 release flight: a quick crouch, then a push-off with wide, fast wing beats.
        const push = Math.min(1, at / 0.24);
        const beat = Math.sin(at * 27);
        this.bodyGroup.position.y = -0.08 * (1 - push) + Math.abs(Math.sin(at * 13)) * 0.05;
        this.bodyGroup.rotation.x = 0.16 * (1 - push) - 0.18 * push;
        this.wingL.position.set(-0.33, 0.5, 0.02);
        this.wingL.rotation.set(-0.12, 0.12, -1.05 + beat * 0.58);
        this.wingR.position.set(0.33, 0.5, 0.02);
        this.wingR.rotation.set(-0.12, -0.12, 1.05 - beat * 0.58);
        this.tailPivot.rotation.x = 0.34;
        this.headGroup.position.set(0, 0.59, 0.3);
        this.headGroup.rotation.x = -0.1;
        this.legL.position.set(-0.1, 0.26 - push * 0.06, -0.02);
        this.legL.rotation.x = push * 0.7;
        this.legR.position.set(0.1, 0.26 - push * 0.06, -0.02);
        this.legR.rotation.x = push * 0.7;
        break;
      }
      case 'glance': {
        // v1.24 city birds: lift the head, turn to look at the player, blink once, then dip back.
        const raise = Math.min(1, at / 0.16);
        const back = at > 0.72 ? Math.max(0, 1 - (at - 0.72) / 0.2) : 1;
        const look = Math.min(raise, back);
        this.headGroup.position.set(0, 0.62 + look * 0.05, 0.24);
        this.headGroup.rotation.set(-0.13 * look, 0.36 * look + 0.12 * look * Math.sin(at * 5.2), 0.15 * look);
        this.bodyGroup.rotation.x = -0.03 * look;
        this.tailPivot.rotation.x = 0.2;
        if (at > 0.4 && at < 0.5) {
          this.eyeL.scale.set(1, 0.12, 1);
          this.eyeR.scale.set(1, 0.12, 1);
        }
        break;
      }
      case 'hop_quick': {
        // v1.24 city birds: a quick startled hop away — both feet spring, wings half open for balance.
        const ph = Math.abs(Math.sin(at * 15));
        this.bodyGroup.position.y = ph * 0.085;
        this.bodyGroup.rotation.x = 0.14;
        this.bodyGroup.rotation.z = Math.sin(at * 15) * 0.06;
        this.legL.rotation.x = Math.sin(at * 15) * 0.5;
        this.legR.rotation.x = -Math.sin(at * 15) * 0.5;
        this.headGroup.rotation.x = -0.1;
        this.wingL.rotation.z = -0.26 - ph * 0.24;
        this.wingR.rotation.z = 0.26 + ph * 0.24;
        this.tailPivot.rotation.x = 0.34;
        break;
      }
      case 'pancake_loaf': {
        this.bodyGroup.position.y = -0.135;
        this.bodyGroup.scale.set(1.08, 0.8 * (this.flags.respiratory ? 1.2 : 1), 1.07);
        this.legL.position.y = 0.12;
        this.legR.position.y = 0.12;
        this.legL.scale.y = 0.3;
        this.legR.scale.y = 0.3;
        this.wingL.rotation.z = 0.18;
        this.wingR.rotation.z = -0.18;
        this.tailPivot.rotation.x = 0.04;
        this.headGroup.position.set(0, 0.46, 0.28);
        this.headGroup.rotation.x = 0.08;
        this.headGroup.rotation.z = Math.sin(t * 1.4) * 0.04;
        break;
      }
      case 'bow_spin': {
        const ph = Math.sin(at * 4.6);
        this.visual.rotation.y = ph * 0.8;
        this.bodyGroup.rotation.x = 0.28 + ph * 0.2;
        this.headGroup.rotation.x = 0.2 + ph * 0.18;
        this.headGroup.position.y += ph * 0.02;
        this.tailPivot.rotation.x = 0.45;
        this.wingL.rotation.z = -0.25 + ph * 0.14;
        this.wingR.rotation.z = 0.25 - ph * 0.14;
        break;
      }
      case 'wing_slap': {
        const ph = Math.sin(at * 20);
        this.wingR.rotation.set(-0.2, 0, 0.62 + ph * 0.55);
        this.wingL.rotation.z = 0.16;
        this.bodyGroup.rotation.z = ph * 0.08;
        this.visual.rotation.y = ph * 0.13;
        this.headGroup.rotation.x = 0.14;
        this.tailPivot.rotation.x = 0.42;
        break;
      }
      case 'carry_twig': {
        const swing = Math.sin(t * 9.5) * 0.42;
        this.legL.rotation.x = swing;
        this.legR.rotation.x = -swing;
        this.bodyGroup.position.y = 0.01 + Math.abs(Math.sin(t * 9.5)) * 0.014;
        this.headGroup.position.set(0, 0.615, 0.29);
        this.headGroup.rotation.x = 0.17 + Math.sin(t * 9.5) * 0.035;
        this.jawPivot.rotation.x = 0.22;
        this.tailPivot.rotation.x = 0.3;
        break;
      }
      case 'perch_sleep': {
        this.bodyGroup.position.y = -0.04;
        this.bodyGroup.scale.set(1.02, 0.95, 1.02);
        this.headGroup.position.set(0.025, 0.53, 0.19);
        this.headGroup.rotation.set(-0.2, -0.3, 0.5);
        this.legL.scale.y = 0.85;
        this.legR.scale.y = 0.85;
        this.tailPivot.rotation.x = 0.02;
        this.wingL.rotation.z = 0.14;
        this.wingR.rotation.z = -0.14;
        this.eyeL.scale.y = 0.15;
        this.eyeR.scale.y = 0.15;
        break;
      }
      case 'perch_wing_dry': {
        const ph = Math.sin(t * 5 + this.seed);
        this.wingL.rotation.set(-0.08, 0, -0.85 + ph * 0.22);
        this.wingR.rotation.set(-0.08, 0, 0.85 - ph * 0.22);
        this.bodyGroup.rotation.z = Math.sin(t * 3) * 0.035;
        this.headGroup.rotation.x = Math.sin(t * 1.7) * 0.06;
        this.tailPivot.rotation.x = 0.36;
        break;
      }
      case 'squab_beg': {
        const ph = Math.sin(t * 8);
        this.headGroup.position.set(0, 0.67 + ph * 0.03, 0.26);
        this.headGroup.rotation.x = -0.25 + ph * 0.09;
        this.bodyGroup.position.y = Math.abs(ph) * 0.03;
        this.wingL.rotation.z = -0.34 + Math.sin(t * 16) * 0.2;
        this.wingR.rotation.z = 0.34 - Math.sin(t * 16) * 0.2;
        this.jawPivot.rotation.x = 0.3;
        break;
      }
      case 'quirk_tilt': {
        // v1.9 idle antic: curious head tilt toward the player.
        const tiltPh = Math.sin(at * 2.6);
        this.headGroup.rotation.z = 0.42 + tiltPh * 0.14;
        this.headGroup.rotation.x = -0.06 + Math.sin(at * 1.8) * 0.05;
        this.headGroup.rotation.y = 0.24 + Math.sin(at * 1.4) * 0.1;
        this.headGroup.position.y += 0.02;
        this.bodyGroup.rotation.z = -0.05;
        this.tailPivot.rotation.x = 0.3;
        break;
      }
      case 'rename_hop': {
        // v1.9 name-call reaction: a happy hop, a turn toward the player, and a little wing puff.
        const hop = Math.abs(Math.sin(at * 7.4));
        this.bodyGroup.position.y = hop * 0.1;
        this.bodyGroup.rotation.x = -0.12 + hop * 0.1;
        this.visual.rotation.y = Math.sin(at * 3.7) * 0.5;
        this.wingL.rotation.z = -0.3 - hop * 0.45;
        this.wingR.rotation.z = 0.3 + hop * 0.45;
        this.headGroup.rotation.x = -0.14;
        this.headGroup.rotation.z = Math.sin(at * 7.4) * 0.12;
        this.tailPivot.rotation.x = 0.38;
        this.jawPivot.rotation.x = 0.18 + hop * 0.12;
        break;
      }
      case 'happy_dance': {
        // v1.9 happy dance after petting, head-scritches, hand-treats and Coo of the Day; one move per attitude.
        const style = this.danceStyle;
        if (style === 'bold') {
          const hop = Math.abs(Math.sin(at * 9));
          this.bodyGroup.position.y = hop * 0.12;
          this.bodyGroup.rotation.y = Math.sin(at * 4.5) * 0.35;
          this.visual.rotation.y = at * 1.6;
          this.wingL.rotation.z = -0.35 - hop * 0.5;
          this.wingR.rotation.z = 0.35 + hop * 0.5;
          this.headGroup.rotation.x = -0.12;
        } else if (style === 'goofy') {
          this.bodyGroup.rotation.z = Math.sin(at * 10) * 0.22;
          this.bodyGroup.position.y = Math.abs(Math.sin(at * 10)) * 0.06;
          this.headGroup.rotation.z = Math.sin(at * 10 + 1) * 0.35;
          this.headGroup.rotation.x = Math.sin(at * 5) * 0.15;
          this.wingL.rotation.z = -0.25 + Math.sin(at * 10) * 0.3;
          this.wingR.rotation.z = 0.25 - Math.sin(at * 10) * 0.3;
          this.tailPivot.rotation.x = 0.3 + Math.sin(at * 10) * 0.12;
        } else if (style === 'shy') {
          this.bodyGroup.position.y = Math.abs(Math.sin(at * 4.4)) * 0.035;
          this.bodyGroup.rotation.x = 0.1;
          this.headGroup.position.set(0, 0.56, 0.2);
          this.headGroup.rotation.x = 0.24 + Math.sin(at * 2.2) * 0.06;
          this.headGroup.rotation.z = -0.16 + Math.sin(at * 2.2) * 0.08;
          this.wingL.rotation.z = 0.2;
          this.wingR.rotation.z = -0.2;
          this.tailPivot.rotation.x = 0.12;
        } else if (style === 'sassy') {
          const strut = Math.sin(at * 8);
          this.legL.rotation.x = strut * 0.5;
          this.legR.rotation.x = -strut * 0.5;
          this.bodyGroup.rotation.z = strut * 0.1;
          this.bodyGroup.position.y = Math.abs(strut) * 0.03;
          this.headGroup.rotation.z = -Math.sin(at * 8) * 0.2;
          this.headGroup.rotation.x = -0.1;
          this.tailPivot.rotation.x = 0.45;
          this.tailPivot.rotation.z = Math.sin(at * 8) * 0.25;
          this.wingR.rotation.z = 0.35 + strut * 0.25;
        } else if (style === 'homebody') {
          const wob = Math.sin(at * 6);
          this.bodyGroup.scale.set(1.06 + wob * 0.03, 0.98 - wob * 0.03, 1.06);
          this.bodyGroup.rotation.z = wob * 0.07;
          this.wingL.rotation.z = 0.22 - wob * 0.1;
          this.wingR.rotation.z = -0.22 + wob * 0.1;
          this.headGroup.rotation.z = wob * 0.12;
          this.headGroup.rotation.x = 0.06;
          this.tailPivot.rotation.x = 0.16;
        } else {
          const sway = Math.sin(at * 4.2);
          this.bodyGroup.rotation.z = sway * 0.1;
          this.bodyGroup.position.y = Math.abs(sway) * 0.035;
          this.headGroup.rotation.z = sway * 0.16;
          this.headGroup.rotation.x = -0.05;
          this.wingL.rotation.z = -0.12 - Math.abs(sway) * 0.22;
          this.wingR.rotation.z = 0.12 + Math.abs(sway) * 0.22;
          this.tailPivot.rotation.x = 0.3 + sway * 0.08;
        }
        break;
      }
      case 'preen': {
        // v1.15 bird-to-bird grooming: lean toward the partner and nibble along its neck feathers.
        const nib = Math.sin(at * 7.6);
        this.bodyGroup.rotation.x = 0.14;
        this.bodyGroup.rotation.y = 0.2;
        this.headGroup.position.set(-0.07, 0.52 + Math.abs(nib) * 0.022, 0.36 + nib * 0.03);
        this.headGroup.rotation.set(0.62 + nib * 0.18, -0.3, 0.22 + nib * 0.12);
        this.jawPivot.rotation.x = 0.12 + Math.max(0, nib) * 0.14;
        this.wingL.rotation.z = -0.14 - Math.max(0, nib) * 0.12;
        this.wingR.rotation.z = 0.12;
        this.tailPivot.rotation.x = 0.34;
        break;
      }
      case 'shoulder_nudge': {
        // v1.15 two birds bump shoulders: lean in, bounce back, wings half open.
        const nudge = Math.sin(at * 6.4);
        const bump = Math.max(0, nudge);
        this.bodyGroup.rotation.x = 0.1 + bump * 0.16;
        this.bodyGroup.position.y = bump * 0.035;
        this.bodyGroup.rotation.z = nudge * 0.13;
        this.headGroup.rotation.x = -0.08 + nudge * 0.12;
        this.headGroup.rotation.z = -nudge * 0.2;
        this.wingL.rotation.z = -0.16 - bump * 0.26;
        this.wingR.rotation.z = 0.16 + bump * 0.26;
        this.tailPivot.rotation.x = 0.3 + nudge * 0.1;
        this.jawPivot.rotation.x = 0.06 + bump * 0.1;
        break;
      }
      case 'food_share': {
        // v1.15 two birds share from the same bowl: quick pecks with a happy head bob.
        const peck = Math.sin(at * 8.5);
        const bob = Math.max(0, peck);
        this.bodyGroup.rotation.x = 0.12 + bob * 0.08;
        this.headGroup.position.set(Math.sin(at * 2.1) * 0.05, 0.48 + bob * 0.03, 0.35);
        this.headGroup.rotation.set(0.7 + peck * 0.24, Math.sin(at * 2.1) * 0.2, 0);
        this.jawPivot.rotation.x = 0.1 + bob * 0.14;
        this.tailPivot.rotation.x = 0.36;
        this.tailPivot.rotation.z = Math.sin(at * 6) * 0.14;
        break;
      }
      case 'tug_play': {
        // v1.15 tug with a twig: rock back and forth, wings out for balance, feet braced.
        const pull = Math.sin(at * 4.8);
        this.bodyGroup.rotation.x = -0.16 - pull * 0.14;
        this.bodyGroup.rotation.z = pull * 0.1;
        this.bodyGroup.position.z = pull * 0.025;
        this.headGroup.position.set(0, 0.5 + pull * 0.02, 0.35);
        this.headGroup.rotation.x = 0.55 + pull * 0.2;
        this.jawPivot.rotation.x = 0.28;
        this.wingL.rotation.z = -0.35 + pull * 0.2;
        this.wingR.rotation.z = 0.35 - pull * 0.2;
        this.tailPivot.rotation.x = 0.4 + pull * 0.1;
        this.legL.rotation.x = -0.15 + pull * 0.2;
        this.legR.rotation.x = -0.15 - pull * 0.2;
        break;
      }
      case 'hideout_peek': {
        // v1.15 sitting tucked at a hideout, the head pops up and looks around.
        const peek = Math.sin(at * 2.4);
        const pop = Math.max(0, Math.sin(at * 1.9 + 0.5));
        this.bodyGroup.position.y = -0.135;
        this.bodyGroup.scale.set(1.08, 0.8 * (this.flags.respiratory ? 1.2 : 1), 1.07);
        this.legL.position.y = 0.12;
        this.legR.position.y = 0.12;
        this.legL.scale.y = 0.3;
        this.legR.scale.y = 0.3;
        this.wingL.rotation.z = 0.18;
        this.wingR.rotation.z = -0.18;
        this.tailPivot.rotation.x = 0.04;
        this.headGroup.position.set(peek * 0.07, 0.46 + pop * 0.05, 0.3 + pop * 0.05);
        this.headGroup.rotation.set(0.04 - pop * 0.1, peek * 0.36, peek * 0.16);
        break;
      }
      case 'window_peek': {
        // v1.15 standing at a cut window: neck stretched up, head tilting to look outside.
        const look = Math.sin(at * 1.6);
        const stretch = 0.5 + 0.5 * Math.sin(at * 1.1);
        this.bodyGroup.rotation.x = 0.06 + stretch * 0.05;
        this.headGroup.position.set(look * 0.04, 0.64 + stretch * 0.03, 0.27);
        this.headGroup.rotation.set(-0.12 + stretch * 0.06, look * 0.4, look * 0.3);
        this.tailPivot.rotation.x = 0.3;
        this.jawPivot.rotation.x = 0.06 + Math.max(0, Math.sin(at * 3.2)) * 0.06;
        this.wingL.rotation.z = -0.14 - stretch * 0.08;
        this.wingR.rotation.z = 0.14 + stretch * 0.08;
        this.eyeL.scale.set(1.06, 1.12, 1);
        this.eyeR.scale.set(1.06, 1.12, 1);
        break;
      }
      case 'spar_play': {
        // v1.16 male play fight: a bouncy spar with flapping wing slaps. Nobody gets hurt; it is all show.
        const beat = Math.sin(at * 9.2);
        const hop = Math.abs(Math.sin(at * 4.6));
        const slap = Math.sin(at * 9.2 + 1.2);
        this.bodyGroup.position.y = hop * 0.05;
        this.bodyGroup.rotation.x = -0.06 + hop * 0.1;
        this.bodyGroup.rotation.z = Math.sin(at * 4.6) * 0.08;
        this.headGroup.position.set(Math.sin(at * 4.6) * 0.04, 0.56 + hop * 0.03, 0.3);
        this.headGroup.rotation.set(0.1 + hop * 0.14, Math.sin(at * 4.6) * 0.16, Math.sin(at * 4.6) * 0.1);
        this.jawPivot.rotation.x = 0.16 + Math.max(0, beat) * 0.14;
        // Wing slap: right wing first, then left wing, like a quick light cuff to the air.
        this.wingR.rotation.set(-0.15 - Math.max(0, slap) * 0.3, 0, 0.3 + Math.max(0, slap) * 1.15);
        this.wingL.rotation.set(-0.15 - Math.max(0, -slap) * 0.3, 0, -0.3 - Math.max(0, -slap) * 1.15);
        this.tailPivot.rotation.x = 0.1 + hop * 0.2;
        this.legL.rotation.x = -hop * 0.25;
        this.legR.rotation.x = hop * 0.12;
        break;
      }
      case 'rain_bathe': {
        // v1.18 weather joy: wings spread wide to feel the rain, head tipped up, slow happy sway.
        const sway = Math.sin(at * 2.6);
        const shiver = Math.sin(at * 9.5) * 0.05;
        this.bodyGroup.rotation.x = -0.12 + sway * 0.03;
        this.bodyGroup.position.y = 0.02 + Math.abs(Math.sin(at * 5.2)) * 0.012;
        this.bodyGroup.rotation.z = sway * 0.06 + shiver;
        this.wingL.position.set(-0.33, 0.48, 0.02);
        this.wingR.position.set(0.33, 0.48, 0.02);
        this.wingL.rotation.set(-0.1, 0, -1.32 + sway * 0.1 + shiver);
        this.wingR.rotation.set(-0.1, 0, 1.32 - sway * 0.1 + shiver);
        this.headGroup.position.set(sway * 0.03, 0.64, 0.26);
        this.headGroup.rotation.set(-0.28 + sway * 0.05, sway * 0.18, sway * 0.08);
        this.tailPivot.rotation.x = 0.05;
        this.tailPivot.rotation.z = sway * 0.18;
        this.legL.rotation.x = -0.06;
        this.legR.rotation.x = 0.06;
        break;
      }
      case 'sunbathe': {
        // v1.18 weather joy: settle low, tilt a wing toward the sun, one eye closed, slow contented breathing.
        const breathe = Math.sin(at * 1.7);
        this.bodyGroup.position.y = -0.06;
        this.bodyGroup.rotation.x = -0.1;
        this.bodyGroup.rotation.z = 0.2 + breathe * 0.02;
        this.bodyGroup.scale.set(1.04, 0.93 + breathe * 0.015, 1.03);
        this.legL.position.y = 0.2;
        this.legR.position.y = 0.2;
        this.legL.scale.y = 0.55;
        this.legR.scale.y = 0.55;
        this.wingL.rotation.set(-0.06, 0, -0.55 + breathe * 0.05);
        this.wingR.rotation.set(0.03, 0, 0.22);
        this.headGroup.position.set(0.05, 0.56 + breathe * 0.008, 0.24);
        this.headGroup.rotation.set(0.05, 0.14, -0.24);
        this.tailPivot.rotation.x = 0.12;
        this.tailPivot.rotation.z = -0.1;
        this.eyeL.scale.set(1, 0.14, 1); // one eye closed for the sun
        break;
      }
      case 'snow_puff': {
        // v1.18 weather joy: fluff up round like a ball and do small quick hops in the falling snow.
        const hop = Math.abs(Math.sin(at * 6.4));
        const wobble = Math.sin(at * 3.2);
        this.bodyGroup.scale.set(1.18, 1.16 + Math.sin(at * 2.4) * 0.02, 1.16);
        this.bodyGroup.position.y = hop * 0.075;
        this.bodyGroup.rotation.x = 0.05;
        this.bodyGroup.rotation.z = wobble * 0.05;
        this.headGroup.position.set(wobble * 0.02, 0.5 - hop * 0.03, 0.27);
        this.headGroup.rotation.set(0.16 + wobble * 0.06, wobble * 0.12, 0);
        this.tailPivot.rotation.x = 0.42 + hop * 0.12;
        this.tailPivot.scale.multiplyScalar(1.08);
        this.wingL.rotation.z = 0.16 + hop * 0.12;
        this.wingR.rotation.z = -0.16 - hop * 0.12;
        this.legL.rotation.x = -hop * 0.22;
        this.legR.rotation.x = -hop * 0.22;
        this.jawPivot.rotation.x = 0.06;
        break;
      }
      case 'squab_peek': {
        // v1.19: a nest squab ducks low, then pops its head up and tilts it side to side to peek out, then ducks back.
        const k = Math.min(1, at / 1.8);
        let up: number;
        if (k < 0.22) up = -0.5 * Math.sin((k / 0.22) * (Math.PI / 2));
        else if (k < 0.62) up = -0.5 + 1.5 * ((k - 0.22) / 0.4);
        else if (k < 0.84) up = 1;
        else up = 1 - (k - 0.84) / 0.16;
        const peeking = k >= 0.5 && k < 0.86;
        const tilt = peeking ? Math.sin((k - 0.5) * 28) * 0.3 : 0;
        this.bodyGroup.position.y = -0.05 + up * 0.05;
        this.bodyGroup.scale.set(1.06, 0.9 + up * 0.07, 1.06);
        this.headGroup.position.set(tilt * 0.16, 0.54 + up * 0.18, 0.25 + up * 0.05);
        this.headGroup.rotation.set(-0.22 * up, tilt * 0.45, tilt);
        this.wingL.rotation.z = 0.12 - up * 0.22;
        this.wingR.rotation.z = -0.12 + up * 0.22;
        this.tailPivot.rotation.x = 0.32 - up * 0.26;
        this.jawPivot.rotation.x = 0.06;
        break;
      }
      case 'first_hop': {
        // v1.19: a fledgling's wobbly first hops: crouch, flutter, hop, stumble a little and steady itself.
        const hop = Math.abs(Math.sin(at * 6.8));
        const wobble = Math.sin(at * 5.4) * 0.2;
        const crouch = 0.5 + 0.5 * Math.cos(at * 6.8);
        this.bodyGroup.position.y = hop * 0.11;
        this.bodyGroup.rotation.x = -0.08 + hop * 0.1;
        this.bodyGroup.rotation.z = wobble * (0.35 + hop);
        this.wingL.rotation.set(-0.05, 0, -0.25 - hop * 0.75);
        this.wingR.rotation.set(-0.05, 0, 0.25 + hop * 0.75);
        this.headGroup.position.set(wobble * 0.06, 0.6 + hop * 0.04, 0.26);
        this.headGroup.rotation.x = -0.06 + crouch * 0.1;
        this.headGroup.rotation.z = wobble * 0.6;
        this.tailPivot.rotation.x = 0.3 + hop * 0.2;
        this.tailPivot.rotation.z = wobble * 0.5;
        this.legL.rotation.x = -hop * 0.35 + wobble * 0.3;
        this.legR.rotation.x = -hop * 0.35 - wobble * 0.3;
        this.jawPivot.rotation.x = 0.08;
        break;
      }
      case 'bench_flinch': {
        // v1.20 Care Bench acting: a quick, gentle startle just before treatment: lean back, tuck the wings, shiver.
        const k = Math.min(1, at / 0.55);
        const env = Math.sin(Math.min(1, k / 0.6) * Math.PI);
        this.bodyGroup.position.z = -0.07 * env;
        this.bodyGroup.position.y = -0.035 * env;
        this.bodyGroup.scale.set(1.04, 0.9 + 0.1 * (1 - env), 0.95 - 0.06 * env);
        this.bodyGroup.rotation.x = -0.12 * env;
        this.headGroup.position.set(0, 0.6 - 0.06 * env, 0.22 - 0.05 * env);
        this.headGroup.rotation.x = -0.16 * env;
        this.headGroup.rotation.z = Math.sin(at * 46) * 0.05 * env;
        this.wingL.rotation.z = 0.1 + 0.16 * env;
        this.wingR.rotation.z = -0.1 - 0.16 * env;
        this.tailPivot.rotation.x = 0.22 + 0.3 * env;
        this.legL.scale.y = 1 - 0.08 * env;
        this.legR.scale.y = 1 - 0.08 * env;
        break;
      }
      case 'bench_relaxed': {
        // v1.20: a contented settle after treatment: soft crouch, slow nod, half-closed happy eyes, tail wag.
        const env = Math.sin(Math.min(1, at / 1.3) * Math.PI);
        this.bodyGroup.position.y = -0.02 * env + Math.sin(t * 2.2) * 0.006;
        this.bodyGroup.scale.set(1 + 0.03 * env, 1 - 0.05 * env, 1 + 0.03 * env);
        this.headGroup.rotation.x = 0.06 * env + Math.sin(t * 2.2) * 0.03;
        this.headGroup.rotation.z = Math.sin(at * 1.8) * 0.1 * env;
        this.tailPivot.rotation.x = 0.3 + Math.sin(at * 9) * 0.12 * env;
        this.tailPivot.rotation.z = Math.sin(at * 9) * 0.16 * env;
        this.eyeL.scale.set(1, 1 - 0.55 * env, 1);
        this.eyeR.scale.set(1, 1 - 0.55 * env, 1);
        break;
      }
      case 'bench_proud': {
        // v1.20: proud pose on the step-5 outcome (also when a splint or wrap comes off): chest out, head high, wings lifted.
        const env = Math.sin(Math.min(1, at / 1.7) * Math.PI);
        const bounce = Math.abs(Math.sin(at * 4.2)) * env;
        this.bodyGroup.position.y = 0.015 * env + bounce * 0.03;
        this.bodyGroup.rotation.x = -0.18 * env;
        this.bodyGroup.scale.set(1 + 0.05 * env, 1 + 0.06 * env, 1 + 0.04 * env);
        this.headGroup.position.set(0, 0.66 + 0.05 * env, 0.27);
        this.headGroup.rotation.x = -0.26 * env;
        this.headGroup.rotation.z = Math.sin(at * 2.6) * 0.08 * env;
        this.wingL.rotation.set(-0.08, 0, -0.1 - 0.55 * env - bounce * 0.15);
        this.wingR.rotation.set(-0.08, 0, 0.1 + 0.55 * env + bounce * 0.15);
        this.tailPivot.rotation.x = 0.1 - 0.25 * env;
        this.tailPivot.scale.multiplyScalar(1 + 0.12 * env);
        this.jawPivot.rotation.x = 0.1 * env;
        break;
      }
      case 'triage_hold':
      default: {
        this.headGroup.rotation.z = Math.sin(t * 1.3) * 0.07;
        this.headGroup.rotation.x = Math.sin(t * 1.1) * 0.04;
        this.bodyGroup.position.y = Math.sin(t * 2) * 0.004;
        break;
      }
    }

    // ---- Injury / treatment overlays (readable, non-gore) ----
    if (this.flags.wrappedWing && !this.flags.wingDroop) {
      // Treated wing held gently tucked with the colored vet wrap visible.
      this.wingL.rotation.set(0.06, 0.02, 0.15);
      this.wingL.position.set(-0.3, 0.44, 0.02);
    }
    if (this.flags.wingDroop) {
      // Drooping wing pivot (untreated injury or permanent droop quirk).
      this.wingL.rotation.set(-0.12 + Math.sin(t * 2.2) * 0.02, 0.04, -0.86);
      this.wingL.position.set(-0.31, 0.43, 0.02);
    }
    if (this.flags.legTucked) {
      this.legR.position.set(0.11, 0.3, 0.04);
      this.legR.rotation.set(-0.72, 0, -0.1);
      this.legR.scale.y = 0.82;
      if (state !== 'hop_limp' && state !== 'pancake_loaf' && state !== 'perch_sleep') this.bodyGroup.rotation.z += 0.035;
    } else if (this.flags.wrappedLeg) {
      // Splinted leg stays planted; gentle limp in walk.
      this.legR.rotation.x *= 0.25;
    }
    if (this.flags.respiratory) {
      // Fluffed "bowling-ball" silhouette + quiet squint; already scaled above.
      this.tailPivot.rotation.x = Math.min(this.tailPivot.rotation.x, 0.12);
    }
    if (this.flags.wobble) {
      this.headGroup.rotation.z += 0.34 + Math.sin(t * 2.4) * 0.06;
      this.bodyGroup.rotation.z += Math.sin(t * 3.1) * 0.055;
      this.headGroup.rotation.y = Math.sin(t * 1.8) * 0.14;
    }
    if (this.flags.canker) {
      // Puffed cheeks + open jaw showing pale plaque spots.
      const open = 0.37 + Math.sin(t * 4.2) * 0.045;
      if (state !== 'peck' && state !== 'drink' && state !== 'squab_beg') this.jawPivot.rotation.x = open;
      if (state !== 'squab_beg') {
        this.headGroup.rotation.z += Math.sin(t * 2.2) * 0.07;
        this.headGroup.rotation.x -= 0.04;
      }
    }
    if (this.flags.gauze) {
      // holds still; gauze marker stays visible
    }
    this.syncEyelidsForState();

    // Halo pulse (first-trip onboarding Stringfoot bird, optional markers).
    if (this.haloPulse) {
      const s = 1 + Math.sin(t * 4.2) * 0.09;
      this.halo.scale.setScalar(s);
      this.haloMat.opacity = 0.62 + Math.sin(t * 4.2) * 0.24;
      this.halo.rotation.z += clamped * 0.5;
    }
    void fluff;
  }

  /** Free per-rig GPU resources. Shared textures/outline material remain cached. */
  dispose(): void {
    disposeTree(this.root, true);
    this.haloMat.dispose();
    this.eyeMat.dispose();
    this.visual.clear();
    this.root.clear();
  }
}

export function makeRigForBird(bird: Pigeon): PigeonRig {
  const variant = Math.abs(bird.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0)) % 3;
  const rig = new PigeonRig({ morph: bird.morph, variant, seed: (variant + 1) * 1.37 });
  rig.root.userData.birdId = bird.id;
  rig.setBird(bird);
  return rig;
}

export { INK_OUTLINE_MATERIAL, PALETTE };
