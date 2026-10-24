# Code view: easier to read and write in the docked panel (user screenshot 24-Oct: toolbar on two rows,
# long lines cut off, file list eating a third of the width).
#  - soft wrap (default on, remembered), Format (re-indent the file, Shift+Alt+F)
#  - one-row toolbar: rare actions (Compare, Snippets, Format, Wrap) behind a ⋯ menu; status chip moves
#    to the status bar next to Ln/Col; shorter Submit label
#  - narrower file list with full names on hover, shorter output panel
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# ---- editor: wrap compartment + format ----
p.rep('''  function Ig({
    parent: i,
    fontSize: e = 14,
    folding: t = !0,
    callbacks: n = {},
  }) {
    let s = new Map(),
      r = new Map(),
      o = null,
      a = !1,
      l = new Ge(),
      c = new Ge(),
      h = new Ge(),
      d = { fontSize: e, folding: t },''', '''  function Ig({
    parent: i,
    fontSize: e = 14,
    folding: t = !0,
    wrap: xw = !0,
    callbacks: n = {},
  }) {
    let s = new Map(),
      r = new Map(),
      o = null,
      a = !1,
      l = new Ge(),
      c = new Ge(),
      h = new Ge(),
      xc = new Ge(),
      d = { fontSize: e, folding: t, wrap: xw },
      // Re-indent the whole file with the Java language's rules, keeping the cursor on its line.
      xf = (b) => {
        let y = b.state.selection.main.head,
          x = b.state.doc.lineAt(y).number,
          w = y - b.state.doc.lineAt(y).from;
        (b.dispatch({ selection: { anchor: 0, head: b.state.doc.length } }), V1(b));
        let S = b.state.doc.line(Math.min(x, b.state.doc.lines));
        return (b.dispatch({ selection: { anchor: Math.min(S.from + w, S.to) } }), !0);
      },''')
p.rep('''        h.of(d.folding ? Jr() : []),
        wm(),''', '''        h.of(d.folding ? Jr() : []),
        xc.of(d.wrap ? P.lineWrapping : []),
        wm(),''')
p.rep('''          { key: "Mod-Shift-f", run: ws },''', '''          { key: "Mod-Shift-f", run: ws },
          { key: "Shift-Alt-f", run: xf },''')
p.rep('''          O.dispatch({ effects: c.reconfigure(As(d.fontSize)) }),
          O.dispatch({ effects: h.reconfigure(d.folding ? Jr() : []) }));
      },''', '''          O.dispatch({ effects: c.reconfigure(As(d.fontSize)) }),
          O.dispatch({ effects: h.reconfigure(d.folding ? Jr() : []) }),
          O.dispatch({ effects: xc.reconfigure(d.wrap ? P.lineWrapping : []) }));
      },''')
p.rep('''      setFolding(b) {
        ((d.folding = b),
          O.dispatch({ effects: h.reconfigure(b ? Jr() : []) }));
      },
      openSearch: () => ws(O),''', '''      setFolding(b) {
        ((d.folding = b),
          O.dispatch({ effects: h.reconfigure(b ? Jr() : []) }));
      },
      setWrap(b) {
        ((d.wrap = b), O.dispatch({ effects: xc.reconfigure(b ? P.lineWrapping : []) }));
      },
      format: () => (xf(O), O.focus()),
      openSearch: () => ws(O),''')
p.rep('''          this.editor = Ig({
            parent: this.editHost,
            fontSize: this.ctx.prefs.fontSize,
            folding: this.ctx.prefs.folding,
            callbacks: e,
          });''', '''          this.editor = Ig({
            parent: this.editHost,
            fontSize: this.ctx.prefs.fontSize,
            folding: this.ctx.prefs.folding,
            wrap: this.ctx.prefs.wrapLines !== !1,
            callbacks: e,
          });''')
p.rep('''        (this.editor?.setFontSize(e.fontSize),
          this.editor?.setFolding(e.folding),''', '''        (this.editor?.setFontSize(e.fontSize),
          this.editor?.setFolding(e.folding),
          this.editor?.setWrap?.(e.wrapLines !== !1),''')
p.rep('''      runTimeoutSec: 10,
      pushChat: !0,''', '''      runTimeoutSec: 10,
      pushChat: !0,
      wrapLines: !0,''')

# ---- toolbar ----
p.rep('''          j("Compare", {
            class: "btn small ghost",
            title: "Compare this file with the starter code",
            onClick: () => this.compare(),
          }),
          j("Snippets", {
            class: "btn small ghost",
            title: "Insert a Java snippet (Ctrl+Shift+P)",
            onClick: () => this.openSnippets(),
          }),
          this.chip,
          m("span", { class: "spacer" }),''', '''          this.buildMoreMenu(),
          m("span", { class: "spacer" }),''')
p.rep('''          (this.submitMain = j("Submit to Claude", {
            class: "btn small primary",
            id: "submit",
            title: "Ctrl+Enter",''', '''          (this.submitMain = j("Submit", {
            class: "btn small primary",
            id: "submit",
            title: "Submit your solution to Claude (Ctrl+Enter)",''')
p.before('''      buildSubmitMenu() {''', '''      buildMoreMenu() {
        let e = m("div", { class: "menu more-menu", role: "menu", hidden: !0 }),
          t = m("button", {
            type: "button",
            class: "btn small ghost",
            title: "More: compare, snippets, format, wrap",
            "aria-haspopup": "menu",
            "aria-expanded": "false",
            onClick: (o) => {
              o.stopPropagation();
              let a = e.hidden;
              ((e.hidden = !a), t.setAttribute("aria-expanded", String(a)), a && (s.checked = this.ctx.prefs.wrapLines !== !1));
            },
          }, "\\u22EF"),
          n = (o, a, l) =>
            m("button", { type: "button", role: "menuitem", class: "menu-item", onClick: () => ((e.hidden = !0), t.setAttribute("aria-expanded", "false"), l()) }, m("strong", {}, o), m("span", {}, a)),
          s = m("input", {
            type: "checkbox",
            onChange: () => (this.ctx.savePrefs({ wrapLines: s.checked }), this.editor?.setWrap?.(s.checked)),
          });
        (e.append(
          n("Format code", "Re-indent this file (Shift+Alt+F)", () => this.editor?.format?.()),
          n("Compare with starter", "See what you changed", () => this.compare()),
          n("Insert snippet", "Java patterns and idioms (Ctrl+Shift+P)", () => this.openSnippets()),
          m("div", { class: "menu-sep" }),
          m("label", { class: "menu-check" }, s, " Wrap long lines"),
        ),
          this.root.addEventListener("click", (o) => {
            e.hidden || o.composedPath().includes(e) || ((e.hidden = !0), t.setAttribute("aria-expanded", "false"));
          }));
        return m("div", { class: "split-btn" }, t, e);
      }
''')
p.rep('''              this.tabTests,
              m("span", { class: "spacer" }),
              this.cursorInfo,''', '''              this.tabTests,
              m("span", { class: "spacer" }),
              this.chip,
              this.cursorInfo,''')

# ---- layout ----
p.rep('''.explorer { flex: none; width: 190px; border-right: 1px solid var(--border); overflow: auto; background: var(--bg-2); }''',
      '''.explorer { flex: none; width: 150px; border-right: 1px solid var(--border); overflow: auto; background: var(--bg-2); }''')
p.rep('''.bottom { flex: none; height: 190px; min-height: 80px; display: flex; flex-direction: column; background: var(--bg-2); }''',
      '''.bottom { flex: none; height: 150px; min-height: 80px; display: flex; flex-direction: column; background: var(--bg-2); }
.bottom-tabs .chip { font-size: 11.5px; padding: 1px 8px; margin-right: 8px; }
.toolbar { gap: 4px; }
.toolbar .btn.small { padding: 4px 8px; }
.more-menu { width: 260px; }
.file-name { font-size: 12px; }''')
p.save()
print('17_editor applied')
