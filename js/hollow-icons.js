// Small pixel pictures for the puzzle chambers (pure data).
//
// ' ' see-through  'o' light  '-' pale stone  '+' mid stone  '#' ink
// 'a' the picture's own colour, 'b' its darker shade  'g' gold  'f' flame

const pic = (s) => s.split('/');

export const ICONS = {
  arrow: pic('    ##    /   #aa#   /  #aaaa#  / #aaaaaa# /#aaaaaaaa#/####aa####/   #aa#   /   #bb#   /   #bb#   /   ####   '),
  ember: pic('   #    /  #f#   / #ff#   / #fgf#  /#fgof#  /#fgogf# /#ffgff# / #fff#  /  ###   '),
  pit: pic('################/################/################/######+#########/################/################/################/############+###/################/###+############/################/################/################/################/################/################'),
  dots: pic('          / #     #  /          /    #     /          /  #    #  /          /     #    / #      # /          '),
  boulder: pic('    ######    /  ##oooo--##  / #ooo-----++# / #oo------++# /#oo---++---++#/#o----+-----++#/#o---------++#/#------+---+++#/#-----+-+--+++#/#+---------+++#/ #+-----+++++# / #++++++++++## /  ##+++++###  /    ######    '),
  marble: pic('   ####   / ##aaaa## /#aaoaaaab#/#aooaaaab#/#aaoaaaab#/#aaaaaaab#/#aaaaaabb#/#baaaabbb#/ ##bbbb## /   ####   '),
  statue: pic('   ####   /  #o--+#  /  #-##+#  /  #o--+#  /   #-+#   / ##o--+## /#o-o--+-+#/#-#---+#+#/#+#---+#+#/ ##o--+## /  #---+#  / #o----+# / ######## '),
  raft: pic('##############/#a#aa#aa#aa#a#/#a#aa#aa#aa#a#/bbbbbbbbbbbbbb/#a#aa#aa#aa#a#/#a#aa#aa#aa#a#/#a#aa#aa#aa#a#/#a#aa#aa#aa#a#/bbbbbbbbbbbbbb/#a#aa#aa#aa#a#/#a#aa#aa#aa#a#/##############'),
  gate: pic('################/#o--##o--##o--##/#--+##--+##--+##/#-++##-++##-++##/#-+  #-+  #-+  #/#-+  #-+  #-+  #/#-+  #-+  #-+  #/################/#o--##o--##o--##/################/#-+  #-+  #-+  #/#-+  #-+  #-+  #/#-+  #-+  #-+  #/#-+  #-+  #-+  #/#-+  #-+  #-+  #/################'),
  key: pic('  ###     / #aaa#    /#a###a#   /#a# #a####/#a###aaaa#/ #aaa##b#b/  ###  # #'),
  ring: pic('    ######    /  ##aaaaaa##  / #aabbbbbbaa# / #ab######ba# /#ab########ba#/#ab########ba#/#ab########ba#/#ab########ba#/#ab########ba#/#ab########ba#/ #ab######ba# / #aabbbbbbaa# /  ##aaaaaa##  /    ######    '),
  block: pic('################/#oaaaaaaaaaaaa##/#aaaaaaaaaaaab##/#aabbbbbbbbbab##/#aabaaaaaaabab##/#aabaaaaaaabab##/#aabaaaaaaabab##/#aabaaaaaaabab##/#aabaaaaaaabab##/#aabbbbbbbbbab##/#aaaaaaaaaaaab##/#bbbbbbbbbbbbb##/################/#b#b#b#b#b#b#b##/################/################'),
  socket: pic('aaa        aaa/a            a/a            a/              /              /              /              /              /              /              /              /a            a/a            a/aaa        aaa'),
  switch: pic('  ########  / #oaaaaaab# /#oaaaaaaaab#/#aaaaooaaab#/#aaaoaaoaab#/#aaaoaaoaab#/#aaaaooaaab#/#aaaaaaaaab#/#+bbbbbbbb+#/ #++++++++# /  ########  '),
  candle: pic('   #    /  #g#   /  #f#   /  ###   /  #o-#  /  #o-#  /  #o-#  /  #o-#  / #a###a# /#aaaaaa#/ ######  '),
  plank: pic('              /##############/#aaaaabaaaaab#/#abaaaaaabaab#/##############/#aabaaaaaaaab#/#aaaaabaaabab#/##############/              '),
  pool: pic('    ######    /  ##aaaaaa##  / #aaooaaaaaa# /#aaoaaaaaaaab#/#aaaaaaaaaaab#/#aaaaaaaoaaab#/#aaaaaaaaaaab#/#baaaaaaaaabb#/ #bbaaaaabbb# /  ##bbbbbb##  /    ######    '),
  sunk: pic('++++++++++++++++/+-----++-------+/+-o----+--o----+/+------+-------+/+-----++-------+/+----+++++-----+/++++++++++++++++/+--++-----++---+/+-o-+------+-o-+/+---+------+---+/+---+--o---+---+/+--+++----+++--+/++++++++++++++++/+-----++-------+/+------+-------+/++++++++++++++++'),
  night: pic('################/################/################/################/################/################/################/################/################/################/################/################/################/################/################/################'),
  star: pic('     #     /    #a#    /    #a#    /  ##aoa##  / #aaoooaa# /  ##aoa##  /    #a#    /    #a#    /     #     '),
  fire: pic('    #   /   #f#  /  #ff#  / #fgf#  /#ffgff# /#fgogf# /#fgogf# / #fff#  /  ###   '),
  cairn: pic('   ####   /  #o-+#   /   ####   / ##o--+## / #o---++# /  ######  /##o---++##/#o-----++#/##########'),
  cape: pic('   ###   /  #aaa#  / #abbba# / #aaaaa# /#aaaaaaa#/#aabaaba#/#aabaaba#/#baabaab#/ ####### '),
  hook: pic('   ###    /  #o-+#   /   #-#    /   #-#  # /#  #-# #-#/#-##-##-+#/#--#-#-+# / #---++#  /  #####   '),
  bramble: pic('#   ##    #   # / # #33# ## ##3# /  #3333#3#3333# / #33#333333#33##/#333333#333333# /##3#33333333#3# / #3333#333#333##/  ##33333333333#/ #333#3333#33#3#/#33333#3333333# /#3#3333333#33## / ##3333#3333333#/#3333#333333#3# / #33#33#33#333#  /  ## ## ## ###  '.replace(/3/g, 'a')),
  low: pic('                /                /                /                /################/#o----#o-----+##/#-----#------+##/#+++++#++++++++#/################/#--#o-----#o--+#/#--#------#---+#/#++#++++++#++++#/################/ ############## '),
  post: pic('  ######  / #o---++# / #o---++# /  ######  /   #o+#   /   #o+#   /   #g+#   /   #o+#   /   #o+#   /  #o-++#  / #o---++# / ######## '),
  nope: pic('+     +/ +   + /  + +  /   +   /  + +  / +   + /+     +'),
  sun: pic('     #     / #  #g#  # /  ##ggg##  /  #ggggg#  / #ggoogg## /#gggooggggg/ ##ggggg#  /  #ggggg#  /  ##ggg##  / #  #g#  # /     #     '),
  moon: pic('   ####   /  #aao##  / #aao#    /#aao#     /#aao#     /#aaao#    /#aaaoo### / #aaaaoo# /  ##aaa#  /    ###   '),
  tree: pic('     ##     /    #aa#    /   #aaaa#   /  #aaaaab#  /  #aaaabb#  / #aaaaaabb# /#aaaaaaaabb#/#aaaaaaabbb#/ ####++#### /    #++#    /    ####    '),
  tent: pic('     ##     /     ##     /    #aa#    /    #aab#   /   #aa#ab#  /   #a##ab#  /  #aa###ab# /  #a####ab# / #aa####aab# /#aa######aab#/############'),
  bell: pic('    ##    /   #gg#   /  #goga#  / #goggga# / #goggga# / #gggaaa# /#ggggaaaa#/##########/   #gg#   /    ##    '),
  crown: pic('#    #    #/#g# #g# #g#/#gg##g##gg#/#ggggggggg#/#goggogggg#/#ggggggaaa#/###########/#gfggfggfg#/###########'),
  water: pic('aaaaaaaaaaaaaaaa/aaaaaaaaaaaaaaaa/aaaoooaaaaaaaaaa/aaoaaaoaaaaaaaaa/aaaaaaaaaaaoooaa/aaaaaaaaaaoaaaoa/aaaaaaaaaaaaaaaa/aaaaaaaaaaaaaaaa/aaaaooaaaaaaaaaa/aaaoaaoaaaaaaaaa/aaaaaaaaaaaaaaaa/aaaaaaaaaaaaooaa/aaaaaaaaaaaoaaoa/aaaaaaaaaaaaaaaa/aaaaaaaaaaaaaaaa/bbbbbbbbbbbbbbbb'),
  pillar: pic('############/#o--------+#/############/  #o-+-+#  /  #o-+-+#  /  #o-+-+#  /  #o-+-+#  /  #o-+-+#  /  #o-+-+#  /############/#o--------+#/############'),
  lamp: pic('   ####   /   #--#   / ######## /#ggoooogg#/#ggooooaa#/#ggooooaa#/#ggooooaa#/ #ggggaa# /  ######  /   #--#   '),
  lampOff: pic('   ####   /   #--#   / ######## /#++++++++#/#+-+++++##/#+-+++++##/#++++++++#/ #++++++# /  ######  /   #--#   '),
  strike: pic('            f/          ff /        ff   /      ff     /    ff       /  ff         /ff           '),
  boat: pic('     #      /     #o#    /     #oo#   /     #ooo#  /     #oooo# /     #####  /#          #/##########a#/#aaaaaaaaab#/ #aaaaaabb# /  ########  '),
  sleeper: pic('  ####      / #oooo#     / #o#o##     /#ooooo##### /##oo##aaaab#/#aaaaaaaaab#/#aababaabab#/#aaaaaaaaab#/#baaaaaaabb#/############'),
  isle: pic('   ########   / ##oooooooo## / #oooooooooo# /#oooooooooooo#/#oooooooooooo#/#oooooooooooo#/#oooooooooooo#/#oooooooooooo#/#oooooooooooo#/#oooooooooooo#/#oooooooooooo#/ #oooooooooo# / ##oooooooo## /   ########   '),
  pin: pic(' ### /#ggg#/#ggg#/ ### /  #  /  #  '),
  spin: pic('   ###    / ##ooo## #/#oo###oo##/#o#   #oo#/##   #ooo#/   #  ####/#ooo#   ##/#oo#   #o#/##oo###oo#/# ##ooo## /    ###   '),
  slash: pic('             ###/            #aa#/           #aa# /          #aa#  /         #aa#   /        #aa#    /       #aa#     /      #aa#      /     #aa#       /    #aa#        /   #aa#         /  #aa#          / #aa#           /#aa#            /#a#             /##              '),
  bulb: pic('   ####   / ##aaaa## /#aaoaaaab#/#aooaaaab#/#aaaaaaab#/#aaaaaabb#/#baaaabbb#/ ##bbbb## /   ####   '),
  leaf: pic('       ### /     ##ab# /   ##aaab# /  #aaaba#  / #aaabaa#  / #aabaaa#  / #abaaa#   / #baaa#    / b###      /b          '),
  bud: pic('    ##    /   #aa#   /  #aaaa#  /  #aaab#  /  #aabb#  /   ####   /    #b    /    #b##  /  ###bab# /    #b#   '),
  bare: pic('  #    #  /  ##  ##  /   # #  # / #  ##  # / ## # ##  /  ###     /    ## ## /    ###   /    ##    /   ####   '),
  lever: pic('  ##       / #ff#      / #ff#      /  ###      /   ###     /    ###    /  ####### / #o-----+# /#o------++#/###########'),
  knob: pic('   #####   /  #aaaaa#  / #aooaaab# /#aoaaaaab# /#aaa##aab# /#aaa##aab# /#aaaaaabb# / #aaaabb#  /  #bbbb#   /   ####    '),
  clock: pic('    ######    /  ##oooooo##  / #oooo##oooo# / #oooooooooo# /#oooooooooooo#/#oooooooooooo#/#o#oooooooo#o#/#o#oooooooo#o#/#oooooooooooo#/#oooooooooooo#/ #oooooooooo# / #oooo##oooo# /  ##aaaaaa##  /    ######    '),
  tinyx: pic('f   f/ f f /  f  / f f /f   f'),
  tinysun: pic('  #  / #g# /#ggg#/ #g# /  #  '),
  tinymoon: pic(' ### /#aa# /#a#  /#aa# / ### '),
  eye: pic('   #######   / ##ooooooo## /#ooo#aaa#ooo#/#oo#aa##a#oo#/#oo#aa##a#oo#/#ooo#aaa#ooo#/ ##ooooooo## /   #######   '),
  eyeShut: pic('             /             /#           #/ ##       ## /# #########  /  #  #  #  # / #   #   #   '),
  hoop: pic('   ######   / ##aaaaaa## /#aa######aa#/#a#      #a#/#a#      #a#/#a#      #a#/#a#      #a#/#ab#    #ba#/ ##bbbbbb## /   ######   '),
  pad: pic('   ########   / ##aaaaaaaa## /#aaaaaaaaaaaa#/#aaaaaaaaaaa# /#aaaaaaaaaa#  /#aaaaaaaaaaaa#/ ##bbbbbbbb## /   ########   '),
  frog: pic('       ###  /      #o##  /  #####aaa# / #aaaaaaaa# /#aaaaaaaaa# /#aaabaaaoo# /#aabaaoo##  / ##bb###b#  /#aaa# #aa#  / ###   ###  '),
  beamer: pic(' ########## /#o--------+#/#-aaaaaaaa+#/#-aaaaaaaa+#/#-aaaaaaaa+#/#-aaaaaaaa+#/#-aaaaaaaa+#/#+aaaaaaaa+#/#+++++++++++#/ ########## '),
};

export const GEMS = [
  pic('  ####  / #aaaa# /#aaoaab#/#aoaaab#/#aaaaab#/#aaaabb#/ #bbbb# /  ####  '), // circle
  pic('########/#aaaaaa#/#aoaaab#/#aaaaab#/#aaaaab#/#aaaaab#/#abbbbb#/########'), // square
  pic('   ##   /   ##   /  #aa#  /  #ab#  / #aaab# / #aaab# /#aaaabb#/########'), // triangle
  pic('   ##   /  #aa#  / #aoab# /#aoaaab#/#aaaaab#/ #aabb# /  #bb#  /   ##   '), // diamond
  pic(' ##  ## /#aa##ab#/#aaaabb#/ #aaab# / #aaab# /#aaaabb#/#ab##bb#/ ##  ## '), // cross
  pic('   ##   /  #aa#  /##aoab##/#aaaaab#/ #aaab# / #aaab# /#ab##bb#/##    ##'), // star
  pic('  ####  / #aaab# /#ab##ab#/#a#  #b#/#a#  #b#/#ab##bb#/ #bbbb# /  ####  '), // ring
];
export const TINY_GEMS = [
  pic(' ### /#aaa#/#aaa#/#aaa#/ ### '),
  pic('#####/#aaa#/#aaa#/#aaa#/#####'),
  pic('  #  / #a# / #a# /#aaa#/#####'),
  pic('  #  / #a# /#aaa#/ #a# /  #  '),
  pic('## ##/#a#a#/ #a# /#a#a#/## ##'),
  pic('  #  /##a##/#aaa#/ #a# /#a#a#'),
  pic(' ### /#a#a#/## ##/#a#a#/ ### '),
];

export const FONT = {
  0: ['###', '# #', '# #', '# #', '###'], 1: [' # ', '## ', ' # ', ' # ', '###'], 2: ['###', '  #', '###', '#  ', '###'],
  3: ['###', '  #', ' ##', '  #', '###'], 4: ['# #', '# #', '###', '  #', '  #'], 5: ['###', '#  ', '###', '  #', '###'],
  6: ['###', '#  ', '###', '# #', '###'], 7: ['###', '  #', '  #', ' # ', ' # '], 8: ['###', '# #', '###', '# #', '###'],
  9: ['###', '# #', '###', '  #', '###'], '+': ['   ', ' # ', '###', ' # ', '   '], '-': ['   ', '   ', '###', '   ', '   '],
  x: ['   ', '# #', ' # ', '# #', '   '], '=': ['   ', '###', '   ', '###', '   '], '/': ['  #', '  #', ' # ', '#  ', '#  '],
  '<': ['  #', ' # ', '#  ', ' # ', '  #'], '>': ['#  ', ' # ', '  #', ' # ', '#  '], '^': [' # ', '# #', '# #', '   ', '   '],
  v: ['   ', '   ', '# #', '# #', ' # '], X: ['#   #', ' # # ', '  #  ', ' # # ', '#   #'], n: ['   # ', '#####', '  #  ', '#####', ' #   '],
};

// Main and shadow colour for each hue, chosen to stay apart; shapes tell them apart as well.
export const HUES = [
  [[214, 96, 92], [130, 40, 52]], [[96, 150, 212], [38, 74, 134]], [[240, 188, 74], [166, 100, 30]], [[112, 174, 92], [44, 98, 58]],
  [[172, 124, 204], [92, 58, 132]], [[122, 128, 146], [64, 68, 88]], [[226, 218, 198], [160, 148, 132]], [[238, 140, 64], [156, 74, 26]],
];
