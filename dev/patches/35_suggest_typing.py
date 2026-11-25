# Owner request (26-Nov-2026): "I don't want autocomplete" while learning Java syntax. Suggestions no longer
# pop up while typing unless the new More-menu option "Suggest while typing" is ticked (prefs.suggestTyping,
# default off). Ctrl+Space still opens the list on demand; with the option off that list holds only names
# (keywords, common classes, identifiers from the project) and no snippet bodies, so nothing writes code for you.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# Completion source: snippet bodies only when suggestions while typing are on.
p.rep('''  function K$(i) {
    return (e) => {''', '''  function K$(i, sug = () => !0) {
    return (e) => {''')
p.rep('''        options: [...H$, ...n, ...r],''', '''        options: [...(sug() ? H$ : []), ...n, ...r],''')

# Editor factory: new option + its own compartment so it can change without rebuilding the editor.
p.rep('''    wrap: xw = !0,
    callbacks: n = {},
  }) {''', '''    wrap: xw = !0,
    suggest: xsg = !1,
    callbacks: n = {},
  }) {''')
p.rep('''      xc = new Ge(),
      d = { fontSize: e, folding: t, wrap: xw },''', '''      xc = new Ge(),
      xs = new Ge(),
      xAc = (on) => Kp({ override: [K$(f, () => d.suggest)], activateOnTyping: on, maxRenderedOptions: 30 }),
      d = { fontSize: e, folding: t, wrap: xw, suggest: xsg },''')
p.rep('''        Kp({ override: [K$(f)], activateOnTyping: !0, maxRenderedOptions: 30 }),''',
      '''        xs.of(xAc(d.suggest)),''')
# Each file keeps its own EditorState; re-apply the current setting when switching files (as wrap does).
p.rep('''          O.dispatch({ effects: xc.reconfigure(d.wrap ? xWrap : []) }));
      },
      current: () => o,''', '''          O.dispatch({ effects: xc.reconfigure(d.wrap ? xWrap : []) }),
          O.dispatch({ effects: xs.reconfigure(xAc(d.suggest)) }));
      },
      current: () => o,''')
p.rep('''      setWrap(b) {
        ((d.wrap = b), O.dispatch({ effects: xc.reconfigure(b ? xWrap : []) }));
      },''', '''      setWrap(b) {
        ((d.wrap = b), O.dispatch({ effects: xc.reconfigure(b ? xWrap : []) }));
      },
      setSuggest(b) {
        ((d.suggest = !!b), O.dispatch({ effects: xs.reconfigure(xAc(d.suggest)) }));
      },''')

# Workspace: create with the pref, re-apply on pref changes, and a More-menu checkbox beside Wrap.
p.rep('''            wrap: this.ctx.prefs.wrapLines !== !1,
            callbacks: e,''', '''            wrap: this.ctx.prefs.wrapLines !== !1,
            suggest: this.ctx.prefs.suggestTyping === !0,
            callbacks: e,''')
p.rep('''          this.editor?.setWrap?.(e.wrapLines !== !1),
          (this.explorer.hidden = !e.explorer),''', '''          this.editor?.setWrap?.(e.wrapLines !== !1),
          this.editor?.setSuggest?.(e.suggestTyping === !0),
          (this.explorer.hidden = !e.explorer),''')
p.rep('''            onClick: (o) => ((s.checked = this.ctx.prefs.wrapLines !== !1), this.toggleMenu(e, o)),''',
      '''            onClick: (o) => ((s.checked = this.ctx.prefs.wrapLines !== !1), (sg.checked = this.ctx.prefs.suggestTyping === !0), this.toggleMenu(e, o)),''')
p.rep('''            onChange: () => (this.ctx.savePrefs({ wrapLines: s.checked }), this.editor?.setWrap?.(s.checked)),
          });''', '''            onChange: () => (this.ctx.savePrefs({ wrapLines: s.checked }), this.editor?.setWrap?.(s.checked)),
          }),
          sg = m("input", {
            type: "checkbox",
            onChange: () => (this.ctx.savePrefs({ suggestTyping: sg.checked }), this.editor?.setSuggest?.(sg.checked)),
          });''')
p.rep('''          m("label", { class: "menu-check" }, s, " Wrap long lines"),
        ),''', '''          m("label", { class: "menu-check" }, s, " Wrap long lines"),
          m("label", { class: "menu-check", title: "Off: nothing pops up while you type. Ctrl+Space still lists names on demand." }, sg, " Suggest while typing"),
        ),''')
p.save()
print('35_suggest_typing applied')
