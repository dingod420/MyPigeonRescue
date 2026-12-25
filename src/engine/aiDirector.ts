import { BALANCE } from '../data/balance';
import { canBirdFly } from '../data/ailments';
import { CATALOG, getCatalogItem } from '../data/catalog';
import { foodAttraction } from '../data/foods';
import { CITY_BOUNDS, CITY_HIGH_LEDGE_SPOTS } from '../data/cityLayout';
import { CITY_PERCH_SPOTS, MAX_CITY_PERCHED, cityBirdCanScatter, freePerchSpot, nearestPerchSpot, perchStepOff, resolveCityPos, startleHopTarget } from '../systems/cityBirds';
import { cellCenter, canBirdUseFurniture, itemWorldCenter, nearestOpenTile, spanCenter } from '../state/grid';
import type { FoodId, LooseProp, Pigeon, RoomState, RoomZoneId, SaveState } from '../state/types';
import type { Store } from '../state/store';
import { isQuarantined } from '../systems/contagion';
import { findNestForPair, isSettlingIn } from '../systems/genetics';
import { BATH_TIME_POOL_ID, bathSpotOffset, bathTimeBirds } from '../systems/bathTime';
import { eventReleaseApproachGoal } from '../systems/cityTrip';
import { eggNearHatch, PERCH_Y, pickSocialMoment, SOCIAL_FUN, type SocialMomentKind } from '../systems/roomFun';
import { nestVisualPos, CRATE_LANDING } from './roomScene';

export type AiAnim =
  | 'idle' | 'walk' | 'hop_limp' | 'peck' | 'drink' | 'wing_bath_flop' | 'pancake_loaf'
  | 'bow_spin' | 'wing_slap' | 'carry_twig' | 'perch_sleep' | 'perch_wing_dry' | 'squab_beg' | 'fly_loop'
  // v1.15 bird-to-bird moments; v1.16 adds the male play fight
  | 'preen' | 'shoulder_nudge' | 'food_share' | 'tug_play' | 'spar_play'
  // v1.24 city birds: steal a glance at the player, quick startled hop
  | 'glance' | 'hop_quick';

interface CityAgent {
  id: string;
  gx: number; gz: number; gy: number;
  thinkAt: number;
  speed: number;
  idleAnim: AiAnim;
  overrideAnim: AiAnim | null;
  overrideUntil: number;
  lastScuffleAt: number;
  slot: number;
  slope: number;
  moving: boolean;
  travelAnim: AiAnim;
  // v1.24 city birds: bench / fountain-edge sitting and player reactions.
  perchSpot: number;
  perchedUntil: number;
  nextPerchAt: number;
  hopUntil: number;
  glanceAt: number;
}

type RoomPhase = 'idle' | 'wander' | 'toProp' | 'toNest' | 'toSpot' | 'fly';

interface RoomAgent {
  id: string;
  gx: number; gz: number; gy: number;
  thinkAt: number;
  phase: RoomPhase;
  speed: number;
  idleAnim: AiAnim;
  actionAnim: AiAnim | null;
  actionUntil: number;
  carryingPropId: string | null;
  ignoreUid: string | null;
  stuckSec: number;
  overrideAnim: AiAnim | null;
  overrideUntil: number;
  seed: number;
  moving: boolean;
  travelAnim: AiAnim;
  bathUntil: number; // v1.6: game time when this bird's Bath Time session ends (0 = not in a session)
  bathNextAt: number; // v1.6: game time of the next splash flop (also the short join-wave stagger)
  // Wave 3: aviary joy flight arc (phase 'fly').
  flyStartT: number;
  flyEndT: number;
  flyFromX: number; flyFromY: number; flyFromZ: number;
  flyToX: number; flyToZ: number;
  flyPeak: number;
  // v1.15 bird-to-bird moment (0 / null when none is running).
  socialUntil: number;
  socialWith: string | null;
  socialKind: SocialMomentKind | null;
}

function pairNest(room: RoomState, a: Pigeon, bId: string) {
  return findNestForPair(room, a.id, bId);
}

function isRetryLedgeBird(state: SaveState, bird: Pigeon): boolean {
  return !!state.city?.retryLedgeByBird?.[bird.id] || bird.pos[1] > 0.2;
}

function resolveRoomPos(room: RoomState, x: number, z: number, ignoreUid?: string | null): [number, number] {
  let px = Math.max(-4.55, Math.min(4.55, x));
  let pz = Math.max(-4.5, Math.min(4.45, z));
  for (let pass = 0; pass < 2; pass++) {
    // Reserved rectangles
    const rects: Array<[number, number, number, number]> = [
      [-5.2, -5.2, -2.32, -2.88], // care bench
      [2.92, -5.2, 5.2, -2.82], // door + toy bin corner
      [-5.2, -2.72, -3.86, 4.4], // quarantine tote strip
    ];
    for (const [x0, z0, x1, z1] of rects) {
      if (px > x0 && px < x1 && pz > z0 && pz < z1) {
        // Push out through the nearest edge (prefer +x / +z into the room)
        const dRight = x1 - px;
        const dFront = z1 - pz;
        const dLeft = px - x0;
        const dBack = pz - z0;
        const m = Math.min(dRight, dFront, dLeft, dBack);
        if (m === dRight) px = x1 + 0.02;
        else if (m === dFront) pz = z1 + 0.02;
        else if (m === dLeft) px = x0 - 0.02;
        else pz = z0 - 0.02;
      }
    }
    for (const f of room.furniture) {
      if (f.uid === ignoreUid) continue;
      const def = getCatalogItem(f.itemId);
      if (!def || def.kind !== 'furniture') continue;
      if (def.hideout || def.bath || def.ramp) continue;
      const swap = f.rotation === 90 || f.rotation === 270;
      const w = swap ? def.d : def.w;
      const d = swap ? def.w : def.d;
      const cx = spanCenter(f.x, w);
      const cz = spanCenter(f.y, d);
      const hw = w / 2 + 0.26;
      const hd = d / 2 + 0.26;
      const dx = px - cx;
      const dz = pz - cz;
      if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
        if (hw - Math.abs(dx) < hd - Math.abs(dz)) px = cx + Math.sign(dx || 1) * hw;
        else pz = cz + Math.sign(dz || 1) * hd;
      }
    }
    for (const bowl of room.bowls) {
      const isBath = !!bowl.isBath;
      const r = isBath ? 1.05 : 0.5;
      const cx = spanCenter(bowl.x, isBath ? 2 : 1);
      const cz = spanCenter(bowl.y, isBath ? 2 : 1);
      const dx = px - cx;
      const dz = pz - cz;
      const dd = Math.hypot(dx, dz);
      if (dd < r) {
        px = cx + (dd < 0.001 ? r : (dx / dd) * r);
        pz = cz + (dd < 0.001 ? 0 : (dz / dd) * r);
      }
    }
    px = Math.max(-4.55, Math.min(4.55, px));
    pz = Math.max(-4.5, Math.min(4.45, pz));
  }
  return [px, pz];
}

function isBlockedRoomPoint(room: RoomState, x: number, z: number): boolean {
  if (x < -4.55 || x > 4.55 || z < -4.5 || z > 4.45) return true;
  if (x < -2.35 && z < -2.9) return true;
  if (x > 2.92 && z < -2.85) return true;
  if (x < -3.88 && z > -2.7 && z < 4.3) return true;
  for (const f of room.furniture) {
    const def = getCatalogItem(f.itemId);
    if (!def || def.kind !== 'furniture' || def.hideout || def.bath || def.ramp) continue;
    const swap = f.rotation === 90 || f.rotation === 270;
    const w = swap ? def.d : def.w;
    const d = swap ? def.w : def.d;
    if (x > f.x - 0.15 && x < f.x + w + 0.15 && z > f.y - 0.15 && z < f.y + d + 0.15) return true;
  }
  for (const bowl of room.bowls) {
    const isBath = !!bowl.isBath;
    const r = isBath ? 1.0 : 0.45;
    if (Math.hypot(x - spanCenter(bowl.x, isBath ? 2 : 1), z - spanCenter(bowl.y, isBath ? 2 : 1)) < r) return true;
  }
  return false;
}

/** Staggered 0.25–0.5s bird AI for the Park Plaza and the Rescue Room floor. Moves bird.pos in the store. */
export class AIDirector {
  mode: 'city' | 'room' = 'city';
  private store: Store;
  private time = 0;
  private cityAgents = new Map<string, CityAgent>();
  private roomAgents = new Map<string, RoomAgent>();
  private propReservations = new Map<string, string>(); // propId -> birdId
  private overrides = new Map<string, { anim: AiAnim; until: number }>();
  private holds = new Map<string, number>(); // v1.14: birdId -> time until it stands still
  private socialNextAt = 0; // v1.15: earliest time for the next bird-to-bird moment in this room
  private greeted = new Set<string>();
  private roomId: RoomZoneId = 'room_1';
  private greetPending = true;

  constructor(store: Store) {
    this.store = store;
  }

  setMode(mode: 'city' | 'room'): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'room') {
      this.greetPending = true;
      this.cityAgents.clear();
    } else {
      this.releaseAllCarried();
    }
  }

  /** Call after returning home or switching rooms so high-trust birds can greet again. */
  onEnterRoom(roomId?: RoomZoneId): void {
    if (roomId) this.roomId = roomId;
    this.greetPending = true;
    this.greeted.clear();
    this.releaseAllCarried();
  }

  waveAlumni(birdId: string): void {
    this.overrides.set(birdId, { anim: 'bow_spin', until: this.time + 2.6 });
  }

  /** v1.14 room fun: pause room-floor walking for the given birds (staring at a tap, radio dance party). */
  holdBirds(ids: string[], sec: number): void {
    if (!ids.length) return;
    const until = this.time + Math.max(0, sec);
    for (const id of ids) this.holds.set(id, until);
  }

  getAnim(birdId: string): AiAnim | undefined {
    const o = this.overrides.get(birdId);
    if (o && o.until > this.time) return o.anim;
    if (this.mode === 'city') {
      const a = this.cityAgents.get(birdId);
      if (!a) return undefined;
      if (a.moving) return a.hopUntil > this.time ? 'hop_quick' : a.travelAnim;
      if (a.overrideAnim && a.overrideUntil > this.time) return a.overrideAnim;
      return a.idleAnim;
    }
    const ra = this.roomAgents.get(birdId);
    if (!ra) return undefined;
    if (ra.overrideAnim && ra.overrideUntil > this.time) return ra.overrideAnim;
    if (ra.phase === 'fly') return 'fly_loop';
    if (ra.actionAnim && ra.actionUntil > this.time) return ra.actionAnim;
    return ra.moving ? ra.travelAnim : ra.idleAnim;
  }

  private releaseProp(propId: string | null): void {
    if (!propId) return;
    this.propReservations.delete(propId);
    const st = this.store.state;
    for (const room of Object.values(st.rooms)) {
      const p = room.props.find((x) => x.id === propId);
      if (p) p.carriedBy = null;
    }
    for (const b of st.birds) if (b.twigCarried && b.id) {
      // Only clear if no other agent holds this prop.
      if (![...this.propReservations.values()].includes(b.id) && ![...this.roomAgents.values()].some((a) => a.carryingPropId && a.id === b.id)) b.twigCarried = false;
    }
  }

  private releaseAllCarried(): void {
    const st = this.store.state;
    for (const room of Object.values(st.rooms)) {
      for (const p of room.props) p.carriedBy = null;
    }
    for (const b of st.birds) b.twigCarried = false;
    this.propReservations.clear();
    for (const a of this.roomAgents.values()) {
      a.carryingPropId = null;
      a.phase = 'idle';
    }
  }

  update(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.1);
    if (dt <= 0) return;
    this.time += dt;
    const st = this.store.state;
    if (st.city) {
      if (this.mode !== 'city') this.setMode('city');
      this.updateCity(dt, st);
    } else {
      if (this.mode !== 'room') this.setMode('room');
      this.updateRoom(dt, st, st.activeRoomId);
    }
    // Drop stale runtime overrides
    for (const [id, o] of [...this.overrides]) if (o.until <= this.time) this.overrides.delete(id);
    // v1.14: drop expired room holds
    for (const [id, until] of [...this.holds]) if (until <= this.time) this.holds.delete(id);
  }

  // ---- City ---------------------------------------------------------------------------

  /**
   * v1.24: city birds near the player hop a step away and glance over.
   * Perched birds, retry-ledge birds and tame event-release birds never scatter.
   * Returns how many birds hopped.
   */
  startleCityBirds(x: number, z: number, radius: number, exceptId?: string): number {
    const st = this.store.state;
    const city = st.city;
    if (!city) return 0;
    let scared = 0;
    for (const bird of st.birds) {
      if (bird.roomId !== 'city' || bird.inCarrier || bird.id === exceptId) continue;
      if (bird.pos[1] > 0.2) continue; // sitting on a bench, fountain edge or ledge
      if (city.retryLedgeByBird[bird.id] != null) continue;
      if (!cityBirdCanScatter(bird)) continue;
      if (Math.hypot(bird.pos[0] - x, bird.pos[2] - z) > radius) continue;
      const a = this.cityAgents.get(bird.id);
      if (!a) continue;
      const [hx, hz] = startleHopTarget(bird.pos[0], bird.pos[2], x, z, a.slot, Math.random);
      a.gx = hx;
      a.gz = hz;
      a.gy = 0;
      a.perchSpot = -1;
      a.perchedUntil = 0;
      a.nextPerchAt = this.time + 4 + Math.random() * 4;
      a.hopUntil = this.time + 0.5;
      a.overrideAnim = null;
      a.overrideUntil = 0;
      a.idleAnim = 'glance';
      a.thinkAt = this.time + 0.75;
      scared++;
    }
    return scared;
  }

  /** v1.24: a city bird lifts its head and steals a glance at the player. */
  private cityGlance(a: CityAgent): void {
    a.glanceAt = this.time + 2.6 + Math.random() * 3.4;
    a.overrideAnim = 'glance';
    a.overrideUntil = this.time + 0.95;
  }

  private updateCity(dt: number, st: SaveState): void {
    const city = st.city!;
    const seen = new Set<string>();
    const aliveBirds = st.birds.filter((b) => b.roomId === 'city' && !b.inCarrier);
    const latestPile = city.piles.length ? city.piles[city.piles.length - 1] : null;
    const bread = city.breadPile;
    for (const bird of aliveBirds) {
      seen.add(bird.id);
      let a = this.cityAgents.get(bird.id);
      if (!a) {
        const profile = bird.baitProfile ?? 'standard';
        const attitude = bird.attitude;
        const isEventRelease = bird.origin === 'event_release' || bird.ailment === 'event_release_domestic' || bird.ailment === 'event_painted';
        const speed = (attitude === 'goofy' ? 1.0 : attitude === 'bold' ? 0.86 : attitude === 'sassy' ? 0.8 : attitude === 'chill' ? 0.52 : attitude === 'shy' ? 0.55 : 0.6) *
          (bird.ailment === 'leg_injury' || bird.ailment === 'stringfoot' || bird.hasPermanentDisability ? 0.58 : 1) *
          // v1.12: tame event-release domestics walk slowly and never bolt.
          (isEventRelease ? 0.5 : 1);
        const slot = bird.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 9;
        a = {
          id: bird.id, gx: bird.pos[0], gz: bird.pos[2], gy: bird.pos[1], thinkAt: 0, speed,
          idleAnim: attitude === 'chill' ? 'pancake_loaf' : 'idle', overrideAnim: null, overrideUntil: 0,
          lastScuffleAt: -10, slot, slope: profile === 'fancy' ? 1 : 0, moving: false,
          travelAnim: bird.ailment === 'leg_injury' || bird.ailment === 'stringfoot' || bird.hasPermanentDisability ? 'hop_limp' : 'walk',
          perchSpot: -1, perchedUntil: 0, nextPerchAt: this.time + 1.5 + Math.random() * 3,
          hopUntil: 0, glanceAt: this.time + 1.2 + Math.random() * 2.8,
        };
        this.cityAgents.set(bird.id, a);
      }

      // ---- Think (staggered 0.25–0.5s) ----
      if (this.time >= a.thinkAt) {
        a.thinkAt = this.time + 0.25 + Math.random() * 0.25;
        this.cityThink(bird, a, st, latestPile, bread);
      }

      // ---- Move ----
      const onLedge = bird.pos[1] > 0.2 && (isRetryLedgeBird(st, bird) || a.gy > 0.2);
      const dx = a.gx - bird.pos[0];
      const dz = a.gz - bird.pos[2];
      const dist = Math.hypot(dx, dz);
      let moving = false;
      // v1.24: a bird heading to a bench seat or the fountain edge walks on the ground to it, then hops up.
      if (a.perchSpot >= 0) {
        const spot = CITY_PERCH_SPOTS[a.perchSpot];
        const dSpot = Math.hypot(spot.x - bird.pos[0], spot.z - bird.pos[2]);
        a.gy = dSpot < 0.42 ? spot.y : 0;
      }
      if (dist > 0.06) {
        moving = true;
        // v1.24: a startled bird scampers faster for its quick hop away.
        const stepLen = Math.min(dist, (a.hopUntil > this.time ? 2.6 : a.speed) * dt);
        let nx = bird.pos[0] + (dx / dist) * stepLen;
        let nz = bird.pos[2] + (dz / dist) * stepLen;
        if (a.gy < 0.15 && a.perchSpot < 0) {
          [nx, nz] = resolveCityPos(nx, nz);
        } else {
          nx = Math.max(CITY_BOUNDS.minX + 0.25, Math.min(CITY_BOUNDS.maxX - 0.25, nx));
          nz = Math.max(CITY_BOUNDS.minZ + 0.3, Math.min(CITY_BOUNDS.maxZ - 0.25, nz));
        }
        bird.pos[0] = nx;
        bird.pos[2] = nz;
      }
      // Vertical transition (hop down from a high ledge / settle onto a ledge)
      if (Math.abs(bird.pos[1] - a.gy) > 0.01) {
        const targetY = a.gy;
        // Retry-ledge birds stay put on their ledge (gy matches).
        bird.pos[1] += (targetY - bird.pos[1]) * Math.min(1, dt * 5.5);
        if (Math.abs(targetY - bird.pos[1]) < 0.03) bird.pos[1] = targetY;
      }
      // v1.24: once the startled hop ends, the bird stops and glances back at the player.
      if (a.hopUntil > 0 && (this.time >= a.hopUntil || dist <= 0.06)) {
        a.hopUntil = 0;
        a.overrideAnim = 'glance';
        a.overrideUntil = this.time + 0.95;
        a.thinkAt = Math.max(a.thinkAt, this.time + 0.95);
      }
      // Track movement for animation selection
      a.moving = dist > 0.09;
      if (a.overrideAnim && a.overrideUntil > this.time && a.overrideAnim === 'wing_slap' && a.moving) {
        // Scuffles only play while standing at the pile; movement takes over once walking.
        a.overrideUntil = 0;
      }
      if (!a.moving && a.idleAnim === 'wing_slap') a.idleAnim = 'peck';
      void moving;
      void onLedge;
    }
    for (const id of [...this.cityAgents.keys()]) if (!seen.has(id)) this.cityAgents.delete(id);
  }

  private cityThink(
    bird: Pigeon,
    a: CityAgent,
    st: SaveState,
    pile: { x: number; z: number; radius: number; food: string } | null,
    bread: { x: number; z: number; radius: number } | null,
  ): void {
    const profile = bird.baitProfile ?? 'standard';
    const retryLedge = isRetryLedgeBird(st, bird) && st.city?.retryLedgeByBird?.[bird.id] != null;
    const posY = bird.pos[1];
    const pickIdle = (): AiAnim => {
      const r = Math.random();
      switch (bird.attitude) {
        case 'chill': return r < 0.55 ? 'pancake_loaf' : 'idle';
        case 'sassy': return r < 0.3 ? 'bow_spin' : 'idle';
        case 'goofy': return r < 0.5 ? 'peck' : 'idle';
        case 'homebody': return r < 0.5 ? 'peck' : 'idle';
        case 'bold': return r < 0.35 ? 'peck' : 'idle';
        case 'shy': return r < 0.35 ? 'peck' : 'idle';
        default: return 'idle';
      }
    };

    // Retry ledge birds stay on their raised ledge waiting for another gentle try.
    if (retryLedge) {
      a.gx = bird.pos[0];
      a.gz = bird.pos[2];
      a.gy = bird.pos[1];
      a.idleAnim = Math.random() < 0.3 ? 'idle' : 'perch_sleep';
      return;
    }

    // v1.12: Event-Released Domestic. No scatter: it steps slowly toward the player and stares
    // uncertainly at seed piles or puddles, tilting its head like it is not sure what to do.
    if (bird.origin === 'event_release' || bird.ailment === 'event_release_domestic' || bird.ailment === 'event_painted' || bird.noScatter) {
      const cur = bird.pos;
      const goal = eventReleaseApproachGoal([cur[0], cur[1], cur[2]], st.city?.piles ?? [], a.slot, st.city?.zoneId ?? 'park_plaza');
      const [rx, rz] = resolveCityPos(goal.x, goal.z);
      a.gx = rx; a.gz = rz; a.gy = 0;
      const nearGoal = Math.hypot(cur[0] - rx, cur[2] - rz) < 0.4;
      if (nearGoal) {
        a.idleAnim = Math.random() < 0.55 ? 'peck' : 'idle';
      } else {
        a.idleAnim = 'walk';
      }
      return;
    }

    const pileAttract = pile ? foodAttraction(profile as any, pile.food as FoodId) : 0;
    const breadAttract = bread ? 1.6 : 0;
    const goForBread = bread != null && breadAttract >= Math.max(0.35, pileAttract + 0.1);
    const goForPile = !goForBread && pile != null && pileAttract >= 0.32 && Math.random() < Math.min(1, 0.5 + pileAttract * 0.55);
    const target = goForBread ? bread : goForPile ? pile : null;
    const fromLedge = posY > 0.2;

    if (target) {
      const rad = target.radius;
      const dense = rad < 0.95 || goForBread;
      // Shy birds hang back when a crowd is already feeding.
      let crowd = 0;
      for (const other of st.birds) {
        if (other.id === bird.id || other.roomId !== 'city') continue;
        if (Math.hypot(other.pos[0] - target.x, other.pos[2] - target.z) < rad + 1.0) crowd++;
      }
      let ring: number;
      if (dense) ring = Math.min(0.62, rad * 0.48) + (a.slot % 3) * 0.11;
      else ring = rad * (0.28 + 0.5 * ((a.slot % 5) / 4));
      if (bird.attitude === 'shy' && crowd >= 2) ring = rad + 0.75 + (a.slot % 2) * 0.2;
      const angle = a.slot * 2.399 + (a.slot % 2) * 0.6;
      const tx = target.x + Math.cos(angle) * ring;
      const tz = target.z + Math.sin(angle) * ring;
      const [rx, rz] = resolveCityPos(tx, tz);
      a.gx = rx; a.gz = rz; a.gy = 0;
      a.perchSpot = -1;
      a.perchedUntil = 0;
      const near = Math.hypot(bird.pos[0] - rx, bird.pos[2] - rz) < 0.3;
      if (near) {
        if (bird.attitude === 'bold' && (goForBread || dense) && !isSettlingIn(bird, Date.now()) && Math.random() < 0.24 && this.time - a.lastScuffleAt > 5) {
          a.lastScuffleAt = this.time;
          a.idleAnim = 'wing_slap';
          a.overrideAnim = 'wing_slap';
          a.overrideUntil = this.time + 0.85;
          this.store.fx('scuffle', { x: rx, z: rz });
        } else {
          a.idleAnim = 'peck';
          // v1.24: pause pecking now and then to glance at the player, then dip back to the seeds.
          if (this.time >= a.glanceAt && !(a.overrideAnim && a.overrideUntil > this.time)) this.cityGlance(a);
        }
      } else {
        a.idleAnim = 'peck';
      }
      return;
    }

    // v1.24: perched on a bench seat or the fountain edge. Stay and watch the plaza until the sitting spell ends.
    if (a.perchSpot >= 0) {
      const spot = CITY_PERCH_SPOTS[a.perchSpot];
      const arrived = Math.hypot(bird.pos[0] - spot.x, bird.pos[2] - spot.z) < 0.22 && Math.abs(bird.pos[1] - spot.y) < 0.1;
      if (!arrived) {
        a.gx = spot.x; a.gz = spot.z; a.gy = spot.y;
        a.idleAnim = 'idle';
        return;
      }
      if (a.perchedUntil === 0) a.perchedUntil = this.time + 5 + Math.random() * 6;
      if (this.time < a.perchedUntil) {
        a.gx = spot.x; a.gz = spot.z; a.gy = spot.y;
        const r = Math.random();
        a.idleAnim = r < 0.45 ? 'perch_sleep' : r < 0.8 ? 'pancake_loaf' : 'idle';
        if (this.time >= a.glanceAt && !(a.overrideAnim && a.overrideUntil > this.time)) this.cityGlance(a);
        return;
      }
      // Sitting spell over: hop down and walk on.
      const [sx, sz] = perchStepOff(spot, a.slot);
      a.perchSpot = -1;
      a.perchedUntil = 0;
      a.nextPerchAt = this.time + 6 + Math.random() * 7;
      a.gx = sx; a.gz = sz; a.gy = 0;
      a.idleAnim = pickIdle();
      return;
    }

    // Fancy birds on high ledges stay perched unless a strong lure appears above.
    if (fromLedge) {
      a.gx = bird.pos[0]; a.gz = bird.pos[2]; a.gy = bird.pos[1];
      a.idleAnim = Math.random() < 0.35 ? 'perch_sleep' : Math.random() < 0.2 ? 'bow_spin' : 'idle';
      return;
    }

    // v1.24: now and then a ground bird hops up to sit on a bench seat or the fountain edge.
    if (this.time >= a.nextPerchAt) {
      a.nextPerchAt = this.time + 5 + Math.random() * 6;
      let perchedCount = 0;
      for (const other of this.cityAgents.values()) if (other.perchSpot >= 0) perchedCount++;
      if (perchedCount < MAX_CITY_PERCHED && Math.random() < 0.6) {
        const taken = new Set<string>();
        for (const other of st.birds) {
          if (other.id === bird.id || other.roomId !== 'city' || other.inCarrier) continue;
          const oa = this.cityAgents.get(other.id);
          if (oa && oa.perchSpot >= 0) taken.add(CITY_PERCH_SPOTS[oa.perchSpot].id);
          const nearSpot = nearestPerchSpot(other.pos[0], other.pos[2], other.pos[1]);
          if (nearSpot) taken.add(nearSpot.id);
        }
        const idx = freePerchSpot(CITY_PERCH_SPOTS, taken, bird.pos[0], bird.pos[2], a.slot, Math.random);
        if (idx >= 0) {
          const spot = CITY_PERCH_SPOTS[idx];
          a.perchSpot = idx;
          a.perchedUntil = 0;
          a.gx = spot.x; a.gz = spot.z; a.gy = spot.y;
          a.idleAnim = 'idle';
          return;
        }
      }
    }

    // Wander around the plaza
    a.idleAnim = pickIdle();
    if (this.time >= a.glanceAt && Math.random() < 0.5) this.cityGlance(a);
    if (Math.random() < 0.55) {
      const cur = bird.pos;
      for (let i = 0; i < 6; i++) {
        const ang = Math.random() * Math.PI * 2;
        const d = 0.9 + Math.random() * 1.9;
        const [rx, rz] = resolveCityPos(cur[0] + Math.cos(ang) * d, cur[2] + Math.sin(ang) * d);
        if (Math.hypot(rx - cur[0], rz - cur[2]) > 0.5) {
          a.gx = rx; a.gz = rz; a.gy = 0;
          break;
        }
      }
    }
    a.gy = 0;
  }

  // ---- Room ---------------------------------------------------------------------------

  private updateRoom(dt: number, st: SaveState, roomId: RoomZoneId): void {
    const room = st.rooms[roomId];
    if (!room) return;
    this.roomId = roomId;
    const seen = new Set<string>();
    const floorBirds = st.birds.filter(
      (b) => b.roomId === roomId && !b.pendingTriage && b.lifeStage !== 'squab' && b.lifeStage !== 'egg' && !isQuarantined(b) && !room.nests.some((n) => n.youngBirdId === b.id),
    );
    for (const bird of floorBirds) {
      seen.add(bird.id);
      let a = this.roomAgents.get(bird.id);
      if (!a) {
        const base = bird.attitude === 'goofy' ? 0.95 : bird.attitude === 'bold' ? 0.82 : bird.attitude === 'sassy' ? 0.78 : bird.attitude === 'chill' ? 0.55 : bird.attitude === 'shy' ? 0.55 : 0.6;
        const dis = bird.hasPermanentDisability || bird.ailment === 'leg_injury' || bird.ailment === 'stringfoot' ? 0.55 : 1;
        a = {
          id: bird.id, gx: bird.pos[0], gz: bird.pos[2], gy: 0, thinkAt: 0, phase: 'idle', speed: base * dis,
          idleAnim: bird.attitude === 'chill' ? 'pancake_loaf' : 'idle', actionAnim: null, actionUntil: 0,
          carryingPropId: null, ignoreUid: null, stuckSec: 0, overrideAnim: null, overrideUntil: this.time,
          seed: bird.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 3, moving: false,
          travelAnim: bird.hasPermanentDisability || bird.ailment === 'leg_injury' || bird.ailment === 'stringfoot' ? 'hop_limp' : 'walk',
          bathUntil: 0, bathNextAt: 0,
          flyStartT: 0, flyEndT: 0, flyFromX: 0, flyFromY: 0, flyFromZ: 0, flyToX: 0, flyToZ: 0, flyPeak: 0,
          socialUntil: 0, socialWith: null, socialKind: null,
        };
        this.roomAgents.set(bird.id, a);
      }

      // High-trust greeting on entering the room (Trust 80+ trots toward the camera).
      if (this.greetPending && bird.trust >= 80 && !this.greeted.has(bird.id)) {
        this.greeted.add(bird.id);
        const gp = resolveRoomPos(room, 0.6 + (a.seed - 1) * 0.7, 2.5 + (a.seed % 2) * 0.35, null);
        a.gx = gp[0]; a.gz = gp[1]; a.gy = 0;
        a.phase = 'wander';
        a.thinkAt = this.time + 3.2;
        a.idleAnim = 'idle';
      }

      // Staggered think
      if (this.time >= a.thinkAt) {
        a.thinkAt = this.time + 0.25 + Math.random() * 0.25;
        this.roomThink(bird, a, st, room);
      }

      // Wave 3: aviary flight arc. Glide from takeoff to landing on a gentle hop of height, then settle.
      if (a.phase === 'fly') {
        const span = Math.max(0.2, a.flyEndT - a.flyStartT);
        const u = Math.max(0, Math.min(1, (this.time - a.flyStartT) / span));
        bird.pos[0] = a.flyFromX + (a.flyToX - a.flyFromX) * u;
        bird.pos[2] = a.flyFromZ + (a.flyToZ - a.flyFromZ) * u;
        bird.pos[1] = a.flyFromY * (1 - u) + Math.sin(Math.PI * u) * a.flyPeak;
        a.moving = false;
        a.stuckSec = 0;
        if (u >= 1) {
          bird.pos[1] = 0;
          a.phase = 'idle';
          a.gx = a.flyToX; a.gz = a.flyToZ; a.gy = 0;
          a.thinkAt = this.time + 1.1 + Math.random() * 1.8;
        }
        continue;
      }

      // ---- Move toward goal ----
      const dx = a.gx - bird.pos[0];
      const dz = a.gz - bird.pos[2];
      const dist = Math.hypot(dx, dz);
      let moving = false;
      if (dist > 0.07 && a.phase !== 'idle' && (this.holds.get(bird.id) ?? 0) <= this.time) {
        moving = true;
        const stepLen = Math.min(dist, a.speed * dt);
        let nx = bird.pos[0] + (dx / dist) * stepLen;
        let nz = bird.pos[2] + (dz / dist) * stepLen;
        [nx, nz] = resolveRoomPos(room, nx, nz, a.ignoreUid);
        bird.pos[0] = nx;
        bird.pos[2] = nz;
        a.stuckSec += dt;
        // Silent 5s Unstuck Fallback: nudge clipped/stuck birds to the nearest valid nav tile.
        if (a.stuckSec >= 5 && dist > 0.35) {
          const tx = Math.max(0, Math.min(9, Math.floor(a.gx + 5)));
          const ty = Math.max(0, Math.min(9, Math.floor(a.gz + 5)));
          const spot = nearestOpenTile(room, tx, ty);
          if (spot) {
            bird.pos[0] = cellCenter(spot[0]);
            bird.pos[2] = cellCenter(spot[1]);
            a.gx = cellCenter(spot[0]);
            a.gz = cellCenter(spot[1]);
            a.phase = 'idle';
            a.thinkAt = this.time + 0.3;
          }
          a.stuckSec = 0;
        }
      } else {
        a.stuckSec = 0;
      }
      // Vertical settle onto perches/bath
      if (Math.abs(bird.pos[1] - a.gy) > 0.01) {
        bird.pos[1] += (a.gy - bird.pos[1]) * Math.min(1, dt * 6);
        if (Math.abs(a.gy - bird.pos[1]) < 0.025) bird.pos[1] = a.gy;
      }
      // ---- Arrival handling ----
      if (dist <= 0.14 || (!moving && a.phase !== 'idle' && dist <= 0.25)) {
        this.roomArrive(bird, a, st, room);
      }
      a.moving = moving;
      a.travelAnim = bird.twigCarried ? 'carry_twig' : a.travelAnim === 'carry_twig' ? 'walk' : a.travelAnim;
      if (this.time >= a.actionUntil && a.actionAnim) {
        a.actionAnim = null;
      }
      // Periodically make sure resting birds are not clipped inside a non-passable footprint.
      if (!moving && a.phase === 'idle' && this.time >= a.thinkAt - 0.2 && isBlockedRoomPoint(room, bird.pos[0], bird.pos[2]) && !a.ignoreUid) {
        const [rx, rz] = resolveRoomPos(room, bird.pos[0], bird.pos[2], null);
        bird.pos[0] = rx; bird.pos[2] = rz;
      }
    }

    // Clean up removed birds
    for (const id of [...this.roomAgents.keys()]) {
      if (!seen.has(id)) {
        const a = this.roomAgents.get(id)!;
        this.releaseProp(a.carryingPropId);
        const b = st.birds.find((x) => x.id === id);
        if (b) b.twigCarried = false;
        this.roomAgents.delete(id);
      }
    }
    // Clean up reservations for props that no longer exist or are carried by someone else
    for (const [propId, birdId] of [...this.propReservations]) {
      const p = room.props.find((x) => x.id === propId);
      const ag = this.roomAgents.get(birdId);
      if (!p || !ag || ag.carryingPropId !== propId) {
        this.propReservations.delete(propId);
        if (p && p.carriedBy === birdId && !ag) p.carriedBy = null;
      }
    }
    this.greetPending = false;
  }

  private roomThink(bird: Pigeon, a: RoomAgent, st: SaveState, room: RoomState): void {
    // Preserve an active carry / fetch task.
    a.travelAnim = bird.hasPermanentDisability || bird.ailment === 'leg_injury' || bird.ailment === 'stringfoot' ? 'hop_limp' : 'walk';
    if (a.phase === 'toProp' || a.phase === 'toNest' || a.phase === 'fly') return;
    if (a.socialUntil > this.time) return; // busy with a bird-to-bird moment

    // v1.6: Bath Time! Every free rescue runs to the pool, flops in the water and dries off until the session ends.
    if ((room.bathTimeUntil ?? 0) > this.store.now()) {
      const pool = room.furniture.find((f) => f.itemId === BATH_TIME_POOL_ID);
      const joiners = pool ? bathTimeBirds(st, room) : [];
      const idx = joiners.findIndex((b) => b.id === bird.id);
      if (pool && idx >= 0) {
        if (a.bathUntil <= this.time) {
          // New session for this bird: join the wave (stable bird order, 0.3 s apart).
          a.bathUntil = this.time + Math.max(1, (room.bathTimeUntil! - this.store.now()) / 1000);
          a.bathNextAt = this.time + Math.min(2.4, idx * 0.3);
          return;
        }
        if (this.time < a.bathNextAt) return; // waiting for a turn in the wave, or drying off between flops
        const [cx, cz] = itemWorldCenter(pool);
        const off = bathSpotOffset(idx);
        const [rx, rz] = resolveRoomPos(room, cx + off.dx, cz + off.dz, pool.uid);
        a.gx = rx; a.gz = rz; a.gy = off.gy;
        a.ignoreUid = pool.uid;
        a.phase = 'toSpot';
        a.actionAnim = 'wing_bath_flop';
        a.actionUntil = Math.min(a.bathUntil, this.time + BALANCE.BATH_TIME.flopMinSec + (idx % 3) * 0.8);
        a.bathNextAt = a.actionUntil + 1.5;
        a.idleAnim = 'perch_wing_dry';
        return;
      }
    } else if (a.bathUntil > 0) {
      a.bathUntil = 0;
      a.bathNextAt = 0;
    }

    // v1.9: joy flights in every unlocked room (Rescue Room 1, Rescue Room 2 and the Outdoor Aviary).
    // Only birds that are able to fly join in: grown, no illness or broken wing, no bandage, no wing-droop or wobble disability (see canBirdFly).
    // Moving a rescue to another room stays the player's choice.
    const isAviary = room.id === 'aviary_1';
    const flightChance = isAviary ? BALANCE.AVIARY.flightChance : BALANCE.FLIGHT.roomChance;
    if (!((room.bathTimeUntil ?? 0) > this.store.now()) && Math.random() < flightChance && canBirdFly(bird) && !bird.twigCarried) {
      for (let i = 0; i < 6; i++) {
        const [rx, rz] = resolveRoomPos(room, (Math.random() - 0.5) * 7.0, (Math.random() - 0.5) * 7.0, null);
        const far = Math.hypot(rx - bird.pos[0], rz - bird.pos[2]);
        if (far < 2.4) continue;
        const A = BALANCE.AVIARY;
        const dur = Math.max(A.flightMinSec, Math.min(A.flightMaxSec, far / 3.2));
        a.phase = 'fly';
        a.flyStartT = this.time;
        a.flyEndT = this.time + dur;
        a.flyFromX = bird.pos[0]; a.flyFromY = bird.pos[1]; a.flyFromZ = bird.pos[2];
        a.flyToX = rx; a.flyToZ = rz;
        const peakMin = isAviary ? A.flightPeakMin : BALANCE.FLIGHT.roomPeakMin;
        const peakMax = isAviary ? A.flightPeakMax : BALANCE.FLIGHT.roomPeakMax;
        a.flyPeak = peakMin + Math.random() * (peakMax - peakMin);
        a.gx = rx; a.gz = rz; a.gy = 0; a.ignoreUid = null;
        a.actionAnim = null; a.actionUntil = 0;
        a.thinkAt = this.time + dur;
        return;
      }
    }

    // v1.15 bird-to-bird moments: two calm birds standing close share a quick preen, food share, tug or shoulder nudge.
    if (this.trySocialMoment(bird, a, st, room)) return;

    const mate = bird.isBondedMate && bird.bondTargetId ? st.birds.find((b) => b.id === bird.bondTargetId) : null;
    const mateHere = mate && mate.roomId === room.id && !mate.pendingTriage;
    const nest = mateHere && mate ? pairNest(room, bird, mate.id) : null;
    const hideouts = room.furniture.filter((f) => getCatalogItem(f.itemId)?.hideout);

    // v1.3 settling-in: a newly cleared or returned bird keeps to a soft hideout corner and joins gently.
    if (isSettlingIn(bird, Date.now()) && hideouts.length > 0) {
      const f = hideouts[Math.floor(Math.random() * hideouts.length)];
      const def = getCatalogItem(f.itemId)!;
      const swap = f.rotation === 90 || f.rotation === 270;
      const w = swap ? def.d : def.w;
      const d = swap ? def.w : def.d;
      const [rx, rz] = resolveRoomPos(room, spanCenter(f.x, w) + (Math.random() - 0.5) * 0.5, spanCenter(f.y, d) + d * 0.32, null);
      a.gx = rx; a.gz = rz; a.gy = 0;
      a.idleAnim = 'pancake_loaf';
      a.ignoreUid = null;
      a.phase = 'wander';
      return;
    }

    // Bonded pairs with a nest (or near a hideout) stay close so eggs can be laid.
    if (mateHere && mate) {
      if (nest) {
        const np = nestVisualPos(room, nest);
        const isA = bird.id < mate.id;
        const ox = isA ? -0.5 : 0.5;
        const oz = 0.28 + (isA ? 0.05 : 0.16);
        // Try fetching a twig when the nest still needs work.
        if ((nest.twigs < 8 || nest.eggState === 'building') && nest.eggState !== 'incubating') {
          const prop = this.findLooseBuildProp(room);
          if (prop && Math.random() < 0.45) {
            this.propReservations.set(prop.id, bird.id);
            a.carryingPropId = prop.id;
            a.phase = 'toProp';
            a.ignoreUid = null;
            a.gx = cellCenter(prop.x);
            a.gz = cellCenter(prop.y);
            a.gy = 0;
            a.idleAnim = 'peck';
            return;
          }
        }
        a.gx = np.x + ox;
        a.gz = np.z + oz;
        a.ignoreUid = null;
        // v1.19: in the last 90 active seconds before hatching the sitter steps off and both parents watch the wobbling egg.
        if (nest.eggState === 'incubating' && isA && !eggNearHatch(nest.eggTimerSec)) {
          a.gx = np.x;
          a.gz = np.z;
          a.gy = 0.04;
          a.idleAnim = 'perch_sleep';
        } else if (nest.eggState === 'squab' || nest.eggState === 'fledgling' || nest.eggState === 'incubating') {
          a.gy = 0;
          a.idleAnim = Math.random() < 0.35 ? 'bow_spin' : 'idle';
        } else {
          a.gy = 0;
          a.idleAnim = Math.random() < 0.4 ? 'bow_spin' : Math.random() < 0.4 ? 'pancake_loaf' : 'idle';
        }
        a.phase = 'wander';
        return;
      }
      if (hideouts.length > 0) {
        const f = hideouts[Math.floor(Math.random() * hideouts.length)];
        const def = getCatalogItem(f.itemId)!;
        const swap = f.rotation === 90 || f.rotation === 270;
        const w = swap ? def.d : def.w;
        const d = swap ? def.w : def.d;
        const cx = spanCenter(f.x, w);
        const cz = spanCenter(f.y, d) + d * 0.3;
        const isA = bird.id < mate.id;
        const [rx, rz] = resolveRoomPos(room, cx + (isA ? -0.45 : 0.45), cz + (isA ? 0.05 : 0.18), f.uid);
        a.gx = rx; a.gz = rz; a.gy = 0;
        a.idleAnim = Math.random() < 0.35 ? 'bow_spin' : 'pancake_loaf';
        a.phase = 'wander';
        a.ignoreUid = null;
        return;
      }
    }

    // 1) Favourite splash activity
    const r = Math.random();
    if (r < 0.3 && bird.favActivity === 'splash') {
      const bathItem = room.furniture.find((f) => getCatalogItem(f.itemId)?.bath && canBirdUseFurniture(room, bird, f));
      if (bathItem) {
        const def = getCatalogItem(bathItem.itemId)!;
        const swap = bathItem.rotation === 90 || bathItem.rotation === 270;
        const w = swap ? def.d : def.w;
        const d = swap ? def.w : def.d;
        a.gx = spanCenter(bathItem.x, w) + (Math.random() - 0.5) * 0.4;
        a.gz = spanCenter(bathItem.y, d) + (Math.random() - 0.5) * 0.3;
        a.gy = 0.06;
        a.ignoreUid = bathItem.uid;
        a.actionAnim = 'wing_bath_flop';
        a.actionUntil = this.time + 4.2;
        a.idleAnim = 'perch_wing_dry';
        a.phase = 'toSpot';
        return;
      }
      const bathBowl = room.bowls.find((b) => b.isBath && b.fill > 0.08 && !b.flagged);
      if (bathBowl) {
        a.gx = spanCenter(bathBowl.x, 2) + (Math.random() - 0.5) * 0.5;
        a.gz = spanCenter(bathBowl.y, 2) + (Math.random() - 0.5) * 0.4;
        a.gy = 0.07;
        a.ignoreUid = null;
        a.actionAnim = 'wing_bath_flop';
        a.actionUntil = this.time + 4.0;
        a.idleAnim = 'perch_wing_dry';
        a.phase = 'toSpot';
        return;
      }
    }

    // 2) Favourite activity furniture / window / hideout / perch
    if (r < 0.72) {
      const activity = bird.favActivity;
      let candidates = room.furniture.filter((f) => {
        const def = getCatalogItem(f.itemId);
        return def?.activity === activity && canBirdUseFurniture(room, bird, f);
      });
      if (activity === 'forage' && candidates.length === 0) {
        candidates = room.furniture.filter((f) => getCatalogItem(f.itemId)?.bath && canBirdUseFurniture(room, bird, f));
      }
      if (candidates.length > 0) {
        const f = candidates[Math.floor(Math.random() * candidates.length)];
        const def = getCatalogItem(f.itemId)!;
        const swap = f.rotation === 90 || f.rotation === 270;
        const w = swap ? def.d : def.w;
        const d = swap ? def.w : def.d;
        const cx = spanCenter(f.x, w);
        const cz = spanCenter(f.y, d);
        const elevated = !!def.elevated && !def.hideout;
        const usePerch = elevated && (canBirdUseFurniture(room, bird, f));
        if (def.activity === 'hideout') {
          a.gx = cx + (Math.random() - 0.5) * 0.25;
          a.gz = cz + d * 0.28;
          a.gy = 0;
          a.idleAnim = Math.random() < 0.6 ? 'pancake_loaf' : 'perch_sleep';
          a.ignoreUid = f.uid;
        } else if (elevated && usePerch) {
          a.gx = cx;
          a.gz = cz;
          a.gy = (PERCH_Y[def.render] ?? 0.6) + (def.render.includes('fountain') ? 0.15 : 0);
          a.idleAnim = Math.random() < 0.3 ? 'bow_spin' : Math.random() < 0.3 ? 'perch_wing_dry' : 'idle';
          a.ignoreUid = f.uid;
        } else {
          a.gx = cx + (def.activity === 'splash' ? (Math.random() - 0.5) * 0.4 : (Math.random() - 0.5) * 0.5);
          a.gz = cz + (Math.random() - 0.5) * 0.3 + d * 0.22;
          a.gy = def.activity === 'splash' ? 0.06 : 0;
          a.idleAnim = def.activity === 'splash' ? 'perch_wing_dry' : def.activity === 'forage' ? 'peck' : 'idle';
          a.ignoreUid = f.uid;
          if (def.activity === 'splash') {
            a.actionAnim = 'wing_bath_flop';
            a.actionUntil = this.time + 3.6;
          }
        }
        a.phase = 'toSpot';
        return;
      }
      // Window watcher can use any cut screened window
      const perchWindows = room.windows.filter((w) => w.row === 1);
      if (activity === 'window' && perchWindows.length > 0) {
        const win = perchWindows[Math.floor(Math.random() * perchWindows.length)];
        if (win.wall === 'back') {
          a.gx = win.col - 4.5;
          a.gz = -4.15;
          a.gy = 0;
        } else {
          a.gx = -4.05;
          a.gz = win.col - 4.5;
          a.gy = 0;
        }
        [a.gx, a.gz] = resolveRoomPos(room, a.gx, a.gz, null);
        a.idleAnim = 'pancake_loaf';
        a.ignoreUid = null;
        a.phase = 'toSpot';
        return;
      }
      // Nest builder likes hanging out near hideouts even before bonding
      if ((activity === 'nest' || bird.attitude === 'homebody') && hideouts.length > 0) {
        const f = hideouts[Math.floor(Math.random() * hideouts.length)];
        const def = getCatalogItem(f.itemId)!;
        const swap = f.rotation === 90 || f.rotation === 270;
        const w = swap ? def.d : def.w;
        const d = swap ? def.w : def.d;
        a.gx = spanCenter(f.x, w) + (Math.random() - 0.5) * 0.8;
        a.gz = spanCenter(f.y, d) + d * 0.32 + (Math.random() - 0.5) * 0.3;
        a.gy = 0;
        a.idleAnim = 'peck';
        a.ignoreUid = null;
        a.phase = 'wander';
        return;
      }
    }

    // 3) Occasional drink / snack trip
    if (r < 0.82 && room.bowls.length > 0) {
      const bowl = room.bowls[Math.floor(Math.random() * room.bowls.length)];
      if (bowl.fill > 0.06 && !bowl.flagged) {
        const span = bowl.isBath ? 2 : 1;
        const bx = spanCenter(bowl.x, span);
        const bz = spanCenter(bowl.y, span);
        const ang = Math.random() * Math.PI * 2;
        const rad = (bowl.isBath ? 1.15 : 0.62) + Math.random() * 0.1;
        a.gx = bx + Math.cos(ang) * rad;
        a.gz = bz + Math.sin(ang) * rad;
        [a.gx, a.gz] = resolveRoomPos(room, a.gx, a.gz, null);
        a.gy = 0;
        a.idleAnim = bowl.kind === 'water' ? 'drink' : 'peck';
        a.ignoreUid = null;
        a.phase = 'wander';
        return;
      }
    }

    // 4) Unbonded birds hang near a hideout to meet friends
    if (!bird.isBondedMate && hideouts.length > 0 && Math.random() < 0.3) {
      const f = hideouts[Math.floor(Math.random() * hideouts.length)];
      const def = getCatalogItem(f.itemId)!;
      const swap = f.rotation === 90 || f.rotation === 270;
      const w = swap ? def.d : def.w;
      const d = swap ? def.w : def.d;
      const [rx, rz] = resolveRoomPos(room, spanCenter(f.x, w) + (Math.random() - 0.5) * 1.0, spanCenter(f.y, d) + d * 0.3 + (Math.random() - 0.5) * 0.4, null);
      a.gx = rx; a.gz = rz; a.gy = 0;
      a.idleAnim = Math.random() < 0.3 ? 'bow_spin' : 'idle';
      a.ignoreUid = null;
      a.phase = 'wander';
      return;
    }

    // 5) Roam to a random open floor spot
    const goal = this.randomOpenSpot(room);
    a.gx = goal[0];
    a.gz = goal[1];
    a.gy = 0;
    a.ignoreUid = null;
    const pick = Math.random();
    switch (bird.attitude) {
      case 'chill': a.idleAnim = pick < 0.65 ? 'pancake_loaf' : 'idle'; break;
      case 'sassy': a.idleAnim = pick < 0.4 ? 'bow_spin' : 'idle'; break;
      case 'goofy': a.idleAnim = pick < 0.5 ? 'peck' : 'idle'; break;
      case 'homebody': a.idleAnim = pick < 0.6 ? 'peck' : 'idle'; break;
      case 'bold': a.idleAnim = pick < 0.35 ? 'peck' : 'idle'; break;
      default: a.idleAnim = pick < 0.35 ? 'peck' : 'idle'; break;
    }
    a.phase = 'wander';
  }

  /**
   * v1.15 bird-to-bird moments: two calm birds standing close share a quick preen, food share, tug or
   * shoulder nudge. Bonded pairs always groom. Returns true when a moment starts.
   */
  private trySocialMoment(bird: Pigeon, a: RoomAgent, st: SaveState, room: RoomState): boolean {
    if (this.time < this.socialNextAt) return false;
    if (a.moving || a.carryingPropId || a.actionUntil > this.time) return false;
    let best: { other: Pigeon; ag: RoomAgent; d: number } | null = null;
    for (const other of st.birds) {
      if (other.id === bird.id || other.roomId !== room.id || other.pendingTriage) continue;
      if (other.lifeStage === 'squab' || other.lifeStage === 'egg') continue;
      if (isQuarantined(other)) continue;
      if (room.nests.some((n) => n.youngBirdId === other.id)) continue;
      const ag = this.roomAgents.get(other.id);
      if (!ag || ag.phase === 'fly' || ag.moving || ag.carryingPropId || ag.actionUntil > this.time || ag.socialUntil > this.time) continue;
      if (Math.abs(other.pos[1] - bird.pos[1]) > 0.2) continue;
      const d = Math.hypot(other.pos[0] - bird.pos[0], other.pos[2] - bird.pos[2]);
      if (d > SOCIAL_FUN.maxDist) continue;
      if (!best || d < best.d) best = { other, ag, d };
    }
    if (!best) return false;
    if (Math.random() >= SOCIAL_FUN.chance) return false;
    const other = best.other;
    const bonded = !!(bird.isBondedMate && bird.bondTargetId === other.id && other.isBondedMate && other.bondTargetId === bird.id);
    const seedBowl = room.bowls.find((b) => b.kind === 'seed' && !b.flagged && b.fill > SOCIAL_FUN.shareMinFill);
    const bowlX = seedBowl ? spanCenter(seedBowl.x, 1) : 0;
    const bowlZ = seedBowl ? spanCenter(seedBowl.y, 1) : 0;
    const atSeedBowl = !!seedBowl
      && Math.hypot(bird.pos[0] - bowlX, bird.pos[2] - bowlZ) <= SOCIAL_FUN.shareBowlRadius
      && Math.hypot(other.pos[0] - bowlX, other.pos[2] - bowlZ) <= SOCIAL_FUN.shareBowlRadius;
    const atTwig = room.props.some((p) => !p.carriedBy && !this.propReservations.has(p.id) && (p.kind === 'twig' || p.kind === 'grass')
      && Math.hypot(bird.pos[0] - cellCenter(p.x), bird.pos[2] - cellCenter(p.y)) <= SOCIAL_FUN.tugPropRadius
      && Math.hypot(other.pos[0] - cellCenter(p.x), other.pos[2] - cellCenter(p.y)) <= SOCIAL_FUN.tugPropRadius);
    // v1.16: hidden sex shapes the moment. Two males play-fight, two females groom. No bird ever gets hurt.
    const bothMale = bird.sex === 'male' && other.sex === 'male';
    const bothFemale = bird.sex === 'female' && other.sex === 'female';
    const pick = pickSocialMoment({ bonded, atSeedBowl, atTwig, bothMale, bothFemale });
    const until = this.time + pick.sec;
    a.actionAnim = pick.anim; a.actionUntil = until; a.socialKind = pick.kind; a.socialWith = other.id; a.socialUntil = until;
    best.ag.actionAnim = pick.anim; best.ag.actionUntil = until; best.ag.socialKind = pick.kind; best.ag.socialWith = bird.id; best.ag.socialUntil = until;
    a.thinkAt = until + 0.2 + Math.random() * 0.4;
    best.ag.thinkAt = until + 0.2 + Math.random() * 0.4;
    this.socialNextAt = this.time + SOCIAL_FUN.gapMinSec + Math.random() * (SOCIAL_FUN.gapMaxSec - SOCIAL_FUN.gapMinSec);
    return true;
  }

  private randomOpenSpot(room: RoomState): [number, number] {
    for (let i = 0; i < 24; i++) {
      const x = -4.2 + Math.random() * 8.4;
      const z = -2.5 + Math.random() * 6.6;
      if (!isBlockedRoomPoint(room, x, z)) return [x, z];
    }
    const spot = nearestOpenTile(room, 5, 5);
    if (spot) return [cellCenter(spot[0]), cellCenter(spot[1])];
    return [0, 1.5];
  }

  private findLooseBuildProp(room: RoomState): LooseProp | null {
    for (const p of room.props) {
      if (p.carriedBy) continue;
      if (this.propReservations.has(p.id)) continue;
      if (p.kind !== 'twig' && p.kind !== 'grass') continue;
      return p;
    }
    return null;
  }

  private roomArrive(bird: Pigeon, a: RoomAgent, st: SaveState, room: RoomState): void {
    if (a.phase === 'toProp') {
      const prop = room.props.find((p) => p.id === a.carryingPropId);
      if (!prop || prop.carriedBy) {
        a.carryingPropId = null;
        a.phase = 'idle';
        a.thinkAt = this.time + 0.3;
        return;
      }
      prop.carriedBy = bird.id;
      bird.twigCarried = true;
      a.phase = 'toNest';
      a.ignoreUid = null;
      // Head to this pair's nest, or to a hideout to start one.
      const mate = bird.bondTargetId ? st.birds.find((b) => b.id === bird.bondTargetId) : null;
      let nest = mate ? pairNest(room, bird, mate.id) : null;
      if (nest) {
        const np = nestVisualPos(room, nest);
        a.gx = np.x; a.gz = np.z; a.gy = 0;
      } else {
        const hideouts = room.furniture.filter((f) => getCatalogItem(f.itemId)?.hideout);
        if (hideouts.length > 0) {
          const f = hideouts[0];
          const def = getCatalogItem(f.itemId)!;
          const swap = f.rotation === 90 || f.rotation === 270;
          const w = swap ? def.d : def.w;
          const d = swap ? def.w : def.d;
          [a.gx, a.gz] = resolveRoomPos(room, spanCenter(f.x, w), spanCenter(f.y, d) + d * 0.3, null);
        } else {
          // No hideout: put the twig back down.
          prop.carriedBy = null;
          bird.twigCarried = false;
          this.propReservations.delete(prop.id);
          a.carryingPropId = null;
          a.phase = 'idle';
          a.thinkAt = this.time + 0.4;
          this.store.emitChange('props');
          return;
        }
      }
      a.idleAnim = 'carry_twig';
      this.store.emitChange('props');
      return;
    }
    if (a.phase === 'toNest') {
      const prop = room.props.find((p) => p.id === a.carryingPropId);
      if (prop) {
        room.props = room.props.filter((p) => p.id !== prop.id);
      }
      if (a.carryingPropId) this.propReservations.delete(a.carryingPropId);
      const res = this.store.depositTwig(bird.id);
      bird.twigCarried = false;
      a.carryingPropId = null;
      a.phase = 'idle';
      a.thinkAt = this.time + 0.25;
      if (res.ok) {
        this.store.fx('sparkle', { x: bird.pos[0], z: bird.pos[2] });
      }
      this.store.emitChange('props');
      return;
    }
    // Regular spot arrivals: settle into idle.
    // v1.6 fix: only on the first frame at the goal. While a bird stays parked at its goal, the arrival
    // check still runs each frame, and re-bumping thinkAt here would stop it from ever thinking again
    // (so it could never wander on, or join Bath Time).
    if (a.phase !== 'idle') {
      a.phase = 'idle';
      a.thinkAt = Math.max(a.thinkAt, this.time + 1.2 + Math.random() * 1.8);
    }
  }
}

