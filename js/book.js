// The Field Book: everything the Wanderer keeps from world to world (pure ES module, no DOM).

import { KINDS } from './rooms.js';
import { FLAIR, SLOTS, emptyWear } from './flair.js';

export const MAX_RELICS = 400;
const MAX_PLACES = 60;

const count = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function createBook(saved = null) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const sigils = {};
  for (const k of KINDS) sigils[k] = count(s.sigils?.[k]);
  const relics = (Array.isArray(s.relics) ? s.relics : [])
    .filter((r) => r && typeof r.n === 'string' && Number.isFinite(r.s))
    .map((r) => ({ s: r.s >>> 0, n: r.n.slice(0, 120), r: Math.min(3, count(r.r)), k: String(r.k || ''), p: r.p ? 1 : 0, w: count(r.w), at: String(r.at || '').slice(0, 80) }))
    .slice(-MAX_RELICS);
  // Early books only knew about dyes.
  const wear = emptyWear();
  for (const slot of SLOTS) {
    const k = s.wear?.[slot] ?? (slot === 'cloak' ? s.dye : null);
    if (KINDS.includes(k) && sigils[k] > 0 && FLAIR[k].slot === slot) wear[slot] = k;
  }
  const book = {
    relics,
    found: Math.max(relics.length, count(s.found)),
    sigils,
    pending: (Array.isArray(s.pending) ? s.pending : []).filter((k) => KINDS.includes(k)),
    wear,
    deep: {
      seed: Number.isFinite(s.deep?.seed) ? s.deep.seed >>> 0 : Math.floor(Math.random() * 0xffffffff) >>> 0,
      floor: count(s.deep?.floor),
      best: count(s.deep?.best),
      claimed: count(s.deep?.claimed),
    },
    daily: {
      last: typeof s.daily?.last === 'string' ? s.daily.last : '',
      streak: count(s.daily?.streak),
      best: count(s.daily?.best),
      on: typeof s.daily?.on === 'string' ? s.daily.on : '',
      index: count(s.daily?.index),
      hints: Array.from({ length: 3 }, (_, i) => count(s.daily?.hints?.[i])), // taken in each chamber of `on`
    },
    rooms: count(s.rooms),
    hollows: count(s.hollows),
    places: count(s.places),
    placeLog: (Array.isArray(s.placeLog) ? s.placeLog : []).filter((p) => typeof p === 'string').slice(-MAX_PLACES),
  };
  return book;
}

export function addRelic(book, relic) {
  book.relics.push(relic);
  book.found++;
  if (book.relics.length > MAX_RELICS) {
    // Let the plainest, oldest things go first; never lose anything fabled while others remain.
    let drop = 0;
    for (let i = 1; i < book.relics.length - 1; i++) if (book.relics[i].r < book.relics[drop].r) drop = i;
    book.relics.splice(drop, 1);
  }
}

// Solving any chamber, anywhere, puts its flair in your pocket until the end of the run.
export function learn(book, kind) {
  if (KINDS.includes(kind) && !book.pending.includes(kind)) book.pending.push(kind);
}

// Empties the pocket into the book. Returns the kinds whose flair is new, and puts on
// anything there was no equivalent of before.
export function claimFlair(book) {
  const fresh = [];
  for (const kind of book.pending) {
    if (book.sigils[kind]++ > 0) continue;
    fresh.push(kind);
    const { slot } = FLAIR[kind];
    if (!book.wear[slot]) book.wear[slot] = kind;
  }
  book.pending = [];
  return fresh;
}

export const isWorn = (book, kind) => book.wear[FLAIR[kind].slot] === kind;

export function toggleFlair(book, kind) {
  if (!(book.sigils[kind] > 0)) return;
  const { slot } = FLAIR[kind];
  book.wear[slot] = book.wear[slot] === kind ? null : kind;
}

export function addPlace(book, name) {
  book.places++;
  book.placeLog.push(name);
  if (book.placeLog.length > MAX_PLACES) book.placeLog.shift();
}

export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dayBefore(date) {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d - 1, 12));
}

// Records a finished daily. Returns false when today's was already done.
export function finishDaily(book, date) {
  const { daily } = book;
  if (daily.last === date) return false;
  daily.streak = daily.last === dayBefore(date) ? daily.streak + 1 : 1;
  daily.best = Math.max(daily.best, daily.streak);
  daily.last = date;
  return true;
}

// The streak still alive today (done today or yesterday), else 0.
export function currentStreak(book, date) {
  const { daily } = book;
  return daily.last === date || daily.last === dayBefore(date) ? daily.streak : 0;
}
