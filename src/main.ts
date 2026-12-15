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
import { profile } from './content/profile';
import { ItemCards } from './ui/itemCards';
import { startTips } from './ui/tips';
import { SKY_ORDER, SKY_LABEL, type SkyId } from './scene/exterior';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
hydrateIcons();

const portfolioEl = $<HTMLElement>('portfolio');
let portfolioOpen = false;
let onPortfolioClosed: () => void = () => {};
let focusBeforePortfolio: HTMLElement | null = null;
/** everything behind the overlay: unreachable by Tab / screen readers while it is open */
const setBackgroundInert = (on: boolean) => {
  for (const id of ['stage', 'hud-top', 'hud-bottom', 'help', 'tooltip']) {
    const el = document.getElementById(id);
    if (el) (el as HTMLElement & { inert: boolean }).inert = on;
  }
};
/** where the laptop screen sits on screen right now (set once the cabin runs) */
let laptopScreenRect: (() => { l: number; t: number; r: number; b: number } | null) | null = null;
let portfolioFromScreen = false;
/** set on close so the laptop's camera move does not reopen the portfolio while it eases out */
let suppressAutoOpen = false;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** clip the overlay to the laptop screen's rectangle (the start of "growing out of the screen") */
function clipToScreen(): boolean {
  const r = laptopScreenRect?.();
  if (!r || reduceMotion()) return false;
  const st = portfolioEl.style;
  st.setProperty('--ct', `${Math.max(0, r.t)}px`); st.setProperty('--cl', `${Math.max(0, r.l)}px`);
  st.setProperty('--cr', `${Math.max(0, innerWidth - r.r)}px`); st.setProperty('--cb', `${Math.max(0, innerHeight - r.b)}px`);
  portfolioEl.classList.add('from-screen');
  return true;
}
function openPortfolio(hash?: string, fromScreen = false) {
  if (!portfolioEl.innerHTML) renderPortfolio(portfolioEl, closePortfolio);
  if (!portfolioOpen) focusBeforePortfolio = document.activeElement as HTMLElement | null;
  setBackgroundInert(true);
  portfolioFromScreen = !portfolioOpen && fromScreen && clipToScreen();
  if (!portfolioFromScreen && !portfolioOpen) portfolioEl.classList.remove('from-screen');
  portfolioEl.hidden = false;
  void portfolioEl.offsetWidth; // start the transition from the clipped / faded state
  requestAnimationFrame(() => portfolioEl.classList.add('open'));
  portfolioOpen = true;
  portfolioEl.focus({ preventScroll: true });
  if (hash) portfolioEl.querySelector(hash)?.scrollIntoView();
  else portfolioEl.scrollTop = 0;
}
function closePortfolio() {
  // opened from the laptop: shrink back into its screen while the camera eases out
  const intoScreen = portfolioFromScreen && clipToScreen();
  suppressAutoOpen = true;
  portfolioEl.classList.remove('open');
  portfolioOpen = false;
  setBackgroundInert(false);
  setTimeout(() => { if (!portfolioOpen) { portfolioEl.hidden = true; portfolioEl.classList.remove('from-screen'); } }, 800);
  if (intoScreen) setTimeout(() => { if (!portfolioOpen) onPortfolioClosed(); }, 260);
  else onPortfolioClosed();
  const back = focusBeforePortfolio;
  focusBeforePortfolio = null;
  if (back && back !== document.body && document.contains(back)) back.focus({ preventScroll: true });
}
// real links (work without JS / in a new tab); a plain click opens the overlay in place
const intercept = (id: string, hash?: string) => $(id).addEventListener('click', (e) => {
  const me = e as MouseEvent;
  if (me.metaKey || me.ctrlKey || me.shiftKey || me.button !== 0) return;
  e.preventDefault();
  openPortfolio(hash);
});
intercept('btn-portfolio');
// Resume: open the PDF when one is published, otherwise the résumé section of the portfolio
{
  const rb = $<HTMLAnchorElement>('btn-resume');
  if (profile.resume.url) { rb.href = profile.resume.url; rb.target = '_blank'; rb.rel = 'noopener'; }
  else intercept('btn-resume', '#pf-resume');
}
// shareable deep links: /#portfolio or /#pf-<section> open the standard portfolio directly
if (location.hash === '#portfolio' || location.hash.startsWith('#pf-')) {
  const h = location.hash.startsWith('#pf-') ? location.hash : undefined;
  queueMicrotask(() => openPortfolio(h));
}

function webgl2Available() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

/** No usable 3D: show the standard portfolio on its own. */
function fallbackToPortfolio() {
  $('loading').classList.add('done');
  $('stage').hidden = true;
  $('hud-bottom').hidden = true;
  onPortfolioClosed = () => openPortfolio();
  openPortfolio();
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
    const p = l.querySelector('p'); if (p) p.textContent = 'Reconnecting…';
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
  const labels: Record<InteractId, string> = {
    laptop: 'Open portfolio', ife: 'Flight map', window: 'Look outside', dimmerUp: 'Lighten window',
    dimmerDown: 'Darken window', readingLight: 'Reading light', earbuds: 'Cabin sound', tray: 'Stow tray',
    passport: 'Passport · contact', ticket: 'Boarding pass · education', notebook: 'Notebook · projects & research',
    safetyCard: 'Safety card · skills',
  };
  // the seat-pocket items open small cards over the cabin
  const cards = new ItemCards(profile, {
    onClose: () => {},
    openPortfolio: (hash) => openPortfolio(hash),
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
  let lastTrayS = 0;
  const tm = world.trayMotion;
  const syncTrayButton = () => {
    const b = $('btn-tray');
    const out = tm.target === 0;
    b.setAttribute('aria-pressed', String(!out));
    b.setAttribute('aria-label', out ? 'Stow tray table' : 'Open tray table');
    b.title = `${out ? 'Stow' : 'Open'} tray table (T)`;
    labels.tray = out ? 'Stow tray' : 'Open tray';
    labels.laptop = out ? 'Open portfolio' : 'Open laptop';
  };
  const toggleTray = () => {
    if (mode !== 'free') unfocus();
    pendingLaptop = false;
    tm.toggle();
    syncTrayButton();
  };
  const focusLaptop = () => {
    if (!tm.deployed) {
      // the laptop lives on the tray: bring it back out first, then lean in
      if (tm.target !== 0) { tm.toggle(); syncTrayButton(); }
      pendingLaptop = true;
      return;
    }
    const sm = world.ws.screenMesh;
    const c = sm.getWorldPosition(new THREE.Vector3());
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(sm.getWorldQuaternion(new THREE.Quaternion()));
    rig.setFocus({ position: c.clone().addScaledVector(n, 0.33).add(new THREE.Vector3(0, 0.01, 0)), target: c, fov: 44 });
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
    world.ife.mode = 'map';
    world.ifeFocus = 0;
    mode = 'free';
    audio.setFocus(0);
    document.body.classList.remove('focused');
  };
  onPortfolioClosed = () => { if (mode === 'laptop') unfocus(); };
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
    showStatus(`Outside · ${SKY_LABEL[id]}`);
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
        if (mode !== 'free') unfocus();
        tooltip.hidden = true;
        cards.open(id);
        break;
    }
  };

  const input = new Input(canvas, rig, {
    onClick: (ndc) => {
      const id = pick(ndc);
      if (id) act(id);
      else if (mode === 'ife') unfocus();
    },
    onHover: (ndc, x, y) => {
      const id = ndc && !rig.focusing ? pick(ndc) : null;
      canvas.classList.toggle('hot', !!id);
      if (id) {
        const text = id === 'window' && Math.abs(rig.tYaw - 42) < 8 && rig.tLean > 0.7 ? 'Back to seat' : labels[id];
        if (tooltip.textContent !== text) tooltip.textContent = text;
        tooltip.hidden = false; tooltip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
      } else if (!tooltip.hidden) tooltip.hidden = true;
      world.ws.screen.hover = id === 'laptop';
    },
    onReset: () => {
      if (cards.isOpen) { cards.close(); return; }
      if (portfolioOpen) { closePortfolio(); return; }
      if (!help.hidden) { toggleHelp(false); $('btn-help').focus(); return; }
      if (mode !== 'free') unfocus();
      rig.reset();
    },
    onEnter: () => { if (!portfolioOpen && !cards.isOpen) focusLaptop(); },
    onActivity: () => { lastActivity = performance.now(); },
  });

  // ------------------------------------------------------------ HUD wiring
  $('btn-light').addEventListener('click', () => setReading(!world.lights.readingOn));
  $('btn-sound').addEventListener('click', () => setSound(!audio.enabled));
  $('btn-tray').addEventListener('click', () => { audio.click('soft'); toggleTray(); });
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
  });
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
    if (s) $('help-close').focus({ preventScroll: true });
  };
  $('btn-help').addEventListener('click', () => toggleHelp());
  $('help-close').addEventListener('click', () => toggleHelp(false));

  // ------------------------------------------------------------ loop
  const clock = new THREE.Clock();
  let time = 0;
  let frames = 0;
  const resetBtn = $<HTMLButtonElement>('btn-reset');
  let last = performance.now();
  let portfolioSince = 0;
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
    const raw = now - last; last = now;
    const dt = Math.min(clock.getDelta(), 0.05);
    // the portfolio overlay is opaque once faded in: stop drawing the cabin behind it
    if (portfolioOpen) { if (!portfolioSince) portfolioSince = now; if (now - portfolioSince > 900) return; }
    else portfolioSince = 0;
    quality.sample(raw);
    time += dt;
    input.update(dt);
    rig.update(dt);
    world.update(dt, time, rig.camera, rig.reducedMotion);
    rig.vibration = 1 + world.life.turbulence * 3.2;
    if (world.life.chime) {
      audio.chime(world.life.chime);
      if (world.life.chime === 'on') showStatus('Fasten seatbelt sign on · light chop ahead');
    }
    const moving = tm.s !== lastTrayS || world.exterior.changing;
    lastTrayS = tm.s;
    if (moving) { if (++shadowTick % 3 === 0) pipeline.shadowsDirty = true; wasMoving = true; }
    else if (wasMoving) { pipeline.shadowsDirty = true; wasMoving = false; }
    if (pendingLaptop && tm.deployed) { pendingLaptop = false; focusLaptop(); }
    if (mode === 'laptop' && rig.focusing && rig.focusProgress > 0.8 && !portfolioOpen && !suppressAutoOpen) openPortfolio(undefined, true);
    pipeline.shafts = world.shafts;
    pipeline.shaftSteps = quality.height >= 360 ? 36 : quality.height >= 300 ? 28 : 20;
    pipeline.grade.warm = world.exterior.look.warm;
    pipeline.grade.bloom = world.exterior.look.bloom;
    world.pxPerM = pipeline.internalSize.h / (2 * Math.tan(THREE.MathUtils.degToRad(rig.camera.fov) / 2));
    pipeline.render(world.scene, rig.camera, world.exterior.scene, world.exterior.camera);
    frames++;
    rig.started = true;
    if (frames === 3) $('loading').classList.add('done');
    resetBtn.hidden = rig.isHome || mode !== 'free';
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
