# Layout fixes seen on live claude.ai (user screenshot, 24-Oct) and in the workspace design tabs.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# 1. Blank band on the left: with the sidebar hidden (focus mode) or full width on, an ancestor of
#    <main> keeps the sidebar's padding/margin. Zero any left offset whose band is empty on screen.
p.before('''  var Hk = "claude-java-ide-host";
  function m0() {''', '''  function cxGutter(i) {
    let e = document.querySelector("main");
    if (!e) return;
    if (!i) {
      document.querySelectorAll("[data-cx-offset]").forEach((t) => t.removeAttribute("data-cx-offset"));
      return;
    }
    for (let t = e; t && t !== document.body && t !== document.documentElement; t = t.parentElement) {
      if (t.hasAttribute("data-cx-offset")) continue;
      let n = getComputedStyle(t),
        s = t.getBoundingClientRect(),
        r = Math.max(
          parseFloat(n.paddingLeft) || 0,
          parseFloat(n.marginLeft) || 0,
          /^(fixed|absolute)$/.test(n.position) ? parseFloat(n.left) || 0 : 0,
        );
      if (r < 120 || s.width < 300) continue;
      // Is the band left of the content empty? Hit-test its middle.
      let o = Math.max(2, Math.min(s.left + r, innerWidth) / 2),
        a = document.elementFromPoint(o, innerHeight / 2);
      (!a || a === t || a === document.body || a === document.documentElement || a.contains(t)) &&
        t.setAttribute("data-cx-offset", "");
    }
  }
''')
p.rep('''${t} [data-cx-sidebar] {''', '''html[data-cx-on] [data-cx-offset] {
  padding-left: 0 !important;
  margin-left: 0 !important;
  left: 0 !important;
}
${t} [data-cx-sidebar] {''')
p.rep('''          t.enabled && (b0(), O0(t, r), t.focusMode && m0(), Ys()));''',
      '''          t.enabled && (b0(), O0(t, r), t.focusMode && m0(), cxGutter(t.focusMode || t.fullWidth), Ys()),
          t.enabled || cxGutter(!1));''')

# 2. Quick-reply pills sat on top of the conversation when scrolled up. Show them only at the bottom.
p.rep('''    if (!t.width) {
      ye.hidden = !0;
      return;
    }
    ((ye.hidden = !1),''', '''    if (!t.width || !cxAtBottom()) {
      ye.hidden = !0;
      return;
    }
    ((ye.hidden = !1),''')
p.before('''  function Ys() {
    Rd || (Rd = requestAnimationFrame(kP));
  }''', '''  function cxAtBottom() {
    let i = [...document.querySelectorAll(nP)].pop() ?? document.querySelector("main");
    for (let e = i; e && e !== document.documentElement; e = e.parentElement) {
      let t = getComputedStyle(e).overflowY;
      if ((t === "auto" || t === "scroll") && e.scrollHeight > e.clientHeight + 10)
        return e.scrollHeight - e.scrollTop - e.clientHeight < 140;
    }
    let e = document.scrollingElement;
    return !e || e.scrollHeight - e.scrollTop - e.clientHeight < 140;
  }
''')

# 3. claude.ai labels code blocks itself; ours printed "java" a second time.
p.rep('''.lang {
  margin-right: 4px;
  opacity: 0.75;
  font-family: ui-monospace, Consolas, monospace;
}''', '''.lang {
  display: none;
}''')

# 4. LLD / System design stacked in one column (docked panel, left column of Split/Design, narrow
#    screens): one scroll for the whole view instead of two half-height ones, and section boxes that
#    keep a usable height (they were sized while the tab was hidden and collapsed to ~2px).
p.rep('''.view[data-slot="left"] .design-body, .panel[data-layout="chat"] .design-body { grid-template-columns: minmax(0, 1fr); }''',
      '''.view[data-slot="left"] .design-body, .panel[data-layout="chat"] .design-body { grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; }
.view[data-slot="left"] .design-notes, .panel[data-layout="chat"] .design-notes,
.view[data-slot="left"] .design-diagram, .panel[data-layout="chat"] .design-diagram { overflow: visible; }
.view[data-slot="left"] .design-notes, .panel[data-layout="chat"] .design-notes { border-right: 0; border-bottom: 1px solid var(--border); }''')
p.rep('''.section .textarea { border: 0; border-radius: 0; background: var(--bg-input); }''',
      '''.section .textarea { border: 0; border-radius: 0; background: var(--bg-input); min-height: 6.5em; }''')
p.rep('''  .design-body { grid-template-columns: minmax(0, 1fr); }
  .explorer { width: 140px; }''', '''  .design-body { grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; }
  .design-notes, .design-diagram { overflow: visible; }
  .design-notes { border-right: 0; border-bottom: 1px solid var(--border); }
  .explorer { width: 140px; }''')
p.save()
print('07_layout applied')
