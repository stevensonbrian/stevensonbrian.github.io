import * as THREE from 'three';
import './fonts.css';
import './style.css';
import './ui/portfolio.css';
import './ui/items.css';
import { PixelPipeline } from './render/PixelPipeline';
import { World, type InteractId } from './scene/World';
import { CameraRig } from './controls/CameraRig';
import { Input } from './interact/Input';
import { AudioEngine } from './audio/AudioEngine';
import { AdaptiveQuality } from './render/AdaptiveQuality';
import { hydrateIcons, iconSVG } from './ui/icons';
import { renderPortfolio } from './ui/portfolio';
import { pixelOverlay } from './ui/pixelate';
import { profile } from './content/profile';
import { site } from './content/site';
import { ItemCards } from './ui/itemCards';
import { startTips } from './ui/tips';
import { Discoveries, type DiscoveryId } from './ui/discoveries';
import { SKY_ORDER, SKY_LABEL, type SkyId } from './scene/exterior';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
hydrateIcons();

const portfolioEl = $<HTMLElement>('portfolio');
let portfolioOpen = false;
let onPortfolioClosed: () => void = () => {};
let focusBeforePortfolio: HTMLElement | null = null;
/** everything behind the overlay: unreachable by Tab / screen readers while it is open */
const setBackgroundInert = (on: boolean) => {
  for (const id of ['stage', 'hud-top', 'hud-bottom', 'help', 'found', 'walk-pad', 'tooltip']) {
    const el = document.getElementById(id);
    if (el) (el as HTMLElement & { inert: boolean }).inert = on;
  }
};
/** where the laptop screen sits on screen right now (set once the cabin runs) */
let laptopScreenRect: (() => { l: number; t: number; r: number; b: number } | null) | null = null;
/** the Portfolio app's dock icon on the laptop, on the page (null when the desktop isn't showing) */
let laptopIconRect: (() => { l: number; t: number; r: number; b: number } | null) | null = null;
/** set on close so the laptop's camera move does not reopen the portfolio while it eases out */
let suppressAutoOpen = false;
/** the cabin is running: the portfolio opens framed over the laptop, with the cabin around it */
let cabinRunning = false;
/** ask the cabin to lean in to the laptop (the portfolio then zooms out of its screen) */
let requestPortfolio: (hash?: string) => void = (hash) => openPortfolio(hash);
/** the zoom between the laptop screen and the framed page is running */
let zooming = false;
/** the camera's seat while the portfolio is open over the laptop (metres in front of the screen, up, fov) */
const LAPTOP_DIST = 0.46, LAPTOP_UP = 0.02, LAPTOP_FOV = 50;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const frameEl = $<HTMLElement>('pf-frame');

/**
 * The page as a transform of the laptop screen: scaled to the screen's width, centred on it,
 * and cropped to its height, so it looks like the screen itself coming toward you.
 */
/** the framed window's own shape: rounded, or square when the green button has it filling the screen */
const fullClip = () => `inset(0px 0px 0px 0px round ${document.body.classList.contains('pf-max') ? 0 : 11}px)`;
function screenPose(): Keyframe | null {
  const s = laptopScreenRect?.();
  if (!s) return null;
  const f = portfolioEl.getBoundingClientRect();
  if (f.width < 50 || f.height < 50) return null;
  // the whole window, title bar and all, fits inside the laptop screen (like a window
  // opening on it), centred, with a little of the screen showing around it
  const sw = s.r - s.l, sh = s.b - s.t;
  const k = Math.min(sw / f.width, sh / f.height) * 0.9;
  const tx = s.l + (sw - f.width * k) / 2 - f.left, ty = s.t + (sh - f.height * k) / 2 - f.top;
  return {
    transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${k.toFixed(4)})`,
    clipPath: `inset(0px 0px 0px 0px round ${(4 / k).toFixed(1)}px)`,
  };
}

/**
 * The page shrunk onto the Portfolio app's dock icon (macOS "scale" effect: windows grow
 * out of, and shrink back into, the icon that opened them). Null when no dock is showing.
 */
function iconPose(): Keyframe | null {
  const s = laptopIconRect?.();
  if (!s) return null;
  const f = portfolioEl.getBoundingClientRect();
  if (f.width < 50 || f.height < 50) return null;
  const k = Math.min((s.r - s.l) / f.width, (s.b - s.t) / f.height);
  const tx = (s.l + s.r) / 2 - f.width * k / 2 - f.left, ty = (s.t + s.b) / 2 - f.height * k / 2 - f.top;
  return {
    transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${k.toFixed(4)})`,
    clipPath: `inset(0px 0px 0px 0px round ${(Math.min(f.width, f.height) * 0.12).toFixed(1)}px)`,
  };
}

/**
 * Open the standard portfolio. With the cabin running it sits framed over the laptop
 * (the cabin stays visible around it). `zoom` grows it out of the laptop screen; `first`
 * shows it at once (the first visit, revealed as the loading screen fades).
 */
function openPortfolio(hash?: string, how: 'zoom' | 'first' | 'plain' = 'plain') {
  if (!portfolioEl.innerHTML) renderPortfolio(portfolioEl, closePortfolio);
  if (!portfolioOpen) focusBeforePortfolio = document.activeElement as HTMLElement | null;
  setBackgroundInert(true);
  const framed = cabinRunning;
  portfolioEl.classList.toggle('framed', framed);
  document.body.classList.toggle('pf-framed', framed);
  frameEl.hidden = !framed;
  portfolioEl.hidden = false;
  const wasOpen = portfolioOpen;
  // the route map opens at the latest stop; earlier ones are a scroll to the left
  if (!wasOpen) portfolioEl.querySelectorAll('.pf-map-scroll').forEach((m) => { m.scrollLeft = m.scrollWidth; });
  portfolioOpen = true;
  if (hash) portfolioEl.querySelector(hash)?.scrollIntoView();
  else if (!wasOpen) portfolioEl.scrollTop = 0;
  if (framed) {
    portfolioEl.classList.add('open');
    frameEl.classList.add('open');
    const motion = how === 'zoom' && !wasOpen && !reduceMotion();
    const icon = motion ? iconPose() : null;
    const from = icon ?? (motion ? screenPose() : null);
    if (icon) {
      // like a Mac app opening: the window grows out of its dock icon with a fast ease-out,
      // starting as a coarse pixel version of itself and sharpening as it reaches full size
      zooming = true;
      const D = 460;
      const steps: [number, number][] = [[0, 24], [0.16, 12], [0.3, 6], [0.46, 3], [0.62, 0]];
      const px = makePixels(24);
      // one continuous ease-out for the whole move: quick start, a single smooth slow-down
      const a = portfolioEl.animate([
        { ...icon, opacity: 0.6 },
        { opacity: 1, offset: 0.18 },
        { transform: 'none', clipPath: fullClip(), opacity: 1 },
      ], { duration: D, easing: 'cubic-bezier(.2, .7, .25, 1)' });
      pixelSteps(px, a, D, steps);
      a.onfinish = a.oncancel = () => { zooming = false; };
    } else if (from) {
      // the page lights up on the laptop screen as a coarse pixel version of itself, then
      // comes forward and sharpens step by step (a pixel-art "resolve")
      zooming = true;
      const D = 900;
      const px = makePixels(24);
      const a = portfolioEl.animate([
        { ...from, opacity: 0 },
        { ...from, opacity: 1, offset: 0.12 },
        { ...from, opacity: 1, offset: 0.2, easing: 'cubic-bezier(.3, 0, .15, 1)' },
        { transform: 'none', clipPath: fullClip(), opacity: 1 },
      ], { duration: D });
      pixelSteps(px, a, D, [[0, 24], [0.46, 12], [0.6, 6], [0.73, 3], [0.86, 0]]);
      a.onfinish = a.oncancel = () => { zooming = false; };
    }
  } else {
    void portfolioEl.offsetWidth;
    requestAnimationFrame(() => portfolioEl.classList.add('open'));
  }
  portfolioEl.focus({ preventScroll: true });
}
/** step a pixel version of the page along with an animation: [fraction, block size (0 = the real page)] */
/** the pixel copy is drawn from the page's unscaled layout: make it before the zoom starts */
function makePixels(first: number) {
  try { const px = pixelOverlay(portfolioEl); px.prepare([24, 12, 6, 3]); px.step(first); return px; } catch { return null; }
}
function pixelSteps(px: ReturnType<typeof makePixels>, a: Animation, duration: number, steps: [number, number][], keepAtEnd = false) {
  if (!px) return;
  const tick = () => {
    const over = a.playState === 'finished' || a.playState === 'idle';
    if (over) { if (keepAtEnd) setTimeout(() => px.remove(), 50); else { px.step(0); setTimeout(() => px.remove(), 400); } return; }
    const f = Number(a.currentTime ?? 0) / duration;
    let b = steps[0][1];
    for (const [at, size] of steps) if (f >= at) b = size;
    px.step(b);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function closePortfolio() {
  if (!portfolioOpen) return;
  suppressAutoOpen = true;
  portfolioOpen = false;
  setBackgroundInert(false);
  frameEl.classList.remove('open');
  const done = () => {
    if (portfolioOpen) return;
    portfolioEl.hidden = true; frameEl.hidden = true;
    portfolioEl.classList.remove('open', 'framed');
    document.body.classList.remove('pf-framed');
  };
  const framed = portfolioEl.classList.contains('framed');
  // closing mid-way through the opening zoom: drop it and go back from where the page is now
  for (const an of portfolioEl.getAnimations()) an.cancel();
  const motion = framed && !reduceMotion();
  const icon = motion ? iconPose() : null;
  const to = icon ? null : motion ? screenPose() : null;
  if (icon) {
    // like a Mac window closing into its dock icon: it shrinks with an ease-in and coarsens
    // into pixels on the way down
    zooming = true;
    const D = 520;
    const px = makePixels(0);
    const a = portfolioEl.animate([
      { transform: 'none', clipPath: fullClip(), opacity: 1, easing: 'cubic-bezier(.55, 0, .75, .2)' },
      { opacity: 1, offset: 0.8 },
      { ...icon, opacity: 0 },
    ], { duration: D });
    pixelSteps(px, a, D, [[0, 0], [0.18, 3], [0.34, 6], [0.5, 12], [0.64, 24]], true);
    a.onfinish = a.oncancel = () => { zooming = false; done(); onPortfolioClosed(); };
  } else if (to) {
    // the reverse: the page coarsens into pixels as it settles back onto the laptop screen
    zooming = true;
    const D = 760;
    const px = makePixels(0);
    const a = portfolioEl.animate([
      { transform: 'none', clipPath: fullClip(), opacity: 1, easing: 'cubic-bezier(.6, 0, .4, 1)' },
      { ...to, opacity: 1, offset: 0.82 },
      { ...to, opacity: 0 },
    ], { duration: D });
    pixelSteps(px, a, D, [[0, 0], [0.14, 3], [0.3, 6], [0.48, 12], [0.64, 24]], true);
    a.onfinish = a.oncancel = () => { zooming = false; done(); onPortfolioClosed(); };
  } else {
    portfolioEl.classList.remove('open');
    setTimeout(done, framed ? 0 : 800);
    onPortfolioClosed();
  }
  const back = focusBeforePortfolio;
  focusBeforePortfolio = null;
  if (back && back !== document.body && document.contains(back)) back.focus({ preventScroll: true });
}
frameEl.addEventListener('click', () => closePortfolio());
// real links (work without JS / in a new tab); a plain click opens the overlay in place
const intercept = (id: string, hash?: string) => $(id).addEventListener('click', (e) => {
  const me = e as MouseEvent;
  if (me.metaKey || me.ctrlKey || me.shiftKey || me.button !== 0) return;
  e.preventDefault();
  requestPortfolio(hash);
});
intercept('btn-portfolio');
// Resume: open the PDF when one is published, otherwise the résumé section of the portfolio
{
  const rb = $<HTMLAnchorElement>('btn-resume');
  if (profile.resume.url) { rb.href = profile.resume.url; rb.target = '_blank'; rb.rel = 'noopener'; }
  else intercept('btn-resume', '#pf-resume');
}
// shareable deep links: /#portfolio or /#pf-<section> open the standard portfolio directly
// (with the cabin running, the first visit opens the portfolio anyway: see start())
const deepHash = location.hash.startsWith('#pf-') ? location.hash : undefined;
/** /#cabin starts in the seat instead of on the portfolio */
const startInCabin = location.hash === '#cabin';

function webgl2Available() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

/** No usable 3D: show the standard portfolio on its own. */
function fallbackToPortfolio() {
  $('loading').classList.add('done');
  $('stage').hidden = true;
  $('hud-bottom').hidden = true;
  cabinRunning = false;
  onPortfolioClosed = () => openPortfolio();
  requestPortfolio = (hash) => openPortfolio(hash);
  openPortfolio(deepHash);
}

if (!webgl2Available()) fallbackToPortfolio();
else {
  try { start(); } catch (err) { console.error('3D cabin failed to start', err); fallbackToPortfolio(); }
}

function start() {
  const canvas = $<HTMLCanvasElement>('view');
  const params = new URLSearchParams(location.search);
  const pipeline = new PixelPipeline(canvas);
  // if the GPU drops the context (driver reset, memory pressure on phones), reload cleanly once it returns
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    const l = $('loading'); l.classList.remove('done');
    const w = $('load-word'); w.textContent = site.reconnecting;
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  const res = Number(params.get('res'));
  const fixedRes = res >= 200 && res <= 720;
  if (fixedRes) pipeline.targetHeight = res;
  const world = new World();
  pipeline.insets = world.insets;
  const rig = new CameraRig(window.innerWidth / window.innerHeight);
  // compile every shader up front (three compiles lazily on first sight, which made quick
  // turns toward unseen parts of the cabin hitch). Layer 1 holds the glass and the air.
  {
    rig.camera.layers.enable(1);
    try {
      // compile() skips hidden objects, so show everything for the duration
      const hidden: THREE.Object3D[] = [];
      for (const root of [world.scene, world.exterior.scene]) root.traverse((o) => { if (!o.visible && o.layers.mask !== 1 << 31) { hidden.push(o); o.visible = true; } });
      pipeline.renderer.compile(world.scene, rig.camera);
      pipeline.renderer.compile(world.exterior.scene, world.exterior.camera);
      for (const o of hidden) o.visible = false;
    } catch (err) { console.warn('shader precompile skipped', err); }
  }
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  rig.reducedMotion = reducedQuery.matches;
  reducedQuery.addEventListener?.('change', (e) => { rig.reducedMotion = e.matches; });
  startTips(document.getElementById('hint-tip')!, () => reducedQuery.matches);
  const audio = new AudioEngine();

  const resize = () => {
    pipeline.resize();
    rig.setAspect(pipeline.lowW / pipeline.lowH);
  };
  window.addEventListener('resize', resize);
  resize();
  // automatic resolution steps on slow GPUs (off when ?res= is given or under automation, so QA stays repeatable)
  const quality = new AdaptiveQuality((h) => { pipeline.targetHeight = h; resize(); pipeline.shadowsDirty = true; },
    !fixedRes && !navigator.webdriver);
  if (quality.enabled && quality.height !== pipeline.targetHeight) { pipeline.targetHeight = quality.height; resize(); }

  // ------------------------------------------------------------ interactions
  const help = $('help');
  const raycaster = new THREE.Raycaster();
  raycaster.layers.enableAll();
  const targets = world.raycastTargets();
  const H = site.cabin.hover;
  const labels: Record<InteractId, string> = {
    laptop: H.laptop, ife: H.ife, window: H.window, dimmerUp: H.dimmer_up,
    dimmerDown: H.dimmer_down, readingLight: H.reading_light, earbuds: H.earbuds, tray: H.tray_out,
    passport: H.passport, ticket: H.ticket, notebook: H.notebook, safetyCard: H.safety_card,
    sketchbook: H.sketchbook, guidebook: H.guidebook, meal: H.meal, boba: H.boba, carryOn: H.carry_on,
  };
  // the seat-pocket items open small cards over the cabin
  const cards = new ItemCards(profile, {
    onClose: () => {},
    openPortfolio: (hash) => requestPortfolio(hash),
    setBackgroundInert,
  });
  const tooltip = $<HTMLDivElement>('tooltip');
  let mode: 'free' | 'laptop' | 'ife' = 'free';
  let lastActivity = performance.now();

  const pick = (ndc: THREE.Vector2): InteractId | null => {
    raycaster.setFromCamera(ndc, rig.camera);
    const hit = raycaster.intersectObjects(targets, false)[0];
    if (!hit || hit.distance > 3.5) return null;
    return hit.object.userData.interact as InteractId;
  };

  let pendingLaptop = false;
  let pendingHash: string | undefined;
  /** the portfolio was asked for directly: open it as soon as the laptop is in view */
  let wantPortfolio = false;
  let lastTrayS = 0;
  const tm = world.trayMotion;
  const syncTrayButton = () => {
    const b = $('btn-tray');
    const out = tm.target === 0;
    b.setAttribute('aria-pressed', String(!out));
    b.setAttribute('aria-label', out ? 'Stow tray table' : 'Open tray table');
    b.title = `${out ? 'Stow' : 'Open'} tray table (T)`;
    labels.tray = out ? H.tray_out : H.tray_in;
    labels.laptop = out ? H.laptop : H.laptop_stowed;
  };
  const toggleTray = () => {
    if (mode !== 'free') unfocus();
    pendingLaptop = false;
    tm.toggle();
    syncTrayButton();
  };
  /** on narrow (portrait) screens widen the view so the cabin still shows beside the page */
  const laptopFov = () => {
    const aspect = rig.camera.aspect, minH = 62;
    const v = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(minH) / 2) / aspect) * 180 / Math.PI;
    return THREE.MathUtils.clamp(Math.max(LAPTOP_FOV, v), LAPTOP_FOV, 100);
  };
  const focusLaptop = (instant = false) => {
    if (!tm.deployed) {
      // the laptop lives on the tray: bring it back out first, then lean in
      if (tm.target !== 0) { tm.toggle(); syncTrayButton(); }
      pendingLaptop = true;
      return;
    }
    const sm = world.ws.screenMesh;
    const c = sm.getWorldPosition(new THREE.Vector3());
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(sm.getWorldQuaternion(new THREE.Quaternion()));
    // far enough back that the tray and window frame the page; aimed a touch low so the keyboard sits behind the page
    rig.setFocus({ position: c.clone().addScaledVector(n, LAPTOP_DIST).add(new THREE.Vector3(0, LAPTOP_UP, 0)), target: c.clone().add(new THREE.Vector3(0, rig.camera.aspect < 0.8 ? 0.09 : -0.028, 0)), fov: laptopFov() });
    if (instant) rig.snapFocus();
    mode = 'laptop';
    suppressAutoOpen = false;
    audio.setFocus(1);
    document.body.classList.add('focused');
  };
  const focusIfe = () => {
    const m = world.ifeMesh;
    const c = m.getWorldPosition(new THREE.Vector3());
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(m.getWorldQuaternion(new THREE.Quaternion()));
    rig.setFocus({ position: c.clone().addScaledVector(n, 0.5).add(new THREE.Vector3(0, 0.015, 0)), target: c, fov: 40 });
    world.ife.mode = 'info';
    world.ifeFocus = 1;
    mode = 'ife';
  };
  const unfocus = () => {
    rig.clearFocus();
    world.ws.screen.sleep();
    wantPortfolio = false;
    world.ife.mode = 'map';
    world.ifeFocus = 0;
    mode = 'free';
    audio.setFocus(0);
    document.body.classList.remove('focused');
  };
  onPortfolioClosed = () => { if (mode === 'laptop') unfocus(); };
  cabinRunning = true;
  requestPortfolio = (hash) => {
    if (portfolioOpen) { if (hash) portfolioEl.querySelector(hash)?.scrollIntoView(); return; }
    pendingHash = hash;
    if (mode === 'laptop' && rig.focusProgress > 0.8) { world.ws.screen.wake(true); openPortfolio(hash, 'zoom'); pendingHash = undefined; return; }
    focusLaptop();
    wantPortfolio = true;
  };
  // the Portfolio app in the laptop's dock
  world.ws.screen.onLaunch = () => { if (!portfolioOpen && mode === 'laptop') openPortfolio(pendingHash, 'zoom'); pendingHash = undefined; };
  /** where a pointer meets the laptop screen, in its pixels (null: not on it, or not leaned in) */
  const screenRay = new THREE.Raycaster();
  const screenPx = (ndc: THREE.Vector2 | null): [number, number] | null => {
    if (!ndc || mode !== 'laptop' || rig.focusProgress < 0.9 || portfolioOpen) return null;
    screenRay.setFromCamera(ndc, rig.camera);
    const hit = screenRay.intersectObject(world.ws.screenMesh, false)[0];
    if (!hit?.uv) return null;
    const sc = world.ws.screen;
    return [hit.uv.x * sc.w, (1 - hit.uv.y) * sc.h];
  };
  laptopScreenRect = () => {
    const ins = world.insets[0];
    if (!ins.enabled) return null;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    const v = new THREE.Vector3();
    for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      v.copy(ins.origin).addScaledVector(ins.u, a).addScaledVector(ins.v, c).project(rig.camera);
      const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
    }
    return r - l > 20 && b - t > 20 ? { l, t, r, b } : null;
  };
  laptopIconRect = () => {
    const ins = world.insets[0], sc = world.ws.screen;
    const ic = sc.iconRect('portfolio');
    if (!ins.enabled || !ic) return null;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    const v = new THREE.Vector3();
    // canvas pixels → the screen's plane (its origin is the bottom-left corner, v points up)
    for (const [x, y] of [[ic.x, ic.y], [ic.x + ic.w, ic.y], [ic.x, ic.y + ic.h], [ic.x + ic.w, ic.y + ic.h]]) {
      v.copy(ins.origin).addScaledVector(ins.u, x / sc.w).addScaledVector(ins.v, 1 - y / sc.h).project(rig.camera);
      const px = (v.x + 1) / 2 * innerWidth, py = (1 - v.y) / 2 * innerHeight;
      l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py);
    }
    return r - l > 4 ? { l, t, r, b } : null;
  };

  const setReading = (on: boolean) => {
    world.lights.setReading(on);
    pipeline.shadowsDirty = true;
    const b = $('btn-light');
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', `Reading light: ${on ? 'on' : 'off'}`);
  };
  const setSound = async (on: boolean) => {
    await audio.setEnabled(on);
    const b = $('btn-sound');
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', `Cabin sound: ${on ? 'on' : 'off'}`);
    b.title = `Cabin sound (${on ? 'on' : 'off'})`;
    b.querySelector('[data-icon]')!.innerHTML = iconSVG(on ? 'soundOn' : 'soundOff');
    (world.ws.earbudLed.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 2.5 : 0;
  };
  // the view outside: cycles through looks; ?sky=<id> picks one on load
  const statusEl = $('status');
  let statusTimer = 0;
  const showStatus = (text: string) => {
    statusEl.textContent = text;
    statusEl.classList.add('show');
    clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => statusEl.classList.remove('show'), 2400);
  };
  // the star button: a tally of things found and done in the cabin
  const found = new Discoveries($<HTMLButtonElement>('btn-found'), (text) => showStatus(text),
    window.matchMedia('(hover: none) and (pointer: coarse)').matches);
  const ACT_FIND: Partial<Record<InteractId, DiscoveryId>> = {
    laptop: 'laptop', ife: 'ife', window: 'window', dimmerUp: 'shade', dimmerDown: 'shade', readingLight: 'reading_light',
    earbuds: 'sound', tray: 'tray', passport: 'passport', ticket: 'ticket', notebook: 'notebook', safetyCard: 'safety_card',
    sketchbook: 'sketchbook', guidebook: 'guidebook', meal: 'meal', boba: 'boba', carryOn: 'carry_on',
  };
  const setSky = (id: SkyId, instant = false) => {
    world.exterior.setSky(id, instant);
    const b = $('btn-sky');
    b.setAttribute('aria-label', `Outside: ${SKY_LABEL[id]}. Change the view outside`);
    b.title = `Outside: ${SKY_LABEL[id]} (O)`;
    pipeline.shadowsDirty = true;
  };
  const cycleSky = () => {
    const i = SKY_ORDER.indexOf(world.exterior.sky_id);
    const id = SKY_ORDER[(i + 1) % SKY_ORDER.length];
    setSky(id);
    showStatus(`${site.cabin.outside_message} · ${SKY_LABEL[id]}`);
    found.mark('sky');
  };
  {
    const q = params.get('sky') as SkyId | null;
    setSky(q && SKY_ORDER.includes(q) ? q : 'sunset', true);
  }
  const nudgeWindow = (d: number) => {
    world.windowDimTarget = THREE.MathUtils.clamp(Math.round((world.windowDimTarget + d) * 4) / 4, 0, 1);
  };

  const act = (id: InteractId) => {
    audio.click(id === 'window' ? 'soft' : 'button');
    const f = ACT_FIND[id]; if (f) found.mark(f);
    switch (id) {
      case 'laptop': focusLaptop(); break;
      case 'ife': if (mode === 'ife') unfocus(); else focusIfe(); break;
      case 'window': {
        if (mode !== 'free') unfocus();
        const atWindow = Math.abs(rig.tYaw - 42) < 8 && Math.abs(rig.tPitch + 4) < 8 && rig.tLean > 0.7;
        if (atWindow) rig.reset(); else rig.lookAtAngles(42, -4, 1);
        break;
      }
      case 'dimmerUp': nudgeWindow(-0.25); break;
      case 'dimmerDown': nudgeWindow(0.25); break;
      case 'readingLight': setReading(!world.lights.readingOn); break;
      case 'earbuds': setSound(!audio.enabled); break;
      case 'tray': toggleTray(); break;
      case 'passport': case 'ticket': case 'notebook': case 'safetyCard':
      case 'sketchbook': case 'guidebook': case 'meal': case 'carryOn':
        if (mode !== 'free') unfocus();
        tooltip.hidden = true;
        cards.open(id);
        break;
      case 'boba': world.offDuty.sip(); audio.click('soft'); break;
    }
  };

  const input = new Input(canvas, rig, {
    onClick: (ndc) => {
      const sp = screenPx(ndc);
      if (sp) { const app = world.ws.screen.click(sp[0], sp[1]); if (app) audio.click(app === 'portfolio' ? 'button' : 'soft'); return; }
      const id = pick(ndc);
      if (id) act(id);
      else if (mode === 'ife') unfocus();
    },
    onHover: (ndc, x, y) => {
      const sp = screenPx(ndc);
      const app = world.ws.screen.pointer(sp ? sp[0] : null, sp ? sp[1] : 0);
      const id = ndc && !rig.focusing ? pick(ndc) : null;
      canvas.classList.toggle('hot', !!id || !!app);
      if (id) {
        const text = id === 'window' && Math.abs(rig.tYaw - 42) < 8 && rig.tLean > 0.7 ? H.window_back : labels[id];
        if (tooltip.textContent !== text) tooltip.textContent = text;
        tooltip.hidden = false; tooltip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
      } else if (!tooltip.hidden) tooltip.hidden = true;
      world.ws.screen.hover = id === 'laptop';
    },
    onReset: () => {
      if (cards.isOpen) { cards.close(); return; }
      if (portfolioOpen) { closePortfolio(); return; }
      if (!help.hidden) { toggleHelp(false); $('btn-help').focus(); return; }
      if (!found.sheet.hidden) { found.toggle(false); $('btn-found').focus(); return; }
      if (mode !== 'free') unfocus();
      rig.reset();
    },
    onEnter: () => {
      if (portfolioOpen || cards.isOpen) return;
      // on the laptop's desktop Enter opens the Portfolio app; anywhere else it leans in
      if (mode === 'laptop' && world.ws.screen.desktop) world.ws.screen.open('portfolio');
      else focusLaptop();
    },
    onActivity: () => { lastActivity = performance.now(); },
  });

  // ------------------------------------------------------------ HUD wiring
  $('btn-light').addEventListener('click', () => { found.mark('reading_light'); setReading(!world.lights.readingOn); });
  $('btn-sound').addEventListener('click', () => { found.mark('sound'); setSound(!audio.enabled); });
  $('btn-tray').addEventListener('click', () => { found.mark('tray'); audio.click('soft'); toggleTray(); });
  $('btn-sky').addEventListener('click', () => { audio.click('button'); cycleSky(); });
  // single-key shortcuts (ignored while typing or while the portfolio is open)
  window.addEventListener('keydown', (e) => {
    if (portfolioOpen || cards.isOpen || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (k === 't') act('tray');
    else if (k === 'l') act('readingLight');
    else if (k === 'm') act('earbuds');
    else if (k === 'f') act('ife');
    else if (k === '[') act('dimmerUp');
    else if (k === ']') act('dimmerDown');
    else if (k === 'o') cycleSky();
    else if (k === 'v') toggleAisle();
  });
  // stand up into the aisle and look down the cabin (and sit back down)
  const aisleBtn = $<HTMLButtonElement>('btn-aisle');
  const syncAisle = () => {
    aisleBtn.setAttribute('aria-pressed', String(rig.inAisle));
    const label = rig.inAisle ? 'Sit back down' : 'Stand in the aisle';
    aisleBtn.setAttribute('aria-label', label); aisleBtn.title = `${label} (V)`;
    walkPad.hidden = !rig.inAisle;
    if (!rig.inAisle) input.walkHold = 0;
  };
  // phones: hold the arrows to walk forward or back along the aisle
  const walkPad = $<HTMLDivElement>('walk-pad');
  for (const [id, dir] of [['btn-walk-fwd', 1], ['btn-walk-back', -1]] as const) {
    const b = $<HTMLButtonElement>(id);
    const stop = () => { if (input.walkHold === dir) input.walkHold = 0; b.classList.remove('held'); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); input.walkHold = dir; b.classList.add('held'); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(ev, stop);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    // a keyboard or switch press takes one step
    b.addEventListener('click', (e) => { if (e.detail === 0) rig.walk(dir * 0.8); });
  }
  const toggleAisle = () => {
    if (mode !== 'free') unfocus();
    rig.setAisle(!rig.inAisle);
    syncAisle();
    if (rig.inAisle) found.mark('aisle');
  };
  aisleBtn.addEventListener('click', () => { audio.click('button'); toggleAisle(); });
  $('btn-reset').addEventListener('click', () => { if (mode !== 'free') unfocus(); rig.reset(); });
  $('brand').addEventListener('click', (e) => { e.preventDefault(); if (mode !== 'free') unfocus(); rig.reset(); });
  $('btn-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  const toggleHelp = (show?: boolean) => {
    const s = show ?? help.hidden;
    help.hidden = !s;
    $('btn-help').setAttribute('aria-expanded', String(s));
    if (s) found.toggle(false);
    if (s) $('help-close').focus({ preventScroll: true });
  };
  $('btn-help').addEventListener('click', () => toggleHelp());
  $('btn-found').addEventListener('click', () => { if (!found.sheet.hidden) toggleHelp(false); });
  $('help-close').addEventListener('click', () => toggleHelp(false));

  // ------------------------------------------------------------ loop
  const clock = new THREE.Clock();
  let time = 0;
  let frames = 0;
  const resetBtn = $<HTMLButtonElement>('btn-reset');
  let last = performance.now();
  let loopErrors = 0;
  let shadowTick = 0, wasMoving = false;
  const loop = () => {
    requestAnimationFrame(loop);
    try { frame(); loopErrors = 0; } catch (err) {
      // never leave a frozen frame behind a stuck loop: log, retry, and fall back if it keeps failing
      if (loopErrors++ === 0) console.error(err);
      if (loopErrors > 30) { loopErrors = -1e9; fallbackToPortfolio(); }
    }
  };
  const frame = () => {
    const now = performance.now();
    // framed over the laptop the cabin stays in view around the page: keep it moving, at half
    // rate once the zoom has finished (the page is what is being read). Skipped frames leave
    // the clock running, so the next drawn frame catches up.
    const halfRate = portfolioOpen && !zooming;
    if (halfRate && (frames & 1) === 1) { frames++; return; }
    const raw = now - last; last = now;
    const dt = Math.min(clock.getDelta(), 0.1);
    if (!halfRate) quality.sample(raw);
    time += dt;
    input.update(dt);
    rig.update(dt);
    if (rig.atAisleEnd) found.mark('walk');
    world.update(dt, time, rig.camera, rig.reducedMotion);
    rig.vibration = 1 + world.life.turbulence * 2;
    rig.chop = world.life.turbulence;
    if (world.life.chime) {
      audio.chime(world.life.chime);
      if (world.life.chime === 'on') showStatus(site.cabin.seatbelt_message);
    }
    const moving = tm.s !== lastTrayS || world.exterior.changing;
    lastTrayS = tm.s;
    if (moving) { if (++shadowTick % 3 === 0) pipeline.shadowsDirty = true; wasMoving = true; }
    else if (wasMoving) { pipeline.shadowsDirty = true; wasMoving = false; }
    if (pendingLaptop && tm.deployed) { pendingLaptop = false; focusLaptop(); }
    // leaned in on the laptop: its desktop wakes. Asked for the portfolio (the HUD link, a card
    // link) it opens straight away; otherwise it waits for the Portfolio app in the dock
    if (mode === 'laptop' && rig.focusing && rig.focusProgress > 0.93 && !portfolioOpen) {
      const screen = world.ws.screen;
      if (wantPortfolio && !suppressAutoOpen) { wantPortfolio = false; screen.wake(true); openPortfolio(pendingHash, 'zoom'); pendingHash = undefined; }
      else screen.wake();
    }
    pipeline.shafts = world.shafts;
    pipeline.shaftSteps = quality.height >= 360 ? 36 : quality.height >= 300 ? 28 : 20;
    pipeline.grade.warm = world.exterior.look.warm;
    pipeline.grade.bloom = world.exterior.look.bloom;
    world.pxPerM = pipeline.internalSize.h / (2 * Math.tan(THREE.MathUtils.degToRad(rig.camera.fov) / 2));
    pipeline.render(world.scene, rig.camera, world.exterior.scene, world.exterior.camera);
    frames++;
    rig.started = true;
    if (frames === 3) $('loading').classList.add('done');
    // first visit: the portfolio, framed over the laptop, is what the loading screen reveals
    if (frames === 1 && !startInCabin && !portfolioOpen) {
      focusLaptop(true);
      rig.update(0);
      world.ws.screen.wake(true);
      openPortfolio(deepHash, 'first');
    }
    resetBtn.hidden = rig.isHome || mode !== 'free';
    if ((aisleBtn.getAttribute('aria-pressed') === 'true') !== rig.inAisle) syncAisle();
    document.body.classList.toggle('idle', performance.now() - lastActivity > 7000);
  };
  requestAnimationFrame(loop);

  // Debug / QA hook used by the screenshot script (no effect on normal use)
  (window as any).__mf = {
    life: world.life,
    rig, world, pipeline, THREE,
    setView(yaw: number, pitch: number, lean = 0) { rig.yaw = rig.tYaw = yaw; rig.pitch = rig.tPitch = pitch; rig.lean = rig.tLean = lean; },
    act, setReading, unfocus, quality, cards, setSky, get frames() { return frames; },
  };
}
