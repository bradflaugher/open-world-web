// Main entry point for Open World (web port).
// Wires responsive canvas, kid-friendly touch joystick + tap-to-walk,
// keyboard & Web Gamepad controls, smart context action button, HUD, Map, and localStorage.

import { Game } from './game.js';
import { Renderer } from './renderer.js';
import { SoundEngine } from './audio.js';
import { ITEM } from './world.js';
import { createPixelIcon } from './hud-icons.js';
import { ABILITY_CUTSCENES, renderCutsceneFrame } from './cutscene.js';
import { GamepadInput } from './gamepad.js';

const SAVE_KEY = 'open_world_web_v1';
const SOUND_KEY = 'open_world_web_sound';

const $ = (id) => document.getElementById(id);

const canvas = $('canvas');
const hud = $('hud');
const controls = $('controls');
const titleEl = $('title');
const mapModal = $('map-modal');
const mapCanvas = $('map-canvas');
const cutsceneModal = $('cutscene-modal');
const cutsceneCanvas = $('cutscene-canvas');
const stickEl = $('stick');
const stickKnob = $('stick-knob');
const toastEl = $('toast');

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveGame(game) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(game.serialize()));
  } catch {
    // Private browsing or quota full
  }
}

const existingSave = loadSave();
const game = new Game(existingSave);
const renderer = new Renderer(canvas);
const sound = new SoundEngine();
const gamepad = new GamepadInput();

try {
  if (localStorage.getItem(SOUND_KEY) === 'false') sound.setEnabled(false);
} catch {
  // ignore
}

let started = false;
let toastTimer = 0;
let audioGestureHintShown = false;
let cutsceneItem = null;
let cutsceneT = 0;
let cutsceneOpenedAt = 0;
let cutscenePrevFocus = null;

function showToast(msg, ms = 2400) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, ms);
}

// --- HUD & Title UI --------------------------------------------------------

const ITEM_META = [
  { id: ITEM.LANTERN, icon: 'lantern', name: 'Light' },
  { id: ITEM.STONES, icon: 'stones', name: 'Stones' },
  { id: ITEM.CLOAK, icon: 'cloak', name: 'Cloak' },
];

// Hydrate static pixel-art HUD icons and saved palette class once before title renders
$('btn-map').replaceChildren(createPixelIcon('map', 18));
$('btn-menu').replaceChildren(createPixelIcon('menu', 18));
$('btn-map-close').replaceChildren(createPixelIcon('close', 16));
document.body.classList.toggle('dmg', game.palette === 'dmg');

let lastHudSig = '';
let lastActSig = '';

function updateHud() {
  const embersFull = Math.ceil(game.warmth);
  const sig = `${embersFull}|${game.beaconsLit.join('')}|${game.stars}|${game.items.join('')}|${game.selectedItem}|${game.palette}|${sound.enabled}`;
  if (sig !== lastHudSig) {
    lastHudSig = sig;
    document.body.classList.toggle('dmg', game.palette === 'dmg');

    const embersEl = $('embers');
    embersEl.textContent = '';
    for (let i = 0; i < 4; i++) {
      embersEl.append(createPixelIcon(i < embersFull ? 'emberOn' : 'emberOff', 12));
    }

    const beaconsEl = $('beacons');
    beaconsEl.textContent = '';
    for (let i = 0; i < 3; i++) {
      beaconsEl.append(createPixelIcon(game.beaconsLit[i] ? 'beaconLit' : 'beaconOff', 12));
    }

    const starsEl = $('stars-pill');
    const starCount = document.createElement('span');
    starCount.textContent = String(game.stars);
    starsEl.replaceChildren(createPixelIcon('star', 11), starCount);

    $('btn-palette').classList.toggle('on', game.palette === 'dmg');
    $('btn-sound').replaceChildren(createPixelIcon(sound.enabled ? 'soundOn' : 'soundOff', 18));
    $('btn-sound').classList.toggle('muted', !sound.enabled);
    $('btn-sound').setAttribute('aria-pressed', String(sound.enabled));

    const bar = $('item-bar');
    bar.textContent = '';
    for (const m of ITEM_META) {
      if (!game.items[m.id]) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item-btn' + (game.selectedItem === m.id ? ' active' : '');
      btn.setAttribute('aria-label', m.name);
      btn.append(createPixelIcon(m.icon, 24));
      const lbl = document.createElement('span');
      lbl.textContent = m.name;
      btn.append(lbl);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        sound.unlock();
        game.selectItem(m.id);
      });
      bar.append(btn);
    }
  }

  const act = game.getContextAction();
  const actSig = act ? `${act.kind}|${act.label}` : `none|${game.selectedItem}`;
  if (actSig !== lastActSig) {
    lastActSig = actSig;
    const btn = $('btn-act');
    const iconEl = $('act-icon');
    if (act) {
      btn.classList.add('ready');
      const iconName = act.icon === 'flame' ? 'flame' : act.icon === 'stone' ? 'stones' : act.icon === 'cloak' ? 'cloak' : act.icon === 'gift' ? 'gift' : act.icon === 'star' ? 'heart' : 'star';
      iconEl.replaceChildren(createPixelIcon(iconName, 26));
      $('act-label').textContent = act.label;
    } else {
      btn.classList.remove('ready');
      iconEl.replaceChildren(createPixelIcon(ITEM_META[game.selectedItem]?.icon || 'lantern', 24));
      $('act-label').textContent = 'Act';
    }
  }
}

function updateTitleButtons() {
  const hasSave = Boolean(loadSave());
  $('btn-play').textContent = hasSave ? 'Continue' : 'Play';
  $('btn-new-world').hidden = !hasSave;
}

function unlockAudioFromGesture() {
  if (sound.enabled && (!sound.ctx || sound.ctx.state !== 'running')) {
    sound.unlock();
  }
}

window.addEventListener('pointerdown', unlockAudioFromGesture, { capture: true, passive: true });
window.addEventListener('keydown', unlockAudioFromGesture, { capture: true, passive: true });

function openGame({ fromGesture = true } = {}) {
  started = true;
  if (fromGesture) {
    sound.unlock();
  } else if (sound.enabled && (!sound.ctx || sound.ctx.state !== 'running') && !audioGestureHintShown) {
    audioGestureHintShown = true;
    showToast('Tap or press a key for sound', 3200);
  }
  titleEl.hidden = true;
  hud.hidden = false;
  controls.hidden = false;
  $('dock-hint').hidden = false;
  wakeDockHint();
  handleResize();
  updateHud();
}

function openTitle() {
  started = false;
  mapModal.hidden = true;
  cutsceneModal.hidden = true;
  cutsceneItem = null;
  hud.hidden = true;
  controls.hidden = true;
  $('dock-hint').hidden = true;
  handleResize();
  updateTitleButtons();
  titleEl.hidden = false;
}

let gamepadHintsActive = false;
let dockHintTimer = 0;

function wakeDockHint() {
  const el = $('dock-hint');
  if (!el) return;
  el.classList.remove('is-dimmed');
  clearTimeout(dockHintTimer);
  dockHintTimer = setTimeout(() => el.classList.add('is-dimmed'), 6000);
}

function renderCutsceneHint(meta) {
  const el = $('cutscene-hint');
  if (!el || !meta) return;
  if (!gamepadHintsActive || !meta.hint.includes('ACT (or Space)')) {
    el.textContent = meta.hint;
    return;
  }
  const [before, ...rest] = meta.hint.split('ACT (or Space)');
  const badge = document.createElement('kbd');
  badge.className = 'gp-btn gp-a';
  badge.textContent = 'A';
  el.replaceChildren(document.createTextNode(before), badge, document.createTextNode(rest.join('ACT (or Space)')));
}

function setGamepadHints(active) {
  if (gamepadHintsActive === active) return;
  gamepadHintsActive = active;
  document.body.classList.toggle('gamepad-active', active);
  wakeDockHint();
  if (!cutsceneModal.hidden && cutsceneItem !== null) {
    renderCutsceneHint(ABILITY_CUTSCENES[cutsceneItem]);
  }
}

function showCutscene(item) {
  const meta = ABILITY_CUTSCENES[item];
  if (!meta) return;
  cutscenePrevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  cutsceneItem = item;
  cutsceneT = 0;
  cutsceneOpenedAt = performance.now();
  mapModal.hidden = true;
  keys.clear();
  actPointerHeld = false;
  stick = null;
  stickEl.hidden = true;
  stickKnob.style.transform = '';
  $('cutscene-eyebrow').textContent = meta.eyebrow;
  $('cutscene-icon').replaceChildren(createPixelIcon(meta.icon, 26));
  $('cutscene-title').textContent = meta.title;
  $('cutscene-summary').textContent = meta.summary;
  renderCutsceneHint(meta);
  renderCutsceneFrame(cutsceneCanvas, item, 0, game.palette);
  cutsceneModal.hidden = false;
  $('btn-cutscene-close').focus({ preventScroll: true });
}

function closeCutscene(force = false) {
  if (cutsceneModal.hidden) return;
  if (!force && performance.now() - cutsceneOpenedAt < 450) return;
  cutsceneModal.hidden = true;
  cutsceneItem = null;
  if (cutscenePrevFocus && cutscenePrevFocus.isConnected) {
    cutscenePrevFocus.focus({ preventScroll: true });
  }
  cutscenePrevFocus = null;
}

function toggleMap(force) {
  if (!cutsceneModal.hidden) return;
  const show = force !== undefined ? force : mapModal.hidden;
  mapModal.hidden = !show;
  if (show) {
    $('map-title').textContent = `World #${game.worldNumber} · ★ ${game.stars}`;
    renderer.renderMap(mapCanvas, game);
  }
}

let newWorldConfirmTimer = null;
function disarmNewWorld() {
  if (!newWorldConfirmTimer) return;
  clearTimeout(newWorldConfirmTimer);
  newWorldConfirmTimer = null;
  const btn = $('btn-new-world');
  btn.classList.remove('confirming');
  btn.textContent = 'New world';
}
$('btn-play').addEventListener('click', () => {
  disarmNewWorld();
  openGame();
});
$('btn-new-world').addEventListener('click', () => {
  if (!newWorldConfirmTimer) {
    const btn = $('btn-new-world');
    btn.classList.add('confirming');
    btn.textContent = 'New world?';
    newWorldConfirmTimer = setTimeout(disarmNewWorld, 4000);
    return;
  }
  disarmNewWorld();
  sound.unlock();
  game.newWorld(undefined, false);
  saveGame(game);
  openGame();
});
$('btn-map').addEventListener('click', () => toggleMap());
$('btn-map-close').addEventListener('click', () => toggleMap(false));
mapModal.addEventListener('click', (e) => {
  if (e.target === mapModal) toggleMap(false);
});
$('btn-cutscene-close').addEventListener('click', () => closeCutscene(true));
cutsceneModal.addEventListener('click', (e) => {
  if (e.target === cutsceneModal) closeCutscene(false);
});
function togglePalette() {
  game.palette = game.palette === 'dmg' ? 'color' : 'dmg';
  saveGame(game);
  updateHud();
  if (!mapModal.hidden) renderer.renderMap(mapCanvas, game);
}

$('btn-palette').addEventListener('click', togglePalette);
$('btn-sound').addEventListener('click', () => {
  sound.setEnabled(!sound.enabled);
  try {
    localStorage.setItem(SOUND_KEY, String(sound.enabled));
  } catch {
    // ignore
  }
  updateHud();
});

function canFullscreen() {
  const alreadyNativeFs =
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.navigator?.standalone === true;
  if (alreadyNativeFs) return false;
  const el = document.documentElement;
  if (!el.requestFullscreen && !el.webkitRequestFullscreen) return false;
  if (typeof document.fullscreenEnabled === 'boolean') return document.fullscreenEnabled;
  if (typeof document.webkitFullscreenEnabled === 'boolean') return document.webkitFullscreenEnabled;
  return true;
}

function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function syncFullscreen() {
  const btn = $('btn-fullscreen');
  const titleBtn = $('btn-fullscreen-title');
  const supported = canFullscreen();
  btn.hidden = !supported;
  if (titleBtn) titleBtn.hidden = !supported;
  if (!supported) return;
  const active = isFullscreen();
  btn.replaceChildren(createPixelIcon(active ? 'fullscreenOff' : 'fullscreenOn', 18));
  btn.classList.toggle('on', active);
  btn.setAttribute('aria-pressed', String(active));
  btn.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
  btn.title = active ? 'Exit fullscreen (F)' : 'Fullscreen (F)';
  if (titleBtn) {
    titleBtn.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
    titleBtn.setAttribute('aria-pressed', String(active));
  }
}

function toggleFullscreen() {
  if (!canFullscreen()) return;
  try {
    if (isFullscreen()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      Promise.resolve(exit?.call(document)).catch(() => {});
    } else {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        Promise.resolve(el.requestFullscreen({ navigationUI: 'hide' }))
          .catch(() => el.requestFullscreen())
          .catch(() => {});
      } else if (el.webkitRequestFullscreen) {
        Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
      }
    }
  } catch {
    // browser declined fullscreen
  }
}

$('btn-fullscreen').addEventListener('click', toggleFullscreen);
$('btn-fullscreen-title')?.addEventListener('click', toggleFullscreen);
const onFsChange = () => {
  syncFullscreen();
  handleResize();
  setTimeout(handleResize, 150);
};
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);
syncFullscreen();
$('btn-menu').addEventListener('click', () => {
  saveGame(game);
  openTitle();
});
let actPointerHeld = false;
const actBtn = $('btn-act');
actBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  actPointerHeld = true;
  actBtn.setPointerCapture(e.pointerId);
  game.performAction();
});
const releaseAct = () => {
  actPointerHeld = false;
};
actBtn.addEventListener('pointerup', releaseAct);
actBtn.addEventListener('pointercancel', releaseAct);
actBtn.addEventListener('click', (e) => {
  // Fallback for synthetic/keyboard clicks when pointerdown didn't fire
  if (e.detail === 0) {
    sound.unlock();
    game.performAction();
  }
});

// --- Input: Keyboard + Floating Touch Thumbstick + Tap-to-Walk -------------

const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (!cutsceneModal.hidden) {
    if (e.key === 'Tab') {
      e.preventDefault();
      $('btn-cutscene-close').focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) closeCutscene(false);
    }
    return;
  }
  if (e.key === 'Escape') {
    if (!mapModal.hidden) {
      e.preventDefault();
      toggleMap(false);
    }
    return;
  }
  if (!started) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openGame();
    }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'm') {
    e.preventDefault();
    toggleMap();
    return;
  }
  if (k === 'p') {
    togglePalette();
    return;
  }
  if (k === 'f') {
    e.preventDefault();
    toggleFullscreen();
    return;
  }
  if (!mapModal.hidden) return;
  if (k === ' ' || k === 'enter' || k === 'z') {
    e.preventDefault();
    keys.add(k);
    if (!e.repeat) {
      sound.unlock();
      game.performAction();
    }
    return;
  }
  if (k === 'tab' || k === 'e' || k === 'q') {
    e.preventDefault();
    sound.unlock();
    game.cycleItem();
    return;
  }
  keys.add(k);
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

let windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;

window.addEventListener('blur', () => {
  windowFocused = false;
  keys.clear();
  actPointerHeld = false;
  gamepad.reset();
  clearTouchStick();
});

window.addEventListener('focus', () => {
  windowFocused = true;
  gamepad.reset();
});

function pauseForBackground() {
  keys.clear();
  actPointerHeld = false;
  gamepad.reset();
  clearTouchStick();
  sound.suspend();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseForBackground();
  } else {
    sound.resume();
  }
});

window.addEventListener('pagehide', pauseForBackground);
window.addEventListener('pageshow', () => {
  if (!document.hidden) sound.resume();
});

// Touch / pointer floating joystick & tap-to-walk on the canvas
let stick = null; // { id, x0, y0, mx, my, moved }

function clearTouchStick() {
  stick = null;
  stickEl.hidden = true;
  stickKnob.style.transform = '';
}

canvas.addEventListener('pointerdown', (e) => {
  if (!started || !mapModal.hidden || !cutsceneModal.hidden || e.button > 0) return;
  sound.unlock();
  canvas.setPointerCapture(e.pointerId);
  stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, mx: 0, my: 0, moved: false };
});

canvas.addEventListener('pointermove', (e) => {
  if (!stick || e.pointerId !== stick.id) return;
  if (gamepad.active) {
    clearTouchStick();
    return;
  }
  const dx = e.clientX - stick.x0;
  const dy = e.clientY - stick.y0;
  const dist = Math.hypot(dx, dy);
  if (!stick.moved && dist > 12) {
    stick.moved = true;
    stickEl.hidden = false;
    stickEl.style.left = `${stick.x0}px`;
    stickEl.style.top = `${stick.y0}px`;
  }
  if (stick.moved) {
    const maxR = 46;
    const clamped = Math.min(maxR, dist);
    const nx = dist > 0 ? dx / dist : 0;
    const ny = dist > 0 ? dy / dist : 0;
    stick.mx = (nx * clamped) / maxR;
    stick.my = (ny * clamped) / maxR;
    stickKnob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
  }
});

function releaseStick(e) {
  if (!stick || e.pointerId !== stick.id) return;
  const wasDrag = stick.moved;
  clearTouchStick();
  if (!wasDrag && started && mapModal.hidden && cutsceneModal.hidden) {
    // Tap-to-walk: walk right to the tapped tile!
    const rect = canvas.getBoundingClientRect();
    const target = renderer.screenToWorld(game, e.clientX - rect.left, e.clientY - rect.top);
    if (target) game.walkTarget = target;
  }
}

canvas.addEventListener('pointerup', releaseStick);
canvas.addEventListener('pointercancel', releaseStick);

window.addEventListener('pointerdown', () => setGamepadHints(false), { passive: true });
window.addEventListener('keydown', () => setGamepadHints(false), { passive: true });

function handleGamepad(gp) {
  if (gp.active) {
    setGamepadHints(true);
    if (stick || !stickEl.hidden) {
      clearTouchStick();
    }
  } else if (!gp.connected) {
    setGamepadHints(false);
  }

  const jp = gp.justPressed;
  if (!cutsceneModal.hidden) {
    if (jp.act || jp.cancel) {
      if (jp.act) gamepad.consumeActUntilRelease();
      closeCutscene(false);
      return true;
    }
    return false;
  }
  if (!started) {
    if (jp.act || jp.start) {
      if (jp.act) gamepad.consumeActUntilRelease();
      openGame({ fromGesture: false });
      return true;
    }
    if (jp.palette) {
      togglePalette();
    }
    return false;
  }
  if (!mapModal.hidden) {
    if (jp.act || jp.cancel || jp.map) {
      if (jp.act) gamepad.consumeActUntilRelease();
      toggleMap(false);
      return true;
    }
    if (jp.start) {
      saveGame(game);
      openTitle();
      return true;
    }
    if (jp.palette) {
      togglePalette();
    }
    return false;
  }

  if (jp.start) {
    saveGame(game);
    openTitle();
    return true;
  }
  if (jp.map) {
    toggleMap();
    return true;
  }
  if (jp.palette) {
    togglePalette();
  }
  if (jp.prevItem) {
    game.cycleItem(-1);
  } else if (jp.nextItem) {
    game.cycleItem(1);
  }
  if (jp.act) {
    game.performAction();
  }
  return false;
}

function readInput(gp) {
  let mx = 0;
  let my = 0;
  let run = keys.has('shift') || keys.has('x') || keys.has('b');

  if (keys.has('arrowleft') || keys.has('a')) mx -= 1;
  if (keys.has('arrowright') || keys.has('d')) mx += 1;
  if (keys.has('arrowup') || keys.has('w')) my -= 1;
  if (keys.has('arrowdown') || keys.has('s')) my += 1;

  if (mx !== 0 || my !== 0) {
    const len = Math.hypot(mx, my);
    mx /= len;
    my /= len;
  } else if (gp && (gp.mx !== 0 || gp.my !== 0)) {
    mx = gp.mx;
    my = gp.my;
    if (gp.run) run = true;
  } else if (stick && stick.moved) {
    mx = stick.mx;
    my = stick.my;
    if (Math.hypot(mx, my) > 0.82) run = true;
  }
  const actHeld = actPointerHeld || keys.has(' ') || keys.has('z') || keys.has('enter') || Boolean(gp?.actHeld);
  return { mx, my, run, actHeld };
}

// --- Main Loop -------------------------------------------------------------

function handleResize() {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width || window.innerWidth));
  const h = Math.max(1, Math.round(rect.height || window.innerHeight));
  renderer.resize(w, h, window.devicePixelRatio);
  toastEl.style.top = `${Math.round(rect.top + renderer.horizonH * renderer.scale + 12)}px`;
}
window.addEventListener('resize', handleResize);
handleResize();
updateTitleButtons();

let lastTs = performance.now();
let saveAccum = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;

  const gp = (windowFocused && !document.hidden) ? gamepad.poll() : null;
  const modalChanged = gp ? handleGamepad(gp) : false;

  const playing = started && mapModal.hidden && cutsceneModal.hidden;
  if (playing) {
    game.update(dt, modalChanged ? { mx: 0, my: 0, run: false, actHeld: false } : readInput(gp));
    sound.update(dt, game.currentBiome(), game.litBeaconCount);
  } else {
    game.time += dt;
    if (!cutsceneModal.hidden && cutsceneItem !== null) {
      cutsceneT += dt;
      renderCutsceneFrame(cutsceneCanvas, cutsceneItem, cutsceneT, game.palette);
    }
  }

  for (const ev of game.drainEvents()) {
    sound.handleEvent(ev);
    if (ev.type === 'fire-lit') {
      saveGame(game);
      showToast('Fire lit · Progress saved');
    } else if (ev.type === 'beacon-lit') {
      saveGame(game);
      showToast(ev.allLit ? 'All 3 beacons lit · The Heart rises!' : `Beacon ${ev.count} of 3 lit!`);
    } else if (ev.type === 'item-found') {
      saveGame(game);
      showCutscene(ev.item);
    } else if (ev.type === 'wisp-collected') {
      saveGame(game);
      showToast(`★ Star ${ev.stars} rose into the sky`);
    } else if (ev.type === 'heart-reached') {
      showToast('The world dissolves into a new dawn…', 3000);
    } else if (ev.type === 'world-reset') {
      saveGame(game);
    }
  }

  if (playing || !cutsceneModal.hidden) {
    updateHud();
  }
  if (playing) {
    saveAccum += dt;
    if (saveAccum >= 12) {
      saveAccum = 0;
      saveGame(game);
    }
  }

  renderer.render(game, dt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Expose hooks for automated playtesting
window.__ow = { game, renderer, sound, gamepad, openGame, toggleMap, showCutscene, closeCutscene };
