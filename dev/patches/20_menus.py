# Review fixes for 17-19:
#  - one toggleMenu/hideMenu for the Submit ▾ and ⋯ menus: Escape closes whichever is open (it used to
#    collapse the workspace), clicks anywhere on the page close them (not only inside the code view),
#    opening one closes the other, aria-expanded stays in sync
#  - Format is one transaction and maps the cursor through the indentation change (it drifted)
#  - the hidden design intro no longer leaves an empty text node
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.rep('''      xf = (b) => {
        let y = b.state.selection.main.head,
          x = b.state.doc.lineAt(y).number,
          w = y - b.state.doc.lineAt(y).from;
        (b.dispatch({ selection: { anchor: 0, head: b.state.doc.length } }), V1(b));
        let S = b.state.doc.line(Math.min(x, b.state.doc.lines));
        return (b.dispatch({ selection: { anchor: Math.min(S.from + w, S.to) } }), !0);
      },''', '''      xf = (b) => {
        let y = b.state.selection.main.head,
          x = null;
        // indentSelection on a select-all copy of the state; apply its changes with the cursor mapped.
        return (
          V1({ state: b.state.update({ selection: { anchor: 0, head: b.state.doc.length } }).state, dispatch: (w) => (x = w) }),
          x && b.dispatch({ changes: x.changes, selection: { anchor: x.changes.mapPos(y) }, userEvent: "input.indent" }),
          !0
        );
      },''')

p.rep('''      toggleSubmitMenu(e) {
        if (
          (e?.stopPropagation(),
          (this.includeContextBox.checked = this.ctx.prefs.includeContext),
          (this.sendModeBox.checked = this.ctx.prefs.submitMode === "send"),
          (this.submitMenu.hidden = !this.submitMenu.hidden),
          !this.submitMenu.hidden)
        ) {
          this.submitMenu.querySelector(".menu-item")?.focus();
          let t = (n) => {
            this.submitMenu.contains(n.composedPath()[0]) ||
              this.hideSubmitMenu();
          };
          ((this.closeMenuListener = t),
            setTimeout(
              () => this.root.getRootNode().addEventListener("mousedown", t),
              0,
            ));
        }
      }
      hideSubmitMenu() {
        ((this.submitMenu.hidden = !0),
          this.closeMenuListener &&
            this.root
              .getRootNode()
              .removeEventListener("mousedown", this.closeMenuListener));
      }''', '''      toggleSubmitMenu(e) {
        ((this.includeContextBox.checked = this.ctx.prefs.includeContext),
          (this.sendModeBox.checked = this.ctx.prefs.submitMode === "send"),
          this.toggleMenu(this.submitMenu, e));
      }
      hideSubmitMenu() {
        this.hideMenu(this.submitMenu);
      }
      openMenu() {
        return [this.submitMenu, this.moreMenu].find((e) => e && !e.hidden) ?? null;
      }
      toggleMenu(e, t) {
        if ((t?.stopPropagation(), !e.hidden)) return this.hideMenu(e);
        let n = this.openMenu();
        (n && this.hideMenu(n), (e.hidden = !1), e.cxToggle?.setAttribute("aria-expanded", "true"), e.querySelector(".menu-item")?.focus());
        // Any press outside the menu closes it: the chat, the page, the rest of the workspace.
        let s = (r) => {
          let o = r.composedPath();
          o.includes(e) || o.includes(e.cxToggle) || this.hideMenu(e);
        };
        ((e.cxClose = s), setTimeout(() => document.addEventListener("mousedown", s, !0), 0));
      }
      hideMenu(e) {
        ((e.hidden = !0),
          e.cxToggle?.setAttribute("aria-expanded", "false"),
          e.cxClose && document.removeEventListener("mousedown", e.cxClose, !0),
          (e.cxClose = null));
      }''')

p.rep('''            "aria-expanded": "false",
            onClick: (o) => {
              o.stopPropagation();
              let a = e.hidden;
              ((e.hidden = !a), t.setAttribute("aria-expanded", String(a)), a && (s.checked = this.ctx.prefs.wrapLines !== !1));
            },
          }, "\\u22EF"),
          n = (o, a, l) =>
            m("button", { type: "button", role: "menuitem", class: "menu-item", onClick: () => ((e.hidden = !0), t.setAttribute("aria-expanded", "false"), l()) }, m("strong", {}, o), m("span", {}, a)),''', '''            "aria-expanded": "false",
            onClick: (o) => ((s.checked = this.ctx.prefs.wrapLines !== !1), this.toggleMenu(e, o)),
          }, "\\u22EF"),
          n = (o, a, l) =>
            m("button", { type: "button", role: "menuitem", class: "menu-item", onClick: () => (this.hideMenu(e), l()) }, m("strong", {}, o), m("span", {}, a)),''')
p.rep('''          m("label", { class: "menu-check" }, s, " Wrap long lines"),
        ),
          this.root.addEventListener("click", (o) => {
            e.hidden || o.composedPath().includes(e) || ((e.hidden = !0), t.setAttribute("aria-expanded", "false"));
          }));
        return m("div", { class: "split-btn" }, t, e);''', '''          m("label", { class: "menu-check" }, s, " Wrap long lines"),
        ),
          (this.moreMenu = e),
          (e.cxToggle = t));
        return m("div", { class: "split-btn" }, t, e);''')
p.rep('''          (this.submitMenu = this.buildSubmitMenu()));''', '''          (this.submitMenu = this.buildSubmitMenu()),
          (this.submitMenu.cxToggle = this.submitMore));''')
p.rep('''              if (!this.views.code.submitMenu.hidden) {
                this.views.code.hideSubmitMenu();
                return;
              }''', '''              let xo = this.views.code.openMenu();
              if (xo) {
                this.views.code.hideMenu(xo);
                return;
              }''')

p.rep('''        (this.sectionsEl.replaceChildren(
          this.intro(),''', '''        (this.sectionsEl.replaceChildren(
          ...this.intro(),''')
p.rep('''        if (this.ctx.prefs[t]) return "";''', '''        if (this.ctx.prefs[t]) return [];''')
p.rep('''          j("Got it", { class: "btn tiny", onClick: () => (this.ctx.savePrefs({ [t]: !0 }), n.remove()) }),
        );
        return n;''', '''          j("Got it", { class: "btn tiny", onClick: () => (this.ctx.savePrefs({ [t]: !0 }), n.remove()) }),
        );
        return [n];''')
p.save()
print('20_menus applied')
