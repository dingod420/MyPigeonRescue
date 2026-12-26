import { bowlWorldCenter, cellCenter, hideoutEntryTile, itemWorldCenter, spanCenter } from './state/grid';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { BALANCE, healDurationMs } from './data/balance';
import { FIRST_PLAY_GUIDE, FIRST_PLAY_GUIDE_DONE, clampGuideStep, recoveryDurationMs } from './data/firstPlayGuide';
import { STARTER_KIT_ORDER, guideBirdBox, pickRecoveringGuideBird, planGuide, type GuideBenchPhase, type GuideFacts, type GuideModal } from './systems/guidePlanner';
import { TutorialCoach, type CoachRect, type TutorialFrame } from './ui/tutorialCoach';
import { computeTimeLighting } from './engine/lightingSystem';
import { AILMENTS } from './data/ailments';
import { FOODS, BREAD_HAZARD } from './data/foods';
import { getCatalogItem, CATALOG } from './data/catalog';
import { ATTITUDES, MORPHS } from './data/breeds';
import { Store } from './state/store';
import type { FoodId, Nest, Pigeon, RoomEventChip, RoomState, RoomZoneId, SaveState } from './state/types';
import { clampDt, dayKey, formatClock } from './state/clock';
import {
  canMoveFurniture,
  canPlaceFurniture,
  cellsForFootprint,
  footprintFor,
  worldToTile,
  canBirdUseFurniture,
} from './state/grid';
import { adoptionBlockedMessage, adoptionEligibility, releaseBlockedMessage, releaseEligibility } from './systems/genetics';
import { adoptionApplicantsFor } from './data/adoption';
import { pickBenchCandidate } from './systems/benchPriority';
import { previewPet } from './systems/interactions';
import { getContagionChecklist, isQuarantined } from './systems/contagion';
import { BATH_TIME_POOL_ID } from './systems/bathTime';
import { RELEASE_FLIGHT, releaseFlightSeconds, ROOM_FUN, windowAtTile } from './systems/roomFun';
import { birdVoice, RoomCooChorus, roomCooCandidates } from './systems/coos';
import { CLOUD_ACCOUNTS_ENABLED, createCloudSave, type CloudSaveHandle } from './systems/cloudSave';
import { SceneManager, ROOM_CAMERAS, CITY_CAMERA, type CameraPreset, type InspectBounds } from './engine/sceneManager';
import { RoomScene, DOOR_ANCHOR, CRATE_LANDING } from './engine/roomScene';
import { CityScene } from './engine/cityScene';
import { cityZoneDef } from './data/cityZones';
import { AIDirector } from './engine/aiDirector';
import { AudioManager, ambienceProfileFor, musicMoodFor, type AmbienceContext } from './engine/audio';
import { Hud, type DecorRotation, type HudLabel } from './ui/hud';
import { Modals, type AdoptThanks } from './ui/modals';
import { birdPortrait, esc, foodShort, morphName, qs, rewardNote, showToast, itemName } from './ui/helpers';
import { initPreloader, type PreloaderController } from './ui/preloader';
import { IS_FB_BUILD, qaModeEnabled } from './platform/target';
import { createInstantPlatform, wrapPreloaderForInstant, type InstantPlatform, type InstantSaveStore } from './platform/fbInstant';
import { CareBenchFlow } from './minigames/careBench';
import { CaptureTowelGame } from './minigames/captureTowel';
import { RotateInspectGame } from './minigames/rotateAndInspect';

type ViewMode = 'room' | 'city';
type RoomTool = 'play' | 'decorate';
/** v1.31: at or below this multiple of the room's closest zoom distance the view counts as "zoomed in close", so a bird answers with its own coo. */
const CLOSE_ZOOM_COO_FACTOR = 1.25;
type CityTool = 'scatter' | 'orbit';
type CapturePhase = 'intro' | 'game' | 'swap' | 'clear' | 'allclear';

// Portrait-first camera framing: narrow phone screens pull the camera back and widen the FOV so the
// room, plaza and Care Bench stay readable and tappable. Landscape/tablet/desktop use the standard presets.
const NARROW_ROOM_CAMERAS: Record<string, CameraPreset> = {
  play: {
    position: [0, 12.8, 19.0],
    target: [0, 0.2, -1.2],
    fov: 51,
    minDistance: 7,
    maxDistance: 36,
    minPolar: 0.3,
    maxPolar: 1.42,
    targetMin: [-2.8, -3.2],
    targetMax: [2.8, 2.4],
  },
  decorate: {
    position: [0, 19.0, 12.5],
    target: [0, 0.1, 0.2],
    fov: 48,
    minDistance: 8,
    maxDistance: 38,
    minPolar: 0.15,
    maxPolar: 1.15,
    targetMin: [-3.2, -3.4],
    targetMax: [3.2, 3.2],
  },
  bench: {
    position: [-1.4, 3.4, 2.6],
    target: [-3.4, 1.5, -4.0],
    fov: 44,
    minDistance: 2.5,
    maxDistance: 16,
    minPolar: 0.3,
    maxPolar: 1.5,
    targetMin: [-4.8, -4.8],
    targetMax: [-1.6, -2.0],
  },
};

const NARROW_CITY_CAMERA: CameraPreset = {
  position: [0, 10.2, 15.4],
  target: [0, 0.2, 0.0],
  fov: 56,
  minDistance: 3,
  maxDistance: 36,
  minPolar: 0.3,
  maxPolar: 1.42,
  targetMin: [-5.0, -2.8],
  targetMax: [5.0, 2.6],
};

function isNarrowLayout(): boolean {
  return typeof window !== 'undefined' && window.innerWidth / Math.max(1, window.innerHeight) < 0.9;
}
function roomPreset(mode: 'play' | 'decorate' | 'bench'): CameraPreset {
  return isNarrowLayout() ? (NARROW_ROOM_CAMERAS[mode] ?? ROOM_CAMERAS[mode]) : ROOM_CAMERAS[mode];
}
function cityPreset(): CameraPreset {
  return isNarrowLayout() ? NARROW_CITY_CAMERA : CITY_CAMERA;
}
// City close-up bounds: orbit around a feral on the plaza while keeping the camera above the ground.
const CITY_INSPECT_BOUNDS: InspectBounds = {
  targetMin: [-5.6, -4.2],
  targetMax: [5.6, 4.2],
  targetYMin: 0.3,
  targetYMax: 2.8,
  camClamp: { minY: 0.35, maxY: 7.5 },
};

interface AudioUnlockState {
  attempted: boolean;
  enabled: boolean;
}

interface BootContext {
  store: Store;
  audio: AudioManager;
  loading: PreloaderController;
  unlockAudio: (e?: Event) => void;
  audioUnlock: AudioUnlockState;
  disableAudio: () => void;
  markAudioReady: () => void;
  /** Facebook build only: the Instant Games SDK bridge. Null on the web build. */
  instant: InstantPlatform | null;
}

function boot(ctx: BootContext): void {
  const { store, audio, loading, unlockAudio, audioUnlock, disableAudio, markAudioReady, instant } = ctx;
  // Browsers only start game audio after a tap. Show a clear prompt until sound is really running.
  const soundHintEl = document.createElement('button');
  soundHintEl.type = 'button';
  soundHintEl.className = 'sound-hint';
  soundHintEl.textContent = '🔇 Tap for sound';
  soundHintEl.setAttribute('aria-label', 'Turn on game sound');
  soundHintEl.hidden = true;
  document.body.appendChild(soundHintEl);
  const syncSoundHint = (): void => {
    const muted = store.state.settings.muted;
    const running = audio.isUnlocked;
    if (running) markAudioReady();
    soundHintEl.hidden = running || muted;
    if (running || muted) return;
    // Audio stayed suspended after a tap: the browser blocked it (usual inside an embedded preview frame).
    const embedded = window.top !== window;
    if (audio.isBlocked && embedded) {
      soundHintEl.textContent = '🔇 Sound blocked in preview';
      soundHintEl.setAttribute('aria-label', 'Sound is blocked in this embedded preview. Tap for help.');
    } else if (audio.isBlocked) {
      soundHintEl.textContent = '🔇 Sound blocked — tap to retry';
      soundHintEl.setAttribute('aria-label', 'Sound is blocked. Tap to retry.');
    } else {
      soundHintEl.textContent = '🔇 Tap for sound';
      soundHintEl.setAttribute('aria-label', 'Turn on game sound');
    }
  };
  audio.onRunningChange = () => syncSoundHint();
  soundHintEl.addEventListener('click', () => {
    unlockAudio();
    window.setTimeout(() => {
      syncSoundHint();
      if (audio.isUnlocked) return;
      if (window.top !== window) {
        showToast('Sound is blocked in this embedded preview. Open the game in its own browser tab to hear sound.', 'info', '🔊');
      } else {
        showToast('Sound is still blocked. Check the device volume and the browser tab mute state. Then tap again.', 'info', '🔊');
      }
    }, 950);
  });

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudEl = document.getElementById('hud');
  const labelEl = document.getElementById('world-labels');
  const inspectBarEl = document.getElementById('inspect-bar');
  const overlayRoot = document.getElementById('overlay-root');
  if (!canvas || !hudEl || !labelEl || !overlayRoot) {
    showFatal('The page is missing required elements.');
    return;
  }
  // v1.39: First Play Guide coach (strict step overlay). Created after the modals below.
  const appEl = document.getElementById('app');
  let tutorialCoach: TutorialCoach | null = null;

  let sceneManager: SceneManager;
  try {
    sceneManager = new SceneManager(canvas);
  } catch (err) {
    showFatal(err instanceof Error ? err.message : 'WebGL could not start on this device.');
    return;
  }
  sceneManager.setReducedMotion(store.state.settings.reducedMotion);

  const roomScene = new RoomScene();
  const cityScene = new CityScene();
  loading.setProgress(56, 'Building the sanctuary…');

  // ---- Real-clock lighting (Arcade Day / Cozy Lamp Night) + 5-dot inspection state ---------
  const INSPECT_DOTS = [
    { id: 'posture', label: 'Posture', icon: '🧍' },
    { id: 'wings', label: 'Wings', icon: '🪽' },
    { id: 'feet', label: 'Feet', icon: '🦶' },
    { id: 'beak', label: 'Beak', icon: '🐦' },
    { id: 'band', label: 'Leg Band', icon: '💍' },
  ];
  let captureDots: Record<string, boolean> = {};
  let isNightNow = false; // v1.31: kept with the lighting so the room coo chorus can skip night without reading the clock every frame
  function applyTimeLighting(): void {
    const l = computeTimeLighting(new Date(), store.state.settings.lockDaylight);
    isNightNow = l.isNight;
    roomScene.applyLighting(l);
    cityScene.applyLighting(l);
    applyWeatherLook();
  }
  /** Wave 3: an aviary weather look applies only in the Outdoor Aviary while the Weather setting is on. */
  function applyWeatherLook(): void {
    const st = store.state;
    const on = st.settings.weatherEnabled && st.activeRoomId === 'aviary_1';
    roomScene.setWeather(on ? st.settings.weatherPreset : null);
  }
  /** Wave 3: pick environment noise and background-music mood for the current view, room, weather and time of day. */
  function applyAudioScene(): void {
    const st = store.state;
    const l = computeTimeLighting(new Date(), st.settings.lockDaylight);
    const ctx: AmbienceContext = {
      view, roomId: currentRoomId(), weatherOn: st.settings.weatherEnabled, weatherPreset: st.settings.weatherPreset,
      isNight: l.isNight, zoneId: st.city?.zoneId,
    };
    audio.setAmbience(ambienceProfileFor(ctx));
    audio.setMusicMood(musicMoodFor(ctx));
  }
  roomScene.setFxReducedMotion(store.state.settings.reducedMotion);
  applyTimeLighting();
  const director = new AIDirector(store);

  overlayRoot.innerHTML = '<div id="modal-root"></div><div id="capture-root"></div><div id="bench-root"></div><div id="fegg-root"></div>';
  const modalRoot = qs<HTMLElement>('#modal-root');
  const captureRoot = qs<HTMLElement>('#capture-root');
  const benchRoot = qs<HTMLElement>('#bench-root');
  const feggRoot = qs<HTMLElement>('#fegg-root');

  // ---- Session state -------------------------------------------------------------------
  let view: ViewMode = 'room';
  let roomTool: RoomTool = 'play';
  let cityTool: CityTool = 'scatter';
  let decor: { binItemId: string | null; selectedUid: string | null; rotation: DecorRotation; trophyId: string | null } = { binItemId: null, selectedUid: null, rotation: 0, trophyId: null };
  // v1.7 drag-to-move: a press that starts on a placed piece can drag it to a new tile.
  let decorDrag: { uid: string; pointerId: number; moved: boolean; grabTx: number; grabTy: number; baseX: number; baseY: number } | null = null;
  let tutorialHidden = false;
  let benchFlow: CareBenchFlow | null = null;
  let feggGame: RotateInspectGame | null = null;
  let captureGame: CaptureTowelGame | null = null;
  let captureState: { birdId: string; phase: CapturePhase; accuracy?: string; note?: string } | null = null;
  let releaseAnimating = false;
  let drawShowing = false;
  let levelGiftShowing = false; // v1.13: a level-up gift card modal is open
  let breadTipPending = false;
  let lastThrowAt = 0;
  let lastScuffleSound = 0;
  let lastSlowAt = 0;
  let lastNarrow = isNarrowLayout();
  let inspectBirdId: string | null = null;
  let cityInspectBirdId: string | null = null;
  let inspectPetReady = true;
  let lastInspectRefresh = 0;
  // v1.31: individual coos — room chorus state and the last close-zoom answer time.
  const roomCooChorus = new RoomCooChorus();
  let lastZoomCooAt = 0;
  let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;

  // Pointer tracking
  let down: { x: number; y: number; t: number; id: number; button: number } | null = null;
  let dragDist = 0;
  let multiTouchGesture = false;
  // v1.6: touch pointers currently down on the canvas (2+ while the city close-up is open = pinch).
  const activeCloseUpTouches = new Set<number>();
  let scatterAim: { startX: number; startZ: number; lastX: number; lastZ: number; radius: number; active: boolean } | null = null;

  // ---- HUD + Modals ---------------------------------------------------------------------
  const hud = new Hud(hudEl, labelEl, store, {
    openRoomPicker: () => modals.openRoomPicker(),
    openWeather: () => modals.openWeather(),
    openStore: (tab) => modals.openStore(tab ?? 'shop'),
    openGuide: () => modals.openGuide(),
    openFirstGuide: () => modals.openFirstGuide(),
    openRoster: () => modals.openRoster(),
    openTrophies: () => modals.openTrophies(),
    pickTrophy: (id) => pickTrophy(id),
    openCooBird: () => {
      const id = store.getCooBirdId();
      if (id) modals.openBird(id);
    },
    openSettings: () => modals.openSettings(),
    openDaily: () => modals.openDaily(),
    openScout: () => modals.openScout(),
    toggleDecorate: () => enterDecorate(),
    exitDecorate: () => exitDecorate(),
    rotateDecor: () => rotateDecor(),
    storeSelectedFurniture: () => storeSelectedFurniture(),
    setCityTool: (tool) => setCityTool(tool),
    zoomIn: () => {
      sceneManager.zoomBy(0.76);
      closeZoomCoo();
    },
    zoomOut: () => sceneManager.zoomBy(1.32),
    headHome: () => headHome(),
    openBaitPicker: () => modals.openBait(),
    onRoomEvent: (chip) => handleRoomEvent(chip),
    onLabel: (label) => handleLabel(label),
    dismissTutorial: () => {
      tutorialHidden = true;
      audio.play('click');
      refreshHud();
    },
  });

  // v1.23 cloud save: optional Facebook sign-in with one save per player (created after modals below).
  let cloud: CloudSaveHandle | null = null;

  const modals = new Modals(modalRoot, store, {
    openBench: (birdId) => openBench(birdId),
    startDecorPlace: (itemId) => enterDecorate(itemId),
    onCityStarted: () => enterCityView(),
    confirmRelease: (birdId) => confirmRelease(birdId),
    confirmAdopt: (birdId, applicantId) => confirmAdopt(birdId, applicantId),
    cloudSignInFacebook: () => { void cloud?.signInWithFacebook(); },
    cloudSyncNow: () => { void cloud?.syncNow(); },
    cloudSignOut: () => { void cloud?.signOut(); },
    refreshAll: () => refreshHud(),
    afterSettings: () => applySettings(),
    afterReset: () => reloadFromState(),
    afterImport: () => reloadFromState(),
    onDrawResolved: () => { drawShowing = false; pumpModalQueues(); },
    onDrawQueued: () => { window.setTimeout(() => maybeShowDraw(), 120); },
    onModalClosed: () => {
      levelGiftShowing = false;
      window.setTimeout(() => pumpModalQueues(), 90);
    },
    onSfx: (name, bias) => audio.play(name, bias),
    testSound: () => {
      const s = store.state.settings;
      if (s.muted) return 'All sound is muted. Turn off "Mute all sound" first.';
      audioUnlock.attempted = true;
      void audio.unlock().then(() => {
        audioUnlock.attempted = false;
        audio.applySettings(store.state.settings);
        if (audio.isUnlocked) audio.play('unlock');
        syncSoundHint();
        // Report what really happened after the short resume window (0.7 s max).
        window.setTimeout(() => {
          const el = document.querySelector<HTMLElement>('[data-sound-status]');
          if (!el || !el.isConnected) return;
          const s2 = store.state.settings;
          const vols = `Music ${Math.round(s2.musicVol * 100)}% · Sound effects ${Math.round(s2.sfxVol * 100)}% · Environment ${Math.round(s2.ambienceVol * 100)}%.`;
          if (audio.isUnlocked) {
            el.textContent = `Sound is running. ${vols} If you still hear nothing, press the volume-up button while the chime plays, then tap Test sound again.`;
          } else if (window.top !== window) {
            el.textContent = `Your browser blocked sound in this embedded preview. Open the game in its own browser tab to hear sound. ${vols}`;
          } else {
            el.textContent = `The browser blocked sound. Tap Test sound again, and check the device volume and tab mute state. ${vols}`;
          }
        }, 850);
      }).catch(() => { audioUnlock.attempted = false; });
      return 'Checking audio now… The result shows below in a moment.';
    },
  });

  // v1.23 cloud save: optional account save. Local saving stays the default; when signed in, every
  // local save is copied to the player's account, and a new device restores the account copy.
  cloud = createCloudSave({
    getState: () => store.state,
    applyCloudState: (state, savedAtMs) => store.adoptCloudSave(state, savedAtMs),
    onStatus: (s) => modals.setCloudStatus(s),
    onNotice: (text, tone) => showToast(text, tone, '☁️'),
    onApplied: () => {
      if (modals.isOpen()) modals.close();
      reloadFromState();
    },
  });
  store.onSaved(() => cloud?.notifySaved());

  // v1.39: the tutorial coach sits above every game panel and blocks taps outside the current step.
  // v1.43: the rest card's Speed Up button spends one Speed Up; the guided 45 s wait ends at once (v1.44: 1 Speed Up = 1 min off).
  if (appEl) {
    tutorialCoach = new TutorialCoach(appEl, resolveTutorialFrame, (birdId) => {
      const res = store.useSpeedUp({ kind: 'birdRecovery', birdId });
      if (!res.ok) {
        showToast(res.error ?? 'Cannot speed that up right now.', 'warn', '⏩');
        return false;
      }
      audio.play('sparkle');
      return true;
    }, () => {
      // v1.47: mid-guide skip from the step card. Same result as the welcome card's Skip: the guide
      // ends for good (step 10, choice 'skip', saved at once) and the whole sanctuary opens.
      const res = store.skipFirstPlayGuide();
      if (!res.ok) {
        showToast(res.error ?? 'Cannot skip the tutorial right now.', 'warn', '🧭');
        return false;
      }
      audio.play('sparkle');
      showToast(res.message ?? 'Tutorial skipped.', 'good', '🧭');
      return true;
    });
  }

  inspectBarEl?.addEventListener('click', (e) => {
    const t = e.target as HTMLElement | null;
    const ib = (): Pigeon | undefined => (inspectBirdId ? store.state.birds.find((b) => b.id === inspectBirdId) : undefined);
    if (t?.closest('[data-inspect-rename]')) {
      const b = ib();
      if (b) { audio.play('click'); renderInspectRename(b); }
      return;
    }
    if (t?.closest('[data-inspect-rename-cancel]')) {
      const b = ib();
      if (b) renderInspectBar(b);
      return;
    }
    if (t?.closest('[data-inspect-rename-save]')) {
      const b = ib();
      const input = inspectBarEl.querySelector<HTMLInputElement>('[data-inspect-rename-input]');
      if (!b) return;
      const res = store.renameBird(b.id, input?.value ?? '');
      if (!res.ok) { showToast(res.error ?? 'Enter a name first.', 'warn', '✏️'); input?.focus(); return; }
      showToast(`Name set to ${b.name}.`, 'good', '📝');
      audio.play('click');
      renderInspectBar(b);
      return;
    }
    const petBtn = t?.closest('[data-inspect-pet]') as HTMLElement | null;
    if (petBtn?.dataset.inspectPet) {
      doInspectPet(petBtn.dataset.inspectPet);
      return;
    }
    const card = t?.closest('[data-inspect-card]') as HTMLElement | null;
    if (card?.dataset.inspectCard) {
      const id = card.dataset.inspectCard;
      stopBirdInspect(true);
      audio.play('click');
      modals.openBird(id);
      return;
    }
    if (t?.closest('[data-inspect-exit]')) stopBirdInspect(false);
  });

  inspectBarEl?.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null;
    if (e.key === 'Enter' && t?.matches('[data-inspect-rename-input]')) {
      e.preventDefault();
      (inspectBarEl.querySelector('[data-inspect-rename-save]') as HTMLButtonElement | null)?.click();
    }
  });

  // ---- Small helpers --------------------------------------------------------------------
  function showFatal(msg: string): void {
    disableAudio();
    loading.hideNow();
    const el = document.getElementById('fatal-error');
    if (!el) return;
    el.hidden = false;
    el.innerHTML = `<div class="fatal-card"><div class="fatal-emoji">🚧</div><h1>The 3D sanctuary could not start</h1><p>${esc(msg)}</p><p>Try reloading, updating your browser, or enabling WebGL / hardware acceleration.</p></div>`;
  }

  function currentRoomId(): RoomZoneId {
    return store.state.activeRoomId;
  }

  function refreshHud(): void {
    hud.setContext({
      view,
      roomTool,
      cityTool,
      decor: { binItemId: decor.binItemId, selectedUid: decor.selectedUid, rotation: decor.rotation, trophyId: decor.trophyId },
      tutorialHidden,
    });
  }

  function applySettings(): void {
    const s = store.state.settings;
    audio.applySettings(s);
    sceneManager.setReducedMotion(s.reducedMotion);
    roomScene.setFxReducedMotion(s.reducedMotion);
    document.body.classList.toggle('reduced-motion', s.reducedMotion);
    applyTimeLighting();
    applyAudioScene();
    syncSoundHint();
    refreshHud();
  }

  function updateParticleScale(): void {
    const scale = Math.min(1700, Math.max(520, window.innerHeight * 1.3));
    roomScene.particles.setViewportScale(scale);
    cityScene.particles.setViewportScale(scale);
  }

  // ---- Labels ---------------------------------------------------------------------------
  function updateLabels(): void {
    if (benchFlow || feggGame || captureState) {
      hud.setLabels([]);
      return;
    }
    const st = store.state;
    if (view === 'city') {
      const labels = cityScene.getLabels(st, null);
      const mapped: HudLabel[] = labels.map((l) => ({
        id: l.id,
        text: l.text,
        sub: l.sub,
        world: l.world,
        tone: l.tone,
        kind: l.action === 'alumni' ? 'alumni' : l.birdId ? 'cityBird' : 'info',
        dataset: { action: l.action ?? '', birdId: l.birdId ?? '' },
      }));
      if (st.city?.breadPile) {
        mapped.push({
          id: 'bread_pile',
          text: '🍞 Bread crowd',
          sub: 'Hides injury tells',
          world: { x: st.city.breadPile.x, y: 0.85, z: st.city.breadPile.z },
          tone: 'warn',
          kind: 'info',
        });
      }
      hud.setLabels(mapped);
    } else {
      const labels = roomScene.getLabels(st, currentRoomId(), roomTool === 'play' && !releaseAnimating && !inspectBirdId);
      const mapped: HudLabel[] = labels.map((l) => ({
        id: l.id,
        text: l.text,
        sub: l.sub,
        world: l.world,
        tone: l.tone,
        kind: l.kind ?? 'info',
        dataset: { labelKind: l.kind ?? '' },
      }));
      hud.setLabels(mapped);
    }
  }

  function handleLabel(label: HudLabel): void {
    const kind = label.kind ?? '';
    const id = label.id;
    audio.play('click');
    if (kind === 'hotspot') {
      if (id === 'hs_bench') openBench();
      else modals.openScout();
      return;
    }
    if (kind === 'bath') {
      doBathTime();
      return;
    }
    if (kind === 'feather') {
      // v1.10: hidden golden feather.
      const res = store.claimGoldenFeather();
      if (res.ok) audio.play('sparkle');
      else if (res.error) showToast(res.error, 'info', '🪶');
      return;
    }
    if (kind === 'alert' && id.startsWith('bowl_')) {
      doBowlAction(id.slice(5));
      return;
    }
    if (kind === 'egg') {
      openFegg(id.replace(/^nest_/, ''));
      return;
    }
    if (kind === 'crate') {
      openCrate(id.replace(/^crate_/, ''));
      return;
    }
    if (kind === 'checkin') {
      openBench(id.replace(/^check_/, ''));
      return;
    }
    if (kind === 'isolate') {
      // Fast in-room outbreak re-triage: 1-tap Isolate -> water course (skips the full Care Bench loop).
      const res = store.isolateInfectedBird(id.replace(/^iso_/, ''));
      if (!res.ok) showToast(res.error ?? 'Cannot isolate that bird right now.', 'warn', '🧺');
      else if (res.message) showToast(res.message, 'good', '🧺');
      audio.play('capture');
      return;
    }
    if (kind === 'recover') {
      const bird = store.state.birds.find((b) => b.id === id.replace(/^recover_/, ''));
      if (bird) showToast(`${bird.name} is resting in the tote. A check-up label appears when the recovery timer ends.`, 'info', '🧺');
      return;
    }
    if (kind === 'alumni') {
      waveAlumni();
      return;
    }
    if (kind === 'cityBird') {
      const birdId = label.dataset?.birdId;
      const bird = store.state.birds.find((b) => b.id === birdId && b.roomId === 'city');
      if (!bird) return;
      if (bird.isAlumni && store.state.city?.alumniBirdId === bird.id && !store.state.city.alumniWaveAwarded) waveAlumni();
      else openCaptureModal(bird);
      return;
    }
  }

  // ---- Room events / bowls / crates / fegg ---------------------------------------------
  function handleRoomEvent(chip: RoomEventChip): void {
    audio.play('click');
    if (chip.kind === 'checkin') openBench(chip.birdId);
    else if (chip.kind === 'outbreak') modals.openOutbreak();
    else if (chip.kind === 'crate' && chip.crateId) openCrate(chip.crateId);
    else if (chip.kind === 'egg' && chip.nestId) openFegg(chip.nestId);
  }

  // v1.6: Bath Time! Tap the pool (or its room label) to call every rescue in the room for a group splash.
  // v1.14: every pool tap makes a splash, even while the pool rests.
  function doBathTime(): void {
    if (view !== 'room') return;
    const pool = store.activeRoom.furniture.find((f) => f.itemId === BATH_TIME_POOL_ID);
    const res = store.startBathTime(store.state.activeRoomId);
    if (!res.ok) {
      if (pool) {
        const [cx, cz] = itemWorldCenter(pool);
        roomScene.splashPool(cx, cz, 0.7);
        audio.play('splash');
      } else {
        audio.play('miss');
      }
      showToast(res.error ?? 'The pool needs a little rest.', 'warn', '💦');
      return;
    }
    if (res.message) showToast(res.message, 'good', '💦');
    audio.play('splash');
    if (pool) {
      const [cx, cz] = itemWorldCenter(pool);
      roomScene.splashPool(cx, cz, 1.2);
      roomScene.startBathTimeFx(cx, cz, BALANCE.BATH_TIME.durationMs);
    }
    // Little wave of splashes as more birds jump in.
    window.setTimeout(() => audio.play('splash'), 1100);
    window.setTimeout(() => audio.play('sparkle'), 1900);
  }

  function doBowlAction(bowlId: string): void {
    if (view !== 'room') return;
    const res = store.bowlAction(bowlId);
    if (!res.ok) {
      showToast(res.error ?? 'That bowl is not here.', 'warn', '⚠️');
      return;
    }
    if (res.message) showToast(res.message, res.bowl?.flagged ? 'warn' : 'info', '🥣');
    // v1.14 room taps: a clean water bowl or the bath bowl splashes when tapped.
    if (res.bowl && !res.bowl.flagged && (res.bowl.kind === 'water' || res.bowl.isBath)) {
      const [bx, bz] = bowlWorldCenter(res.bowl);
      roomScene.splashPool(bx, bz, res.bowl.isBath ? 1 : 0.55);
      audio.play('splash');
    } else if (res.bowl?.isBath) audio.play('splash');
    else audio.play('pour');
  }

  function openCrate(crateId: string): void {
    const res = store.openMysteryCrate(crateId);
    if (!res.ok) {
      showToast(res.error ?? 'Cannot open that crate right now.', 'warn', '🎁');
      return;
    }
    audio.play('crate');
  }

  function waveAlumni(): void {
    const city = store.state.city;
    const id = city?.alumniBirdId;
    if (!id) return;
    const res = store.waveAlumni();
    if (!res.ok) {
      if (res.error && !/already waved/i.test(res.error)) showToast(res.error, 'warn', '👋');
      return;
    }
    director.waveAlumni(id);
    audio.play('coo', 0.1);
  }

  function openFegg(nestId: string): void {
    if (view !== 'room' || feggGame || benchFlow || releaseAnimating) return;
    const nest = store.activeRoom.nests.find((n) => n.id === nestId);
    if (!nest) return;
    if (nest.eggState !== 'incubating') {
      showToast(nest.eggState === 'fegg_cooldown' ? 'This pair is sitting happily on their fegg. No squab will hatch!' : 'Nothing to swap in this nest right now.', 'info', '🥚');
      return;
    }
    modals.close();
    audio.play('open');
    feggRoot.classList.add('open');
    feggRoot.innerHTML = `
      <div class="fegg-scrim"></div>
      <div class="fegg-sheet">
        <div class="fegg-top"><div><div class="modal-kicker">Nest rescue</div><h2>Swap for a Fegg?</h2></div><button type="button" class="icon-btn" data-fegg-close aria-label="Close">✕</button></div>
        <div class="fegg-game" data-fegg-game></div>
      </div>`;
    feggRoot.querySelector('[data-fegg-close]')?.addEventListener('click', (e) => {
      e.preventDefault();
      audio.play('close');
      closeFegg();
    });
    const mount = feggRoot.querySelector<HTMLElement>('[data-fegg-game]')!;
    feggGame = new RotateInspectGame(mount, {
      variant: 'eggSwap',
      reducedMotion: store.state.settings.reducedMotion,
      onSound: (name) => audio.play(name),
      onComplete: () => {
        const res = store.swapEggForFegg(nestId);
        if (!res.ok) showToast(res.error ?? 'Could not swap this egg.', 'warn', '🥚');
        else {
          audio.play('egg');
          const room = store.activeRoom;
          const pos = nestPos(nest, room.nests, room.id);
          roomScene.burst('hearts', pos.x, 0.9, pos.z, 8);
        }
        closeFegg();
      },
    });
  }

  function nestPos(nest: Nest, _nests: Nest[], _roomId: RoomZoneId): { x: number; z: number } {
    // Use the same world approximation as the nest geo; keep in sync with roomScene nest layout.
    void _nests;
    void _roomId;
    // nestVisualPos needs the room; import lazily avoided — compute via cellCenter fallback.
    return { x: nest.x - 4.5, z: nest.y - 4.5 };
  }

  function closeFegg(): void {
    if (feggGame) {
      feggGame.destroy();
      feggGame = null;
    }
    feggRoot.classList.remove('open');
    feggRoot.innerHTML = '';
  }

  // ---- Decor mode -----------------------------------------------------------------------
  function resetDecorSilently(): void {
    decorDrag = null;
    roomScene.clearDecorDrag();
    decor = { binItemId: null, selectedUid: null, rotation: 0, trophyId: null };
    roomTool = 'play';
    roomScene.setDecorateMode(false);
    roomScene.setDecorPreview(false, []);
  }

  function enterDecorate(itemId?: string): void {
    if (view !== 'room' || benchFlow || feggGame || releaseAnimating) return;
    stopBirdInspect(true, false);
    modals.close();
    roomScene.setDecorateMode(true);
    roomTool = 'decorate';
    decorDrag = null;
    decor = { binItemId: itemId ?? null, selectedUid: null, rotation: 0, trophyId: null };
    sceneManager.setControlsEnabled(true);
    sceneManager.setRotateEnabled(false);
    sceneManager.goToPreset(roomPreset('decorate'), 0.5);
    audio.play('open');
    refreshHud();
    updateLabels();
    if (itemId) {
      const def = getCatalogItem(itemId);
      showToast(`Placing ${def?.name ?? 'toy'}: tap a green floor tile. Use ↻ Rotate to turn it.`, 'info', def?.emoji ?? '🧸');
    }
  }

  function exitDecorate(): void {
    if (roomTool !== 'decorate') return;
    resetDecorSilently();
    sceneManager.setControlsEnabled(true);
    sceneManager.setRotateEnabled(true);
    sceneManager.goToPreset(roomPreset('play'), 0.5);
    audio.play('close');
    refreshHud();
    updateLabels();
  }

  function rotateDecor(): void {
    if (roomTool !== 'decorate') return;
    if (decor.selectedUid) {
      const item = store.activeRoom.furniture.find((f) => f.uid === decor.selectedUid);
      if (!item) { decor.selectedUid = null; refreshHud(); return; }
      const nextRot = (((item.rotation + 90) % 360) as DecorRotation);
      const res = store.moveFurniture(item.uid, item.x, item.y, nextRot);
      if (!res.ok) {
        showToast(res.error ?? 'Not enough room to rotate here.', 'warn', '↻');
        return;
      }
      audio.play('rotate');
      refreshHud();
      return;
    }
    if (decor.binItemId) {
      decor.rotation = (((decor.rotation + 90) % 360) as DecorRotation);
      audio.play('rotate');
      refreshHud();
    }
  }

  function storeSelectedFurniture(): void {
    if (!decor.selectedUid) return;
    const res = store.storeFurniture(decor.selectedUid);
    if (!res.ok) {
      showToast(res.error ?? 'Cannot store that piece right now.', 'warn', '📦');
      return;
    }
    audio.play('pickup');
    decor = { binItemId: null, selectedUid: null, rotation: 0, trophyId: null };
    roomScene.setDecorPreview(false, []);
    refreshHud();
  }

  /** v1.11: select (or deselect) an earned award from the Decorate shelf. Next wall-tile tap hangs it. */
  function pickTrophy(id: string): void {
    if (roomTool !== 'decorate' || !id) return;
    if (decor.trophyId === id) {
      decor = { binItemId: null, selectedUid: null, rotation: 0, trophyId: null };
      audio.play('close');
    } else {
      decor = { binItemId: null, selectedUid: null, rotation: 0, trophyId: id };
      audio.play('click');
    }
    roomScene.setDecorPreview(false, []);
    refreshHud();
  }

  function tileFromGround(x: number, y: number): { tx: number; ty: number; gx: number; gz: number } | null {
    const g = sceneManager.pickGround(x, y, 0);
    if (!g) return null;
    const tx = Math.max(0, Math.min(9, Math.round(g.x + 4.5)));
    const ty = Math.max(0, Math.min(9, Math.round(g.z + 4.5)));
    return { tx, ty, gx: g.x, gz: g.z };
  }

  /** v1.7: the anchor tile a dragged piece would land on = its old anchor plus the finger's tile travel. */
  function decorDropTile(x: number, y: number): { tx: number; ty: number } | null {
    if (!decorDrag) return null;
    const t = tileFromGround(x, y);
    if (!t) return null;
    return {
      tx: Math.max(0, Math.min(9, decorDrag.baseX + (t.tx - decorDrag.grabTx))),
      ty: Math.max(0, Math.min(9, decorDrag.baseY + (t.ty - decorDrag.grabTy))),
    };
  }

  function updateDecorPreview(x: number, y: number): void {
    if (view !== 'room' || roomTool !== 'decorate') return;
    const tile = tileFromGround(x, y);
    if (!tile) {
      roomScene.setDecorPreview(false, []);
      return;
    }
    const st = store.state;
    const roomId = currentRoomId();
    if (decor.binItemId) {
      const fp = footprintFor(decor.binItemId, decor.rotation);
      const check = canPlaceFurniture(st, roomId, decor.binItemId, tile.tx, tile.ty, decor.rotation);
      const entry = hideoutEntryTile(decor.binItemId, tile.tx, tile.ty, decor.rotation);
      roomScene.setDecorPreview(check.ok, cellsForFootprint(tile.tx, tile.ty, fp.w, fp.d), entry ? { tx: entry[0], ty: entry[1], rotation: decor.rotation } : undefined);
    } else if (decor.selectedUid) {
      const item = store.activeRoom.furniture.find((f) => f.uid === decor.selectedUid);
      if (!item) return;
      const fp = footprintFor(item.itemId, item.rotation);
      const dragging = !!decorDrag && decorDrag.moved && decorDrag.uid === item.uid;
      const drop = dragging ? decorDropTile(x, y) : null;
      const tx = drop ? drop.tx : tile.tx;
      const ty = drop ? drop.ty : tile.ty;
      const check = canMoveFurniture(st, roomId, item.uid, tx, ty, item.rotation);
      const entry = hideoutEntryTile(item.itemId, tx, ty, item.rotation);
      roomScene.setDecorPreview(check.ok, cellsForFootprint(tx, ty, fp.w, fp.d), entry ? { tx: entry[0], ty: entry[1], rotation: item.rotation } : undefined);
      if (dragging) roomScene.setDecorDrag(item.uid, spanCenter(tx, fp.w), spanCenter(ty, fp.d), check.ok);
    } else {
      roomScene.setDecorPreview(false, []);
      roomScene.clearDecorDrag();
    }
  }

  /** Nearest decorate hit: the first hit on the ray decides between a placed piece (uid) and a wall grid tile. */
  function decoratePick(x: number, y: number): { wallHit: { wall: 'back' | 'left'; col: number; row: number } | null; uid: string | null; trophyUid: string | null } {
    const allowWallTiles = currentRoomId() !== 'aviary_1'; // the aviary is fully screened: no window cuts there
    for (const hit of sceneManager.pickAll(x, y)) {
      // v1.11: hung trophy plaques sit in front of the wall grid so a tap can pick them up.
      const tu = SceneManager.ancestorData(hit, 'trophyUid');
      if (typeof tu === 'string') return { wallHit: null, uid: null, trophyUid: tu };
      const wt = SceneManager.ancestorData(hit, 'wallTile');
      if (wt && typeof wt === 'object' && allowWallTiles) return { wallHit: wt as { wall: 'back' | 'left'; col: number; row: number }, uid: null, trophyUid: null };
      const u = SceneManager.ancestorData(hit, 'uid');
      if (typeof u === 'string') return { wallHit: null, uid: u, trophyUid: null };
    }
    return { wallHit: null, uid: null, trophyUid: null };
  }

  function handleDecorateTap(x: number, y: number, wallHit: { wall: 'back' | 'left'; col: number; row: number } | null, uid: string | null, trophyUid: string | null = null): void {
    const st = store.state;
    const roomId = currentRoomId();
    // v1.39: guided steps only accept the guided action: placing a starter item takes a floor tile,
    // and cutting the free first window takes a wall tile.
    const gStep = guideStepNow();
    if (gStep === 0 && decor.binItemId && (wallHit || trophyUid)) return;
    if (gStep === 2 && !wallHit) return;
    // Tapping a hung plaque takes it down; it stays selected so the next wall tap hangs it again.
    if (trophyUid && !decor.binItemId && !decor.selectedUid) {
      const res = store.takeDownTrophy(trophyUid);
      if (!res.ok) {
        showToast(res.error ?? 'Cannot take that award down.', 'warn', '🏆');
        return;
      }
      audio.play('pickup');
      decor = { binItemId: null, selectedUid: null, rotation: 0, trophyId: res.achievementId ?? null };
      refreshHud();
      return;
    }
    if (wallHit) {
      if (decor.trophyId) {
        const res = store.hangTrophy(decor.trophyId, wallHit.wall, wallHit.col, wallHit.row);
        if (!res.ok) {
          showToast(res.error ?? 'Cannot hang that award there.', 'warn', '🏆');
          audio.play('close');
          return;
        }
        audio.play('window');
        decor.trophyId = null;
        refreshHud();
        return;
      }
      const res = store.toggleWindow(wallHit.wall, wallHit.col, wallHit.row);
      if (!res.ok) showToast(res.error ?? 'Cannot change that window tile.', 'warn', '🪟');
      else if (res.message) showToast(res.message, 'good', res.added ? '🪟' : '🔒');
      audio.play(res.added ? 'window' : 'close');
      return;
    }
    const tile = tileFromGround(x, y);
    if (!tile) return;
    if (decor.binItemId) {
      const res = store.placeFurnitureFromBin(decor.binItemId, tile.tx, tile.ty, decor.rotation);
      if (!res.ok) {
        showToast(res.error ?? 'It does not fit there.', 'warn', '📐');
        roomScene.setDecorPreview(false, []);
        return;
      }
      audio.play('place');
      const left = store.state.toyBin.find((t) => t.itemId === decor.binItemId && t.qty > 0);
      if (!left) decor.binItemId = null;
      refreshHud();
      return;
    }
    if (decor.selectedUid) {
      const item = store.activeRoom.furniture.find((f) => f.uid === decor.selectedUid);
      if (!item) { decor.selectedUid = null; return; }
      const res = store.moveFurniture(decor.selectedUid, tile.tx, tile.ty, item.rotation);
      if (!res.ok) {
        showToast(res.error ?? 'It does not fit there.', 'warn', '📐');
        return;
      }
      audio.play('place');
      refreshHud();
      return;
    }
    if (uid) {
      const item = store.activeRoom.furniture.find((f) => f.uid === uid);
      if (item) {
        decor = { binItemId: null, selectedUid: uid, rotation: item.rotation, trophyId: null };
        audio.play('click');
        refreshHud();
      }
    }
  }

  // ---- Bench flow ----------------------------------------------------------------------
  function openBench(birdId?: string): void {
    if (view !== 'room' || benchFlow || feggGame || releaseAnimating) return;
    stopBirdInspect(true, false);
    // Bright inspection fill light keeps injury cues readable at any hour.
    roomScene.setInspectionFill(true);
    const st = store.state;
    const room = store.activeRoom;
    const now = store.now();
    const scope = (b: Pigeon): boolean =>
      b.roomId === room.id || b.homeRoomId === room.id || b.qRoomId === room.id || (String(b.roomId).startsWith('quarantine_') && (b.qRoomId ?? b.homeRoomId) === room.id);
    let chosen: Pigeon | undefined = birdId ? st.birds.find((b) => b.id === birdId) : undefined;
    if (!chosen) chosen = pickBenchCandidate(st.birds, scope, now);
    if (!chosen) {
      showToast('The Care Bench is ready. No birds need triage or a check-in right now.', 'info', '🏥');
      return;
    }
    if (chosen.roomId === 'city') {
      showToast('Bring birds home from the Park Plaza before using the Care Bench.', 'info', '🏥');
      return;
    }
    modals.close();
    closeCapture();
    closeFegg();
    if (roomTool === 'decorate') resetDecorSilently();
    audio.play('open');
    hudEl!.classList.add('hud-hidden');
    labelEl!.classList.add('hud-hidden');
    hud.setLabels([]);
    sceneManager.setControlsEnabled(true);
    sceneManager.setRotateEnabled(true);
    // Lift the 3D bench into the top strip of the screen so the bottom sheet never hides the bird.
    sceneManager.setViewShift(isNarrowLayout() ? 0.26 : 0.24);
    sceneManager.goToPreset(roomPreset('bench'), 0.55);
    benchRoot.classList.add('open');
    benchFlow = new CareBenchFlow(
      benchRoot,
      {
        store,
        scene: roomScene,
        audio,
        reducedMotion: store.state.settings.reducedMotion,
        onClose: () => closeBench(),
      },
      chosen.id,
    );
  }

  function closeBench(): void {
    benchFlow = null;
    roomScene.setInspectionFill(false);
    benchRoot.classList.remove('open');
    benchRoot.innerHTML = '';
    sceneManager.setViewShift(0);
    hudEl!.classList.remove('hud-hidden');
    labelEl!.classList.remove('hud-hidden');
    if (view === 'room' && !releaseAnimating) {
      sceneManager.goToPreset(roomPreset(roomTool === 'decorate' ? 'decorate' : 'play'), 0.5);
      sceneManager.setControlsEnabled(true);
      sceneManager.setRotateEnabled(roomTool !== 'decorate');
      roomScene.sync(store.state, currentRoomId());
    }
    audio.play('close');
    refreshHud();
    updateLabels();
    window.setTimeout(() => maybeShowDraw(), 120);
  }

  // ---- Release --------------------------------------------------------------------------
  function confirmRelease(birdId: string): void {
    if (view !== 'room' || releaseAnimating) return;
    const bird = store.state.birds.find((b) => b.id === birdId);
    if (!bird) return;
    const elig = releaseEligibility(store.state, birdId);
    if (!elig.eligible) {
      showToast(releaseBlockedMessage(elig.reasons, { birdName: bird.name, mateName: elig.mateName }), 'warn', '🕊️');
      return;
    }
    modals.close();
    stopBirdInspect(true, false);
    closeCapture();
    if (roomTool === 'decorate') exitDecorate();
    releaseAnimating = true;
    hudEl!.classList.add('hud-hidden');
    audio.play('release');
    const snap: Pigeon = JSON.parse(JSON.stringify(bird)) as Pigeon;
    // v1.17: a bonded pair flies out together: the mate follows just behind the first bird.
    const mate = elig.pairReady && elig.mateId ? store.state.birds.find((b) => b.id === elig.mateId) ?? null : null;
    const mateSnap: Pigeon | null = mate ? (JSON.parse(JSON.stringify(mate)) as Pigeon) : null;
    const reduced = store.state.settings.reducedMotion;
    const res = store.releaseWildBird(birdId);
    if (!res.ok) {
      releaseAnimating = false;
      hudEl!.classList.remove('hud-hidden');
      showToast(res.error ?? 'Could not release this bird.', 'warn', '🕊️');
      return;
    }
    showToast(res.message ?? `${snap.name} flies free!`, 'good', '🕊️');
    // v1.22 release flight: take-off loop with feather sparkles, out the window, then a moment in the sky.
    // A tap anywhere skips the flight at once, so a busy player never waits.
    let settled = false;
    let followTimer = 0;
    let finishTimer = 0;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      window.removeEventListener('pointerdown', skip, true);
      window.clearTimeout(followTimer);
      window.clearTimeout(finishTimer);
      releaseAnimating = false;
      hudEl!.classList.remove('hud-hidden');
      if (view === 'room') roomScene.sync(store.state, currentRoomId());
      refreshHud();
      updateLabels();
      maybeShowDraw();
    };
    const skip = (): void => {
      if (settled) return;
      roomScene.skipRelease();
      finish();
    };
    window.addEventListener('pointerdown', skip, true);
    const stagger = reduced ? RELEASE_FLIGHT.reducedPairStaggerSec : RELEASE_FLIGHT.pairStaggerSec;
    void roomScene.playRelease(snap, reduced);
    if (mateSnap) {
      const follow = mateSnap;
      followTimer = window.setTimeout(() => {
        if (!settled && view === 'room') void roomScene.playRelease(follow, reduced);
      }, stagger * 1000);
    }
    finishTimer = window.setTimeout(finish, releaseFlightSeconds(reduced, !!mateSnap) * 1000 + 180);
  }

  // ---- Adoption goodbye (v1.21) ----------------------------------------------------------
  /** v1.21: adopt a Sanctuary Resident, play the goodbye cutscene (one lap, land on the new owner's picture, drop a heart), then show the thank-you card. */
  function confirmAdopt(birdId: string, applicantId: string): void {
    const st = store.state;
    const bird = st.birds.find((b) => b.id === birdId);
    if (!bird) return;
    const elig = adoptionEligibility(st, birdId);
    if (!elig.eligible) {
      showToast(adoptionBlockedMessage(elig.reasons), 'warn', '🏡');
      return;
    }
    const mate = elig.bondedMateId ? st.birds.find((b) => b.id === elig.bondedMateId) ?? null : null;
    const applicant = adoptionApplicantsFor(bird, mate, dayKey(store.now())).find((a) => a.id === applicantId);
    if (!applicant) return;
    const birdSnap: Pigeon = JSON.parse(JSON.stringify(bird)) as Pigeon;
    const mateSnap: Pigeon | null = mate ? (JSON.parse(JSON.stringify(mate)) as Pigeon) : null;
    const res = store.adoptSanctuaryBird(birdId, applicantId);
    if (!res.ok) {
      showToast(res.error ?? 'That applicant is not the right match.', 'warn', '🏡');
      return;
    }
    if (modals.isOpen()) modals.close();
    audio.play('success');
    const thanks: AdoptThanks = {
      birdName: birdSnap.name,
      birdMorph: birdSnap.morph,
      mateName: mateSnap?.name ?? null,
      mateMorph: mateSnap?.morph ?? null,
      applicant,
      rp: res.rp ?? 0,
      xp: res.xp ?? 0,
    };
    if (view !== 'room') {
      audio.play('heart');
      modals.openAdoptThanks(thanks);
      return;
    }
    // Adoption goodbye cutscene: one happy lap, land on the new owner's picture, drop a heart.
    if (roomTool === 'decorate') exitDecorate();
    stopBirdInspect(true, false);
    closeCapture();
    releaseAnimating = true;
    hudEl!.classList.add('hud-hidden');
    audio.play('chirp');
    const reduced = st.settings.reducedMotion;
    let settled = false;
    let safety = 0;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      window.removeEventListener('pointerdown', skip, true);
      window.clearTimeout(safety);
      releaseAnimating = false;
      hudEl!.classList.remove('hud-hidden');
      if (view === 'room') roomScene.sync(store.state, currentRoomId());
      refreshHud();
      updateLabels();
      audio.play('heart');
      modals.openAdoptThanks(thanks);
    };
    const skip = (): void => {
      if (settled) return;
      roomScene.skipAdoptGoodbye();
      finish();
    };
    // A tap anywhere skips the goodbye and jumps straight to the thank-you card.
    window.addEventListener('pointerdown', skip, true);
    safety = window.setTimeout(() => { roomScene.skipAdoptGoodbye(); finish(); }, reduced ? 1800 : 5200);
    void roomScene.playAdoptGoodbye(birdSnap, { name: applicant.name, emoji: applicant.emoji }, reduced).then(finish);
  }

  // ---- City capture sheet ---------------------------------------------------------------
  /** v1.6: fade the HUD away while the city close-up is open, so the whole upper screen takes touch orbit and pinch. */
  function setCloseUpHudFaded(faded: boolean): void {
    hudEl?.classList.toggle('hud-fade', faded);
    labelEl?.classList.toggle('hud-fade', faded);
    if (faded) hudEl?.setAttribute('aria-hidden', 'true');
    else hudEl?.removeAttribute('aria-hidden');
  }

  /** v1.6: while two fingers pinch the close-up view, fade the sheet and hint away so the player sees the whole bird. */
  function syncCloseUpPinchFade(): void {
    captureRoot.classList.toggle('zooming', !!captureState && activeCloseUpTouches.size >= 2);
  }

  function closeCapture(restoreCamera = true): void {
    if (captureGame) {
      captureGame.destroy();
      captureGame = null;
    }
    captureRoot.classList.remove('open', 'zooming');
    captureRoot.innerHTML = '';
    activeCloseUpTouches.clear();
    captureState = null;
    setCloseUpHudFaded(false);
    stopCityInspect(restoreCamera);
    updateLabels();
  }

  /** Leave the city close-up: put the city camera limits back and glide to the plaza overview. */
  function stopCityInspect(restoreCamera = true): void {
    if (!cityInspectBirdId) return;
    cityInspectBirdId = null;
    sceneManager.endInspect();
    sceneManager.setViewShift(0);
    if (restoreCamera && view === 'city') {
      sceneManager.setRotateEnabled(cityTool === 'orbit');
      void sceneManager.goToPreset(cityPreset(), 0.45);
    }
  }

  /** Tapping a feral outside: glide the camera close and let the player orbit around it. */
  function beginCityInspect(bird: Pigeon): void {
    const pos = cityScene.getBirdWorldPos(bird.id) ?? { x: bird.pos[0], y: bird.pos[1] + 0.55, z: bird.pos[2] };
    cityInspectBirdId = bird.id;
    cityScene.hideAim();
    scatterAim = null;
    sceneManager.setControlsEnabled(true);
    sceneManager.setRotateEnabled(true);
    void sceneManager.beginInspect(pos, { distance: 2.05, height: 0.62, duration: 0.6, maxDistance: 5.5, bounds: CITY_INSPECT_BOUNDS });
    // v1.31: the feral answers the close-up with its own short coo.
    audio.birdCoo(birdVoice(bird), { short: true, delayMs: 320 });
    // v1.24: leaning in close makes nearby city birds hop a step back (never the tapped bird or tame event-release birds).
    if (view === 'city') director.startleCityBirds(bird.pos[0], bird.pos[2], 1.8, bird.id);
  }

  /** Lift the 3D close-up so the feral sits in the open area above the info sheet, and park the orbit hint just above the sheet. */
  function updateCaptureViewShift(): void {
    if (!captureState) { sceneManager.setViewShift(0); return; }
    const sheet = captureRoot.querySelector<HTMLElement>('.capture-sheet');
    const hintEl = captureRoot.querySelector<HTMLElement>('.capture-orbit-hint');
    const vh = window.innerHeight || 1;
    const sheetH = sheet ? Math.min(sheet.offsetHeight, vh * 0.82) : 0;
    // The HUD fades out in the close-up, so the open strip starts at the top of the screen.
    const topSafe = Math.min(30, vh * 0.06);
    const openBottom = vh - sheetH;
    const centerY = openBottom > topSafe + 60 ? (topSafe + openBottom) / 2 : topSafe + 30;
    const frac = Math.max(0, Math.min(0.42, (vh / 2 - centerY) / vh));
    sceneManager.setViewShift(frac);
    if (sheet && hintEl) hintEl.style.bottom = `${Math.max(8, vh - sheet.offsetTop + 8)}px`;
  }

  function openCaptureModal(bird: Pigeon): void {
    if (view !== 'city' || benchFlow || feggGame || releaseAnimating) return;
    if (!store.state.city) return;
    if (captureState?.birdId === bird.id) return;
    modals.close();
    captureState = { birdId: bird.id, phase: 'intro' };
    captureDots = {};
    audio.play('open');
    beginCityInspect(bird);
    renderCapture();
  }

  function captureIsCrowded(bird: Pigeon): boolean {
    const bp = store.state.city?.breadPile;
    if (!bp) return false;
    return Math.hypot(bird.pos[0] - bp.x, bird.pos[2] - bp.z) < bp.radius + 1.35;
  }

  function renderCapture(): void {
    if (!captureState) return;
    const st = store.state;
    const city = st.city;
    const bird = st.birds.find((b) => b.id === captureState!.birdId && b.roomId === 'city');
    if (!bird || !city) {
      closeCapture();
      return;
    }
    const cs = captureState;
    const a = AILMENTS[bird.ailment];
    const crowded = captureIsCrowded(bird);
    const portrait = birdPortrait(bird.morph, { className: 'cap-portrait' });
    const head = `
      <div class="cap-head">
        ${portrait}
        <div class="cap-head-text">
          <div class="cap-kicker">${city.retryLedgeByBird[bird.id] != null ? 'Second chance · gentle try' : !st.firstTripDone && bird.ailment === 'stringfoot' ? 'Stringfoot spotted!' : `${cityZoneDef(city.zoneId).emoji} ${esc(cityZoneDef(city.zoneId).name)} close-up`}</div>
          <h2>${esc(bird.name)}</h2>
          <div class="cap-sub">${esc(morphName(bird.morph))} · ${esc(ATTITUDES[bird.attitude]?.name ?? bird.attitude)} · ${bird.weightGrams} g</div>
        </div>
      </div>`;
    let body = '';
    if (cs.phase === 'intro') {
      const tell = crowded
        ? `<div class="cap-tell warn"><strong>🍞 Bread crowd!</strong> A dense crowd is hiding this bird’s tells. Scatter real seed away from the bread, or watch closely for a drooping wing or lifted foot.</div>`
        : bird.ailment === 'none'
          ? `<div class="cap-tell good"><strong>✨ Looks healthy</strong> ${esc(AILMENTS.none.cityTell)}</div>`
          : `<div class="cap-tell warn"><strong>${a.emoji} ${esc(a.name)} tell:</strong> ${esc(a.cityTell)}</div>`;
      const healthy = bird.ailment === 'none' && !bird.isContagious;
      const scans = city.scannedHealthyIds.length;
      const allDots = INSPECT_DOTS.every((d) => captureDots[d.id]);
      const dotsHtml = `
        <div class="cap-dots-box">
          <div class="cap-dots-title">5-dot check — tap each dot as you look that area over</div>
          <div class="cap-dots" role="group" aria-label="5-dot inspection checklist">
            ${INSPECT_DOTS.map((d) => `<button type="button" class="cap-dot${captureDots[d.id] ? ' on' : ''}" data-cap-dot="${d.id}" aria-pressed="${captureDots[d.id] ? 'true' : 'false'}"><span class="cap-dot-icon">${d.icon}</span><span class="cap-dot-label">${d.label}</span><span class="cap-dot-mark">✓</span></button>`).join('')}
          </div>
        </div>`;
      body = `
        ${tell}
        ${dotsHtml}
        <div class="cap-note">🧺 Our towel drop is soft and never hurts a bird. Calm birds give a wider green zone — favorite snacks help!</div>
        <div class="cap-actions">
          ${healthy ? `<button type="button" class="btn btn-primary btn-big btn-full" data-cap-scan ${allDots ? '' : 'disabled'}>${allDots ? '🔎 Mark Healthy (no catch)' : '🔎 Mark Healthy — finish the 5-dot check'} <small>${scans}/${BALANCE.OBSERVATION_HEALTHY_SCANS} scanned</small></button>
            <button type="button" class="btn btn-ghost btn-full" data-cap-start>Gentle towel drop anyway</button>`
            : `<button type="button" class="btn btn-primary btn-big btn-full" data-cap-start>🧺 Start gentle towel capture</button>
               <button type="button" class="btn btn-ghost btn-full" data-cap-close>Step back</button>`}
        </div>`;
    } else if (cs.phase === 'game') {
      body = `<div class="cap-game" data-cap-game></div>`;
    } else if (cs.phase === 'swap') {
      const rows = city.carrier.map((id) => {
        const cb = st.birds.find((b) => b.id === id);
        if (!cb) return '';
        return `<button type="button" class="carrier-choice" data-cap-swap="${cb.id}"><span>${birdPortrait(cb.morph, { emoji: true })}</span><span><strong>${esc(cb.name)}</strong><small>${esc(morphName(cb.morph))} · ${esc(AILMENTS[cb.ailment].shortName)}</small></span><span class="go">Swap out ›</span></button>`;
      }).join('');
      body = `
        <div class="cap-tell warn"><strong>🧺 Carrier full!</strong> Swap out a bird below to make room for ${esc(bird.name)}, or head home with your current rescues.</div>
        <div class="carrier-choices">${rows}</div>
        <button type="button" class="btn btn-ghost btn-full" data-cap-close>Keep current carrier</button>`;
    } else if (cs.phase === 'allclear') {
      body = `<div class="cap-allclear"><div class="allclear-emoji">🌈</div><h3>All Clear! Back to the flock.</h3><p>${esc(bird.name)} is healthy — no rescue needed. What a lovely Observation Walk!</p></div>`;
    } else {
      body = `<div class="cap-allclear"><div class="outcome-emoji">✅</div><h3>${cs.note ?? 'Gentle drop!'}</h3><p>${esc(city.carrier.length ? `${city.carrier.length}/${store.getCarrierCapacity()} birds safe in the carrier.` : 'Nice and gentle.')}</p></div>`;
    }
    captureRoot.classList.add('open');
    setCloseUpHudFaded(true);
    captureRoot.innerHTML = `
      <div class="capture-scrim" aria-hidden="true"></div>
      <div class="capture-orbit-hint" aria-hidden="true">👆 Drag to orbit · pinch to zoom</div>
      <div class="capture-sheet">
        <button type="button" class="icon-btn cap-close" data-cap-close aria-label="Close">✕</button>
        ${head}
        <div class="cap-body">${body}</div>
      </div>`;
    captureRoot.querySelectorAll<HTMLElement>('[data-cap-close]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        if (captureState?.phase === 'game') return;
        audio.play('close');
        closeCapture();
      });
    });
    const scanBtn = captureRoot.querySelector<HTMLElement>('[data-cap-scan]');
    scanBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      const res = store.scanHealthyBird(bird.id);
      if (!res.ok) {
        showToast(res.error ?? 'Cannot scan this bird.', 'warn', '🔎');
        return;
      }
      audio.play('sparkle');
      closeCapture();
    });
    // 5-dot checklist: each dot toggles on tap; Mark Healthy unlocks when all five are checked.
    captureRoot.querySelectorAll<HTMLElement>('[data-cap-dot]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const dotId = el.dataset.capDot!;
        captureDots[dotId] = !captureDots[dotId];
        el.classList.toggle('on', captureDots[dotId]);
        el.setAttribute('aria-pressed', captureDots[dotId] ? 'true' : 'false');
        audio.play('toggle');
        const all = INSPECT_DOTS.every((d) => captureDots[d.id]);
        const btn = captureRoot.querySelector<HTMLButtonElement>('[data-cap-scan]');
        if (btn) {
          btn.disabled = !all;
          const count = city.scannedHealthyIds.length;
          btn.innerHTML = all
            ? `🔎 Mark Healthy (no catch) <small>${count}/${BALANCE.OBSERVATION_HEALTHY_SCANS} scanned</small>`
            : '🔎 Mark Healthy — finish the 5-dot check';
        }
      });
    });
    captureRoot.querySelector('[data-cap-start]')?.addEventListener('click', (e) => {
      e.preventDefault();
      startCaptureGame();
    });
    captureRoot.querySelectorAll<HTMLElement>('[data-cap-swap]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const oldId = el.dataset.capSwap!;
        const res = store.finishCityCapture(bird.id, true, oldId);
        if (!res.ok) {
          showToast(res.error ?? 'Cannot swap right now.', 'warn', '⚠️');
          return;
        }
        audio.play('capture');
        showToast(res.message ?? `${bird.name} is safe in the carrier!`, 'good', '🧺');
        closeCapture();
      });
    });
    if (cs.phase === 'game') startCaptureGame(true);
    // Measure after the body (and the towel game) is mounted so the 3D close-up sits above the full sheet.
    updateCaptureViewShift();
  }

  function startCaptureGame(keepPhase = false): void {
    if (!captureState) return;
    const st = store.state;
    const city = st.city;
    const bird = st.birds.find((b) => b.id === captureState!.birdId);
    if (!bird || !city) return;
    if (!keepPhase) {
      captureState.phase = 'game';
      renderCapture();
      return;
    }
    const mount = captureRoot.querySelector<HTMLElement>('[data-cap-game]');
    if (!mount) return;
    if (captureGame) {
      captureGame.destroy();
      captureGame = null;
    }
    const fav = FOODS[bird.favFood];
    const food = FOODS[city.selectedFood];
    const matchingBait = bird.baitProfile === 'standard' || (bird.baitProfile === 'fancy' && city.selectedFood === 'maple_peas') || (bird.baitProfile === 'shy' && city.selectedFood === 'safflower') || (bird.baitProfile === 'bold_rare' && city.selectedFood === 'peanuts');
    const erCalm = bird.ailment === 'event_release_domestic' || bird.ailment === 'event_painted' || bird.origin === 'event_release' ? 18 : 0;
    const calm = Math.max(15, Math.min(95, 30 + (matchingBait ? BALANCE.CAPTURE.matchingBaitCalm : BALANCE.CAPTURE.otherBaitCalm) + Math.min(20, bird.trust * 0.2) + (!st.firstTripDone ? 12 : 0) + erCalm));
    captureGame = new CaptureTowelGame(mount, {
      cycleSec: BALANCE.CAPTURE.ringCycleSec,
      baseHalfWidth: BALANCE.CAPTURE.baseHalfWidth,
      favoriteBonusHalfWidth: BALANCE.CAPTURE.favoriteBonusHalfWidth,
      perfectHalfWidth: BALANCE.CAPTURE.perfectHalfWidth,
      calm,
      favoriteName: fav.shortName,
      foodName: food.shortName,
      canOfferFavorite: (st.pantry[bird.favFood] ?? 0) > 0,
      reducedMotion: st.settings.reducedMotion,
      onTreat: () => {
        if ((store.state.pantry[bird.favFood] ?? 0) > 0) {
          store.state.pantry[bird.favFood] -= 1;
          store.emitChange('treat');
        }
      },
      onSound: (name) => audio.play(name),
      onResult: (success, accuracy) => handleCaptureResult(bird.id, success, accuracy),
    });
  }

  function handleCaptureResult(birdId: string, success: boolean, accuracy: 'perfect' | 'good' | 'miss'): void {
    if (captureGame) {
      captureGame.destroy();
      captureGame = null;
    }
    const before = store.state.birds.find((b) => b.id === birdId);
    const name = before?.name ?? 'Bird';
    const res = store.finishCityCapture(birdId, success);
    if (res.result === 'carrier_full') {
      if (captureState) {
        captureState.phase = 'swap';
        renderCapture();
      }
      return;
    }
    if (!res.ok) {
      showToast(res.error ?? 'Could not complete the capture.', 'warn', '⚠️');
      closeCapture();
      return;
    }
    if (res.result === 'captured') {
      audio.play(accuracy === 'perfect' ? 'tada' : 'capture');
      showToast(`${accuracy === 'perfect' ? 'Perfect drop! ' : ''}${res.message ?? `${name} is safe in the carrier!`}`, 'good', '🧺');
      closeCapture();
    } else if (res.result === 'all_clear') {
      audio.play('coo');
      const pos = cityScene.getBirdWorldPos(birdId);
      if (pos) cityScene.burst('hearts', pos.x, pos.y + 0.2, pos.z, 8);
      if (captureState) {
        captureState.phase = 'allclear';
        renderCapture();
        window.setTimeout(() => {
          if (captureState?.phase === 'allclear') closeCapture();
        }, 1500);
      }
    } else if (res.result === 'miss') {
      showToast(res.message ?? `Almost! ${name} hopped to a ledge for another gentle try.`, 'info', '💨');
      const pos = cityScene.getBirdWorldPos(birdId);
      if (pos) cityScene.burst('feathers', pos.x, pos.y + 0.2, pos.z, 6);
      closeCapture();
    } else {
      showToast(res.message ?? 'Fluttered back to the flock.', 'info', '💨');
      closeCapture();
    }
  }

  // ---- City switching -------------------------------------------------------------------
  function setCityTool(tool: CityTool): void {
    if (view !== 'city') return;
    cityTool = tool;
    audio.play('toggle');
    sceneManager.setRotateEnabled(tool === 'orbit');
    if (tool === 'orbit') cityScene.hideAim();
    refreshHud();
  }

  function enterCityView(): void {
    stopBirdInspect(true, false);
    closeBenchIfAny();
    closeCapture(false);
    closeFegg();
    modals.close();
    if (roomTool === 'decorate') resetDecorSilently();
    view = 'city';
    cityTool = 'scatter';
    director.setMode('city');
    sceneManager.setScene(cityScene.scene, cityPreset(), true);
    sceneManager.setControlsEnabled(true);
    sceneManager.setRotateEnabled(false);
    cityScene.applyZone(store.state.city?.zoneId ?? 'park_plaza');
    cityScene.syncBirds(store.state.birds, store.state);
    cityScene.syncPiles(store.state.city);
    cityScene.hideAim();
    scatterAim = null;
    audio.play('open');
    applyAudioScene();
    refreshHud();
    updateLabels();
  }

  function enterRoomView(): void {
    stopBirdInspect(true, false);
    closeCapture(false);
    closeFegg();
    view = 'room';
    roomTool = 'play';
    decor = { binItemId: null, selectedUid: null, rotation: 0, trophyId: null };
    director.setMode('room');
    director.onEnterRoom(currentRoomId());
    roomScene.setDecorateMode(false);
    roomScene.sync(store.state, currentRoomId());
    sceneManager.setScene(roomScene.scene, roomPreset('play'), true);
    sceneManager.setControlsEnabled(true);
    sceneManager.setRotateEnabled(true);
    applyAudioScene();
    refreshHud();
    updateLabels();
  }

  function closeBenchIfAny(): void {
    if (benchFlow) {
      benchFlow.destroy();
      closeBench();
    }
  }

  function headHome(): void {
    if (view !== 'city') return;
    if (captureGame) return;
    const res = store.returnToRoomFromCity();
    if (!res.ok) {
      showToast(res.error ?? 'Cannot head home yet.', 'warn', '🏠');
      return;
    }
    audio.play('close');
    enterRoomView();
    triggerFlockGreeting();
    window.setTimeout(() => {
      const admitted = res.admittedIds ?? [];
      if (admitted.length > 0) {
        const first = store.state.birds.find((b) => b.id === admitted[0]);
        if (first) {
          showToast(`${admitted.length} bird${admitted.length > 1 ? 's' : ''} at the Care Bench. Tap ${first.name} or the bench to start triage!`, 'info', '🏥');
        }
      }
    }, 350);
  }

  // v1.10 greeting on return: when you come home from the city, the flock hops and flutters a welcome by the door.
  function triggerFlockGreeting(): void {
    if (store.state.settings.reducedMotion) return;
    window.setTimeout(() => {
      if (view !== 'room') return;
      const roomId = currentRoomId();
      const greeters = store.state.birds
        .filter((b) => b.roomId === roomId && b.lifeStage !== 'egg' && !b.pendingTriage)
        .slice(0, 6);
      greeters.forEach((b, i) => {
        window.setTimeout(() => {
          if (view === 'room') roomScene.funBird(b.id, 'rename', b.attitude);
        }, i * 130);
      });
      roomScene.burst('hearts', 3.7, 1.5, -3.6, 8);
      roomScene.burst('feathers', 3.3, 1.2, -3.2, 6);
      audio.play('chirp');
    }, 420);
  }

  // ---- Full reload / reset / import -----------------------------------------------------
  function reloadFromState(): void {
    closeBenchIfAny();
    closeCapture(false);
    closeFegg();
    scatterAim = null;
    if (cityScene) cityScene.hideAim();
    applySettings();
    if (store.state.city) {
      enterCityView();
    } else {
      enterRoomView();
    }
    refreshHud();
    updateLabels();
  }

  // ---- Draw queue / bread tip -----------------------------------------------------------
  function maybeShowDraw(): void {
    if (drawShowing || releaseAnimating || benchFlow || feggGame || captureState) return;
    if (modals.currentKind !== 'none' && modals.currentKind !== 'draw') return;
    const q = store.state.pendingDrawQueue;
    if (q.length === 0) return;
    if (modals.currentKind === 'draw') return;
    drawShowing = true;
    audio.play('draw');
    modals.showDraw(q[0], () => {
      drawShowing = false;
      audio.play('coin');
      maybeShowDraw();
      maybeShowLevelGift();
    });
  }

  // ---- v1.13 level-up gift queue -------------------------------------------------------
  function maybeShowLevelGift(): void {
    // v1.39: no popups during the strict First Play Guide; it runs right after the last step.
    if (guideStepNow() < FIRST_PLAY_GUIDE_DONE) return;
    if (levelGiftShowing) return;
    if ((store.state.levelGiftsDue ?? 0) <= 0) return;
    if (modals.isOpen() || drawShowing || releaseAnimating || benchFlow || feggGame || captureState) return;
    levelGiftShowing = true;
    audio.play('sparkle');
    modals.showLevelUpGift(store.state.level, store.state.levelGiftsDue);
  }

  // ---- v1.46: first-launch tutorial choice ----------------------------------------------
  /** New player: ask "play or skip the tutorial" once, before any other popup or guide step. */
  function maybeShowWelcome(): boolean {
    if (store.state.tutorialChoice !== 'unset') return false;
    if (modals.isOpen() || drawShowing || levelGiftShowing || releaseAnimating || benchFlow || feggGame || captureState) return false;
    audio.play('page');
    modals.openWelcome();
    return true;
  }

  /** Show the next queued reward once the screen is free: welcome choice first, then draws, gifts and tips. */
  function pumpModalQueues(): void {
    if (maybeShowWelcome()) return;
    maybeShowDraw();
    maybeShowLevelGift();
    maybeShowBreadTip();
    checkDayParade();
  }

  // ---- v1.13 Bird of the Day parade (once per local day; session-only, no save fields) -------
  const PARADE_SLOGANS = [
    'Sunshine in feathers!',
    'Chief crumb inspector!',
    'Softest coo in the sanctuary!',
    'Ruler of the perch!',
    'Best fluff in the flock!',
    'Today\'s heart-warmer!',
    'Mayor of the Rescue Room!',
  ];
  let paradeSeenDay = '';
  let paradeEl: HTMLButtonElement | null = null;
  let paradeTimer = 0;
  function hideParade(): void {
    if (paradeTimer) { window.clearTimeout(paradeTimer); paradeTimer = 0; }
    paradeEl?.remove();
    paradeEl = null;
  }
  function checkDayParade(): void {
    if (paradeEl) return;
    // v1.39: the Bird of the Day banner waits until the First Play Guide is complete.
    if (guideStepNow() < FIRST_PLAY_GUIDE_DONE) return;
    // Wait for the loading screen to fade out (removed or not visible yet), so the banner is not missed.
    const pre = document.getElementById('preloader');
    if (pre && pre.offsetParent !== null) return;
    const today = dayKey(store.now());
    if (today === paradeSeenDay) return;
    if (view !== 'room' || modals.isOpen() || benchFlow || feggGame || captureState || releaseAnimating) return;
    const home = store.state.birds.filter((b) => b.roomId !== 'city' && !b.pendingTriage && b.lifeStage !== 'egg');
    if (home.length === 0) { paradeSeenDay = today; return; }
    // The happiest bird in the sanctuary leads the parade.
    let best = home[0];
    let bestScore = -1;
    for (const b of home) {
      const score = store.getEffectiveHappiness(b);
      if (score > bestScore) { bestScore = score; best = b; }
    }
    paradeSeenDay = today;
    let hash = 0;
    for (let i = 0; i < today.length + best.id.length; i++) {
      const code = i < today.length ? today.charCodeAt(i) : best.id.charCodeAt(i - today.length);
      hash = (hash * 31 + code) >>> 0;
    }
    const slogan = PARADE_SLOGANS[hash % PARADE_SLOGANS.length];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'day-parade';
    el.setAttribute('aria-label', `Bird of the Day: ${best.name}. ${slogan}. Tap to dismiss.`);
    el.innerHTML = `<span class="parade-portrait" aria-hidden="true">${birdPortrait(best.morph, { className: 'parade-face' })}</span><span class="parade-text"><small>🎉 Bird of the Day</small><strong>${esc(best.name)}</strong><em>${esc(slogan)}</em></span><span class="parade-close" aria-hidden="true">✕</span>`;
    el.addEventListener('click', (e) => { e.stopPropagation(); audio.play('chirp'); hideParade(); });
    document.getElementById('app')?.appendChild(el);
    paradeEl = el;
    audio.play('sparkle');
    paradeTimer = window.setTimeout(hideParade, 8000);
  }

  function maybeShowBreadTip(): void {
    if (!breadTipPending) return;
    // v1.39: the bread tip waits until the First Play Guide is complete.
    if (guideStepNow() < FIRST_PLAY_GUIDE_DONE) return;
    if (modals.currentKind !== 'none' || benchFlow || feggGame || captureState) return;
    breadTipPending = false;
    audio.play('page');
    modals.showBreadTip();
  }

  // ---- v1.9 speech bubbles over room birds -------------------------------------------
  const bubbleLayer = document.createElement('div');
  bubbleLayer.id = 'bird-bubbles';
  bubbleLayer.setAttribute('aria-hidden', 'true');
  document.getElementById('app')?.appendChild(bubbleLayer);
  const birdBubbles = new Map<string, { el: HTMLDivElement; key: string }>();
  let bubbleAccum = 0;

  function clearBirdBubbles(): void {
    for (const b of birdBubbles.values()) b.el.remove();
    birdBubbles.clear();
  }

  /** v1.9: pick the little bubble a room bird shows for its biggest current need. */
  function bubbleForBird(bird: Pigeon, room: RoomState, now: number): { key: string; emoji: string } | null {
    if (bird.lifeStage === 'egg') return null;
    // v1.19: squabs and fledglings show only their own fun bubbles (peek, first hop), never need bubbles.
    if (bird.lifeStage === 'squab' || bird.lifeStage === 'fledgling') {
      const young = roomScene.getAnticBubble(bird.id);
      return young ? { key: 'fun', emoji: young } : null;
    }
    // Real needs come first so a nap bubble never hides a refill hint.
    if (bird.pendingTriage || bird.isContagious || (bird.ailment !== 'none' && bird.treatmentStage === 0)) return { key: 'care', emoji: '💧' };
    const hasWaterBowl = room.bowls.some((b) => b.kind === 'water' && !b.flagged);
    const hasSeedBowl = room.bowls.some((b) => b.kind === 'seed' && !b.flagged);
    const waterOk = room.bowls.some((b) => b.kind === 'water' && !b.flagged && b.fill > 0.2);
    const seedOk = room.bowls.some((b) => b.kind === 'seed' && !b.flagged && b.fill > 0.2);
    if (hasWaterBowl && !waterOk) return { key: 'water', emoji: '💧' };
    if (hasSeedBowl && !seedOk) return { key: 'food', emoji: '🌾' };
    if (room.messes.length >= 3) return { key: 'mess', emoji: '🧹' };
    if (store.getEffectiveHappiness(bird) < 45) return { key: 'love', emoji: '❤️' };
    // Fun bubbles: antics, bird-to-bird moments and toy reactions show their own emoji. A happy idle bird now and then hums a tune.
    const antic = roomScene.getAnticBubble(bird.id);
    if (antic) return { key: 'fun', emoji: antic };
    if (roomScene.isBirdIdle(bird.id)) {
      let h = 0;
      for (let i = 0; i < bird.id.length; i++) h = (Math.imul(h, 31) + bird.id.charCodeAt(i)) >>> 0;
      if ((Math.floor(now / 9000) + h) % 4 === 0) return { key: 'tune', emoji: '🎵' };
    }
    return null;
  }

  /** Recompute which bubble each room bird shows (throttled; the old bubble pops when its need is fixed). */
  function refreshBirdBubbles(): void {
    const st = store.state;
    const room = st.rooms[st.activeRoomId];
    if (view !== 'room' || !room || benchFlow || feggGame || captureState || modals.isOpen()) {
      if (birdBubbles.size) clearBirdBubbles();
      return;
    }
    const now = store.now();
    const active = new Set<string>();
    // At most 3 bubbles in a room at once: needs first, then live fun reactions, then a hummed tune.
    const MAX_BUBBLES = 3;
    const HINT_ORDER = ['water', 'food', 'care', 'mess', 'love', 'fun', 'tune'];
    const byKey = new Map<string, Array<{ birdId: string; key: string; emoji: string }>>();
    for (const bird of st.birds) {
      if (bird.roomId !== st.activeRoomId) continue;
      active.add(bird.id);
      const want = bubbleForBird(bird, room, now);
      if (!want) continue;
      const list = byKey.get(want.key) ?? [];
      list.push({ ...want, birdId: bird.id });
      byKey.set(want.key, list);
    }
    const picked = new Map<string, { key: string; emoji: string }>();
    for (const hint of HINT_ORDER) {
      if (picked.size >= MAX_BUBBLES) break;
      const list = byKey.get(hint);
      if (!list || list.length === 0) continue;
      if (hint === 'fun') {
        // v1.15: antics, bird-to-bird moments and toy reactions show on the bird that does them.
        for (const choice of list) {
          if (picked.size >= MAX_BUBBLES) break;
          picked.set(choice.birdId, { key: choice.key, emoji: choice.emoji });
        }
      } else if (hint === 'tune') {
        // A hummed tune hops to another idle bird every few seconds.
        const choice = list[Math.floor(now / 9000) % list.length];
        picked.set(choice.birdId, { key: choice.key, emoji: choice.emoji });
      } else {
        // Need hints stay on one bird, most urgent first.
        picked.set(list[0].birdId, { key: list[0].key, emoji: list[0].emoji });
      }
    }
    for (const bird of st.birds) {
      if (bird.roomId !== st.activeRoomId) continue;
      const want = picked.get(bird.id);
      const key = want?.key ?? '';
      let cur = birdBubbles.get(bird.id);
      if (!cur) {
        const el = document.createElement('div');
        el.className = 'bird-bubble';
        el.innerHTML = '<span class="bird-bubble-emoji"></span>';
        bubbleLayer.appendChild(el);
        cur = { el, key: '' };
        birdBubbles.set(bird.id, cur);
      }
      // v1.15: fun bubbles keep the key 'fun', so also refresh when the emoji itself changes.
      const curEmoji = key ? cur.el.querySelector<HTMLElement>('.bird-bubble-emoji')?.textContent : '';
      if (cur.key === key && (!key || curEmoji === want!.emoji)) continue;
      const had = cur.key;
      cur.key = key;
      if (key) {
        const em = cur.el.querySelector<HTMLElement>('.bird-bubble-emoji');
        if (em) em.textContent = want!.emoji;
        cur.el.classList.remove('pop-out');
        cur.el.classList.add('show', 'pop-in');
        window.setTimeout(() => cur?.el.classList.remove('pop-in'), 320);
      } else {
        // Need fixed: the old bubble pops, then disappears.
        cur.el.classList.remove('show', 'pop-in');
        if (had) {
          cur.el.classList.add('pop-out');
          const ref = cur.el;
          window.setTimeout(() => {
            if (birdBubbles.get(bird.id)?.el === ref && birdBubbles.get(bird.id)?.key === '') ref.classList.remove('pop-out');
          }, 280);
        }
      }
    }
    for (const [id, b] of birdBubbles) {
      if (!active.has(id)) { b.el.remove(); birdBubbles.delete(id); }
    }
  }

  /** Follow the birds every frame (transform only). */
  function positionBirdBubbles(): void {
    if (birdBubbles.size === 0) return;
    const showH = window.innerHeight;
    for (const [id, b] of birdBubbles) {
      const pos = roomScene.getBirdWorldPos(id);
      if (!pos) { b.el.style.visibility = 'hidden'; continue; }
      const p = sceneManager.project({ x: pos.x, y: pos.y + 0.72, z: pos.z });
      const visible = p.visible && p.y > 46 && p.y < showH - 150;
      b.el.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) b.el.style.transform = `translate(-50%, -100%) translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    }
  }

  // ---- Store events ---------------------------------------------------------------------
  function fxAt(name: string, x: number, y: number, z: number, count: number): void {
    if (view === 'city') cityScene.burst(name, x, y, z, count);
    else roomScene.burst(name, x, y, z, count);
  }

  function handleFx(name: string, payload?: Record<string, unknown>): void {
    const p = payload ?? {};
    const st = store.state;
    switch (name) {
      case 'hearts': {
        const birdId = p.birdId as string | undefined;
        if (birdId) {
          const pos = view === 'city' ? cityScene.getBirdWorldPos(birdId) : roomScene.getBirdWorldPos(birdId);
          if (pos) fxAt('hearts', pos.x, pos.y + 0.35, pos.z, p.small ? 3 : 6);
          if (!p.small) audio.play('heart');
        }
        break;
      }
      case 'happyDance': {
        // v1.9: short happy dance (unique per attitude) + hearts after petting, head-scritches, hand-treats.
        const birdId = p.birdId as string | undefined;
        if (birdId) {
          if (view === 'city') cityScene.triggerWiggle(birdId);
          else roomScene.funBird(birdId, 'dance', (p.attitude as string | undefined) ?? 'chill');
          const pos = view === 'city' ? cityScene.getBirdWorldPos(birdId) : roomScene.getBirdWorldPos(birdId);
          if (pos) fxAt('hearts', pos.x, pos.y + 0.35, pos.z, p.small ? 3 : 6);
          if (!p.small) audio.play('heart');
        }
        break;
      }
      case 'rename': {
        // v1.9 name-call reaction: hop, turn to the camera, tiny chirp, floating hearts.
        const birdId = p.birdId as string | undefined;
        if (birdId) {
          if (view === 'city') cityScene.triggerWiggle(birdId);
          else roomScene.funBird(birdId, 'rename', (p.attitude as string | undefined) ?? 'chill');
          const pos = view === 'city' ? cityScene.getBirdWorldPos(birdId) : roomScene.getBirdWorldPos(birdId);
          if (pos) fxAt('hearts', pos.x, pos.y + 0.4, pos.z, 6);
          audio.play('chirp');
        }
        break;
      }
      case 'wiggle': {
        const birdId = p.birdId as string | undefined;
        if (birdId) {
          if (view === 'city') cityScene.triggerWiggle(birdId);
          else roomScene.wiggleBird(birdId);
        }
        break;
      }
      case 'spray': {
        if (view === 'room' && p.x != null) {
          roomScene.burst('spray', Number(p.x), 0.5, Number(p.z), 10);
          audio.play('spray');
        }
        break;
      }
      case 'toss': {
        if (view === 'room' && p.x != null) {
          roomScene.burst('sparkle', Number(p.x), 0.35, Number(p.z), 5);
          audio.play('toss');
        }
        break;
      }
      case 'scatter': {
        if (view === 'city' && p.x != null) {
          const food = st.city?.selectedFood ?? 'basic_seed';
          const col = parseInt((FOODS[food]?.color ?? '#d9b26f').replace('#', ''), 16);
          cityScene.burst('seeds', Number(p.x), 0.18, Number(p.z), 16, col);
          audio.play('pour');
        }
        break;
      }
      case 'sparkle': {
        if (view === 'room') {
          if (p.x != null && p.y != null) {
            const wx = Number(p.x) - 4.0;
            const wz = Number(p.y) - 4.0;
            roomScene.burst('sparkle', wx, 0.5, wz, 10);
          } else if (p.wall != null && p.col != null && p.row != null) {
            const wx = p.wall === 'back' ? Number(p.col) - 4.5 : -4.7;
            const wz = p.wall === 'back' ? -4.7 : Number(p.col) - 4.5;
            roomScene.burst('sparkle', wx, Number(p.row) + 0.5, wz, 8);
          }
          audio.play('sparkle');
        }
        if (st.city) {
          // fegg / scan sparkle handled elsewhere
        }
        break;
      }
      case 'confetti':
        if (view === 'room') roomScene.burst('confetti', 0, 2.2, -1.8, 30);
        else cityScene.burst('confetti', 0, 2.2, 0.2, 26);
        screenFlash();
        audio.play('tada');
        break;
      case 'scan': {
        const pos = cityScene.getBirdWorldPos(p.birdId as string);
        if (pos) cityScene.burst('sparkle', pos.x, pos.y + 0.3, pos.z, 10);
        break;
      }
      case 'allClear': {
        const pos = cityScene.getBirdWorldPos(p.birdId as string);
        if (pos) cityScene.burst('hearts', pos.x, pos.y + 0.2, pos.z, 6);
        break;
      }
      case 'miss': {
        const pos = cityScene.getBirdWorldPos(p.birdId as string);
        if (pos) cityScene.burst('feathers', pos.x, pos.y + 0.2, pos.z, 5);
        break;
      }
      case 'release': {
        if (view === 'room') roomScene.burst('confetti', 0.2, 2.4, -4.2, 24);
        audio.play('release');
        break;
      }
      case 'eggLaid':
      case 'squabHatched': {
        if (view === 'room') {
          const nest = store.activeRoom.nests[store.activeRoom.nests.length - 1];
          if (nest) roomScene.burst('hearts', nest.x - 4.5, 0.8, nest.y - 4.5, 10);
        }
        if (name === 'eggLaid') audio.play('egg');
        else audio.play('hatch');
        break;
      }
      case 'dnaResult': {
        // v1.16: a DNA test result lands with a little sparkle over the bird.
        const pos = p.birdId ? roomScene.getBirdWorldPos(p.birdId as string) : null;
        if (view === 'room' && pos) roomScene.burst('hearts', pos.x, pos.y + 0.5, pos.z, 6);
        audio.play('sparkle');
        break;
      }
      case 'bowlFlagged':
        audio.play('tickBad');
        break;
      case 'outbreakCleared':
        if (view === 'room') roomScene.burst('confetti', 0, 1.8, 0, 22);
        audio.play('tada');
        break;
      case 'newMess':
        break;
      case 'scuffle': {
        const now = performance.now();
        if (now - lastScuffleSound > 1500) {
          lastScuffleSound = now;
          audio.play('scuffle');
        }
        break;
      }
      case 'crateOpened':
        if (view === 'room') roomScene.burst('confetti', CRATE_LANDING.x, 1.4, CRATE_LANDING.z, 20);
        break;
      case 'whoosh':
        audio.play('open');
        break;
      default:
        break;
    }
  }

  store.onEvent((ev) => {
    switch (ev.type) {
      case 'toast':
        showToast(ev.text, ev.tone, ev.icon ?? '💬');
        break;
      case 'fx':
        handleFx(ev.name, ev.payload);
        break;
      case 'levelUp':
        // v1.10: level-up is a big reward — screen flash + confetti. v1.13: then pick a gift card.
        audio.play('levelUp');
        handleFx('confetti');
        window.setTimeout(() => maybeShowLevelGift(), 350);
        break;
      case 'drawQueued':
        window.setTimeout(() => maybeShowDraw(), 200);
        break;
      case 'breadTip':
        breadTipPending = true;
        break;
      case 'capture':
        if (ev.result === 'all_clear') audio.play('coo');
        break;
      case 'state':
        break;
      default:
        break;
    }
  });

  function syncCurrentScene(): void {
    const st = store.state;
    if (view === 'city') {
      cityScene.syncBirds(st.birds, st);
      cityScene.syncPiles(st.city);
    } else {
      roomScene.sync(st, currentRoomId());
    }
  }

  store.onChange((reason) => {
    if (reason === 'reset' || reason === 'import' || reason === 'restore') {
      reloadFromState();
      return;
    }
    if (reason === 'cityEntered') {
      if (view !== 'city' || !store.state.city) enterCityView();
      return;
    }
    if (reason === 'returnedHome') {
      if (view !== 'room') enterRoomView();
      refreshHud();
      updateLabels();
      return;
    }
    if (reason === 'activeRoom') {
      if (view === 'room' && !benchFlow) {
        stopBirdInspect(true, false);
        if (roomTool === 'decorate') resetDecorSilently();
        director.onEnterRoom(currentRoomId());
        roomScene.sync(store.state, currentRoomId());
        applyWeatherLook();
        applyAudioScene();
        sceneManager.goToPreset(roomPreset('play'), 0.45);
        sceneManager.setRotateEnabled(true);
        audio.play('open');
      }
      refreshHud();
      updateLabels();
      modals.onStoreChange(reason);
      return;
    }
    if (reason === 'settings') {
      applySettings();
      return;
    }
    if (reason === 'tick') {
      syncCurrentScene();
      hud.render();
      return;
    }
    if (reason === 'adopt' && inspectBirdId && !store.state.birds.some((b) => b.id === inspectBirdId)) {
      stopBirdInspect(true);
    }
    if (reason === 'release' || reason === 'finalCheck' || reason === 'treatmentStarted') {
      // release cutscene keeps its own rig; roomScene.sync hides the removed floor bird safely.
    }
    if (reason === 'unlockRoom2' || reason === 'unlockAviary') audio.play('unlock');
    syncCurrentScene();
    if (reason !== 'capture') updateLabels();
    hud.render();
    modals.onStoreChange(reason);
    if (reason === 'capture' || reason === 'throw' || reason === 'scan' || reason === 'alumniWave') updateLabels();
    if (reason === 'returnedHome' || reason === 'unlockRoom2' || reason === 'drawQueued') refreshHud();
  });

  // ---- Canvas pointer interaction -------------------------------------------------------
  function modalBlocking(): boolean {
    return modals.isOpen() || !!benchFlow || !!feggGame || !!captureState || releaseAnimating;
  }

  function onCanvasPointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // v1.3 multi-touch guard: one tracked pointer only. A second thumb (pinch) never steals the press/hold.
    if (down && e.pointerId !== down.id) {
      // Second finger down: cancel any scatter aim and remember this gesture was a pinch, not a tap or throw.
      multiTouchGesture = true;
      if (view === 'city' && cityTool === 'scatter') {
        scatterAim = null;
        cityScene.hideAim();
      }
      return;
    }
    if (down && e.pointerType === 'touch') return;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, button: e.button };
    dragDist = 0;
    multiTouchGesture = false;
    if (modalBlocking()) {
      down = null;
      return;
    }
    if (view === 'room' && roomTool === 'decorate' && !decor.binItemId && guideStepNow() !== 2) {
      // v1.7: a press that starts on a placed piece may become a drag-to-move (a plain tap still selects it).
      // The nearest hit decides: a piece in front of a wall grid tile wins over the wall behind it.
      const pick = decoratePick(e.clientX, e.clientY);
      const item = pick.uid && !pick.wallHit ? store.activeRoom.furniture.find((f) => f.uid === pick.uid) : null;
      const t = item ? tileFromGround(e.clientX, e.clientY) : null;
      decorDrag = item && t ? { uid: item.uid, pointerId: e.pointerId, moved: false, grabTx: t.tx, grabTy: t.ty, baseX: item.x, baseY: item.y } : null;
    }
    if (view === 'city' && cityTool === 'scatter') {
      const city = store.state.city;
      if (!city) return;
      const food = city.selectedFood;
      if ((store.state.pantry[food] ?? 0) <= 0) {
        showToast(`Out of ${foodShort(food)}! Head home or buy more in the Store.`, 'warn', '🌾');
        return;
      }
      const g = sceneManager.pickGround(e.clientX, e.clientY, 0);
      if (!g) return;
      scatterAim = { startX: g.x, startZ: g.z, lastX: g.x, lastZ: g.z, radius: 0.45, active: true };
      cityScene.showAim({ x: g.x, y: 0, z: g.z }, { x: g.x, z: g.z }, 0.45, food);
    }
  }

  function onCanvasPointerMove(e: PointerEvent): void {
    if (down && e.pointerId === down.id) {
      dragDist = Math.max(dragDist, Math.hypot(e.clientX - down.x, e.clientY - down.y));
    }
    if (decorDrag && down && e.pointerId === down.id && !decorDrag.moved && dragDist >= 10) {
      // The finger has travelled far enough: pick the piece up and show it in the Moving state.
      const item = store.activeRoom.furniture.find((f) => f.uid === decorDrag!.uid);
      if (item) {
        decorDrag.moved = true;
        decor = { binItemId: null, selectedUid: item.uid, rotation: item.rotation, trophyId: null };
        audio.play('click');
        refreshHud();
      } else {
        decorDrag = null;
      }
    }
    if (view === 'room' && roomTool === 'decorate' && !modalBlocking()) {
      updateDecorPreview(e.clientX, e.clientY);
    }
    if (scatterAim && scatterAim.active && view === 'city' && cityTool === 'scatter') {
      const g = sceneManager.pickGround(e.clientX, e.clientY, 0);
      if (!g) return;
      const food = store.state.city?.selectedFood ?? 'basic_seed';
      const dist = Math.hypot(g.x - scatterAim.startX, g.z - scatterAim.startZ);
      const radius = Math.max(0.45, Math.min(3.0, dist));
      scatterAim.lastX = g.x;
      scatterAim.lastZ = g.z;
      scatterAim.radius = radius;
      cityScene.showAim({ x: scatterAim.startX, y: 0, z: scatterAim.startZ }, { x: g.x, z: g.z }, radius, food);
    }
  }

  function onWindowPointerMove(e: PointerEvent): void {
    if (!down || e.pointerId !== down.id) return;
    dragDist = Math.max(dragDist, Math.hypot(e.clientX - down.x, e.clientY - down.y));
  }

  function finishPointer(e: PointerEvent, cancelled: boolean): void {
    if (down && e.pointerId !== down.id) return;
    const d = down;
    down = null;
    if (!d) return;
    if (multiTouchGesture) {
      // A pinch / two-finger orbit ended: never turn it into a scatter throw or a bird tap.
      multiTouchGesture = false;
      scatterAim = null;
      if (view === 'city') cityScene.hideAim();
      if (decorDrag) {
        decorDrag = null;
        roomScene.clearDecorDrag();
        roomScene.setDecorPreview(false, []);
      }
      return;
    }
    const dtMs = performance.now() - d.t;
    const wasAim = scatterAim;
    scatterAim = null;
    if (view === 'city') cityScene.hideAim();
    // v1.7 drag-to-move drop: a carried piece lands where the finger lifts, if the tiles are free.
    if (decorDrag && decorDrag.pointerId === d.id) {
      const dd = decorDrag;
      if (dd.moved) {
        const tile = cancelled ? null : decorDropTile(e.clientX, e.clientY);
        decorDrag = null;
        roomScene.clearDecorDrag();
        roomScene.setDecorPreview(false, []);
        const item = store.activeRoom.furniture.find((f) => f.uid === dd.uid);
        if (!cancelled && tile && item && view === 'room' && roomTool === 'decorate') {
          const res = store.moveFurniture(dd.uid, tile.tx, tile.ty, item.rotation);
          if (res.ok) audio.play('sparkle');
          else {
            showToast(res.error ?? 'It does not fit there.', 'warn', '📐');
            audio.play('miss');
          }
          refreshHud();
        }
        return;
      }
      decorDrag = null;
    }
    if (cancelled) return;
    const isTap = dragDist < 9 && dtMs < 650;
    if (!isTap && wasAim && view === 'city' && cityTool === 'scatter' && !modalBlocking()) {
      // Drag-to-scatter throw
      const now = performance.now();
      if (now - lastThrowAt < BALANCE.CAPTURE.throwCooldownSec * 1000) return;
      lastThrowAt = now;
      const tx = Math.max(-6.6, Math.min(6.6, wasAim.lastX));
      const tz = Math.max(-4.3, Math.min(4.4, wasAim.lastZ));
      const res = store.throwFood(tx, tz, wasAim.radius);
      if (!res.ok) showToast(res.error ?? 'Could not throw seed.', 'warn', '🌾');
      else director.startleCityBirds(tx, tz, wasAim.radius + 0.45);
      refreshHud();
      return;
    }
    if (!isTap) return;
    if (modalBlocking()) return;
    if (view === 'city') handleCityTap(e.clientX, e.clientY, wasAim != null);
    else handleRoomTap(e.clientX, e.clientY);
  }

  function firstHitData(hits: ReturnType<SceneManager['pickAll']>): Record<string, unknown> {
    // v1.4 fix: pick helper boxes tag themselves as hotspot 'mess' / 'bowl' / etc. AND carry their own id.
    // Check the specific ids first so a tap on poo, spilled water, a bowl or a toy reaches its action
    // instead of stopping at the generic 'hotspot' key. Plain hotspots (bench, door) still work last.
    const keys = ['birdId', 'bowlId', 'messId', 'propId', 'nestId', 'crateId', 'wallTile', 'uid', 'hotspot'];
    for (const hit of hits) {
      for (const key of keys) {
        const val = SceneManager.ancestorData(hit, key);
        if (val !== undefined && val !== null) {
          const out: Record<string, unknown> = { _key: key };
          out[key] = val;
          return out;
        }
      }
    }
    return {};
  }

  // ---- Bird close-up inspect --------------------------------------------------------------
  function renderInspectBar(bird: Pigeon): void {
    if (!inspectBarEl) return;
    const nowMs = store.now();
    const pv = previewPet(bird, nowMs, dayKey(nowMs));
    inspectPetReady = pv.canPet;
    const hint = pv.canPet
      ? `Tap the bird or Pet (${pv.petsLeft} pet${pv.petsLeft === 1 ? '' : 's'} left in 24 h). Drag to turn. Pinch or scroll to zoom. Tap the floor or Done to step back.`
      : esc(pv.error ?? `${bird.name} is all wiggled out. Let them settle for a moment.`);
    inspectBarEl.innerHTML = `<div class="inspect-bar-text"><div class="inspect-bar-title">🔍 ${esc(bird.name)}</div><div class="inspect-bar-hint">${hint}</div></div><div class="inspect-bar-actions"><button type="button" class="inspect-pet" data-inspect-pet="${esc(bird.id)}" aria-label="Pet ${esc(bird.name)}" ${pv.canPet ? '' : 'disabled'}>🤚 Pet</button><button type="button" class="inspect-rename-btn" data-inspect-rename="${esc(bird.id)}" aria-label="Rename ${esc(bird.name)}" title="Rename">✏️</button><button type="button" data-inspect-card="${esc(bird.id)}" aria-label="Open the bird card for ${esc(bird.name)}">📋 Card</button><button type="button" class="inspect-done" data-inspect-exit>Done</button></div>`;
    inspectBarEl.hidden = false;
  }

  function renderInspectRename(bird: Pigeon): void {
    if (!inspectBarEl) return;
    inspectPetReady = previewPet(bird, store.now(), dayKey(store.now())).canPet;
    inspectBarEl.innerHTML = `<div class="inspect-bar-text"><div class="inspect-bar-title">✏️ Rename ${esc(bird.name)}</div><div class="inspect-bar-hint">Pick a short name. Up to 16 letters.</div></div><div class="inspect-bar-actions"><input type="text" class="text-input inspect-rename-input" data-inspect-rename-input maxlength="16" value="${esc(bird.name)}" aria-label="Bird name" autocomplete="off" /><button type="button" class="inspect-done" data-inspect-rename-save>Save</button><button type="button" data-inspect-rename-cancel>Cancel</button></div>`;
    inspectBarEl.hidden = false;
    const input = inspectBarEl.querySelector<HTMLInputElement>('[data-inspect-rename-input]');
    input?.focus();
    input?.select();
  }

  function doInspectPet(birdId: string): void {
    if (view !== 'room') return;
    const bird = store.state.birds.find((b) => b.id === birdId);
    if (!bird) return;
    const res = store.petBird(birdId);
    if (!res.ok) {
      audio.play('miss');
      showToast(res.error ?? `${bird.name} needs a little break.`, 'warn', '🤚');
      renderInspectBar(bird);
      return;
    }
    audio.play('heart');
    const gain = [`+${res.happinessGain} Happiness`];
    if (res.trustGain) gain.push(`+${res.trustGain} Trust`);
    showToast(`${bird.name} ${res.message ?? 'enjoys the pet'}! ${gain.join(', ')}${rewardNote(res)}.`, 'good', '💖');
    renderInspectBar(bird);
  }

  function stopBirdInspect(silent = true, restoreCamera = true): void {
    if (!inspectBirdId) return;
    inspectBirdId = null;
    if (inspectBarEl) { inspectBarEl.hidden = true; inspectBarEl.innerHTML = ''; }
    sceneManager.endInspect();
    if (restoreCamera && view === 'room' && !benchFlow && !releaseAnimating) {
      sceneManager.setControlsEnabled(true);
      sceneManager.setRotateEnabled(roomTool !== 'decorate');
      sceneManager.goToPreset(roomPreset(roomTool === 'decorate' ? 'decorate' : 'play'), 0.5);
    }
    if (!silent) audio.play('close');
    updateLabels();
  }

  function inspectBird(birdId: string): void {
    if (view !== 'room' || benchFlow || feggGame || captureState || releaseAnimating) return;
    const bird = store.state.birds.find((b) => b.id === birdId);
    if (!bird) return;
    const pos = roomScene.getBirdWorldPos(birdId);
    if (!pos || roomTool === 'decorate') { modals.openBird(birdId); return; }
    closeCapture();
    closeFegg();
    inspectBirdId = birdId;
    audio.play('click');
    // v1.31: the bird answers with its own short coo as the close-up starts.
    audio.birdCoo(birdVoice(bird), { short: true, delayMs: 320 });
    sceneManager.setControlsEnabled(true);
    sceneManager.setRotateEnabled(true);
    void sceneManager.beginInspect({ x: pos.x, y: pos.y, z: pos.z });
    renderInspectBar(bird);
    updateLabels();
  }

  /** v1.31: zooming in close makes a bird answer: the inspected bird, or a floor bird when the room view is zoomed right in. */
  function closeZoomCoo(): void {
    if (view !== 'room' || benchFlow || feggGame || captureState || releaseAnimating || modals.isOpen()) return;
    const now = performance.now();
    if (now - lastZoomCooAt < 1800) return;
    if (!inspectBirdId) {
      if (roomTool === 'decorate') return;
      // Portrait phones pull the camera further back (and further in), so compare against this room's own closest zoom.
      const dist = sceneManager.camera.position.distanceTo(sceneManager.controls.target);
      if (dist > roomPreset('play').minDistance * CLOSE_ZOOM_COO_FACTOR) return;
    }
    const candidates = roomCooCandidates(store.state.birds, (b) => roomScene.getBirdWorldPos(b.id) !== null);
    const pick = inspectBirdId ? candidates.find((c) => c.id === inspectBirdId) : candidates[Math.floor(Math.random() * candidates.length)];
    if (!pick) return;
    lastZoomCooAt = now;
    audio.birdCoo(pick.voice, { short: true });
  }

  function handleRoomTap(x: number, y: number): void {
    if (view !== 'room' || modalBlocking()) return;
    const hits = sceneManager.pickAll(x, y);
    const data = firstHitData(hits);
    // v1.39: in guide step 8 only the guide bird counts (the coach already blocks the rest of the screen).
    // v1.49: the whole pulsing ring counts as the bird, so a tap is never lost to the floor or furniture.
    if (guideStepNow() === 8 && !releaseAnimating) {
      const gb = tutorialGuideBird(8);
      if (!gb) return;
      const hitGuide = data._key === 'birdId' && data.birdId === gb.id;
      if (!hitGuide) {
        const box = !inspectBirdId ? guideBirdBoxRect(gb) : null;
        if (box && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) inspectBird(gb.id);
        return;
      }
    }
    if (roomTool === 'decorate') {
      // v1.7 fix: the nearest hit decides. Before, a wall grid tile behind a piece stole the tap and toggled a window
      // instead of selecting the piece in front of it (so pieces in front of walls could not be picked up or moved).
      const pick = decoratePick(x, y);
      handleDecorateTap(x, y, pick.wallHit, pick.uid, pick.trophyUid);
      return;
    }
    const key = data._key as string | undefined;
    if (!key) {
      if (inspectBirdId) stopBirdInspect(false);
      return;
    }
    const val = data[key];
    // A tap that is not on a bird steps out of the close-up first, then does its normal action.
    if (inspectBirdId && key !== 'birdId') {
      stopBirdInspect(!(key === 'hotspot' && val === 'floor'));
    }
    switch (key) {
      case 'hotspot': {
        if (val === 'radio') {
          // v1.14 room taps: the radio kicks off a short bird dance party.
          const ids = roomScene.startRadioParty();
          if (ids.length > 0) {
            director.holdBirds(ids, ROOM_FUN.partySec);
            audio.play('party');
            showToast(ids.length > 1 ? `📻 Radio party! ${ids.length} pigeons dance to the beat!` : '📻 The radio plays a happy tune. A pigeon dances to the beat!', 'good', '🎵');
          } else {
            audio.play('click');
          }
          break;
        }
        if (val === 'floor') {
          // v1.14 "Birds follow your finger": birds turn toward the tap; birds close by stop and stare.
          const g = sceneManager.pickGround(x, y, 0);
          if (g) {
            const gx = Math.max(-4.5, Math.min(4.5, g.x));
            const gz = Math.max(-4.5, Math.min(4.5, g.z));
            const nearIds = roomScene.focusBirdsAt(gx, gz);
            if (nearIds.length > 0) {
              director.holdBirds(nearIds, ROOM_FUN.followStareSec);
              audio.play('chirp', -0.15 + Math.random() * 0.3);
              break;
            }
          }
          audio.play('click');
          break;
        }
        audio.play('click');
        if (val === 'bench') openBench();
        else if (val === 'door') modals.openScout();
        break;
      }
      case 'wallTile': {
        // v1.14 room taps: tap a cut window in Play to make its sun patch and beam sway.
        const wt = val as { wall?: 'back' | 'left'; col?: number; row?: number } | undefined;
        if (wt && wt.wall && typeof wt.col === 'number' && typeof wt.row === 'number' && windowAtTile(store.activeRoom, wt.wall, wt.col, wt.row)) {
          if (roomScene.nudgeSunPatches(wt.wall, wt.col, wt.row)) audio.play('window');
        }
        break;
      }
      case 'birdId': {
        const bird = store.state.birds.find((b) => b.id === val);
        if (!bird) break;
        if (bird.pendingTriage) {
          stopBirdInspect(true, false);
          audio.play('click');
          openBench(bird.id);
        } else if (inspectBirdId === bird.id) {
          doInspectPet(bird.id);
        } else {
          inspectBird(bird.id);
        }
        break;
      }
      case 'bowlId':
        doBowlAction(String(val));
        break;
      case 'messId': {
        const res = store.cleanMess(String(val));
        if (res.ok) {
          const n = res.clearedCount ?? 1;
          const tidy = res.tidyStreakRp ? ` 🧹 Tidy Streak! +${res.tidyStreakRp} RP` : '';
          const dropNote = res.droppingRp ? ` 🔍 Dropping clue saved on the Care Bench (+${res.droppingRp} RP).` : res.clueSaved ? ' 🔍 Dropping clue saved on the Care Bench.' : '';
          showToast(`${n > 1 ? `Cleaned ${n} messy spots with diluted white vinegar!` : 'Mess cleaned with diluted white vinegar. Safe for curious beaks!'}${rewardNote(res)}${tidy}${dropNote}`, 'good', res.tidyStreakRp ? '🧹' : '🧽');
          audio.play(res.tidyStreakRp ? 'sparkle' : 'wipe');
        }
        break;
      }
      case 'propId': {
        const res = store.tossLooseProp(String(val));
        if (res.ok) audio.play('toss');
        if (res.ok && res.xpGained) showToast(`Toy tossed back into place! +${res.xpGained} XP`, 'good', '🧸');
        break;
      }
      case 'nestId': {
        const nest = store.activeRoom.nests.find((n) => n.id === val);
        if (!nest) break;
        if (nest.eggState === 'incubating') openFegg(nest.id);
        else if (nest.eggState === 'fegg_cooldown') showToast('This pair is sitting happily on their fegg — no squab will hatch!', 'info', '🥚');
        else if (nest.eggState === 'squab' || nest.eggState === 'fledgling') showToast('A fluffy youngster is growing here. Parents are feeding it automatically.', 'info', '🐣');
        else showToast('A cozy nest hideout. Bonded pairs collect twigs here and may build a nest.', 'info', '🪺');
        break;
      }
      case 'crateId':
        openCrate(String(val));
        break;
      case 'uid': {
        // v1.6: tap the Bath Time Pool in the room to start a group splash.
        const item = store.activeRoom.furniture.find((f) => f.uid === val);
        if (item && item.itemId === BATH_TIME_POOL_ID) doBathTime();
        break;
      }
      default:
        break;
    }
  }

  function handleCityTap(x: number, y: number, fromScatterPress: boolean): void {
    const st = store.state;
    const city = st.city;
    if (!city) return;
    const hits = sceneManager.pickAll(x, y);
    let birdId: string | null = null;
    for (const hit of hits) {
      const id = SceneManager.ancestorData(hit, 'birdId');
      if (typeof id === 'string') {
        birdId = id;
        break;
      }
    }
    if (birdId) {
      const bird = st.birds.find((b) => b.id === birdId && b.roomId === 'city');
      if (!bird || bird.inCarrier) return;
      if (bird.isAlumni && city.alumniBirdId === bird.id && !city.alumniWaveAwarded) {
        waveAlumni();
        return;
      }
      openCaptureModal(bird);
      return;
    }
    // v1.3: tap tourist bread crumbs near the pile to sweep them (+5 XP once per trip).
    if (city.breadPile) {
      const bp = city.breadPile;
      const g = sceneManager.pickGround(x, y, 0);
      if (g && Math.hypot(g.x - bp.x, g.z - bp.z) <= bp.radius + 0.6) {
        const swept = store.sweepBreadCrumbs();
        if (swept.ok) audio.play('sweep');
        refreshHud();
        return;
      }
    }
    if (fromScatterPress && cityTool === 'scatter') {
      const now = performance.now();
      if (now - lastThrowAt < BALANCE.CAPTURE.throwCooldownSec * 1000) return;
      lastThrowAt = now;
      const g = sceneManager.pickGround(x, y, 0);
      if (!g) return;
      const res = store.throwFood(g.x, g.z, 0.45);
      if (!res.ok) showToast(res.error ?? 'Out of bait.', 'warn', '🌾');
      else {
        audio.play('toss');
        director.startleCityBirds(g.x, g.z, 0.95);
      }
      refreshHud();
      return;
    }
    // v1.24: in Orbit tool, tap the ground beside a city bird and it hops a step away.
    if (!(fromScatterPress && cityTool === 'scatter')) {
      const g = sceneManager.pickGround(x, y, 0);
      if (g) director.startleCityBirds(g.x, g.z, 0.95);
    }
  }

  // v1.3 quick actions: daily care check-in and the egg/squab camera snap.
  function jumpToActiveEgg(): void {
    const st = store.state;
    const isActive = (n: { eggState: string }) => n.eggState === 'incubating' || n.eggState === 'squab' || n.eggState === 'fledgling';
    let roomId: 'room_1' | 'room_2' = st.activeRoomId === 'room_2' ? 'room_2' : 'room_1';
    let nest = st.rooms[roomId]?.nests.find(isActive);
    if (!nest) {
      const other = (['room_1', 'room_2'] as const).find((rid) => rid !== roomId && st.rooms[rid]?.nests.some(isActive));
      if (other) {
        roomId = other;
        nest = st.rooms[other]?.nests.find(isActive);
      }
    }
    if (!nest) {
      showToast('No egg or squab needs a look right now.', 'info', '🥚');
      return;
    }
    const wx = cellCenter(nest.x);
    const wz = cellCenter(nest.y);
    const focus = () => {
      sceneManager.controls.target.set(wx, 0.5, wz);
      sceneManager.camera.position.set(wx + 0.6, 6.2, wz + 7.4);
      sceneManager.controls.update();
    };
    if (roomId !== st.activeRoomId) {
      if (store.setActiveRoom(roomId).ok) window.setTimeout(focus, 140);
    } else {
      focus();
    }
    audio.play('click');
  }

  // ---- v1.39: First Play Guide coach resolver -------------------------------------------
  // planGuide() (src/systems/guidePlanner.ts) decides the target; the code here reads the live
  // DOM and game state, and turns the target into a clickable rectangle for the coach overlay.

  /** First Play Guide step from the save (0..10). Old saves default to 10 = finished. */
  function guideStepNow(): number {
    return clampGuideStep(store.state.onboardingStep ?? FIRST_PLAY_GUIDE_DONE);
  }

  /** The bird the guide is about at the check-up (7) and release (8) steps, or null. */
  function tutorialGuideBird(step: number): Pigeon | null {
    const st = store.state;
    if (step === 7) return pickRecoveringGuideBird(st.birds);
    if (step === 8) {
      return st.birds.find((b) => b.careRewarded && b.ailment === 'none' && b.origin === 'wild' && b.roomId === st.activeRoomId && !b.isAlumni) ?? null;
    }
    return null;
  }

  /** Open play area between the top HUD stack and the bottom HUD bar. */
  function playBand(): { top: number; bottom: number } {
    let top = 0;
    const topBar = hudEl?.querySelector('.hud-top');
    if (topBar) top = Math.max(top, topBar.getBoundingClientRect().bottom);
    // Chips in the sub-stack (room level, Coo of the Day, events) sit under the top bar.
    hudEl?.querySelectorAll<HTMLElement>('.hud-substack > *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) top = Math.max(top, r.bottom);
    });
    const bar = hudEl?.querySelector('.hud-dock, .hud-decor-bottom, .hud-city-bottom');
    const bottom = bar ? Math.min(bar.getBoundingClientRect().top, window.innerHeight) : window.innerHeight;
    return { top: top + 8, bottom: bottom - 8 };
  }

  /** Viewport point for a room bird (a little above its feet), or null outside the room view. */
  function guideBirdPoint(bird: Pigeon): { x: number; y: number; visible: boolean } | null {
    if (view !== 'room') return null;
    const pos = roomScene.getBirdWorldPos(bird.id);
    if (!pos) return null;
    const p = sceneManager.project({ x: pos.x, y: pos.y + 0.15, z: pos.z });
    // Only count the bird when its tap point is inside the open play area: a ring under a HUD bar
    // would put the tap on a HUD button, not on the bird.
    const band = playBand();
    return { x: p.x, y: p.y, visible: p.visible && p.y > band.top && p.y < band.bottom };
  }

  /** v1.49: the clickable box around the step 8 guide bird, or null when the bird is off screen. */
  function guideBirdBoxRect(bird: Pigeon): CoachRect | null {
    const p = guideBirdPoint(bird);
    if (!p || !p.visible) return null;
    return guideBirdBox(p.x, p.y, window.innerWidth);
  }

  function collectGuideFacts(): GuideFacts {
    const st = store.state;
    const step = guideStepNow();
    const k = modals.currentKind;
    const modal: GuideModal = k === 'store' || k === 'scout' || k === 'bird' || k === 'release' || k === 'draw' ? k : k === 'none' ? 'none' : 'other';
    const room = store.activeRoom;

    // positionLabels() sets inline opacity '1' and pointer-events 'auto' only after it has put the
    // label at its on-screen world position. A freshly built label still has the CSS default
    // (opacity 0) and sits at the corner for a frame, so wait for the inline '1' before focusing it.
    const visibleLabel = (sel: string): HTMLElement | null => {
      const el = labelEl?.querySelector<HTMLElement>(sel) ?? null;
      if (!el || el.style.opacity !== '1' || el.style.pointerEvents !== 'auto') return null;
      // Only count labels whose centre is inside the open play area: a label under a HUD bar
      // would hand the tap to the bar, not to the label.
      const r = el.getBoundingClientRect();
      const band = playBand();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cx < 8 || cx > window.innerWidth - 8 || cy < band.top || cy > band.bottom) return null;
      return el;
    };

    // Scout panel: can we start the trip, and which cards did the player tap in this open panel?
    const startBtn = modalRoot.querySelector<HTMLButtonElement>('[data-start-trip]');
    const basicBtn = modalRoot.querySelector<HTMLButtonElement>('[data-scout-food="basic_seed"]');
    const scoutPicks = modals.guideScoutPicks;

    // Care Bench sheet: which screen is open, and what does the guide bird's case need?
    let benchPhase: GuideBenchPhase | null = null;
    let benchWeighLabel: string | null = null;
    let benchTrayOpen = false;
    let benchTrayPickId: string | null = null;
    let benchDiagId: string | null = null;
    let benchDiagLabel: string | null = null;
    let benchSnip = false;
    let benchNeedsMite = false;
    let benchMiteBuyLabel: string | null = null;
    let benchMiteCard = false;
    if (benchFlow) {
      // The scale box is on every weigh screen, including the brief disabled "Weighing…" state
      // where the button carries no data-weigh-action attribute.
      if (benchRoot.querySelector('.bench-scale-box')) benchPhase = 'weigh';
      else if (benchRoot.querySelector('.diagnosis-grid')) benchPhase = 'inspect';
      else if (benchRoot.querySelector('[data-bench-game]')) benchPhase = 'treat';
      else if (benchRoot.querySelector('[data-support-start]')) benchPhase = 'support';
      else if (benchRoot.querySelector('[data-final-check], [data-canker-checkin], [data-bench-done]')) benchPhase = 'checkin';
      else benchPhase = 'other';
      const weighBtn = benchRoot.querySelector<HTMLButtonElement>('[data-weigh-action]:not([disabled])');
      benchWeighLabel = weighBtn ? (weighBtn.textContent ?? '').replace(/\s+/g, ' ').trim() || null : null;
      const benchBird = st.birds.find((b) => b.id === benchFlow?.patientId);
      if (benchBird) {
        // Legacy saves can carry the respiratory_fluffed alias; its diagnosis card is respiratory_infection.
        const diagId = benchBird.ailment === 'respiratory_fluffed' ? 'respiratory_infection' : benchBird.ailment;
        if (benchRoot.querySelector(`[data-diag="${diagId}"]`)) {
          const a = AILMENTS[benchBird.ailment];
          benchDiagId = diagId;
          benchDiagLabel = `${a.emoji} ${a.name}`;
        }
        // Tray Magnifier on the inspect screen (v1.45): the guide opens it, then picks the card
        // that matches the tray sample, before the diagnosis card.
        if (benchPhase === 'inspect') {
          benchTrayOpen = !!benchRoot.querySelector('[data-tray-open]:not([disabled])');
          if (!benchTrayOpen) {
            const trayType = store.traySampleTypeForBird(benchBird.id);
            if (benchRoot.querySelector(`[data-tray-pick="${trayType}"]:not([disabled])`)) benchTrayPickId = trayType;
          }
        }
        // Support screen: a wild rescue still needs its Mite Mist. Read the shelf controls so the
        // guide can point at the Buy button while the bottle is empty, then at the bottle itself.
        benchNeedsMite = benchBird.needsMiteTreatment === true && !benchBird.miteMedGiven;
        if (benchPhase === 'support' && benchNeedsMite) {
          const buyBtn = benchRoot.querySelector<HTMLButtonElement>('[data-buy-med="mite_mist"]:not([disabled])');
          benchMiteBuyLabel = buyBtn ? (buyBtn.textContent ?? '').replace(/\s+/g, ' ').trim() || null : null;
          benchMiteCard = !!benchRoot.querySelector('[data-med="mite_mist"]:not(.empty)');
        }
      }
      benchSnip = !!benchRoot.querySelector('[data-bench-game] .mg-snip [data-gap-hit]');
    }

    // Release panel: which of its two screens is open?
    const releaseConfirm = modalRoot.querySelector('[data-release-confirm]');
    const releaseNext = modalRoot.querySelector('[data-release-next]');

    // Draw panel: the action button that completes the step.
    const drawBtn = modal === 'draw'
      ? modalRoot.querySelector('[data-draw-collect], [data-wheel-spin]:not([disabled]), [data-draw-keep], [data-draw-token]')
      : null;

    // City: the Stringfoot bird with its world label on screen (v1.50: any labelled Stringfoot patient).
    let cityBird: GuideFacts['cityBird'] = null;
    if (view === 'city') {
      for (const sb of st.birds) {
        if (sb.roomId !== 'city' || sb.inCarrier || sb.ailment !== 'stringfoot') continue;
        const el = visibleLabel(`[data-bird-id="${sb.id}"]`);
        if (el) {
          cityBird = { birdId: sb.id, labelId: el.dataset.labelId ?? '' };
          break;
        }
      }
    }

    // Room: alerts and labels the guide points at.
    const seedBowl = room.bowls.find((b) => b.kind === 'seed' && !b.flagged && b.fill < 0.15);
    const seedBowlLabelId = seedBowl && visibleLabel(`[data-label-id="bowl_${seedBowl.id}"]`) ? `bowl_${seedBowl.id}` : null;
    const benchLabelPresent = !!visibleLabel('[data-label-id="hs_bench"]');
    const checkEl = visibleLabel('.world-label[data-label-kind="checkin"]');
    const checkinLabelId = checkEl?.dataset.labelId ?? null;

    // The guide bird and its on-screen position (steps 7 and 8).
    const gBird = tutorialGuideBird(step);
    let guideBird: GuideFacts['guideBird'] = null;
    if (gBird) {
      const p = guideBirdPoint(gBird);
      const visible = !!p && p.visible && p.x > 12 && p.x < window.innerWidth - 12;
      guideBird = { id: gBird.id, name: gBird.name, visible };
    }

    // Step 8 (v1.48): when Release is still blocked by Health, the coach says why and points at the
    // low bowl to refill instead of vanishing and leaving the bird card with no Release button.
    let guideBirdRelease: GuideFacts['guideBirdRelease'] = null;
    if (step === 8 && gBird) {
      const rel = releaseEligibility(st, gBird.id);
      guideBirdRelease = { ready: rel.eligible, healthBlocked: rel.reasons.includes('health'), healthPct: Math.round(gBird.health) };
    }
    const lowWater = room.bowls.find((b) => b.kind === 'water' && !b.flagged && b.fill < 0.15);
    const lowSeed = room.bowls.find((b) => b.kind === 'seed' && !b.flagged && b.fill < 0.15);
    let lowBowl: GuideFacts['lowBowl'] = null;
    if (step === 8) {
      if (lowWater && visibleLabel(`[data-label-id="bowl_${lowWater.id}"]`)) lowBowl = { kind: 'water', labelId: `bowl_${lowWater.id}` };
      else if (lowSeed && visibleLabel(`[data-label-id="bowl_${lowSeed.id}"]`)) lowBowl = { kind: 'seed', labelId: `bowl_${lowSeed.id}` };
    }

    // Recovery timer (step 7): remaining time and the total shown when the course started.
    let recovery: GuideFacts['recovery'] = null;
    if (step === 7 && gBird && gBird.treatmentStage > 0 && gBird.healCompleteAtMs != null) {
      const remainingMs = Math.max(0, gBird.healCompleteAtMs - store.now());
      // Same formula as the store start (guide cap applied after the sip shave): the wait step only
      // exists for the guided first patient, whose course was capped when it started at step 6.
      const totalMs = Math.max(1000, recoveryDurationMs(healDurationMs(gBird.ailment), { sipShave: gBird.sipShave, guideRecovery: true }));
      recovery = { remainingMs, totalMs, speedUps: st.speedUps ?? 0 };
    }

    return {
      step,
      view,
      roomTool,
      binItemId: decor.binItemId,
      modal,
      starterBin: STARTER_KIT_ORDER.filter((id) => st.toyBin.some((tb) => tb.itemId === id && tb.qty > 0)),
      scoutHasStart: !!startBtn && !startBtn.disabled,
      scoutZoneChosen: scoutPicks.zone === 'park_plaza',
      scoutBaitChosen: scoutPicks.bait === 'basic_seed',
      scoutBaitAvailable: !!basicBtn && !basicBtn.disabled,
      releaseStep: modal === 'release' ? (releaseConfirm ? 2 : releaseNext ? 1 : null) : null,
      drawHasAction: !!drawBtn,
      drawWheel: modal === 'draw' && !!modalRoot.querySelector('[data-wheel-spin]:not([disabled])'),
      benchPhase,
      benchWeighLabel,
      benchTrayOpen,
      benchTrayPickId,
      benchDiagId,
      benchDiagLabel,
      benchSnip,
      benchNeedsMite,
      benchMiteBuyLabel,
      benchMiteCard,
      capturePhase: captureState ? (captureState.phase === 'intro' ? 'intro' : captureState.phase === 'game' ? 'game' : 'other') : null,
      inspectOpen: !!inspectBirdId,
      releaseAnimating,
      cityBird,
      seedBowlLabelId,
      benchLabelPresent,
      checkinLabelId,
      guideBird,
      guideBirdRelease,
      lowBowl,
      recovery,
    };
  }

  function resolveTutorialFrame(): TutorialFrame | null {
    // The preloader covers an inert app: stay hidden until the game is really on screen.
    if (!appEl || appEl.hasAttribute('inert')) return null;
    // Guide finished for good: skip the per-frame fact gathering (DOM reads, projections).
    if (guideStepNow() >= FIRST_PLAY_GUIDE_DONE) return null;
    const facts = collectGuideFacts();
    const plan = planGuide(facts);
    if (!plan) return null;
    const info = FIRST_PLAY_GUIDE[plan.step];
    if (!info) return null;
    const base = {
      key: plan.key,
      step: plan.step,
      total: FIRST_PLAY_GUIDE.length,
      title: info.title,
      body: info.body,
      action: plan.action,
    };

    const padRect = (r: DOMRect, pad: number): CoachRect => ({ x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 });
    // A scrollable sheet cannot be scrolled by the player while the coach blocks it, so bring the
    // target into view ourselves (e.g. the Visit button at the bottom of a tall scout panel).
    const ensureVisible = (el: Element, block: ScrollLogicalPosition = 'center'): void => {
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let clipped = r.top < 8 || r.bottom > vh - 8 || r.left < 0 || r.right > vw;
      if (!clipped) {
        let p = el.parentElement;
        while (p && p !== document.body) {
          const cs = getComputedStyle(p);
          if (cs.overflowY === 'auto' || cs.overflowY === 'scroll' || cs.overflowY === 'hidden') {
            const pr = p.getBoundingClientRect();
            if (r.top < pr.top - 1 || r.bottom > pr.bottom + 1) { clipped = true; break; }
          }
          p = p.parentElement;
        }
      }
      if (clipped) el.scrollIntoView({ block, inline: 'nearest', behavior: 'instant' });
    };
    const fromEl = (el: Element | null | undefined, pad = 6, ring = true): TutorialFrame | null => {
      if (!el) return null;
      
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
      return { ...base, mode: 'focus', rects: [padRect(r, pad)], ring };
    };
    // Targets that can sit inside a scrollable panel use this instead (scrolls them into view first).
    const fromTarget = (root: Element, sel: string, block: ScrollLogicalPosition = 'center'): TutorialFrame | null => {
      const el = root.querySelector(sel);
      if (!el) return null;
      ensureVisible(el, block);
      const frame = fromEl(el);
      if (!frame) return null;
      const panel = el.closest('.modal-panel') ?? el.closest('.draw-card') ?? el.closest('.bench-sheet');
      return panel ? { ...frame, panelTop: panel.getBoundingClientRect().top } : frame;
    };
    const fromModal = (sel: string): TutorialFrame | null => fromTarget(modalRoot, sel);
    // Bench targets scroll as little as needed, so the Care Bench title (e.g. "Stringfoot") stays in view.
    const fromBench = (sel: string): TutorialFrame | null => fromTarget(benchRoot, sel, 'nearest');

    const t = plan.target;
    switch (t.kind) {
      case 'decorateButton': return fromEl(hudEl?.querySelector('[data-act="decorate"]'));
      case 'binButton': return fromEl(hudEl?.querySelector('[data-act="openBin"]'));
      case 'binPlace': return fromModal(`[data-bin-place="${t.itemId}"]`);
      case 'doneButton': return fromEl(hudEl?.querySelector('[data-act="exitDecor"]'));
      case 'scoutButton': return fromEl(hudEl?.querySelector('[data-act="scout"]'));
      case 'scoutZone': return fromModal(`[data-scout-zone="${t.zoneId}"]`);
      case 'scoutBait': return fromModal(`[data-scout-food="${t.foodId}"]`);
      case 'scoutVisit': return fromModal('[data-start-trip]');
      case 'headHomeButton': return fromEl(hudEl?.querySelector('[data-act="home"]'));
      case 'benchHotspot': return fromEl(labelEl?.querySelector('[data-label-id="hs_bench"]') ?? null, 8);
      case 'seedBowlLabel': return fromEl(labelEl?.querySelector(`[data-label-id="${t.labelId}"]`) ?? null, 8);
      case 'bowlLabel': return fromEl(labelEl?.querySelector(`[data-label-id="${t.labelId}"]`) ?? null, 8);
      case 'cityBirdLabel': {
        // Put the step card above the label: below it would cover the pigeon the player must see.
        const frame = fromEl(labelEl?.querySelector(`[data-bird-id="${t.birdId}"]`) ?? null, 8);
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'checkinLabel': return fromEl(labelEl?.querySelector(`[data-label-id="${t.labelId}"]`) ?? null, 8);
      case 'inspectCardButton': return fromEl(inspectBarEl?.querySelector('[data-inspect-card]') ?? null);
      case 'birdReleaseButton': return fromModal('[data-release-start]');
      case 'birdCardClose': return fromModal('[data-modal-close]');
      case 'releaseContinue': return fromModal('[data-release-next]');
      case 'releaseConfirm': return fromModal('[data-release-confirm]');
      case 'drawAction': {
        const sel = modalRoot.querySelector('[data-draw-collect]') ? '[data-draw-collect]'
          : modalRoot.querySelector('[data-wheel-spin]:not([disabled])') ? '[data-wheel-spin]:not([disabled])'
          : modalRoot.querySelector('[data-draw-keep]') ? '[data-draw-keep]'
          : modalRoot.querySelector('[data-draw-token]') ? '[data-draw-token]'
          : null;
        return sel ? fromModal(sel) : null;
      }
      case 'captureSheet': return fromEl(captureRoot.querySelector('.capture-sheet'), 0, false);
      case 'benchWeigh': {
        const frame = fromBench('[data-weigh-action]:not([disabled])');
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'benchDiag': {
        const frame = fromBench(`[data-diag="${t.ailmentId}"]`);
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'benchTrayOpen': {
        // Ring the Tray Magnifier button under the tray sample; the bubble sits above the sheet.
        const frame = fromBench('[data-tray-open]:not([disabled])');
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'benchTrayPick': {
        // Ring the dropping card that matches the tray sample inside the compare strip.
        const frame = fromBench(`[data-tray-pick="${t.dropTypeId}"]:not([disabled])`);
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'benchSnip': {
        // Ring the toes stage itself so the player sees where the green gaps are.
        const frame = fromBench('[data-bench-game] .mg-svg');
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'benchMedBuy': {
        // Ring the Buy button under the Mite Mist card: it is the only tappable control on this screen.
        const frame = fromBench(`[data-buy-med="${t.medId}"]:not([disabled])`);
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'benchMed': {
        const frame = fromBench(`[data-med="${t.medId}"]`);
        return frame ? { ...frame, preferAbove: true } : null;
      }
      case 'benchSheet': return fromEl(benchRoot.querySelector('.bench-sheet'), 0, false);
      case 'decorCanvas': {
        // The playfield band between the HUD bars stays tappable; the coach locks the HUD and labels.
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const topBar = hudEl?.querySelector('.hud-top');
        const bottomBar = hudEl?.querySelector('.hud-decor-bottom');
        let topY = topBar ? topBar.getBoundingClientRect().bottom + 2 : 0;
        const bottomY = bottomBar ? bottomBar.getBoundingClientRect().top - 2 : vh;
        // Cutting the first window (step 2): in a short (landscape) window the wall grid sits
        // above the HUD bar. Open the band up to the wall top so the wall tiles stay tappable;
        // the HUD itself is still locked by body.tut-lock-ui.
        if (plan.step === 2) {
          let wallTop = Infinity;
          for (const [wx, wz] of [[-4.5, -4.9], [4.5, -4.9], [-4.9, 4.5], [-4.9, -4.9]]) {
            const p = sceneManager.project({ x: wx, y: 2.97, z: wz });
            if (p.visible) wallTop = Math.min(wallTop, p.y);
          }
          if (wallTop < topY) topY = Math.max(0, wallTop - 14);
        }
        const y = Math.max(0, Math.min(vh - 60, topY));
        const h = Math.max(60, bottomY - y);
        return { ...base, mode: 'canvas', rects: [{ x: 0, y, w: vw, h }], ring: false };
      }
      case 'guideBirdCanvas': {
        const bird = tutorialGuideBird(8);
        const rect = bird ? guideBirdBoxRect(bird) : null;
        if (!rect) return null;
        return { ...base, mode: 'focus', rects: [rect], ring: true };
      }
      case 'restRecovery': {
        // Countdown card with no blockers, so the player can keep playing until the check-up is
        // ready. With a Speed Up in hand the card also shows a one-tap button that ends the wait now.
        const remainingMs = Math.max(0, t.remainingMs);
        const info2 = `Check-up ready in ${formatClock(remainingMs)}`;
        return {
          ...base,
          mode: 'rest',
          rects: [],
          ring: false,
          countdown: info2,
          waitPct: Math.max(0, Math.min(1, 1 - remainingMs / Math.max(1, t.totalMs))),
          speedUp: t.birdId && t.speedUps > 0 ? { birdId: t.birdId, count: t.speedUps } : null,
        };
      }
      default: return null;
    }
  }

  window.addEventListener('mpr:focusNest', () => jumpToActiveEgg());

  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement | null)?.closest?.('[data-act="checkIn"], [data-act="eggJump"]') as HTMLElement | null;
    if (!el) return;
    if (el.dataset.act === 'checkIn') {
      const res = store.claimDailyCheckIn();
      if (!res.ok && res.error) showToast(res.error, 'info', '🎁');
      refreshHud();
      audio.play('click');
    } else if (el.dataset.act === 'eggJump') {
      jumpToActiveEgg();
    }
  });

  canvas.addEventListener('pointerdown', onCanvasPointerDown);
  canvas.addEventListener('pointermove', onCanvasPointerMove);
  // v1.10 carrier peek: the carried bird flaps its wing when you tap or drag the city camera.
  let peekLastX = 0;
  let peekLastY = 0;
  let peekFlapTimer = 0;
  const flapCarrierPeek = (): void => {
    const peek = document.querySelector('[data-carrier-peek]');
    if (!peek) return;
    peek.classList.add('flap');
    window.clearTimeout(peekFlapTimer);
    peekFlapTimer = window.setTimeout(() => peek.classList.remove('flap'), 480);
  };
  canvas.addEventListener('pointerdown', (e) => {
    peekLastX = e.clientX;
    peekLastY = e.clientY;
    if (view === 'city') flapCarrierPeek();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (view !== 'city') return;
    const moved = Math.hypot(e.clientX - peekLastX, e.clientY - peekLastY);
    peekLastX = e.clientX;
    peekLastY = e.clientY;
    if (moved >= 7) flapCarrierPeek();
  });
  // v1.6 touch pinch fade: count fingers on the canvas and fade the capture sheet while two or more are down.
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    activeCloseUpTouches.add(e.pointerId);
    syncCloseUpPinchFade();
  });
  const releaseCloseUpTouch = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') return;
    if (activeCloseUpTouches.delete(e.pointerId)) syncCloseUpPinchFade();
  };
  window.addEventListener('pointerup', releaseCloseUpTouch);
  window.addEventListener('pointercancel', releaseCloseUpTouch);
  canvas.addEventListener('pointerleave', () => {
    if (roomTool === 'decorate') roomScene.setDecorPreview(false, []);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || modals.isOpen()) return;
    if (captureState) {
      if (captureState.phase !== 'game') { audio.play('close'); closeCapture(); }
      return;
    }
    if (!inspectBirdId) return;
    if (inspectBarEl?.querySelector('[data-inspect-rename-input]')) {
      const b = store.state.birds.find((x) => x.id === inspectBirdId);
      if (b) renderInspectBar(b);
      return;
    }
    stopBirdInspect(false);
  });
  canvas.addEventListener('pointerup', (e) => finishPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => finishPointer(e, true));
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', (e) => {
    // Fallback for pointers released outside the canvas (only matters for drag throws).
    if (down && e.target !== canvas) finishPointer(e, false);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- v1.10 juicy taps: squash-and-stretch on press + a tiny feather/star burst; big rewards get a screen flash. ----
  const juiceLayer = document.createElement('div');
  juiceLayer.id = 'juice-layer';
  juiceLayer.setAttribute('aria-hidden', 'true');
  document.getElementById('app')?.appendChild(juiceLayer);
  function spritzAt(x: number, y: number): void {
    const bits = ['✨', '🪶', '⭐', '✨'];
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const b = document.createElement('span');
      b.className = 'juice-bit';
      b.textContent = bits[Math.floor(Math.random() * bits.length)];
      const ang = -Math.PI * (0.15 + Math.random() * 0.7);
      const dist = 26 + Math.random() * 26;
      b.style.setProperty('--jx', `${Math.round(x + (Math.random() - 0.5) * 14)}px`);
      b.style.setProperty('--jy', `${Math.round(y + (Math.random() - 0.5) * 10)}px`);
      b.style.setProperty('--dx', `${Math.round(Math.cos(ang) * dist)}px`);
      b.style.setProperty('--dy', `${Math.round(Math.sin(ang) * dist + 14)}px`);
      b.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 140)}deg`);
      juiceLayer.appendChild(b);
      window.setTimeout(() => b.remove(), 560);
    }
  }
  function screenFlash(): void {
    if (store.state.settings.reducedMotion) return;
    const f = document.createElement('div');
    f.className = 'screen-flash';
    document.getElementById('app')?.appendChild(f);
    window.setTimeout(() => f.remove(), 720);
  }
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement | null;
    const el = target?.closest?.('button, [role="button"]') as HTMLElement | null;
    if (!el || el.hasAttribute('disabled') || (el as HTMLButtonElement).disabled) return;
    el.classList.remove('juicy-pop');
    void el.offsetWidth;
    el.classList.add('juicy-pop');
    window.setTimeout(() => el.classList.remove('juicy-pop'), 240);
    if (!store.state.settings.reducedMotion) spritzAt(e.clientX, e.clientY);
  }, { capture: true, passive: true });

  // iOS Safari shows CSS :active press states only after a touchstart listener exists. Passive and empty: zero cost.
  window.addEventListener('touchstart', () => { /* enable :active press feedback on touch */ }, { passive: true });
  syncSoundHint();

  // ---- Visibility / lifecycle -----------------------------------------------------------
  // v1.36: FBInstant.onPause() pauses the game without a DOM visibility event. Stay paused until a tap or focus returns.
  let instantPaused = false;
  const resumeInstant = (fromGesture: boolean): void => {
    if (!instantPaused) return;
    instantPaused = false;
    lastFrameTs = performance.now();
    void audio.resume(fromGesture);
  };
  if (instant) {
    instant.onPause(() => {
      if (instantPaused) return;
      instantPaused = true;
      store.setActive(false);
      store.saveNow();
      void instant.flush();
      audio.suspend();
    });
    window.addEventListener('pointerdown', () => resumeInstant(true), { capture: true, passive: true });
    window.addEventListener('focus', () => resumeInstant(false));
  }
  document.addEventListener('visibilitychange', () => {
    const hidden = document.hidden;
    store.setActive(!hidden && !instantPaused);
    if (hidden) {
      // Mobile Safari skips beforeunload: flush on every hide.
      store.saveNow();
      void cloud?.flush();
      void instant?.flush();
      audio.suspend();
      return;
    }
    resumeInstant(false);
    void audio.resume();
    lastFrameTs = performance.now();
    applyTimeLighting();
    applyAudioScene();
    syncCurrentScene();
    refreshHud();
    updateLabels();
  });
  window.addEventListener('pagehide', () => {
    store.saveNow();
    void cloud?.flush();
    void instant?.flush();
  });
  // Two-tab clobber warning: if another tab saved clearly newer progress, tell the player.
  let lastStorageToastAt = 0;
  window.addEventListener('storage', (e) => {
    if (e.key !== BALANCE.SAVE_KEY || !e.newValue) return;
    try {
      const other = JSON.parse(e.newValue);
      if (typeof other?.savedAtMs === 'number' && other.savedAtMs > store.state.savedAtMs + 1500 && performance.now() - lastStorageToastAt > 8000) {
        lastStorageToastAt = performance.now();
        showToast('Another tab saved newer progress. This tab stopped saving to protect the newest save. Reload to continue from it.', 'warn', '🗂️');
      }
    } catch {
      // ignore unreadable values from other tabs
    }
  });
  // Real-clock lighting refresh (also catches the device crossing a phase boundary while open).
  window.setInterval(() => { applyTimeLighting(); applyAudioScene(); }, 30000);
  applyAudioScene();

  // ---- v1.13 "Come play!" idle reminder (in-app only; never a push notification) --------
  {
    const IDLE_FIRST_MS = 75000;
    const IDLE_REPEAT_MS = 180000;
    let idleReminderEl: HTMLButtonElement | null = null;
    let idleReminderTimer = 0;
    let nextIdleReminderAt = performance.now() + IDLE_FIRST_MS;
    const removeIdleReminder = (nextWaitMs: number): void => {
      if (idleReminderTimer) { window.clearTimeout(idleReminderTimer); idleReminderTimer = 0; }
      if (!idleReminderEl) return;
      idleReminderEl.remove();
      idleReminderEl = null;
      nextIdleReminderAt = performance.now() + nextWaitMs;
    };
    const showIdleReminder = (): void => {
      if (idleReminderEl) return;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'idle-bird';
      el.setAttribute('aria-label', 'A pigeon holds a sign: Come play!');
      el.innerHTML = '<span class="idle-bird-art" aria-hidden="true">🐦</span><span class="idle-bird-sign" aria-hidden="true">Come play!</span>';
      el.addEventListener('click', (e) => { e.stopPropagation(); audio.play('chirp'); removeIdleReminder(IDLE_REPEAT_MS); });
      document.getElementById('app')?.appendChild(el);
      idleReminderEl = el;
      audio.play('chirp');
      idleReminderTimer = window.setTimeout(() => removeIdleReminder(IDLE_REPEAT_MS), 9000);
    };
    const onUserActivity = (): void => {
      if (idleReminderEl) removeIdleReminder(IDLE_FIRST_MS);
      else nextIdleReminderAt = performance.now() + IDLE_FIRST_MS;
    };
    window.addEventListener('pointerdown', onUserActivity, { capture: true, passive: true });
    window.addEventListener('keydown', onUserActivity, { capture: true });
    window.setInterval(() => {
      if (idleReminderEl) return;
      if (view !== 'room' || roomTool !== 'play' || benchFlow || captureState || feggGame || releaseAnimating || modals.isOpen() || document.hidden) return;
      if (performance.now() >= nextIdleReminderAt) showIdleReminder();
    }, 5000);
  }

  sceneManager.onResize(() => {
    updateParticleScale();
    if (captureState) updateCaptureViewShift();
    const nowNarrow = isNarrowLayout();
    if (nowNarrow !== lastNarrow) {
      lastNarrow = nowNarrow;
      if (!benchFlow && !releaseAnimating && !captureState) {
        if (view === 'city') sceneManager.goToPreset(cityPreset(), 0.15);
        else sceneManager.goToPreset(roomPreset(roomTool === 'decorate' ? 'decorate' : 'play'), 0.15);
      }
    }
  });
  updateParticleScale();

  // ---- PWA update banner ----------------------------------------------------------------
  // v1.28: never reload in the middle of care, capture or a modal; wait for a safe moment and flush the save first.
  let swUpdatePending = false;
  let swUpdateDismissed = false;
  let swUpdateTimer = 0;
  function updateBannerBlocked(): boolean {
    return Boolean(benchFlow) || Boolean(captureState) || Boolean(feggGame) || releaseAnimating || modals.isOpen() || document.hidden;
  }
  function showUpdateBanner(): void {
    if (document.getElementById('update-banner')) return;
    const el = document.createElement('div');
    el.id = 'update-banner';
    el.innerHTML = `<span>✨ A cozy new version is ready.</span><button type="button" class="btn btn-primary btn-small" data-update-reload>Refresh</button><button type="button" class="icon-btn" data-update-dismiss aria-label="Dismiss">✕</button>`;
    document.getElementById('app')?.appendChild(el);
    el.querySelector('[data-update-reload]')?.addEventListener('click', () => {
      store.saveNow();
      void cloud?.flush();
      void instant?.flush();
      void updateSW?.(true);
    });
    el.querySelector('[data-update-dismiss]')?.addEventListener('click', () => {
      swUpdateDismissed = true;
      swUpdatePending = false;
      if (swUpdateTimer) { window.clearInterval(swUpdateTimer); swUpdateTimer = 0; }
      el.remove();
    });
  }
  function maybeShowUpdateBanner(): void {
    if (!swUpdatePending || swUpdateDismissed) return;
    if (updateBannerBlocked()) return;
    swUpdatePending = false;
    if (swUpdateTimer) { window.clearInterval(swUpdateTimer); swUpdateTimer = 0; }
    showUpdateBanner();
  }

  try {
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        swUpdatePending = true;
        maybeShowUpdateBanner();
        if (!swUpdatePending) return;
        if (swUpdateTimer) window.clearInterval(swUpdateTimer);
        swUpdateTimer = window.setInterval(maybeShowUpdateBanner, 1500);
      },
      onOfflineReady() {
        showToast('My Pigeon Rescue is ready to play offline!', 'good', '📴');
      },
    });
  } catch {
    // PWA registration is best-effort (e.g. unsupported browsers).
  }

  // ---- Initial scene --------------------------------------------------------------------
  if (store.state.city) {
    view = 'room';
    enterCityView();
  } else {
    enterRoomView();
  }
  refreshHud();
  updateLabels();
  loading.setProgress(88, 'Filling the seed bowl…');

  // ---- Main loop ------------------------------------------------------------------------
  let lastFrameTs = performance.now();
  let frameCount = 0;
  let lastStats = { drawCalls: 0, triangles: 0, webgl2: false };

  // v1.8 auto-quality: if the 3D view runs slow, lower the render scale in small steps so touch play stays smooth.
  let renderQuality = 1;
  let perfAccum = 0;
  let perfFrames = 0;
  function tuneFrameQuality(frameDtRaw: number): void {
    if (frameDtRaw <= 0 || frameDtRaw > 0.25) return; // skip reload and tab-switch hitches
    perfAccum += frameDtRaw;
    perfFrames += 1;
    if (perfAccum < 1.5 || perfFrames < 20) return;
    const fps = perfFrames / perfAccum;
    perfAccum = 0;
    perfFrames = 0;
    if (fps < 46 && renderQuality > 0.6) {
      renderQuality = Math.max(0.6, renderQuality - 0.15);
      sceneManager.setQuality(renderQuality);
    } else if (fps > 57 && renderQuality < 1) {
      renderQuality = Math.min(1, renderQuality + 0.07);
      sceneManager.setQuality(renderQuality);
    }
  }

  function frame(ts: number): void {
    requestAnimationFrame(frame);
    const rawDt = (ts - lastFrameTs) / 1000;
    lastFrameTs = ts;
    const dt = clampDt(rawDt);
    if (dt <= 0) return;

    // Pause active-play timers, decay, messes and contagion while a menu modal (Settings, Guide, Draw, Store) is open.
    store.setActive(!document.hidden && !modals.isOpen() && !instantPaused);

    if (store.isActive) {
      store.tick(dt);
      if (cityInspectBirdId && view === 'city') {
        const cib = store.state.birds.find((b) => b.id === cityInspectBirdId);
        if (!cib || cib.roomId !== 'city' || cib.inCarrier) {
          if (captureState) closeCapture();
          else stopCityInspect(true);
        } else {
          const cpos = cityScene.getBirdWorldPos(cityInspectBirdId);
          if (cpos) sceneManager.trackInspect(cpos);
        }
      }
      if (inspectBirdId) {
        const ib = store.state.birds.find((b) => b.id === inspectBirdId);
        if (!ib || ib.roomId !== currentRoomId() || ib.pendingTriage) stopBirdInspect(true);
        else {
          const ip = roomScene.getBirdWorldPos(inspectBirdId);
          if (ip) sceneManager.trackInspect({ x: ip.x, y: ip.y, z: ip.z });
          if (inspectBarEl && !inspectBarEl.hidden && !inspectBarEl.querySelector('[data-inspect-rename-input]') && ts - lastInspectRefresh > 400) {
            lastInspectRefresh = ts;
            const pv = previewPet(ib, store.now(), dayKey(store.now()));
            if (pv.canPet !== inspectPetReady) renderInspectBar(ib);
          }
        }
      }
      director.update(dt);
      sceneManager.update(dt);
      audio.updateAmbience(dt);
      if (view === 'city') cityScene.update(dt, (id) => director.getAnim(id));
      else {
        roomScene.updateCutaway(sceneManager.camera);
        roomScene.update(dt, (id) => director.getAnim(id));
        // v1.15: soft sounds from bird-to-bird moments and toy reactions.
        for (const name of roomScene.takeFunSounds()) audio.play(name, (Math.random() - 0.5) * 0.25);
        // v1.31: now and then one bird in the room gives its own quiet coo. Paused in Decorate, close-ups, care and at night.
        // Modals and hidden tabs pause the whole block below and reset the chorus.
        const chorusOn = !benchFlow && !feggGame && !captureState && !releaseAnimating && !inspectBirdId
          && roomTool !== 'decorate' && !isNightNow;
        if (chorusOn) {
          const candidates = roomCooCandidates(store.state.birds, (b) => roomScene.getBirdWorldPos(b.id) !== null);
          const pick = roomCooChorus.tick(ts, candidates);
          if (pick) audio.birdCoo(pick.voice, { volume: 0.85 });
        } else if (roomCooChorus.active) {
          roomCooChorus.reset();
        }
        // v1.18: birds in a weather mood stand still while it lasts (rain line-up, sunbathing, snow puff-up).
        for (const h of roomScene.takeFunHolds()) director.holdBirds([h.id], h.sec);
      }
      lastStats = sceneManager.render();
      frameCount += 1;
      tuneFrameQuality(rawDt);

      // v1.8: labels follow the 3D scene every frame (cached sizes, no layout reads).
      hud.positionLabels((w) => sceneManager.project(w));
      // v1.9 speech bubbles: logic is throttled, positions follow every frame.
      if (view === 'room' && !modals.isOpen()) {
        bubbleAccum += rawDt;
        if (bubbleAccum >= 0.35) {
          bubbleAccum = 0;
          refreshBirdBubbles();
        }
        positionBirdBubbles();
      } else if (birdBubbles.size) {
        clearBirdBubbles();
      }
      if (ts - lastSlowAt > 350) {
        lastSlowAt = ts;
        if (!benchFlow && !feggGame && !captureState && roomTool === 'decorate' && view === 'room') {
          // keep labels fresh while decorating
        }
        updateLabels();
        pumpModalQueues();
      }
    } else if (roomCooChorus.active) {
      // A modal or a hidden tab paused play: start the room chorus fresh when play resumes.
      roomCooChorus.reset();
    }
    // v1.39: the First Play Guide coach follows the current step, even while a panel pauses play.
    tutorialCoach?.update();
  }
  requestAnimationFrame(frame);
  loading.finish();
  if (store.loadWarning) showToast(store.loadWarning, 'warn', '💾');
  // v1.29: local save only for now. Accounts stay off until the future login screen (Facebook or guest).
  if (CLOUD_ACCOUNTS_ENABLED) cloud.start();

  // Debug / QA hook (useful for playtests and automated checks).
  // v1.35: hidden on built web copies unless ?qa=1 is in the address; never present in the fb build.
  if (qaModeEnabled()) (window as unknown as Record<string, unknown>).__mpr = {
    store,
    audio,
    sceneManager,
    roomScene,
    cityScene,
    director,
    hud,
    modals,
    getStats: () => ({ ...lastStats, frames: frameCount, view, roomTool, cityTool, viewport: [window.innerWidth, window.innerHeight], quality: sceneManager.qualityScale }),
    actions: {
      openBench: (id?: string) => openBench(id),
      enterCityView: () => enterCityView(),
      enterRoomView: () => enterRoomView(),
      maybeShowDraw: () => maybeShowDraw(),
      handleFx: (name: string, payload?: Record<string, unknown>) => handleFx(name, payload),
      inspectBird: (id: string) => inspectBird(id),
      stopBirdInspect: (silent?: boolean) => stopBirdInspect(silent ?? true),
      getInspectBirdId: () => inspectBirdId,
    },
  };
}
async function startApp(): Promise<void> {
  const baseLoading = initPreloader();
  // v1.36: the Facebook build starts the Instant Games SDK inside its frame and loads player data
  // before the store is built. The web build skips this block and stays local-first.
  let instant: InstantPlatform | null = null;
  let instantStore: InstantSaveStore | null = null;
  let loading: PreloaderController = baseLoading;
  if (IS_FB_BUILD) {
    baseLoading.setProgress(8, 'Connecting to your player profile…');
    instant = createInstantPlatform();
    await instant.initialize();
    loading = wrapPreloaderForInstant(baseLoading, instant);
    loading.setProgress(10, 'Checking your saved sanctuary…');
    const saved = await instant.loadPlayerData();
    instantStore = instant.createStorage(saved);
    loading.setProgress(20, 'Warming the rescue room…');
  }
  // Ask the browser to keep the local save when it can (best effort; helps the PWA stay saved).
  if (!IS_FB_BUILD) {
    try {
      if (navigator.storage?.persist) {
        void navigator.storage.persisted().then((kept) => (kept ? true : navigator.storage.persist())).catch(() => false);
      }
    } catch {
      // Persistent storage is optional.
    }
  }
  const store = instantStore ? new Store({ storage: instantStore.storage }) : new Store();
  const audio = new AudioManager();
  audio.applySettings(store.state.settings);

  // ---- Audio unlock on first gesture, even while the preloader is on screen ----------------
  // iPhone starts sound only inside a tap. Boot now waits for the preloader, so install the
  // unlock listeners here first; otherwise a tap on the loading screen is lost and sound stays off.
  const audioUnlock: AudioUnlockState = { attempted: false, enabled: true };
  // The inline seed script in index.html builds the first AudioContext inside the first tap. It stays
  // armed until sound really runs, so a tap after the game opens uses the same one-tap path as a tap
  // on the loading screen. Once the engine runs, tell the seed to stand down.
  const markAudioReady = (): void => {
    try { (window as any)[Symbol.for('mpr.appAudioReady')] = true; } catch { /* noop */ }
  };
  const runUnlock = (): void => {
    if (!audioUnlock.enabled) return;
    if (audioUnlock.attempted) {
      // A later event of the same tap (click after pointerup, for example) can finish a slow start.
      audio.retryResume();
      return;
    }
    audioUnlock.attempted = true;
    void audio.unlock().then(() => {
      // Each attempt ends after a short timeout, so a later tap can always retry.
      audioUnlock.attempted = false;
      audio.applySettings(store.state.settings);
      if (audio.isUnlocked) markAudioReady();
      audio.onRunningChange?.();
    }).catch(() => {
      audioUnlock.attempted = false;
      audio.onRunningChange?.();
    });
  };
  const unlockAudio = (e?: Event): void => {
    if (!audioUnlock.enabled) return;
    if (e && e.type === 'pointerdown' && (e as PointerEvent).pointerType !== 'mouse') return;
    if (audio.isUnlocked) {
      markAudioReady();
      void audio.resume(true);
      return;
    }
    runUnlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
  window.addEventListener('pointerup', unlockAudio, { capture: true, passive: true });
  window.addEventListener('touchend', unlockAudio, { capture: true, passive: true });
  window.addEventListener('click', unlockAudio, { capture: true, passive: true });
  window.addEventListener('keydown', unlockAudio, { capture: true });
  const disableAudio = (): void => {
    audioUnlock.enabled = false;
    markAudioReady();
    audio.suspend();
  };
  // A tap on the loading screen before this bundle loaded: the inline script already created the
  // audio context inside that tap. Adopt it now so sound starts without a second tap.
  if (audio.hasEarlyAudio) runUnlock();

  loading.setProgress(12, 'Fluffing feathers…');
  await loading.waitForAssets(1600);
  loading.setProgress(34, 'Folding the vet wraps…');
  // Let the browser paint the 34% frame before boot builds the 3D scenes.
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  boot({ store, audio, loading, unlockAudio, audioUnlock, disableAudio, markAudioReady, instant });
}

void startApp().catch(() => {
  document.getElementById('preloader')?.remove();
  const appEl = document.getElementById('app');
  appEl?.removeAttribute('inert');
  appEl?.removeAttribute('aria-hidden');
  const el = document.getElementById('fatal-error');
  if (el) {
    el.hidden = false;
    el.innerHTML = '<div class="fatal-card"><div class="fatal-emoji">🚧</div><h1>The sanctuary could not start</h1><p>Please reload the page to try again.</p></div>';
  }
});
