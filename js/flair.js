// Flair: one small thing to wear for every kind of puzzle (pure ES module, no DOM).
//
// None of it does anything. That is the point of it.

import { KIND } from './rooms.js';
import { MASKS } from './masks.js';

const cloak = (name, mid, dark) => ({ slot: 'cloak', name, rgb: [mid, dark] });
const mask = (art) => ({ slot: 'mask', name: MASKS[art].name, art, rgb: MASKS[art].rgb });
const trail = (name, art, mid, dark) => ({ slot: 'trail', name, art, rgb: [mid, dark] });
const pal = (name, art, mid, dark) => ({ slot: 'pal', name, art, rgb: [mid, dark] });

const RED = [[214, 84, 78], [116, 34, 46]];
const BLUE = [[92, 146, 210], [30, 62, 118]];
const GOLD = [[244, 194, 78], [156, 92, 28]];
const GREEN = [[112, 172, 88], [36, 84, 48]];
const PURPLE = [[168, 120, 204], [74, 44, 116]];
const GREY = [[156, 158, 170], [66, 68, 86]];
const PALE = [[240, 234, 216], [160, 150, 136]];
const BROWN = [[176, 122, 74], [86, 52, 32]];
const PINK = [[238, 150, 176], [146, 66, 98]];
const TEAL = [[88, 184, 168], [22, 82, 86]];

export const SLOTS = ['cloak', 'mask', 'trail', 'pal'];
export const SLOT_LABEL = { cloak: 'Cloaks', mask: 'Masks', trail: 'Footprints', pal: 'Companions' };

export const FLAIR = {
  [KIND.STONES]: cloak('Slate Cloak', [142, 132, 120], [48, 42, 40]),
  [KIND.ICE]: cloak('Frost Cloak', [132, 190, 214], [30, 60, 92]),
  [KIND.MIRRORS]: cloak('Sunlight Cloak', [232, 178, 72], [96, 54, 20]),
  [KIND.BRAZIERS]: cloak('Ember Cloak', [222, 98, 58], [92, 26, 24]),
  [KIND.FOOTFALL]: cloak('Meadow Cloak', [120, 164, 84], [32, 58, 36]),
  [KIND.CHIMES]: cloak('Heather Cloak', [168, 128, 190], [58, 36, 84]),
  [KIND.CHANNELS]: cloak('Deepwater Cloak', [74, 134, 176], [18, 40, 80]),
  [KIND.TWIN]: cloak('Shadow Cloak', [92, 92, 112], [12, 12, 22]),
  [KIND.TIDES]: cloak('Lagoon Cloak', [86, 176, 160], [18, 66, 72]),
  // Trails
  winds: trail('Loose Leaves', 'leaf', ...GREEN),
  keys: mask('iron'),
  crumble: trail('Falling Dust', 'puff', ...PALE),
  portals: trail('Little Rings', 'ring', ...PURPLE),
  switches: mask('twoface'),
  stride: trail('Giant Footprints', 'boot', ...BROWN),
  colours: trail('Confetti', 'confetti', ...PINK),
  noleft: mask('crow'),
  zigzag: trail('Lightning', 'zag', ...GOLD),
  cube: pal('Pet Rock', 'rock', ...GREY),
  tow: pal('Duck on a String', 'duck', ...GOLD),
  skate: mask('kitsune'),
  blink: trail('Heartbeats', 'heart', ...RED),
  lure: pal('The Follower', 'ghost', ...PALE),
  tilt: mask('oni'),
  ink: trail('Ink Spots', 'spot', ...BLUE),
  candle: mask('wax'),
  toll: trail('Spare Change', 'coin', ...GOLD),
  procession: mask('skull'),
  planks: mask('tiki'),
  fill: cloak('Quarry Cloak', [186, 150, 112], [88, 58, 40]),
  swap: cloak('Turncoat', [206, 82, 120], [44, 60, 118]),
  serpent: cloak('The Long Scarf', [230, 104, 84], [150, 40, 60]),
  updown: mask('ram'),
  rafts: mask('octopus'),
  unseen: cloak('Nearly Invisible Cloak', [196, 206, 210], [128, 144, 152]),
  constellation: trail('Stardust', 'star', ...GOLD),
  burn: trail('Embers', 'spark', [250, 164, 72], [206, 72, 40]),
  cairns: trail('Pebbles', 'spot', ...GREY),
  leap: mask('rabbit'),
  hook: mask('diver'),
  satchel: pal('Field Mouse', 'mouse', ...BROWN),
  // Tablets
  nonogram: cloak('Loom Cloak', [206, 172, 214], [104, 62, 110]),
  buried: pal('Mole', 'mouse', ...GREY),
  suns: mask('sun'),
  kin: trail('Paired Hearts', 'heart', ...PINK),
  camps: mask('owl'),
  crowns: mask('king'),
  echoes: pal('Bat', 'bat', ...PURPLE),
  islands: cloak('Archipelago Cloak', [96, 190, 196], [26, 92, 112]),
  quilt: cloak('Patchwork Cloak', [224, 160, 92], [70, 84, 146]),
  towers: mask('idol'),
  lessmore: pal('Small Fish', 'fish', ...RED),
  cages: pal('Songbird', 'bird', ...GOLD),
  beads: mask('beads'),
  sums: mask('badger'),
  lanterns: mask('pumpkin'),
  cisterns: trail('Puddles', 'puddle', ...BLUE),
  stalks: mask('leaf'),
  vanes: mask('rooster'),
  mapmaker: cloak("Mapmaker's Cloak", [226, 206, 156], [122, 88, 54]),
  sightlines: pal('Owl', 'owl', ...BROWN),
  symmetry: pal('Butterfly', 'moth', ...PINK),
  threads: cloak('Tangled Cloak', [120, 200, 140], [150, 50, 90]),
  bridges: trail('Lily Steps', 'puddle', ...GREEN),
  fleet: mask('shark'),
  slant: mask('moon'),
  blankets: mask('bear'),
  pyramid: mask('pharaoh'),
  // Machines
  crossfire: cloak('Signal Cloak', [246, 206, 96], [166, 44, 44]),
  seasons: trail('Petals', 'petal', ...PINK),
  shutters: cloak('Chequered Cloak', [220, 214, 200], [36, 36, 48]),
  sliding: pal('Tortoise', 'tortoise', ...GREEN),
  carpets: cloak('Carpet Cloak', [196, 74, 66], [84, 26, 58]),
  turntables: trail('Music Notes', 'note', ...PURPLE),
  clocks: pal('Clockwork Snail', 'snail', ...GOLD),
  pancakes: mask('pig'),
  shunting: mask('clockwork'),
  hanoi: mask('totem'),
  vials: trail('Bubbles', 'ring', ...TEAL),
  pitchers: mask('tragedy'),
  ferry: pal('A Goose', 'duck', ...PALE),
  scales: cloak("Merchant's Cloak", [150, 176, 98], [120, 78, 34]),
  seesaw: mask('comedy'),
  pegs: pal('Frog', 'frog', ...GREEN),
  cipher: mask('plague'),
  dowsing: pal('Terrier', 'dog', ...PALE),
  afterimage: cloak('Afterglow Cloak', [246, 158, 178], [110, 60, 130]),
  pairs: pal('Two Moths', 'moth', ...PALE),
  oddone: mask('cyclops'),
  nim: pal('Tiny Watcher', 'ghost', ...GREY),
  abacus: trail('Paw Prints', 'paw', ...BROWN),
  liars: pal('Fox', 'dog', [226, 124, 62], [130, 56, 30]),
  glass: cloak('Stained-Glass Cloak', [120, 130, 230], [170, 40, 110]),
  gates: pal('Clockwork Bird', 'bird', ...TEAL),
  shadows: cloak('Two-Shadow Cloak', [120, 104, 150], [30, 22, 52]),
  frogs: mask('frog'),
  magic: mask('midnight'),
  linkedrings: mask('stag'),
  flood: trail('Rainbow Drops', 'confetti', ...TEAL),
};

// --- Tiny pictures: '#' ink, 'a' main, 'b' shade, 'o' light (masks add 'c' and 'd') --------------------------

const pic = (s) => s.split('/');

export const PALS = {
  rock: [pic('   ####   /  #aaob#  / #a#aa#b# / #aaaaab# / ######## ')],
  duck: [pic('  ###    / #aaa#   / #a#a##  /  #aaa#  /##aaaaa##/#aaaabb# / ######  ')],
  ghost: [pic('  ####  / #aaaa# /#a#aa#a#/#aaaaaa#/#aaaaab#/#a#ab#b#'), pic('  ####  / #aaaa# /#a#aa#a#/#aaaaaa#/#aaaaab#/##a##b##')],
  mouse: [pic(' ##      /#aa####  /##aaaa## /#a#aaaab#/ #aaaab## /  ####  #')],
  bat: [pic('##    ##/#a#  #a#/#aa##aa#/ #aaaa# /  #oo#  /   ##   '), pic('        /  #  #  / ##aa## /#aaaaaa#/#a#oo#a#/# #  # #')],
  fish: [pic('  ####  #/ #aaaa##a/#aoaaaaa#/ #aabb##b/  ####  #')],
  bird: [pic('  ###   / #a#a#  /##aaa## / #aaabb#/  ####  /   # #  '), pic('  ###   / #a#a###/##aaab# / #aabb# /  ####  /        ')],
  owl: [pic(' #    # / ##aa## /#oa##ao#/#oaaaao#/#abbbba#/ #abba# /  ####  ')],
  moth: [pic('##    ##/#a#  #a#/#ao##oa#/ #a##a# /#ab##ba#/ ##  ## '), pic('        /  #  #  / #a##a# / #o##o# / #b##b# /  #  #  ')],
  tortoise: [pic('   ####   /  #abab## / #abaaba#a/#aabaab###/ ######## /  #  #    ')],
  snail: [pic('   ####  /  #aaab# / #ab##b# / #aab#b##/##aaab#o#/#ooooooo#/ ####### ')],
  frog: [pic(' ##  ## /#oa##oa#/#aaaaaa#/#a####a#/#aaaabb#/ ##  ## '), pic(' ##  ## /#oa##oa#/#aaaaaa#/#aaaabb#/## ## ##/        ')],
  dog: [pic('#  #     /#a#a#    /#aaaa####/##aaaaab#/ #aaaaab#/ #a#  #b#/ ##   ## ')],
};

export const PRINTS = {
  leaf: pic(' ##/#a#/## '), puff: pic(' a /aba/ a '), ring: pic(' aa /a  a/a  a/ aa '), boot: pic('bb/bb/  /bb'), confetti: pic('a b/   /b a'),
  zag: pic(' a/a /ba/ b'), heart: pic('a a/aaa/ a '), spot: pic('aa/bb'), coin: pic(' a /aba/ a '), star: pic(' a /aaa/ a '), spark: pic('a /ab/ b'),
  puddle: pic(' aaa /aaaab/ bbb '), petal: pic('a /aa/ b'), note: pic(' aa/ a /aa '), paw: pic('b b/   /bbb/bbb'),
};

export function emptyWear() {
  return { cloak: null, mask: null, trail: null, pal: null };
}

// Draws one of the pictures above through a `put(x, y, w, h, rgb)` brush.
export function drawFlair(put, rows, rgb, x, y, { flip = false, ink = [24, 24, 34], light = [255, 250, 232] } = {}) {
  const colour = { '#': ink, a: rgb[0], b: rgb[1], c: rgb[2], d: rgb[3], o: light };
  const w = Math.max(...rows.map((r) => r.length));
  rows.forEach((row, py) => {
    for (let px = 0; px < row.length; px++) {
      const c = colour[row[px]];
      if (c) put(x + (flip ? w - 1 - px : px), y + py, 1, 1, c);
    }
  });
}
