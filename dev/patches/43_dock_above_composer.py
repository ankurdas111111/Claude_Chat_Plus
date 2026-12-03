# Floating buttons no longer cover the reply box (30-Nov-2026): tools/dock.js measures the reply box and sets
# --ccp-dock / --ccp-suggest / --ccp-dock-left on the workspace host. Here the "Open Code Workspace" button and
# the "Claude posted a coding exercise" notice follow those, and the quick-reply chips stop short of the buttons.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''.launch {
  position: fixed; right: 16px; bottom: 16px; pointer-events: auto;''', '''.launch {
  position: fixed; right: 16px; bottom: var(--ccp-dock, 16px); pointer-events: auto;''')
p.rep('''.suggest {
  position: fixed; right: 16px; top: 72px; pointer-events: auto;''', '''.suggest {
  position: fixed; right: 16px; bottom: var(--ccp-suggest, 108px); pointer-events: auto;''')
p.rep('''  .launch { right: 12px; bottom: 12px; }''', '''  .launch { right: 12px; bottom: var(--ccp-dock, 12px); }''')
p.rep('''      (ye.style.width = `${Math.round(t.width)}px`));''', '''      (ye.style.width = `${Math.round(Math.max(120, t.width - cxReserve(t)))}px`));''')
p.rep('''  var cxScroller = null;''', '''  // Room the lifted buttons take at the right end of the chips' line (0 when they sit in the corner).
  function cxReserve(t) {
    let l = parseFloat(document.getElementById(TP)?.style.getPropertyValue("--ccp-dock-left"));
    return l > 0 ? Math.max(0, t.right - l + 8) : 0;
  }
  globalThis.__ccpChipsLayout = () => Ys();
  var cxScroller = null;''')
p.save()
print('43_dock_above_composer applied')
