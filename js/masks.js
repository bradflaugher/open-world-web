// Thirty-five masks for a face nobody has ever seen (pure data).
//
// '#' ink  'o' white  'a' main  'b' shade  'c' second colour  'd' its shade
//
// Most are drawn as a left half and mirrored. `side` is the view from the side, looking right;
// without one, the near half of the front does. The last row of each sits at the chin.

const RED = [[222, 82, 70], [138, 34, 48]];
const BLUE = [[96, 158, 222], [40, 78, 146]];
const GOLD = [[250, 204, 88], [186, 118, 36]];
const GREEN = [[122, 188, 92], [48, 108, 60]];
const PURPLE = [[168, 116, 210], [84, 50, 132]];
const GREY = [[166, 172, 184], [96, 100, 118]];
const BONE = [[244, 236, 214], [190, 174, 150]];
const BROWN = [[188, 128, 78], [112, 68, 42]];
const PINK = [[246, 166, 178], [198, 96, 124]];
const TEAL = [[92, 198, 180], [32, 112, 116]];
const ORANGE = [[244, 146, 60], [178, 82, 32]];
const SNOW = [[250, 250, 252], [178, 196, 220]];
const NIGHT = [[70, 74, 122], [40, 42, 78]];

const mask = (name, half, main, second = RED, side = null) => ({ name, half: half.split('/'), rgb: [...main, ...second], side: side && side.split('/') });
const whole = (name, full, main, second, side = null) => ({ ...mask(name, full, main, second, side), full: true });

export const MASKS = {
  kitsune: mask('Kitsune', '##   /#c#  /#ac##/#aaac/#c##a/#aaaa/#caaa/ #aa#/  #bb/   ##', SNOW, RED, '  ## /  #c#/###a#/#caa#  /aa##c# /aaaaac#/caaaaa##/baaa### /####   '),
  crow: mask('The Crow', '  ###/ #aaa/#aaaa/#acoa/#aaac/ #acc/  #cd/   #d/    #', NIGHT, GOLD, ' ####   /#aaaa#  /aaaaa## /aacoac##/aaaaccc#/aaa##dd#/###  ## '),
  plague: mask('Plague Doctor', ' ####/#aaaa/#a##a/#acoa/#a##b/#aabb/ #abb/  #bb/  #bb/   ##', BONE, BLUE, ' ####    /#aaaa#   /aa##a#   /a#co#a## /aa##aaaa#/aaaabbba#/#aaa##bb#/ ###  ## '),
  oni: mask('Red Oni', '#    /#o   /#oo##/ #aaa/#ab#a/#a#ca/#aa#a/#aaab/#bo##/ #baa/  ###', RED, GOLD),
  skull: mask('Festival Skull', '  ###/ #ooo/#occo/#o##o/#o#do/#oooo/ #oo#/ #o#o/  #o#/   ##', BONE, PINK),
  sun: mask('Sunface', '#  # /#a#a#/ #aaa/#acaa/ a##a/#aaaa/#adab/ #ad#/#a#aa/#  # ', GOLD, ORANGE),
  moon: whole('Crescent Moon', '   ####   / ##aaaa## /#aaaaab#  /#aaaab#   /#a##ab##  /#aaaaaab# /#aaaaab#  /#aa##ab## / #baaaaab#/  ######  ', [[226, 232, 250], [150, 162, 206]], BLUE, ' ####  /#aaaa# /aaaab# /aa##a# /aaaaaa#/aaaab# /aa##a# /baaaaa#/###### '),
  pumpkin: mask("Jack-o'-Lantern", '    #/ ####/#abaa/#a#ab/#a##b/#abaa/#c#c#/#a#c#/#ba##/ #bab/  ###', ORANGE, GOLD),
  owl: mask('Barn Owl', '##   /#a###/#baaa/#aooa/#o##a/#o#oa/#aooc/#abac/ #bab/  ###', BROWN, GOLD),
  stag: mask('The Stag', '# # # /#b#b# / #bb# /  ##b#/####aa/#c#aaa/ ##a#a/  #a#a/  #aaa/   #ab/   #b#/    ##', BROWN, PINK),
  ram: mask('Mountain Ram', ' ###  /#aab##/#a##bo/#b# #o/#a#ooo/#bb##o/ ##ooo/  #ooo/   #oc/   #oo/    ##', BROWN, PINK),
  rabbit: mask('White Rabbit', ' ##  /#ac# /#ac# /#ac# /#aa##/#aaaa/#aa#a/#aa#a/#caac/ #aa#/  ###', SNOW, PINK),
  frog: mask('Bullfrog', ' ### /#ooo#/#o#oa/#aaaa/#aaaa/#####/#acaa/ #aaa/  ###', GREEN, PINK),
  bear: mask('Drowsy Bear', ' ##  /#ca##/#aaaa/#aaaa/#a##a/#aaab/#aab#/ #abb/  ###', BROWN, PINK),
  badger: mask('Badger', ' ##  /#b###/#o##o/#o#ao/#o##o/#o##o/ #ooo/ #oo#/  ##b/   ##', GREY, GREY),
  pig: mask('Prize Pig', '##   /#b###/#aaaa/#aaaa/#a#aa/#aabb/#ab#b/ #abb/  ###', PINK, RED),
  rooster: mask('Rooster', '   cc/  ccc/ ####/#aaaa/#aaaa/#a#ad/#aadd/ #aad/  #cc/   cc', SNOW, RED, '  c cc /  cccc /#####  /aaaaa# /aaa#a##/aaaaadd#/aaaaad##/#aacc# / ##cc  '),
  octopus: mask('Octopus', '  ###/ #aaa/#aaca/#aaaa/#o#aa/#aaaa/#ab#b/#b#ab/#b# #/ #   ', PURPLE, PINK),
  shark: mask('Shark', '    #/   #a/  #aa/ #aaa/#aaaa/#a#aa/#aaaa/#o#o#/ #o#o/  ###', GREY, RED),
  pharaoh: mask('Pharaoh', '   #c/ ####/#acac/#cddd/#a#d#/#cddd/#a#dd/#c#dd/#a##a/ # #c', BLUE, GOLD),
  king: mask('Gilded King', '#  # /#a#a#/#aaca/#####/#aaaa/#a##a/#aaab/#aaab/ #a##/  #aa/   ##', GOLD, RED),
  idol: mask('Stone Idol', ' ####/#aaaa/#aaaa/#bbbb/#b##a/#aaaa/#aabb/#a###/#aaaa/ ####', GREY, GREEN),
  tiki: mask('Carved Tiki', '#c#c#/#cdcd/#####/#abaa/#aooa/#a#oa/#abab/#bbbb/#o#o#/ #bbb/  ###', BROWN, GREEN),
  diver: mask("Diver's Helm", '  ###/ #aaa/#aabb/#ab##/#b#cc/#b#co/#b#cc/#ab##/#aabb/ ####', GOLD, TEAL),
  iron: mask('Iron Helm', '    c/   cd/  ###/ #aaa/#aaab/#####/##cc#/#aaab/#a#ab/#a#ab/ #aab/  ###', GREY, RED),
  clockwork: mask('Clockwork Face', '    c/    #/ ####/#aaaa/#bbbb/##cc#/##cc#/#aaaa/#a#a#/#bbbb/ ####', GREY, TEAL),
  leaf: mask('Leaf Spirit', ' #  #/#a##a/#aaab/ #aab/#a#ob/#aaab/ #aab/#a#ab/ ##a#/   #b/    #', GREEN, GOLD),
  comedy: mask('Comedy', ' ####/#aaaa/#aaaa/#a#aa/##a#a/#aaaa/##aaa/#a###/ #aac/  ###', GOLD, RED),
  tragedy: mask('Tragedy', ' ####/#aaaa/#aa#a/#a#aa/#acaa/#acaa/#aa##/#c#aa/ #aaa/  ###', SNOW, BLUE),
  twoface: whole('Two Minds', '  ######  / #aaaccc# /#aaaacccc#/#a##ac##c#/#aaaacccc#/#aaaaccdc#/#a#aacc#c#/ #a####c# /  #aaccc# /   ####   ', RED, BLUE),
  beads: mask('Beaded Mask', ' ####/#acac/#cooc/#ao#o/#cooc/#acac/#caca/ #c##/ #aca/  ###', RED, TEAL),
  wax: mask('Melted Wax', '    c/   #d/ ##aa/#aaaa/#a##a/#aaab/#aaaa/#ba##/#baaa/ #b#a/ # #b', BONE, GOLD),
  totem: mask('Three-Ring Totem', '   ##/ ##cc/#cc##/#aaaa/#o##o/#aaaa/#cccc/##oo#/#cccc/ ####', TEAL, ORANGE),
  cyclops: mask('One Good Eye', '    #/   #o/ ####/#aaaa/#aa##/#a#oo/#a#oc/#aa##/#aaaa/ #a##/  ###', TEAL, PURPLE),
  midnight: mask('Midnight Mask', '#    /a##  /#aaa#/#acaa/#a##a/#ao#a/ #aaa/  ##a/    #', NIGHT, GOLD),
};

const flipRow = (r) => [...r].reverse().join('');

const VIEWS = {};
for (const [k, m] of Object.entries(MASKS)) {
  const w = Math.max(...m.half.map((r) => r.length));
  const front = m.half.map((r) => r.padEnd(w)).map((r) => (m.full ? r : r + flipRow(r)));
  const near = front.map((r) => r.slice(r.length / 2 - 1));
  VIEWS[k] = { front, side: m.side ? m.side.map((r, _, all) => r.padEnd(Math.max(...all.map((q) => q.length)))) : near };
}

export const maskView = (id, view = 'front') => VIEWS[id][view];

// Facing is 0 up, 1 right, 2 down, 3 left. Returns the picture and where it goes on the 16x16 Wanderer.
// From behind only what sticks out past the hood shows, so that view is drawn before the body.
export function maskOn(id, facing) {
  if (facing === 1 || facing === 3) {
    const art = VIEWS[id].side;
    const w = art[0].length;
    return { art, x: facing === 1 ? 7 : 9 - w, y: 9 - art.length, flip: facing === 3, behind: false };
  }
  const art = VIEWS[id].front;
  return { art, x: 8 - art[0].length / 2, y: 9 - art.length, flip: false, behind: facing === 0 };
}
