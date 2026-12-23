# OPEN WORLD (Web & Mobile)

**An endless, gentle world to wander and puzzle through, on phone and browser.** The spiritual successor to [bradflaugher/open-world](https://github.com/bradflaugher/open-world) for Game Boy and Game Boy Color: the same tiles, the same horizon, and a great deal more underneath it.

**Play it:** https://open-world.win/

<p align="center">
  <img src="docs/gameplay.gif" width="100%" alt="The Wanderer walking to a stone doorway, then solving a run of different puzzle chambers in Game Boy style pixel art.">
</p>

No enemies to fight, no timers, no way to lose. Just the next hill, and the next door.

## The Hollows

Stone doorways stand all over the world, millions in every seed. Each leads down to a small dungeon of two to five puzzle chambers, with a keepsake waiting at the end. There are **99 kinds of puzzle**, each generated fresh and proven solvable before you ever see it:

| | |
|---|---|
| **The nine old arts** | Boulders, ice, mirrors, braziers, footfalls, chimes, water channels, a mirrored twin, and rising tides |
| **Trails** (27) | Every step counts: winds, keys, rolling cubes, floors that fall away, marbles in a tilting room, a scarf that must not cross itself, constellations to trace, walls you cannot see |
| **Borrowed skills** (5) | Burn brambles, fill gaps with stones, leap walls, swing on a grapple, or make do with whatever is in the satchel. The chamber lends you what you need |
| **Tablets** (27) | Logic to sit with: woven pictures, campsites, crowns, archipelagos, lamplighting, rooftops, footbridges, stained quilts, loose threads |
| **Machines** (31) | Things to press and pull: sliding stones, dye vials, the ferry, Watchers who play a polite game of Nim, stones that lie, clockwork logic, a spill of dye |

The land hints at what is below: ice under the tundra, mirrors under the desert, rafts under the shore. Further out and in later worlds the chambers grow stranger, and now and then you will find a **grand hollow** that mixes five arts in one.

- **Undo, Reset and Hint** are always there and cost nothing. Hints are solved live from wherever you are, and will tell you if you have painted yourself into a corner.
- **The Deep:** every well in every world opens on the same bottomless stair. It remembers your floor.
- **Daily Hollow:** three chambers, the same for everyone, new each day. The first is always an easy one. Finish it to share a spoiler-free note; `open-world.win/#daily` opens straight into it.
- **Field Book:** keepsakes with their own names and pixel portraits, flair, and the names of places you have walked. It stays with you from world to world.

- **Flair:** every kind of puzzle has its own small thing to wear: 25 cloaks to change your colours, 35 masks for a face nobody has ever seen, footprints that trail behind you, and companions that trot alongside. A kitsune. A plague doctor. A duck on a string. None of it does anything. It is just nice.

## Above ground

- **360° Horizon Compass:** Distant parallax mountains turn as you turn, showing the three Beacons, the Heart, your nearest cairn, wisp, and unfinished hollow at their true bearings.
- **Three Beacons & the Heart:** Burn brambles with the **Lantern**, bridge shallows and build **Cairns** with **Stones**, jump over anything with the **Cloak**, and reach **the Heart** to dissolve into a fresh world where your cairns remain as ancient ruins.
- **Things to come across:** golden birds that lead to hidden doorways, great stone hands that remember where they are, rings of cold fires, tables set for two, and wisps that rise into your night sky for good.
- **Weather and light:** day, dusk and night, rain, snow and fog, fireflies, Watchers, a generative Eno-style soundtrack, and a 1-tap **1989 Game Boy green** palette.

## Controls

| | Touch | Keyboard | Controller |
|---|---|---|---|
| Walk | Drag anywhere, or tap where to go. In a hollow, one swipe is one step | WASD / Arrows (Shift to run) | Left stick / D-Pad |
| Act | The glowing button, or tap the thing itself. Tablets and machines answer a tap from anywhere: slide to aim, lift to press | Space / Enter | A |
| Items | Tap | Q / E | LB / RB |
| Undo · Reset · Hint | Buttons, inside a hollow (hold Undo to rewind) | Z · R · H | B · X · Y |
| Map · Field Book | Map button | M · J | Y or Select, then LB / RB |

## Running locally

```sh
npm install
npm test
npm run lint
npm start
```

MIT licensed.
