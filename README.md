# OPEN WORLD (Web & Mobile)

**An endless, gentle world to wander and puzzle through, on phone and browser.** The spiritual successor to [bradflaugher/open-world](https://github.com/bradflaugher/open-world) for Game Boy and Game Boy Color: the same tiles, the same horizon, and a great deal more underneath it.

**Play it:** https://open-world.win/

<p align="center">
  <img src="docs/gameplay.gif" width="100%" alt="The Wanderer walking to a stone doorway, then solving boulder, ice, light and water chambers in Game Boy style pixel art.">
</p>

No enemies to fight, no timers, no way to lose. Just the next hill, and the next door.

## The Hollows

Stone doorways stand all over the world, millions in every seed. Each leads down to a small dungeon of two to five puzzle chambers, with a keepsake waiting at the end. Nine arts, each generated fresh and proven solvable before you ever see it:

| | |
|---|---|
| **Stones** | Push the boulders onto the plates |
| **Ice** | Slide until something stops you; gather the embers; find the door |
| **Light** | Turn mirrors to carry beams to every crystal. Marked mirrors turn together |
| **Flame** | Each brazier also flips the ones it is joined to |
| **Footfall** | Cross every tile exactly once |
| **Chimes** | Listen, then play it back. Some altars want it backwards |
| **Water** | Turn the channel stones until the water runs everywhere |
| **Twin** | A reflection walks when you walk. Stand on both marks at once |
| **Tides** | Pull levers to raise and lower the water |

The land hints at what is below: ice under the tundra, mirrors under the desert, bells under the ruins. Further out and in later worlds the chambers grow stranger, and now and then you will find a **grand hollow** that mixes five arts in one.

- **Undo, Reset and Hint** are always there and cost nothing. Hints are solved live from wherever you are, and will tell you if you have painted yourself into a corner.
- **The Deep:** every well in every world opens on the same bottomless stair. It remembers your floor.
- **Daily Hollow:** three chambers, the same for everyone, new each day.
- **Field Book:** keepsakes with their own names and pixel portraits, a sigil for each art that dyes your cloak, and the names of places you have walked. It stays with you from world to world.

## Above ground

- **360° Horizon Compass:** Distant parallax mountains turn as you turn, showing the three Beacons, the Heart, your nearest cairn, wisp, and unfinished hollow at their true bearings.
- **Three Beacons & the Heart:** Burn brambles with the **Lantern**, bridge shallows and build **Cairns** with **Stones**, jump over anything with the **Cloak**, and reach **the Heart** to dissolve into a fresh world where your cairns remain as ancient ruins.
- **Things to come across:** golden birds that lead to hidden doorways, great stone hands that remember where they are, rings of cold fires, tables set for two, and wisps that rise into your night sky for good.
- **Weather and light:** day, dusk and night, rain, snow and fog, fireflies, Watchers, a generative Eno-style soundtrack, and a 1-tap **1989 Game Boy green** palette.

## Controls

| | Touch | Keyboard | Controller |
|---|---|---|---|
| Walk | Drag anywhere, or tap where to go | WASD / Arrows (Shift to run) | Left stick / D-Pad |
| Act | The glowing button, or tap the thing itself | Space / Enter | A |
| Items | Tap | Q / E | LB / RB |
| Undo · Reset · Hint | Buttons, inside a hollow | Z · R · H | B · X · Y |
| Map · Field Book | Map button | M · J | Y or Select, then LB / RB |

## Running locally

```sh
npm install
npm test
npm run lint
npm start
```

MIT licensed.
