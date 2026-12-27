#!/usr/bin/env node
// Browser interaction test for the built web game (dist/). Added in v1.55.
//   npm run build:web && npm run test:interaction
// Needs playwright-core and its Chromium headless shell (the same driver as infographic/build.mjs):
//   npm i --no-save playwright-core && npx playwright-core install chromium-headless-shell
// Plays the real UI at phone size (390x844, touch taps, software WebGL) with the QA hook (?qa=1):
// fresh-launch welcome card and sound chip, First Play Guide start and skip, Store sheet, top toast and scrim,
// golden feather label clearance, the Play button tug-of-war mini-game, and world labels beside the zoom column in the city.
// Prints PASS/FAIL per check; exits 1 on a failure.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const distIndex = path.join(dist, 'index.html');
if (!fs.existsSync(distIndex)) {
  console.error('dist/index.html is missing. Run "npm run build:web" first.');
  process.exit(2);
}

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch {
  console.error('playwright-core is not installed. Install it without saving: npm i --no-save playwright-core && npx playwright-core install chromium-headless-shell');
  process.exit(2);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
  let file = path.join(dist, path.normalize(pathname));
  if (!file.startsWith(dist)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) {
    if (path.extname(pathname)) { res.writeHead(404); res.end('Not found'); return; }
    file = distIndex; // single-page fallback
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block',
});
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (err) => pageErrors.push(String(err?.message ?? err)));

/** Real touch tap on the centre of the first visible element that matches the selector. Waits until the box is on-screen and still (sheets and cards slide in). */
async function tap(selector) {
  const loc = page.locator(selector).first();
  await loc.waitFor({ state: 'visible', timeout: 15000 });
  // Bring the control into view inside its own scroll panel (a sheet button can sit below the fold).
  await loc.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' })).catch(() => {});
  await sleep(120);
  const vh = page.viewportSize()?.height ?? 844;
  let last = null;
  for (let i = 0; i < 40; i++) {
    const b = await loc.boundingBox();
    const still = !!b && !!last && Math.abs(b.x - last.x) < 0.6 && Math.abs(b.y - last.y) < 0.6;
    if (b && b.width >= 2 && b.height >= 2 && b.y >= 0 && b.y + b.height <= vh && still) {
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      return;
    }
    last = b;
    await sleep(90);
  }
  throw new Error(`no stable tap box for ${selector}`);
}

try {
  await page.goto(`http://127.0.0.1:${port}/?qa=1`, { waitUntil: 'load', timeout: 45000 });
  await page.waitForSelector('.welcome-card [data-welcome-play]', { state: 'visible', timeout: 45000 });
  // The preloader fades out above the app and takes every tap until it is gone.
  await page.waitForFunction(() => !document.getElementById('preloader'), null, { timeout: 45000 });
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-welcome-play]');
    const r = b?.getBoundingClientRect();
    return !!r && r.top > 0 && r.bottom <= window.innerHeight && r.width > 10;
  }, null, { timeout: 10000 });
  await sleep(450); // let the welcome sheet finish sliding up
  check('fresh launch shows the welcome card', true);

  // v1.54: the sound chip must not cover the welcome card's main button. Force the chip visible,
  // as it is while browser audio is still locked (hidden=false), then hit-test the button centre.
  await page.evaluate(() => { const chip = document.querySelector('.sound-hint'); if (chip) chip.hidden = false; });
  const welcome = await page.evaluate(() => {
    const chip = document.querySelector('.sound-hint');
    const btn = document.querySelector('[data-welcome-play]');
    const r = btn.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      chipDisplay: chip ? getComputedStyle(chip).display : 'missing',
      hit: !!top?.closest('[data-welcome-play]'),
      top: String(top?.className ?? ''),
      hudTop: getComputedStyle(document.querySelector('.hud-top') ?? document.body).visibility,
    };
  });
  check('sound chip is hidden while the welcome card is open', welcome.chipDisplay === 'none', `display=${welcome.chipDisplay}`);
  check('"Play the tutorial" is the top element at its centre', welcome.hit, `top=${welcome.top}`);
  // v1.56: the top HUD rows (room chip, "Lv N" pill, XP bar, ticket pill) hid behind a top-docked toast and peeked out under it.
  check('top HUD row is hidden while the welcome modal is open', welcome.hudTop === 'hidden', `visibility=${welcome.hudTop}`);

  // Real touch tap starts the First Play Guide.
  await tap('[data-welcome-play]');
  await page.waitForFunction(() => {
    const coach = document.getElementById('tutorial-coach');
    return !!coach && !coach.hidden && !!coach.querySelector('.tut-action-text')?.textContent?.trim();
  }, null, { timeout: 15000 });
  const coach = await page.evaluate(() => ({
    step: document.querySelector('#tutorial-coach .tut-step')?.textContent?.trim() ?? '',
    action: document.querySelector('#tutorial-coach .tut-action-text')?.textContent?.trim() ?? '',
    skip: !!document.querySelector('#tutorial-coach [data-tut-skip]'),
  }));
  check('tap on "Play the tutorial" starts step 1 of the guide', /Step 1 of 10/.test(coach.step) && coach.skip, `${coach.step} / ${coach.action}`);

  // Skip the guide with two real taps (Skip tutorial -> Yes, skip).
  await tap('[data-tut-skip]');
  await page.waitForSelector('[data-tut-skip-confirm]:not([hidden]) [data-tut-skip-yes]', { state: 'visible', timeout: 8000 });
  await tap('[data-tut-skip-yes]');
  await page.waitForFunction(() => {
    const coach = document.getElementById('tutorial-coach');
    return !!document.querySelector('.dock-btn[data-act="scout"]') && (!coach || coach.hidden);
  }, null, { timeout: 15000 });
  check('Skip tutorial (Skip tutorial -> Yes, skip) closes the coach and shows the dock', await page.locator('.dock-btn[data-act="scout"]').isVisible());

  // Store sheet: the sound chip hides behind the modal, and a scrim tap closes the sheet.
  await page.evaluate(() => { const chip = document.querySelector('.sound-hint'); if (chip) chip.hidden = false; });
  await page.evaluate(() => { window.__mpr.store.state.rescuePoints = 500; }); // enough RP for the two seed buys checked below
  await tap('.dock-btn[data-act="store"]');
  await page.waitForSelector('#modal-root .modal-backdrop .modal-panel', { state: 'visible', timeout: 10000 });
  await sleep(400);
  const storeChip = await page.evaluate(() => {
    const chip = document.querySelector('.sound-hint');
    const closeBtn = document.querySelector('#modal-root .modal-panel .modal-close');
    const cr = closeBtn?.getBoundingClientRect();
    const hit = cr ? document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2) : null;
    return {
      display: chip ? getComputedStyle(chip).display : 'missing',
      panel: (document.querySelector('#modal-root .modal-panel')?.innerText ?? '').trim().slice(0, 40),
      hudTop: getComputedStyle(document.querySelector('.hud-top') ?? document.body).visibility,
      closeHit: !!hit && (hit === closeBtn || !!closeBtn?.contains(hit)),
    };
  });
  check('sound chip is hidden while the Store sheet is open', storeChip.display === 'none', `display=${storeChip.display} / ${storeChip.panel}`);
  check('top HUD row is hidden while the Store sheet is open', storeChip.hudTop === 'hidden', `visibility=${storeChip.hudTop}`);
  // v1.56: two quick purchases give two toasts. At the top only the newest may show, clear of the sheet header,
  // and the sheet close button must stay the top element at its centre (stacked toasts covered it before).
  await tap('[data-buy-food="basic_seed"]');
  await page.waitForFunction(() => !!document.querySelector('#toast-root .toast'), null, { timeout: 8000 });
  await tap('[data-buy-food="basic_seed"]');
  await sleep(250);
  const topToast = await page.evaluate(() => {
    const toasts = [...document.querySelectorAll('#toast-root .toast')].filter((t) => getComputedStyle(t).display !== 'none');
    const panel = document.querySelector('#modal-root .modal-panel');
    const closeBtn = panel?.querySelector('.modal-close');
    const tr = toasts[0]?.getBoundingClientRect();
    const pr = panel?.getBoundingClientRect();
    const cr = closeBtn?.getBoundingClientRect();
    const hit = cr ? document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2) : null;
    return {
      shown: document.querySelectorAll('#toast-root .toast').length, visible: toasts.length,
      text: (toasts[0]?.textContent ?? '').trim().slice(0, 48),
      toastBottom: tr ? Math.round(tr.bottom) : null, panelTop: pr ? Math.round(pr.top) : null,
      closeHit: !!hit && (hit === closeBtn || !!closeBtn?.contains(hit)), hitClass: String(hit?.className ?? hit?.tagName ?? ''),
    };
  });
  check('only the newest toast shows at the top with a sheet open, above the sheet header',
    topToast.visible === 1 && topToast.toastBottom !== null && topToast.toastBottom <= topToast.panelTop,
    `visible=${topToast.visible}/${topToast.shown} toastBottom=${topToast.toastBottom} panelTop=${topToast.panelTop} / ${topToast.text}`);
  check('the Store close button is the top element at its centre under a toast', topToast.closeHit, `hit=${topToast.hitClass}`);
  // v1.57: the top toast sits on the sheet's top scrim strip and used to swallow scrim taps. It must let taps through,
  // so a real tap on the toast closes the sheet.
  const through = await page.evaluate(() => {
    const t = [...document.querySelectorAll('#toast-root .toast')].find((x) => getComputedStyle(x).display !== 'none');
    if (!t) return null;
    const r = t.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { pointer: getComputedStyle(t).pointerEvents, hit: String(hit?.className ?? hit?.tagName ?? ''), x, y };
  });
  check('a top toast lets taps through to the sheet scrim', !!through && through.pointer === 'none' && /modal-backdrop/.test(through.hit), `pointer-events=${through?.pointer} hit=${through?.hit}`);
  if (through) await page.touchscreen.tap(through.x, through.y);
  await page.waitForFunction(() => !document.querySelector('#modal-root .modal-backdrop'), null, { timeout: 10000 }).catch(() => {});
  const closed = await page.evaluate(() => {
    const chip = document.querySelector('.sound-hint');
    return { open: !!document.querySelector('#modal-root .modal-backdrop'), display: chip ? getComputedStyle(chip).display : 'missing' };
  });
  check('a tap on the top toast (scrim strip) closes the Store sheet and the chip shows again', !!through && !closed.open && closed.display !== 'none', `open=${closed.open} chipDisplay=${closed.display}`);

  // v1.55: the bird inspect bar lies over the chip's centre. Toggle the bar's hidden flag (as inspecting
  // a bird does) and check the chip hides; the bar is empty here, so no real bird is needed for the rule.
  const inspectChip = await page.evaluate(() => {
    const chip = document.querySelector('.sound-hint');
    const bar = document.getElementById('inspect-bar');
    if (!chip || !bar) return null;
    chip.hidden = false;
    bar.hidden = false;
    const display = getComputedStyle(chip).display;
    bar.hidden = true;
    return { display, back: getComputedStyle(chip).display };
  });
  check('sound chip is hidden while the bird inspect bar shows', inspectChip?.display === 'none' && inspectChip?.back !== 'none', `display=${inspectChip?.display} after=${inspectChip?.back}`);

  // v1.57: the golden feather chip sits on a random tile, so another world label can land on it.
  // Give the HUD a hotspot label and the feather label at the same spot; the feather must lift clear and keep its taps.
  const featherFit = await page.evaluate(() => {
    const hud = window.__mpr.hud;
    hud.setLabels([
      { id: 'hs_bench', text: 'Care Bench', sub: 'Triage & check-ins', world: { x: 0, y: 0, z: 0 }, tone: 'info', kind: 'hotspot' },
      { id: 'golden_feather', text: '✨ Golden feather!', sub: 'Tap to catch it', world: { x: 0, y: 0, z: 0 }, tone: 'warn', kind: 'feather' },
    ]);
    hud.positionLabels(() => ({ x: 195, y: 420, visible: true }));
    const a = document.querySelector('#world-labels [data-label-id="hs_bench"]');
    const b = document.querySelector('#world-labels [data-label-id="golden_feather"]');
    if (!a || !b) return { error: 'labels missing' };
    const ar = a.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const overlap = br.left < ar.right - 1 && br.right > ar.left + 1 && br.top < ar.bottom - 1 && br.bottom > ar.top + 1;
    const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
    hud.setLabels([]); // the game's label refresh puts the real labels back on the next slow tick
    return {
      overlap, gap: Math.round(ar.top - br.bottom), featherHit: !!hit && (hit === b || b.contains(hit)),
      hit: String(hit?.className ?? hit?.tagName ?? ''),
    };
  });
  check('the golden feather label lifts clear of another label at the same spot and keeps its taps',
    !!featherFit && !featherFit.error && !featherFit.overlap && featherFit.gap >= 2 && featherFit.gap <= 8 && featherFit.featherHit,
    featherFit?.error ?? `overlap=${featherFit.overlap} gap=${featherFit.gap}px hit=${featherFit.featherHit} (${featherFit.hit})`);

  // v1.58 Play: the bird card has a Play button beside Treat and Pet. A real tap opens the tug-of-war
  // mini-game; real taps on Pull! win the round, pay the bird and Done closes the panel.
  await page.locator('#modal-root .modal-backdrop').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  const tugBird = await page.evaluate(() => {
    const m = window.__mpr;
    const b = m.store.state.birds.find((x) => x.roomId === 'room_1' && x.lifeStage === 'adult' && !x.pendingTriage) ?? m.store.qaAddBird({ ailment: 'none', name: 'Mochi', roomId: 'room_1', attitude: 'chill', trust: 50, happiness: 50, lifeStage: 'adult', pendingTriage: false });
    m.modals.openBird(b.id);
    return { id: b.id, name: b.name, happiness: b.happiness, trust: b.trust, xp: m.store.state.xp };
  });
  await sleep(450);
  const playBtn = await page.evaluate(() => {
    const b = document.querySelector('#modal-root [data-play-bird]');
    return b ? { text: b.textContent.trim(), disabled: b.disabled, row: [...b.closest('.card-action-row').querySelectorAll('button')].map((x) => x.textContent.trim().slice(0, 14)) } : null;
  });
  await tap('#modal-root [data-play-bird]');
  await page.waitForSelector('#modal-root .modal-tug [data-tug-pull]', { state: 'visible', timeout: 5000 });
  const tugOpen = await page.evaluate(() => {
    const p = document.querySelector('#modal-root .modal-tug');
    const b = p?.querySelector('[data-tug-pull]');
    const r = b?.getBoundingClientRect();
    const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    return { h2: p?.querySelector('h2')?.textContent ?? '', pullHit: !!hit && (hit === b || b.contains(hit)), h: Math.round(r?.height ?? 0) };
  });
  check('the Play button on the bird card opens the tug-of-war mini-game',
    !!playBtn && !playBtn.disabled && playBtn.row.length === 4 && /Play/.test(playBtn.text) && /Tug-of-war/.test(tugOpen.h2) && tugOpen.pullHit && tugOpen.h >= 60,
    playBtn ? `card=[${playBtn.row.join(' | ')}] h2="${tugOpen.h2}" pullHit=${tugOpen.pullHit} h=${tugOpen.h}px` : 'no Play button');
  let tugTaps = 0;
  for (let i = 0; i < 32; i++) {
    const done = await page.evaluate(() => {
      const r = document.querySelector('#modal-root .modal-tug [data-tug-result]');
      return !!r && !r.hidden;
    });
    if (done) break;
    await tap('#modal-root [data-tug-pull]');
    tugTaps += 1;
    await sleep(120);
  }
  const tugWin = await page.evaluate((bird) => {
    const p = document.querySelector('#modal-root .modal-tug');
    const m = window.__mpr;
    const b = m.store.state.birds.find((x) => x.id === bird.id);
    const res = p?.querySelector('[data-tug-result]');
    const reward = p?.querySelector('[data-tug-reward]')?.textContent?.trim() ?? '';
    return {
      shown: !!res && !res.hidden, reward, again: p?.querySelector('[data-tug-again]')?.textContent?.trim() ?? '',
      plays: (b?.tugTimesMs ?? []).length, hGain: (b?.happiness ?? 0) - bird.happiness, tGain: (b?.trust ?? 0) - bird.trust, xpGain: m.store.state.xp - bird.xp,
    };
  }, tugBird);
  check('real taps on Pull! win the tug-of-war, pay the bird and log the game',
    tugWin.shown && /had a blast/.test(tugWin.reward) && /Happiness/.test(tugWin.reward) && /XP/.test(tugWin.reward) && tugWin.plays === 1 && tugWin.hGain >= 1 && tugWin.tGain >= 1 && tugWin.xpGain >= 6 && /Play again \(2 left\)/.test(tugWin.again),
    `taps=${tugTaps} reward="${tugWin.reward.slice(0, 70)}" plays=${tugWin.plays} h+${tugWin.hGain} t+${tugWin.tGain} xp+${tugWin.xpGain} again="${tugWin.again}"`);
  await tap('#modal-root [data-tug-done]');
  await page.waitForFunction(() => !document.querySelector('#modal-root .modal-backdrop'), null, { timeout: 5000 }).catch(() => {});
  const tugClosed = await page.evaluate(() => !document.querySelector('#modal-root .modal-tug') && !window.__mpr.modals.isOpen());
  check('Done closes the tug-of-war panel back to the room', tugClosed, `closed=${tugClosed}`);

  // Go Scouting sheet, then the city view. The fresh save opens scouting at guide step 3, so the QA hook
  // unlocks the step and starts the trip; the sheet itself is opened with a real tap on the dock.
  await page.locator('#modal-root .modal-backdrop').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { window.__mpr.store.state.onboardingStep = 3; });
  await tap('.dock-btn[data-act="scout"]');
  await page.waitForSelector('#modal-root .modal-panel [data-start-trip]', { state: 'visible', timeout: 10000 });
  const scout = await page.evaluate(() => {
    const btn = document.querySelector('[data-start-trip]');
    const heading = document.querySelector('#modal-root .modal-panel h2')?.textContent?.trim() ?? '';
    const res = window.__mpr.store.startCityTrip('basic_seed', 'park_plaza');
    window.__mpr.store.state.onboardingStep = 10; // guide off: the label check below needs no coach blockers
    window.__mpr.modals.close();
    window.__mpr.actions.enterCityView();
    return { heading, enabled: !!btn && !btn.disabled, started: !!res?.ok };
  });
  check('tap on "Go Scouting" opens the scouting sheet with an enabled Visit button', /Go Scouting/.test(scout.heading) && scout.enabled && scout.started, `${scout.heading} enabled=${scout.enabled} trip=${scout.started}`);
  await page.waitForFunction(() => window.__mpr?.getStats().view === 'city', null, { timeout: 15000 });
  // v1.56: the guide must be fully hidden before the label hit test (its tap blockers cover the plaza until then),
  // and the HUD needs a few frames to slide the labels after positionLabels() is replaced.
  await page.waitForFunction(() => document.getElementById('tutorial-coach')?.hidden === true, null, { timeout: 10000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll('#world-labels .world-label').length > 0, null, { timeout: 10000 }).catch(() => {});
  await sleep(500);
  const labelFit = await page.evaluate(() => {
    const zf = document.querySelector('.zoom-fabs');
    const labels = [...document.querySelectorAll('#world-labels .world-label')];
    if (!zf) return { error: 'no .zoom-fabs' };
    if (!labels.length) return { error: 'no .world-label' };
    const zr = zf.getBoundingClientRect();
    // Put every label at the centre of the "+" button; the HUD must slide each one left of the zoom column.
    // positionLabels() applies the transforms at once, so measure straight after the call: the game frame
    // loop installs its own projector again on the next frame.
    window.__mpr.hud.positionLabels(() => ({ x: zr.left + zr.width / 2, y: zr.top + zr.height / 2, visible: true }));
    const overlap = [];
    let hitOk = false;
    let minLeft = Infinity;
    let maxRight = -Infinity;
    let checked = 0;
    let hitInfo = '';
    for (const el of labels) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || el.style.opacity === '0') continue;
      checked += 1;
      minLeft = Math.min(minLeft, r.left);
      maxRight = Math.max(maxRight, r.right);
      if (r.right > zr.left - 6 + 0.5 && r.bottom > zr.top - 6 && r.top < zr.bottom + 6) overlap.push((el.textContent ?? '').trim().slice(0, 24));
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && el.contains(top)) hitOk = true;
      hitInfo = `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} -> ${top ? top.tagName + '.' + String(top.className).slice(0, 30) : 'null'}`;
    }
    // v1.56: keep one decimal for the left/right check. Rounding both sides to whole pixels turned a real 6 px
    // gap (placeLabel keeps zoom.left - 6) into 330 vs 335 and failed by 0.5 px; the slide itself is fine.
    const r1 = (n) => Math.round(n * 10) / 10;
    return {
      count: labels.length, checked, zoomLeft: r1(zr.left), zoomTop: Math.round(zr.top),
      minLeft: r1(minLeft), maxRight: r1(maxRight), overlap, hitOk, hitInfo,
    };
  });
  check(
    'city labels slide left of the zoom column (no overlap with "+")',
    !labelFit.error && labelFit.checked > 0 && labelFit.overlap.length === 0 && labelFit.maxRight <= labelFit.zoomLeft - 5,
    labelFit.error ? labelFit.error : `labels=${labelFit.checked} maxRight=${labelFit.maxRight} zoomLeft=${labelFit.zoomLeft} overlap=${labelFit.overlap.length}`,
  );
  check('a slid label is still the top element at its own centre', !!labelFit.hitOk, `hit=${labelFit.hitOk} ${labelFit.hitInfo ?? ''}`);

  // v1.56: the city bar is ~160 px tall, so bottom toasts used to sit on its Scatter / Orbit / Head Home row.
  // Empty the seed pouch and drag on the plaza: the real UI shows the "Out of ..." warning toast.
  await page.evaluate(() => { window.__mpr.store.state.pantry.basic_seed = 0; });
  const vp = page.viewportSize();
  const cx = (vp?.width ?? 390) / 2;
  const cy = (vp?.height ?? 844) * 0.5;
  await page.mouse.move(cx - 8, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 10, cy + 8, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(() => !!document.querySelector('#toast-root .toast'), null, { timeout: 8000 }).catch(() => {});
  const cityToast = await page.evaluate(() => {
    const t = document.querySelector('#toast-root .toast');
    const bar = document.querySelector('.hud-city-bottom');
    if (!t || !bar) return { error: 'missing toast or city bar', toast: !!t, bar: !!bar };
    const tr = t.getBoundingClientRect();
    const br = bar.getBoundingClientRect();
    let blocked = 0;
    for (const b of bar.querySelectorAll('[data-act]')) {
      const r = b.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && (t === top || t.contains(top))) blocked += 1;
    }
    return {
      text: (t.textContent ?? '').trim().slice(0, 48), gap: Math.round(br.top - tr.bottom), blocked,
      lift: getComputedStyle(document.documentElement).getPropertyValue('--bottom-bar-lift').trim(),
      barHeight: Math.round(br.height),
    };
  });
  check('a city toast sits above the city bar and blocks none of its buttons',
    !cityToast.error && cityToast.gap >= 6 && cityToast.blocked === 0,
    cityToast.error ? `${cityToast.error} toast=${cityToast.toast} bar=${cityToast.bar}` : `gap=${cityToast.gap}px blocked=${cityToast.blocked} barH=${cityToast.barHeight} lift=${cityToast.lift} / ${cityToast.text}`);
} catch (err) {
  check('run completed without an exception', false, String(err?.message ?? err).split('\n')[0].slice(0, 200));
}

check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | ').slice(0, 240));

await context.close();
await browser.close();
await new Promise((resolve) => server.close(resolve));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks pass`);
if (failed.length) {
  console.log('Failed: ' + failed.map((f) => f.name).join('; '));
  process.exit(1);
}
