// The Field Book page: sigils and dyes, keepsakes, and the names of places walked.

import { KINDS } from './rooms.js';
import { DYES, KIND_LABEL, RARITY, relicGlyph } from './names.js';
import { currentStreak, localDate } from './book.js';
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

export function renderBook(root, game, { onDye }) {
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

  const have = KINDS.filter((k) => book.sigils[k] > 0).length;
  root.append(el('h3', '', `Sigils ${have}/${KINDS.length}`));
  const sigils = el('div', 'sigils');
  for (const kind of KINDS) {
    const got = book.sigils[kind] > 0;
    const btn = el('button', `sigil${got ? ' got' : ''}${book.dye === kind ? ' worn' : ''}`);
    btn.type = 'button';
    btn.dataset.sigil = kind;
    btn.disabled = !got;
    const [mid, dark] = DYES[kind].rgb;
    if (got) btn.style.setProperty('--dye', dmg ? '#88c070' : `rgb(${mid})`);
    if (got) btn.style.setProperty('--dye-dk', dmg ? '#081820' : `rgb(${dark})`);
    btn.setAttribute('aria-label', got ? `${KIND_LABEL[kind][0]} sigil: ${book.dye === kind ? 'take off' : 'wear'} the ${DYES[kind].name} cloak` : `${KIND_LABEL[kind][0]} sigil, not found yet`);
    if (got) btn.setAttribute('aria-pressed', String(book.dye === kind));
    btn.append(createPixelIcon(got ? 'cloakDye' : 'unknown', 24), el('span', '', KIND_LABEL[kind][0]));
    btn.addEventListener('click', () => {
      book.dye = book.dye === kind ? null : kind;
      onDye();
      renderBook(root, game, { onDye });
    });
    sigils.append(btn);
  }
  root.append(sigils);
  root.append(el('p', 'book-note', have ? 'Tap a sigil to dye your cloak.' : 'Finish a hollow to earn its sigil and a dye for your cloak.'));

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
        renderBook(root, game, { onDye });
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
