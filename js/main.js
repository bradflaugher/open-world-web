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
import { renderBook, drawRelic, flairIcon } from './field-book.js';
import { KIND_LABEL, RARITY } from './names.js';
import { FLAIR } from './flair.js';
import { RULES } from './rooms.js';
import { currentStreak, localDate } from './book.js';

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
const relicModal = $('relic-modal');
const hollowBar = $('hollow-bar');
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
let relicPending = null; // { data, wait } between lifting a keepsake and admiring it
let relicOpenedAt = 0;
let pendingTap = -1; // an arrow key tapped faster than one frame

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

const PUZZLE_TOOLS = [
  { id: 'btn-undo', icon: 'undo', name: 'Undo', run: () => game.hollow?.undo() },
  { id: 'btn-reset', icon: 'reset', name: 'Reset', run: () => game.hollow?.reset() },
  { id: 'btn-hint', icon: 'hint', name: 'Hint', run: () => game.hollow?.showHint() },
];
for (const tool of PUZZLE_TOOLS) {
  const btn = $(tool.id);
  const lbl = document.createElement('span');
  lbl.textContent = tool.name;
  btn.append(createPixelIcon(tool.icon, 24), lbl);
  btn.addEventListener('click', () => {
    sound.unlock();
    tool.run();
    btn.blur(); // so Space keeps meaning Act
  });
}

let lastHollowSig = '';
function updateHollowBar() {
  const run = game.hollow;
  const sig = run ? `${run.spec.key}|${run.index}|${run.solved}|${run.canUndo}|${run.canReset}|${run.kind}` : '';
  if (sig === lastHollowSig) return;
  lastHollowSig = sig;
  const inside = Boolean(run) && started;
  document.body.classList.toggle('in-hollow', inside);
  hollowBar.hidden = !inside;
  $('puzzle-bar').hidden = !run;
  $('item-bar').hidden = Boolean(run);
  if (!run) return;
  $('btn-undo').disabled = !run.canUndo;
  $('btn-reset').disabled = !run.canReset;
  $('btn-hint').disabled = run.solved;
  $('hollow-name').textContent = run.type === 'deep' ? `The Deep · Floor ${run.floor}` : run.spec.name;
  const pips = $('hollow-pips');
  pips.textContent = '';
  for (let i = 0; i < run.total; i++) {
    const lit = i < run.index || (i === run.index && run.solved);
    const pip = createPixelIcon(lit ? 'emberOn' : 'emberOff', 11);
    if (i === run.index) pip.classList.add('here');
    pips.append(pip);
  }
  const reversed = run.kind === 'chimes' && run.room.data.reverse;
  $('hollow-caption').textContent = run.solved
    ? (run.kind === 'sanctum' ? 'The way on is open' : 'The door is open')
    : reversed ? 'Listen, then play it back, last note first'
      : run.kind === 'ice' && run.room.data.embers?.length ? 'Gather the embers, then slide to the door' : RULES[run.kind].caption?.(run.room, run.state) || KIND_LABEL[run.kind][1];
}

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

  updateHollowBar();

  const act = game.getContextAction();
  const actSig = act ? `${act.kind}|${act.label}|${act.icon}` : `none|${game.hollow ? 'hollow' : game.selectedItem}`;
  if (actSig !== lastActSig) {
    lastActSig = actSig;
    const btn = $('btn-act');
    const iconEl = $('act-icon');
    if (act) {
      btn.classList.add('ready');
      const iconName = act.icon === 'flame' ? 'flame' : act.icon === 'stone' ? 'stones' : act.icon === 'cloak' ? 'cloak' : act.icon === 'hook' ? 'hook' : act.icon === 'gift' ? 'gift' : act.icon === 'star' ? 'heart' : ['door', 'bell', 'turn'].includes(act.icon) ? act.icon : 'star';
      iconEl.replaceChildren(createPixelIcon(iconName, 26));
      $('act-label').textContent = act.label;
    } else {
      btn.classList.remove('ready');
      iconEl.replaceChildren(createPixelIcon(game.hollow ? 'star' : ITEM_META[game.selectedItem]?.icon || 'lantern', 24));
      $('act-label').textContent = 'Act';
    }
  }
}

function updateTitleButtons() {
  const hasSave = Boolean(loadSave());
  $('btn-play').textContent = hasSave ? 'Continue' : 'Play';
  $('btn-new-world').hidden = !hasSave;
  const today = localDate();
  const streak = currentStreak(game.book, today);
  const done = game.book.daily.last === today;
  $('btn-daily').textContent = `Daily Hollow${done ? ' ✓' : ''}${streak > 1 ? ` · ${streak} days` : ''}`;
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
  lastHollowSig = '?';
  handleResize();
  updateHud();
}

function openTitle() {
  started = false;
  mapModal.hidden = true;
  cutsceneModal.hidden = true;
  cutsceneItem = null;
  hollowBar.hidden = true;
  document.body.classList.remove('in-hollow');
  hud.hidden = true;
  controls.hidden = true;
  handleResize();
  updateTitleButtons();
  titleEl.hidden = false;
}

let gamepadHintsActive = false;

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

// --- Keepsakes -------------------------------------------------------------

function showRelic(data) {
  const { relic } = data;
  relicOpenedAt = performance.now();
  mapModal.hidden = true;
  keys.clear();
  actPointerHeld = false;
  clearTouchStick();
  const canvasEl = $('relic-canvas');
  canvasEl.className = `rarity-${relic.r}`;
  drawRelic(canvasEl, relic, game.palette === 'dmg');
  $('relic-rarity').textContent = `${RARITY[relic.r]} keepsake`.toUpperCase();
  $('relic-name').textContent = relic.n;
  const notes = [`★ Star ${data.stars} joins your sky.`];
  if (data.run === 'daily') notes.push(data.streak > 1 ? `Daily streak: ${data.streak} days.` : 'Come back tomorrow for another.');
  if (data.run === 'deep') notes.push('The stair goes on down.');
  $('relic-note').textContent = notes.join(' ');
  const flair = $('relic-flair');
  flair.replaceChildren(...data.flair.map((kind) => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = FLAIR[kind].name;
    row.append(flairIcon(kind, game.palette === 'dmg'), name);
    return row;
  }));
  flair.hidden = !data.flair.length;
  $('relic-hint').hidden = !data.flair.length;
  relicModal.hidden = false;
  $('btn-relic-close').focus({ preventScroll: true });
}

function closeRelic(force = false) {
  if (relicModal.hidden || (!force && performance.now() - relicOpenedAt < 450)) return;
  relicModal.hidden = true;
  document.activeElement?.blur?.();
  if (game.hollow && game.hollow.type !== 'deep') game.hollow.leave();
}

$('btn-relic-close').addEventListener('click', () => closeRelic(true));
relicModal.addEventListener('click', (e) => {
  if (e.target === relicModal) closeRelic();
});

let bookOpen = false;
function showMapTab(book) {
  bookOpen = book;
  $('map-page').hidden = book;
  $('book-page').hidden = !book;
  $('tab-map').setAttribute('aria-selected', String(!book));
  $('tab-book').setAttribute('aria-selected', String(book));
  if (book) renderBook($('book-page'), game, {
    onWear: () => {
      saveGame(game);
      renderer._computePalettes(game);
    },
    portrait: (canvas) => renderer.portrait(canvas, game),
  });
  else renderer.renderMap(mapCanvas, game);
}
$('tab-map').addEventListener('click', () => showMapTab(false));
$('tab-book').addEventListener('click', () => showMapTab(true));

function toggleMap(force, book = false) {
  if (!cutsceneModal.hidden || !relicModal.hidden) return;
  const show = force !== undefined ? force : mapModal.hidden;
  mapModal.hidden = !show;
  if (show) {
    $('map-title').textContent = `World #${game.worldNumber} · ★ ${game.stars}`;
    keys.clear();
    showMapTab(book);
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
$('btn-daily').addEventListener('click', () => {
  disarmNewWorld();
  if (game.hollow?.type !== 'daily' || game.hollow.spec.date !== localDate()) game.enterDaily();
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
  if (!mapModal.hidden) showMapTab(bookOpen);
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
const ARROWS = {
  arrowup: 0, w: 0, arrowright: 1, d: 1, arrowdown: 2, s: 2, arrowleft: 3, a: 3,
};
window.addEventListener('keydown', (e) => {
  if (!relicModal.hidden) {
    if (e.key === 'Tab') e.preventDefault();
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) closeRelic();
    }
    return;
  }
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
      const focused = document.activeElement;
      if (focused && focused !== document.body && focused.id !== 'btn-play' && focused.matches('button, a, input, select, textarea')) {
        return;
      }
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
  if (k === 'j') {
    e.preventDefault();
    if (mapModal.hidden) toggleMap(true, true);
    else if (bookOpen) toggleMap(false);
    else showMapTab(true);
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
  if (game.hollow) {
    const tool = k === 'z' || k === 'u' || k === 'backspace' ? PUZZLE_TOOLS[0]
      : k === 'r' ? PUZZLE_TOOLS[1] : k === 'h' ? PUZZLE_TOOLS[2] : null;
    if (tool) {
      e.preventDefault();
      sound.unlock();
      if (!e.repeat || tool === PUZZLE_TOOLS[0]) tool.run();
      return;
    }
    if (k in ARROWS && !e.repeat) pendingTap = ARROWS[k];
  }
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
  if (!started || !mapModal.hidden || !cutsceneModal.hidden || !relicModal.hidden || e.button > 0) return;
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
  if (!wasDrag && started && mapModal.hidden && cutsceneModal.hidden && relicModal.hidden) {
    // Tap-to-walk: walk right to the tapped tile!
    const rect = canvas.getBoundingClientRect();
    if (game.hollow) {
      game.hollow.tap(renderer.hollow.screenToCell(e.clientX - rect.left, e.clientY - rect.top));
      return;
    }
    const target = renderer.screenToWorld(game, e.clientX - rect.left, e.clientY - rect.top);
    if (target) game.walkTarget = target;
  }
}

canvas.addEventListener('pointerup', releaseStick);
canvas.addEventListener('pointercancel', releaseStick);

window.addEventListener('pointerdown', () => {
  if (gamepadHintsActive) gamepad.reset();
  setGamepadHints(false);
}, { passive: true });
window.addEventListener('keydown', () => {
  if (gamepadHintsActive) gamepad.reset();
  setGamepadHints(false);
}, { passive: true });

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
  if (!relicModal.hidden) {
    if (jp.act || jp.cancel) {
      if (jp.act) gamepad.consumeActUntilRelease();
      closeRelic();
      return true;
    }
    return false;
  }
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
    if (jp.prevItem || jp.nextItem) showMapTab(!bookOpen);
    if (bookOpen && gp.my) $('book-page').scrollBy(0, gp.my * 9);
    return false;
  }

  if (jp.start) {
    saveGame(game);
    openTitle();
    return true;
  }
  // Inside a hollow the face buttons are puzzle tools; Select still opens the map.
  if (game.hollow && !jp.select) {
    if (jp.palette) togglePalette();
    if (jp.undo) PUZZLE_TOOLS[0].run();
    else if (jp.reset) PUZZLE_TOOLS[1].run();
    else if (jp.hint) PUZZLE_TOOLS[2].run();
    if (jp.act) game.performAction();
    return false;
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
  hollowBar.style.top = `${Math.round(rect.top)}px`;
  toastEl.style.top = `${Math.round(rect.top + renderer.horizonH * renderer.scale + 12)}px`;
}
window.addEventListener('resize', handleResize);
handleResize();
updateTitleButtons();

const FX_BURST = {
  seat: ['star', 16], crystal: ['star', 16], ember: ['fire', 14], flame: ['fire', 10], flow: ['water', 12],
  tide: ['water', 16], wrong: ['dust', 8], push: ['dust', 5], relic: ['star', 40],
};

function handleHollowEvent(ev) {
  const run = game.hollow;
  switch (ev.type) {
    case 'hollow-enter':
      toastEl.hidden = true;
      saveGame(game);
      break;
    case 'room-enter':
      renderer.hollow.particles = [];
      saveGame(game);
      break;
    case 'hollow-fx': {
      const fx = FX_BURST[ev.fx];
      if (fx && run) renderer.hollow.burst(ev.cell ?? run.state.p, fx[0], fx[1]);
      break;
    }
    case 'hollow-hint':
      if (ev.stuck) showToast('No way through from here · Undo a little');
      else if (ev.unsure) showToast('Too tangled to read · Try Reset');
      break;
    case 'room-solved':
      if (run) renderer.hollow.burst(run.state.p, 'star', 26);
      saveGame(game);
      break;
    case 'hollow-relic':
      relicPending = { data: ev, wait: 0.75, run };
      saveGame(game);
      break;
    case 'hollow-exit':
      saveGame(game);
      if (ev.from === 'daily') openTitle();
      break;
    case 'hollow-found':
      showToast('A hollow is near');
      break;
    case 'place-found':
      showToast(ev.name, 2600);
      break;
    case 'ring-lit':
      showToast(`The stone wakes · ★ Star ${ev.stars}`, 3000);
      saveGame(game);
      break;
    case 'hand-points':
      showToast(ev.direction ? `A door lies ${ev.direction} · Marked on your map` : 'The hand is still', 3200);
      saveGame(game);
      break;
    case 'guide-appears':
      showToast('A golden bird wants you to follow', 3000);
      break;
    default:
      break;
  }
}

let lastTs = performance.now();
let saveAccum = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;

  const gp = (windowFocused && !document.hidden) ? gamepad.poll() : null;
  const modalChanged = gp ? handleGamepad(gp) : false;

  const playing = started && mapModal.hidden && cutsceneModal.hidden && relicModal.hidden;
  if (playing) {
    const input = modalChanged ? { mx: 0, my: 0, run: false, actHeld: false } : readInput(gp);
    if (game.hollow && pendingTap >= 0 && !input.mx && !input.my) game.hollow.press(pendingTap);
    pendingTap = -1;
    game.update(dt, input);
    // A keepsake belongs to the run that earned it. It is already in the book if that run has gone.
    if (relicPending && relicPending.run !== game.hollow) relicPending = null;
    if (relicPending && (relicPending.wait -= dt) <= 0) {
      showRelic(relicPending.data);
      relicPending = null;
    }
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
      relicPending = null;
      saveGame(game);
    } else {
      handleHollowEvent(ev);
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
window.__ow = { game, renderer, sound, gamepad, openGame, openTitle, toggleMap, showMapTab, showCutscene, closeCutscene, showRelic, closeRelic };
