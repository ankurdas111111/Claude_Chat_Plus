# Performance audit (26-Nov-2026), findings 1, 3 and 4: work that ran on every page settle / scroll frame of a
# long chat while Claude streams.
#  1. checkSuggestion() serialised the whole chat (pd(): every code block's text + main.innerText) and only then
#     looked at whether the panel was open. Now: nothing is read while the workspace is open or Claude is
#     still writing (the settle after the stream ends does it once).
#  3. The quick-replies bar re-positioned on every scroll of ANY element (capture listener), including the
#     workspace editor and the tools panel, re-finding the chat's scroll container (getComputedStyle up the
#     ancestors) each frame. Now: no frame is scheduled when the bar does not exist or the scroll came from the
#     extension's own panels, and the scroll container is cached while it is attached and scrollable.
#  4. Every settle re-decorated every <pre> in the chat (two full textContent reads, line-number rebuild and one
#     layout-reading animation frame per block). Finished blocks do not change: a block is skipped when it was
#     decorated with the same settings, its toolbar and gutter are still attached, and it is not inside the
#     latest assistant message (the one that may be streaming). A block React re-creates is a new element, so it
#     is decorated as before.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# 1. read nothing while the workspace is open or a reply is streaming
p.rep('''      checkSuggestion() {
        let e = pd();
        if (!this.panel.hidden || !e) {''', '''      checkSuggestion() {
        if (!this.panel.hidden || document.querySelector('[data-is-streaming="true"]')) {
          this.suggest.hidden = !0;
          return;
        }
        let e = pd();
        if (!e) {''')

# 3. quick-replies bar: skip scrolls that cannot move it; cache the chat's scroll container
p.rep('''  function cxAtBottom() {
    let i = [...document.querySelectorAll(nP)].pop() ?? document.querySelector("main");
    for (let e = i; e && e !== document.documentElement; e = e.parentElement) {
      let t = getComputedStyle(e).overflowY;
      if ((t === "auto" || t === "scroll") && e.scrollHeight > e.clientHeight + 10)
        return e.scrollHeight - e.scrollTop - e.clientHeight < 140;
    }
    let e = document.scrollingElement;
    return !e || e.scrollHeight - e.scrollTop - e.clientHeight < 140;
  }
  function Ys() {
    Rd || (Rd = requestAnimationFrame(kP));
  }''', '''  var cxScroller = null;
  function cxAtBottom() {
    if (!cxScroller || !cxScroller.isConnected || cxScroller.scrollHeight <= cxScroller.clientHeight + 10) {
      cxScroller = null;
      let all = document.querySelectorAll(nP),
        i = all[all.length - 1] ?? document.querySelector("main");
      for (let e = i; e && e !== document.documentElement; e = e.parentElement) {
        let t = getComputedStyle(e).overflowY;
        if ((t === "auto" || t === "scroll") && e.scrollHeight > e.clientHeight + 10) {
          cxScroller = e;
          break;
        }
      }
    }
    let e = cxScroller ?? document.scrollingElement;
    return !e || e.scrollHeight - e.scrollTop - e.clientHeight < 140;
  }
  function Ys(ev) {
    if (!ye) return;
    // Scrolling inside the extension's own panels (workspace editor, tools panel) cannot move the bar.
    let t = ev?.target;
    if (t && t.nodeType === 1 && (t.id === TP || t.id === "ccp-tools-host" || t.tagName.startsWith("CX-"))) return;
    Rd || (Rd = requestAnimationFrame(kP));
  }''')

# 4. skip finished code blocks that are already decorated with the same settings
p.rep('''  function O0(i, e) {
    (Vk(),
      (document.querySelector("main") ?? document.body)
        .querySelectorAll("pre")
        .forEach((n) => {
          try {
            Fk(n, i, e);''', '''  var cxDecorated = new WeakMap();
  function O0(i, e) {
    let sig = JSON.stringify(i),
      turns = document.querySelectorAll(nP),
      live = turns[turns.length - 1] ?? null;
    (Vk(),
      (document.querySelector("main") ?? document.body)
        .querySelectorAll("pre")
        .forEach((n) => {
          try {
            let bar = n.previousElementSibling,
              gutter = n.querySelector(`:scope > ${Td}`);
            if (
              cxDecorated.get(n) === sig &&
              !(live && live.contains(n)) &&
              bar?.shadowRoot &&
              bar.tagName.toLowerCase() === ya &&
              gutter?.shadowRoot
            )
              return;
            Fk(n, i, e);
            cxDecorated.set(n, sig);''')
p.save()
print('38_perf_settle applied')
