// Endless names and keepsakes, all derived from seeds (pure ES module, no DOM).

import { mulberry32, BIOME } from './world.js';
import { KIND } from './rooms.js';

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

const HOLLOW_ADJ = [
  'Quiet', 'Sunken', 'Patient', 'Hushed', 'Leaning', 'Forgotten', 'Humming', 'Folded', 'Drowsy', 'Amber',
  'Hollow', 'Tilted', 'Mossy', 'Wandering', 'Gentle', 'Ninth', 'Borrowed', 'Slow', 'Lantern', 'Paper',
  'Unfinished', 'Salt', 'Velvet', 'Distant', 'Kindly', 'Sleeping', 'Copper', 'Woven', 'Moonlit', 'Upside-Down',
];

const HOLLOW_NOUN = {
  [KIND.STONES]: ['Quarry', 'Cairnhouse', 'Stoneyard', 'Boulder Garden', 'Weighing Room'],
  [KIND.ICE]: ['Glasshouse', 'Frozen Pond', 'Rink', 'Winter Hall', 'Icehouse'],
  [KIND.MIRRORS]: ['Prism', 'Mirror House', 'Sunroom', 'Gallery of Light', 'Heliograph'],
  [KIND.BRAZIERS]: ['Hearth', 'Kiln', 'Ember Court', 'Candle Room', 'Furnace'],
  [KIND.FOOTFALL]: ['Footpath', 'Labyrinth', 'Last Bridge', 'Tiled Walk', 'Threshold'],
  [KIND.CHIMES]: ['Choir', 'Bell Tower', 'Music Room', 'Carillon', 'Listening Room'],
  [KIND.CHANNELS]: ['Cistern', 'Aqueduct', 'Waterworks', 'Fountain Court', 'Spring'],
  [KIND.TWIN]: ['Reflection', 'Double Room', 'Looking-Glass', 'Shadow Hall', 'Pair of Rooms'],
  [KIND.TIDES]: ['Lock', 'Tide Mill', 'Floodgate', 'Harbour', 'Sluice'],
  grand: ['Cathedral', 'Observatory', 'Archive', 'Museum', 'Conservatory'],
};

const HOLLOW_OF = [
  'Small Hours', 'Lost Umbrellas', 'Old Rain', 'First Snow', 'Good Intentions', 'Long Afternoons', 'Missing Keys',
  'Kept Promises', 'Seven Winters', 'Unsent Letters', 'Tall Grass', 'Soft Thunder', 'Far Lights', 'Nearly',
  'Warm Bread', 'the Heron', 'the Fox', 'the Moth', 'the Tortoise', 'Two Moons', 'Yesterday', 'Low Tide',
];

export function hollowName(seed, kind) {
  const rng = mulberry32((seed ^ 0x6a11) >>> 0);
  const noun = pick(rng, HOLLOW_NOUN[kind] || HOLLOW_NOUN.grand);
  const r = rng();
  if (r < 0.55) return `The ${pick(rng, HOLLOW_ADJ)} ${noun}`;
  if (r < 0.85) return `${noun} of ${pick(rng, HOLLOW_OF)}`;
  return `The ${pick(rng, HOLLOW_ADJ)} ${noun} of ${pick(rng, HOLLOW_OF)}`;
}

const PLACE_ADJ = [
  'Murmuring', 'Whistling', 'Far', 'Idle', 'Pale', 'Wide', 'Blue', 'Lonely', 'Bright', 'Hidden', 'Old', 'Low',
  'Windward', 'Thistle', 'Heron', 'Fox', 'Marrow', 'Dapple', 'Candle', 'Sorrel', 'Wren', 'Bracken', 'Silver',
  'Lull', 'Harrow', 'Tern', 'Linden', 'Ember', 'Hazel', 'Morrow',
];

const PLACE_NOUN = {
  [BIOME.SHORE]: ['Strand', 'Sands', 'Shore', 'Spit', 'Landing'],
  [BIOME.MEADOW]: ['Meadow', 'Lea', 'Downs', 'Commons', 'Green'],
  [BIOME.FOREST]: ['Wood', 'Thicket', 'Grove', 'Holt', 'Weald'],
  [BIOME.DESERT]: ['Dunes', 'Barrens', 'Expanse', 'Waste', 'Flats'],
  [BIOME.TUNDRA]: ['Fells', 'Snowfield', 'Drifts', 'Tundra', 'White'],
  [BIOME.ROCK]: ['Crags', 'Scree', 'Teeth', 'Heights', 'Ridge'],
  [BIOME.ASH]: ['Cinders', 'Ashlands', 'Glasswaste', 'Smoulder', 'Greylands'],
  [BIOME.RUINS]: ['Ruins', 'Colonnade', 'Old Town', 'Foundations', 'Courts'],
};

export function placeName(seed, cx, cy, biome) {
  const nouns = PLACE_NOUN[biome];
  if (!nouns) return null;
  const mix = Math.imul(cx + 1, 73856093) ^ Math.imul(cy + 1, 19349663) ^ Math.imul(seed + biome * 977, 83492791);
  const rng = mulberry32(mix >>> 0);
  return `The ${pick(rng, PLACE_ADJ)} ${pick(rng, nouns)}`;
}

// --- Keepsakes ---------------------------------------------------------------

export const RARITY = ['Common', 'Curious', 'Rare', 'Fabled'];

const OWNER = [
  "A Stranger's", "The Lighthouse Keeper's", "Somebody's Grandmother's", 'An Unclaimed', 'A Borrowed', "The Mapmaker's",
  "A Watcher's", "The Ferryman's", 'A Well-Loved', "The Last Gardener's", 'A Suspiciously Clean', "The Beekeeper's",
  'A Pocket-Sized', "The Night Porter's", 'A Slightly Haunted', "The Cartographer's Spare", "A Heron's", 'An Apologetic',
];
const MATERIAL = [
  'Brass', 'Clay', 'Driftwood', 'Moon-Glass', 'Pewter', 'Bone China', 'Velvet', 'Amber', 'Slate', 'Birch-Bark',
  'Sea-Glass', 'Tin', 'Woven-Grass', 'Copper', 'Chalk', 'Frosted', 'Cork', 'Petrified', 'Paper', 'Silver',
];
const OBJECT = [
  'Teaspoon', 'Compass', 'Key', 'Whistle', 'Button', 'Thimble', 'Snail Shell', 'Bell', 'Lantern', 'Acorn', 'Teacup',
  'Marble', 'Spinning Top', 'Doorknob', 'Feather', 'Chess Pawn', 'Hourglass', 'Umbrella', 'Music Box', 'Fish Hook',
  'Spectacles', 'Pocket Watch', 'Candlestick', 'Toy Boat', 'Ocarina', 'Magnifying Glass', 'Weathervane', 'Postage Stamp',
];
const TAG = [
  '(Still Warm)', '(Missing One Half)', '(It Hums)', '(Do Not Wind)', '(Smells of Rain)', '(Older Than It Looks)',
  '(Second Edition)', '(Points Home)', '(Never Used)', '(Glows Politely)', '(With Instructions)', '(Remembers You)',
];

export function makeRelic(seed, tier, kind, extra = {}) {
  const rng = mulberry32((seed ^ 0x3e11c) >>> 0);
  const roll = rng() + tier * 0.035;
  const r = roll > 1.02 ? 3 : roll > 0.84 ? 2 : roll > 0.52 ? 1 : 0;
  const name = `${pick(rng, OWNER)} ${pick(rng, MATERIAL)} ${pick(rng, OBJECT)}${r >= 2 || rng() < 0.18 ? ` ${pick(rng, TAG)}` : ''}`;
  return { s: seed >>> 0, n: name, r, k: kind, ...extra };
}

// Every keepsake has its own little mirrored 12x12 pixel portrait: 0 clear, 1 light, 2 mid, 3 dark.
export function relicGlyph(seed) {
  const N = 12;
  const rng = mulberry32((seed ^ 0x917c5) >>> 0);
  const body = Array.from({ length: N }, () => new Array(N).fill(false));
  const round = 3 + rng() * 1.6;
  const squash = 0.75 + rng() * 0.55;
  for (let y = 1; y < N - 1; y++) {
    for (let x = 1; x < N / 2; x++) {
      const d = Math.hypot((x - 5.5) * squash, (y - 5.5) / squash);
      const on = d < round * 0.62 || (d < round * 1.25 && rng() < 0.62);
      body[y][x] = on;
      body[y][N - 1 - x] = on;
    }
  }
  const out = Array.from({ length: N }, () => new Array(N).fill(0));
  const seamY = 3 + Math.floor(rng() * 5);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (body[y][x]) {
        const rim = !body[y - 1]?.[x] || !body[y][x - 1];
        out[y][x] = y === seamY ? 3 : rim ? 1 : 2;
      } else if (body[y - 1]?.[x] || body[y + 1]?.[x] || body[y][x - 1] || body[y][x + 1]) {
        out[y][x] = 3;
      }
    }
  }
  return out;
}

// Collecting a kind's sigil unlocks a dye for the Wanderer's cloak: [mid, dark] sprite colours.
export const DYES = {
  [KIND.STONES]: { name: 'Slate', rgb: [[142, 132, 120], [48, 42, 40]] },
  [KIND.ICE]: { name: 'Frost', rgb: [[132, 190, 214], [30, 60, 92]] },
  [KIND.MIRRORS]: { name: 'Sunlight', rgb: [[232, 178, 72], [96, 54, 20]] },
  [KIND.BRAZIERS]: { name: 'Ember', rgb: [[222, 98, 58], [92, 26, 24]] },
  [KIND.FOOTFALL]: { name: 'Meadow', rgb: [[120, 164, 84], [32, 58, 36]] },
  [KIND.CHIMES]: { name: 'Heather', rgb: [[168, 128, 190], [58, 36, 84]] },
  [KIND.CHANNELS]: { name: 'Deepwater', rgb: [[74, 134, 176], [18, 40, 80]] },
  [KIND.TWIN]: { name: 'Shadow', rgb: [[92, 92, 112], [12, 12, 22]] },
  [KIND.TIDES]: { name: 'Lagoon', rgb: [[86, 176, 160], [18, 66, 72]] },
};

export const KIND_LABEL = {
  [KIND.STONES]: ['Stones', 'Push the boulders onto the plates'],
  [KIND.ICE]: ['Ice', 'Slide to the door'],
  [KIND.MIRRORS]: ['Light', 'Turn the mirrors to light every crystal'],
  [KIND.BRAZIERS]: ['Flame', 'Light them all. Each flame flips its neighbours'],
  [KIND.FOOTFALL]: ['Footfall', 'Cross every tile once'],
  [KIND.CHIMES]: ['Chimes', 'Listen to the altar, then play it back'],
  [KIND.CHANNELS]: ['Water', 'Turn the stones until water runs everywhere'],
  [KIND.TWIN]: ['Twin', 'Stand on both marks at once'],
  [KIND.TIDES]: ['Tides', 'Pull the levers to part the water'],
  sanctum: ['Sanctum', 'Something was left here for you'],
};
