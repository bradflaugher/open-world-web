// The Field Book page: flair to wear, keepsakes, and the names of places walked.

import { KINDS } from './rooms.js';
import { KIND_LABEL, RARITY, relicGlyph } from './names.js';
import { currentStreak, isWorn, localDate, toggleFlair } from './book.js';
import { maskView } from './masks.js';
import { FLAIR, PALS, PRINTS, SLOTS, SLOT_LABEL, drawFlair } from './flair.js';
import { createPixelIcon } from './hud-icons.js';

const PAGE = 24;
const INK = [
  ['#f2ecd8', '#9aa0a8', '#2a3040'],
  ['#f4f0d0', '#7fae94', '#1f3a38'],
  ['#fff2d8', '#7fa6d8', '#26365e'],
  ['#fff8dc', '#eaa53c', '#6a3418'],
];
const DMG_INK = ['#e0f8d0', '#88c070', '#081820'];

let page = 0;

export function drawRelic(canvas, relic, dmg) {
  const glyph = relicGlyph(relic.s);
  const ctx = canvas.getContext('2d');
  const n = glyph.length;
  const z = Math.floor(canvas.width / n);
  const off = Math.floor((canvas.width - z * n) / 2);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const ink = dmg ? DMG_INK : INK[relic.r] || INK[0];
  glyph.forEach((row, y) => row.forEach((c, x) => {
    if (!c) return;
    ctx.fillStyle = ink[c - 1];
    ctx.fillRect(off + x * z, off + y * z, z, z);
  }));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// A picture of one piece of flair, for the book and for the moment it is found.
export function flairIcon(kind, dmg) {
  const { slot, art, rgb } = FLAIR[kind];
  const ink = dmg ? (slot === 'mask' ? [[224, 248, 208], [136, 192, 112], [136, 192, 112], [52, 104, 86]] : [[136, 192, 112], [52, 104, 86]]) : rgb;
  if (slot === 'cloak') {
    const icon = createPixelIcon('cloakDye', 24);
    icon.style.setProperty('--dye', `rgb(${ink[0]})`);
    icon.style.setProperty('--dye-dk', `rgb(${ink[1]})`);
    return icon;
  }
  const rows = slot === 'mask' ? maskView(art) : slot === 'pal' ? PALS[art][0] : PRINTS[art];
  const w = Math.max(...rows.map((r) => r.length));
  const canvas = el('canvas', 'flair-art');
  canvas.width = 14;
  canvas.height = 14;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  const put = (x, y, pw, ph, c) => {
    ctx.fillStyle = `rgb(${c})`;
    ctx.fillRect(x, y, pw, ph);
  };
  drawFlair(put, rows, ink, (14 - w) >> 1, (14 - rows.length) >> 1, dmg ? { ink: [8, 24, 32], light: [224, 248, 208] } : {});
  return canvas;
}

export function renderBook(root, game, { onWear, portrait }) {
  const { book } = game;
  const dmg = game.palette === 'dmg';
  const focused = document.activeElement?.dataset?.sigil || document.activeElement?.dataset?.page;
  root.replaceChildren();

  const stats = el('div', 'book-stats');
  const today = localDate();
  for (const [value, label] of [
    [book.hollows, 'hollows'],
    [book.rooms, 'chambers'],
    [book.deep.best, 'deepest'],
    [currentStreak(book, today), 'day streak'],
  ]) {
    const cell = el('div');
    cell.append(el('b', '', String(value)), el('span', '', label));
    stats.append(cell);
  }
  root.append(stats);

  const have = KINDS.filter((k) => book.sigils[k] > 0);
  root.append(el('h3', '', `Flair ${have.length}/${KINDS.length}`));
  root.append(el('p', 'book-note', have.length
    ? 'Tap a piece to wear it. None of it does anything. It is just nice.'
    : 'Every kind of puzzle has its own small thing to wear. Finish a hollow to keep what you solved in it.'));
  if (have.length) {
    const mirror = el('canvas', 'looking-glass');
    mirror.setAttribute('role', 'img');
    mirror.setAttribute('aria-label', `The Wanderer in ${SLOTS.filter((s) => book.wear[s]).map((s) => FLAIR[book.wear[s]].name).join(', ') || 'a plain cloak'}`);
    portrait(mirror);
    root.append(mirror);
  }
  for (const slot of SLOTS) {
    const kinds = KINDS.filter((k) => FLAIR[k].slot === slot);
    const got = kinds.filter((k) => book.sigils[k] > 0);
    root.append(el('h4', '', `${SLOT_LABEL[slot]} ${got.length}/${kinds.length}`));
    if (!got.length) continue;
    const grid = el('div', 'sigils');
    for (const kind of got) {
      const worn = isWorn(book, kind);
      const { name } = FLAIR[kind];
      const btn = el('button', `sigil got${worn ? ' worn' : ''}`);
      btn.type = 'button';
      btn.dataset.sigil = kind;
      btn.setAttribute('aria-label', `${name}, from ${KIND_LABEL[kind][0]}: ${worn ? 'take off' : 'wear'}`);
      btn.setAttribute('aria-pressed', String(worn));
      btn.append(flairIcon(kind, dmg), el('span', '', name));
      btn.addEventListener('click', () => {
        toggleFlair(book, kind);
        onWear();
        renderBook(root, game, { onWear, portrait });
      });
      grid.append(btn);
    }
    root.append(grid);
  }

  root.append(el('h3', '', `Keepsakes ${book.found}`));
  if (!book.relics.length) root.append(el('p', 'book-note', 'Every hollow has something left in it for you.'));
  const pages = Math.max(1, Math.ceil(book.relics.length / PAGE));
  page = Math.min(page, pages - 1);
  const list = el('ul', 'relics');
  const newest = book.relics.slice().reverse();
  for (const relic of newest.slice(page * PAGE, (page + 1) * PAGE)) {
    const li = el('li', `rarity-${relic.r}`);
    const c = el('canvas');
    c.width = 36;
    c.height = 36;
    drawRelic(c, relic, dmg);
    const text = el('div');
    text.append(el('b', '', relic.n), el('span', '', `${RARITY[relic.r]}${relic.p ? ' · found unaided' : ''}${relic.at ? ` · ${relic.at}` : ''}`));
    li.append(c, text);
    list.append(li);
  }
  root.append(list);
  if (pages > 1) {
    const nav = el('div', 'book-pages');
    for (const [label, step] of [['Newer', -1], ['Older', 1]]) {
      const b = el('button', 'tab', label);
      b.type = 'button';
      b.dataset.page = label;
      b.disabled = page + step < 0 || page + step >= pages;
      b.addEventListener('click', () => {
        page += step;
        renderBook(root, game, { onWear, portrait });
      });
      nav.append(b);
      if (step < 0) nav.append(el('span', '', `${page + 1} / ${pages}`));
    }
    root.append(nav);
  }

  root.append(el('h3', '', `Places named ${book.places}`));
  root.append(el('p', 'places', book.placeLog.slice(-14).reverse().join(' · ') || 'Walk a little way and see.'));

  if (focused) root.querySelector(`[data-sigil="${focused}"],[data-page="${focused}"]`)?.focus({ preventScroll: true });
}
