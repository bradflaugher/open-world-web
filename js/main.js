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
import { RULES, T } from './rooms.js';
import { currentStreak, localDate } from './book.js';
import { describeDaily } from './hollows.js';
import { isBlank, replaceCanvas } from './screen.js';
import { dailyNote } from './share.js';
import { DRAG_START, swipeDir, trail } from './touch.js';

const SAVE_KEY = 'open_world_web_v1';
const SOUND_KEY = 'open_world_web_sound';

const $ = (id) => document.getElementById(id);

let canvas = $('canvas');
const hud = $('hud');
const controls = $('controls');
const titleEl = $('title');
const mapModal = $('map-modal');
let mapCanvas = $('map-canvas');
const cutsceneModal = $('cutscene-modal');
let cutsceneCanvas = $('cutscene-canvas');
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
  let rewind = 0;
  let rewound = false;
  const stop = () => clearInterval(rewind);
  btn.addEventListener('click', () => {
    sound.unlock();
    if (!rewound) tool.run();
    rewound = false;
    btn.blur(); // so Space keeps meaning Act
  });
  if (tool.id !== 'btn-undo') continue;
  // Hold Undo to keep going back.
  btn.addEventListener('pointerdown', () => {
    stop();
    rewound = false;
    const from = performance.now();
    rewind = setInterval(() => {
      if (performance.now() - from < 380) return;
      if (!game.hollow?.canUndo) {
        stop();
        return;
      }
      rewound = true;
      tool.run();
    }, 110);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(type, stop);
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
  $('btn-daily-share').hidden = !done;
}

const SHARE_LABEL = { 'btn-daily-share': 'Share today’s hollow', 'btn-relic-share': 'Share' };
async function shareDaily(btn) {
  const { daily } = game.book;
  const text = dailyNote({ name: describeDaily(daily.last).name, date: daily.last, hints: daily.hints, streak: daily.streak });
  let said = '';
  try {
    // Phones have a share sheet worth opening; on a desktop the clipboard is quicker.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      said = 'Copied!';
    }
  } catch (err) {
    if (err?.name !== 'AbortError') said = 'Could not share';
  }
  if (!said) return;
  btn.textContent = said;
  setTimeout(() => {
    btn.textContent = SHARE_LABEL[btn.id];
  }, 1800);
}
for (const id of Object.keys(SHARE_LABEL)) $(id).addEventListener('click', (e) => shareDaily(e.currentTarget));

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
  lookSoon();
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
  $('btn-relic-share').hidden = data.run !== 'daily';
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
function openDaily(options) {
  disarmNewWorld();
  if (game.hollow?.type !== 'daily' || game.hollow.spec.date !== localDate()) game.enterDaily();
  openGame(options);
}
$('btn-daily').addEventListener('click', () => openDaily());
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
    const share = $('btn-relic-share');
    if (e.key === 'Tab') {
      e.preventDefault();
      (share.hidden || document.activeElement === share ? $('btn-relic-close') : share).focus({ preventScroll: true });
    }
    if (document.activeElement === share && (e.key === 'Enter' || e.key === ' ')) return;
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
let stick = null; // { id, x0, y0, mx, my, moved, dir, read, aim }

function clearTouchStick() {
  stick = null;
  renderer.hollow.aim = null;
  stickEl.hidden = true;
  stickKnob.style.transform = '';
}

// The chamber tile under a pointer that answers to a touch from anywhere, or -1.
function aimedCell(e) {
  const run = game.hollow;
  if (!run || run.solved || run.busy) return -1;
  const rect = canvas.getBoundingClientRect();
  const cell = renderer.hollow.screenToCell(e.clientX - rect.left, e.clientY - rect.top);
  return cell >= 0 && run.room.tiles[cell] === T.CELL ? cell : -1;
}

function pressStick(e) {
  if (!started || !mapModal.hidden || !cutsceneModal.hidden || !relicModal.hidden || e.button > 0) return;
  sound.unlock();
  if (stick && stick.id !== e.pointerId) return; // one thumb steers; a second changes nothing
  canvas.setPointerCapture(e.pointerId);
  const cell = aimedCell(e);
  stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, mx: 0, my: 0, moved: false, dir: -1, read: false, aim: cell >= 0 ? game.hollow.room : null };
  if (stick.aim) renderer.hollow.aim = { cell, touch: e.pointerType === 'touch' };
}

function moveStick(e) {
  if (!stick || e.pointerId !== stick.id) return;
  if (gamepad.active) {
    clearTouchStick();
    return;
  }
  // On a tablet the finger picks a tile: slide to correct it, lift to press it, slide off to think again.
  if (stick.aim) {
    renderer.hollow.aim.cell = aimedCell(e);
    return;
  }
  const inHollow = Boolean(game.hollow);
  if (!stick.moved && Math.hypot(e.clientX - stick.x0, e.clientY - stick.y0) > DRAG_START) {
    stick.moved = true;
    stickEl.hidden = false;
  }
  if (!stick.moved) return;
  const maxR = inHollow ? 30 : 46;
  [stick.x0, stick.y0] = trail(stick.x0, stick.y0, e.clientX, e.clientY, maxR);
  const dx = e.clientX - stick.x0;
  const dy = e.clientY - stick.y0;
  stickEl.style.left = `${stick.x0}px`;
  stickEl.style.top = `${stick.y0}px`;
  stick.mx = dx / maxR;
  stick.my = dy / maxR;
  if (inHollow && Math.hypot(dx, dy) > 6) stick.dir = swipeDir(dx, dy, stick.dir);
  stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
}

function releaseStick(e) {
  if (!stick || e.pointerId !== stick.id) return;
  const { moved, dir, read, aim } = stick;
  const cell = renderer.hollow.aim?.cell ?? -1;
  clearTouchStick();
  if (e.type === 'pointercancel') return; // the phone took the touch away; that was not a tap
  if (!started || !mapModal.hidden || !cutsceneModal.hidden || !relicModal.hidden) return;
  if (aim) {
    if (cell >= 0 && game.hollow?.room === aim) game.hollow.tap(cell);
    return;
  }
  if (moved) {
    if (game.hollow && !read && dir >= 0) pendingTap = dir; // a flick quicker than one frame
    return;
  }
  // Tap-to-walk: walk right to the tapped tile!
  const rect = canvas.getBoundingClientRect();
  if (game.hollow) {
    game.hollow.tap(renderer.hollow.screenToCell(e.clientX - rect.left, e.clientY - rect.top));
    return;
  }
  const target = renderer.screenToWorld(game, e.clientX - rect.left, e.clientY - rect.top);
  if (target) game.walkTarget = target;
}

function listenToCanvas() {
  canvas.addEventListener('pointerdown', pressStick);
  canvas.addEventListener('pointermove', moveStick);
  canvas.addEventListener('pointerup', releaseStick);
  canvas.addEventListener('pointercancel', releaseStick);
}
listenToCanvas();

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
  let swipe = false;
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
    if (game.hollow) {
      stick.read = true;
      mx = [0, 1, 0, -1][stick.dir] || 0;
      my = [-1, 0, 1, 0][stick.dir] || 0;
      swipe = true;
    }
  }
  const actHeld = actPointerHeld || keys.has(' ') || keys.has('z') || keys.has('enter') || Boolean(gp?.actHeld);
  return { mx, my, run, actHeld, swipe };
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

// A small buzz under the thumb, on phones that have one. It follows the sound switch.
function buzz(pattern) {
  if (sound.enabled && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
}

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
      if (fx) buzz(ev.fx === 'wrong' ? 24 : 8);
      break;
    }
    case 'hollow-hint':
      if (ev.stuck) showToast('No way through from here · Undo a little');
      else if (ev.unsure) showToast('Too tangled to read · Try Reset');
      break;
    case 'room-solved':
      if (run) renderer.hollow.burst(run.state.p, 'star', 26);
      buzz([14, 50, 26]);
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

function tick(dt) {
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
}

// --- Mending the picture ------------------------------------------------------

const MEND_KEY = 'open-world-mended';
const RESUME_KEY = 'open-world-resume';
let looks = []; // moments at which to check that something is really on the screen
let mends = 0; // rebuilt canvases since the last healthy look
let lastMend = -1e9;
let faults = 0; // frames in a row that went wrong
let faultShown = false;

// Pages come back to life here: look now, and again a little later.
function lookSoon() {
  const now = performance.now();
  looks = [now + 250, now + 1000, now + 2500];
}

function mendCanvas(now) {
  if (now - lastMend < 400) return;
  lastMend = now;
  mends++;
  if (mends > 4) {
    startOver('the picture was lost');
    return;
  }
  clearTouchStick();
  canvas = replaceCanvas(canvas);
  mapCanvas = replaceCanvas(mapCanvas);
  cutsceneCanvas = replaceCanvas(cutsceneCanvas);
  listenToCanvas();
  renderer.adopt(canvas);
  handleResize();
  if (!mapModal.hidden) showMapTab(bookOpen);
  looks = [now + 450];
}

// The last resort is what a player would do: reload and carry on. Once, so it can never go round in circles.
function startOver(why) {
  if (faultShown) return;
  faultShown = true;
  try {
    if (Date.now() - Number(sessionStorage.getItem(MEND_KEY) || 0) > 60000) {
      sessionStorage.setItem(MEND_KEY, String(Date.now()));
      if (started) sessionStorage.setItem(RESUME_KEY, '1');
      saveGame(game);
      location.reload();
      return;
    }
  } catch {
    // No session storage: say so instead of reloading
  }
  showToast(`Something broke: ${why}`, 15000);
}

function frame(now) {
  requestAnimationFrame(frame); // first, so nothing below can stop the next one
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;
  let fault = null;
  try {
    tick(dt);
  } catch (err) {
    fault = err;
  }
  try {
    renderer.render(game, dt);
    if (renderer.lost) mendCanvas(now);
    else if (looks.length && now >= looks[0]) {
      looks.shift();
      if (isBlank(canvas)) mendCanvas(now);
      else mends = 0;
    }
  } catch (err) {
    fault = err;
    handleResize(); // drops any half-finished drawing state
  }
  faults = fault ? faults + 1 : 0;
  if (!fault) return;
  if (faults === 1) console.error(fault);
  if (faults >= 20) startOver(fault.message);
}

window.addEventListener('focus', lookSoon);
window.addEventListener('pageshow', lookSoon);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) lookSoon();
});

requestAnimationFrame(frame);

// A shared link (#daily) goes straight down into today's hollow, unless it is already done.
function followLink() {
  if (location.hash !== '#daily') return;
  history.replaceState(null, '', location.pathname + location.search);
  if (!started && game.book.daily.last !== localDate()) openDaily({ fromGesture: false });
}
window.addEventListener('hashchange', followLink);
followLink();

// Back from startOver(): carry straight on.
try {
  const resume = sessionStorage.getItem(RESUME_KEY);
  sessionStorage.removeItem(RESUME_KEY);
  if (resume && !started) openGame({ fromGesture: false });
} catch {
  // No session storage
}

// Expose hooks for automated playtesting
window.__ow = { game, renderer, sound, gamepad, openGame, openTitle, toggleMap, showMapTab, showCutscene, closeCutscene, showRelic, closeRelic };
