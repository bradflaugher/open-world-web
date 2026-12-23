import test from 'node:test';
import assert from 'node:assert/strict';
import { KIND, KINDS, RULES, makeRoom, isSolved } from '../js/rooms.js';
import { Painter } from '../js/hollow-paint.js';
import { FLAIR, PALS, PRINTS } from '../js/flair.js';
import { MASKS, maskOn } from '../js/masks.js';
import { isBlankPixels } from '../js/screen.js';

const native = new Set(Object.values(KIND));

test('every new chamber can be drawn, in both palettes, from start to finish', () => {
  for (const kind of KINDS) {
    if (native.has(kind)) continue;
    const rules = RULES[kind];
    assert.ok(rules.label && rules.rule, `${kind} explains itself`);
    assert.ok('SMFDTRAU'.includes(rules.biome), `${kind} lives somewhere`);
    for (const tier of [0, 5, 9]) {
      const room = makeRoom(kind, tier, 4001 + tier);
      let drawn = 0;
      const layout = { room, ox: 0, oy: 0 };
      const brush = (x, y, w, h, rgb) => {
        assert.ok([x, y, w, h].every(Number.isFinite) && rgb?.length === 3, `${kind} paints something real`);
        assert.ok(x > -20 && y > -20 && x + w < room.w * 16 + 20 && y + h < room.h * 16 + 20, `${kind} t${tier} stays inside its room`);
        drawn++;
      };
      const paint = (state, dmg) => rules.paint(new Painter({ layout, _rect: brush, _mix: (x, y, rgb) => brush(x, y, 1, 1, rgb) }, { room, state, time: 1.3, anim: null, progress: 1 }, dmg), room, state);
      let state = room.init;
      for (let n = 0; n < 60; n++) {
        paint(state, n % 2 === 1);
        if (rules.caption) assert.ok([null, undefined].includes(rules.caption(room, state)) || rules.caption(room, state).length < 130);
        if (isSolved(room, state)) break;
        const h = rules.hint(room, state);
        state = (h.act === undefined ? rules.move(room, state, h.dir) : rules.act(room, state, h.act)).state;
      }
      // These four are all in the walking; there is nothing extra to see.
      if (!['noleft', 'zigzag', 'unseen', 'lure'].includes(kind)) assert.ok(drawn > 0, kind);
    }
  }
});

test('flair: every piece has its own name and a picture', () => {
  const names = KINDS.map((k) => FLAIR[k].name);
  assert.equal(new Set(names).size, KINDS.length);
  assert.deepEqual(Object.keys(FLAIR).sort(), [...KINDS].sort());
  for (const { slot, art, rgb } of Object.values(FLAIR)) {
    assert.equal(rgb.flat().length, slot === 'mask' ? 12 : 6);
    if (slot !== 'cloak') assert.ok({ mask: MASKS, pal: PALS, trail: PRINTS }[slot][art], art);
  }
  for (const art of [...Object.values(PALS).flat(), ...Object.values(PRINTS)]) {
    assert.ok(art.length <= 8 && art.every((r) => r.length <= 12 && /^[ #abo]*$/.test(r)));
  }
});

test('masks: thirty-five different faces, each worn from every side', () => {
  const fronts = new Set();
  for (const id of Object.keys(MASKS)) {
    for (let facing = 0; facing < 4; facing++) {
      const { art, x, y, behind } = maskOn(id, facing);
      const w = art[0].length;
      assert.ok(art.every((r) => r.length === w && /^[ #abcdo]*$/.test(r)), `${id} is cut square`);
      assert.ok(x >= 0 && x + w <= 17 && y >= -4 && y + art.length === 9, `${id} sits on the face`);
      assert.equal(behind, facing === 0);
      if (facing === 2) fronts.add(art.join());
    }
  }
  assert.equal(fronts.size, 35);
  assert.equal(new Set(Object.values(FLAIR).filter((f) => f.slot === 'mask').map((f) => f.art)).size, 35);
});

test('a lost picture is told apart from a dark one', () => {
  const fill = (...c) => Array.from({ length: 64 }, () => c).flat();
  assert.ok(isBlankPixels(fill(0, 0, 0, 0)));
  assert.ok(isBlankPixels(fill(0, 0, 0, 255)));
  assert.ok(!isBlankPixels(fill(10, 13, 21, 255)), 'the darkest moment of a fade');
  assert.ok(!isBlankPixels(fill(8, 24, 32, 255)), 'the darkest Game Boy green');
});
