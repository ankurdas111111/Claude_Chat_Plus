# LLD design / System design tabs did not explain themselves (user: "not able to understand the use and
# meaning of these 2 tabs"). Tooltips on every workspace tab + a short "what this is / how to use it"
# card at the top of each design notebook (hide with Got it; remembered).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.rep('''                dataset: { tab: t },
                "aria-selected": "false",
                onClick: () => this.openTab(t),''', '''                dataset: { tab: t },
                "aria-selected": "false",
                title: {
                  code: "Write, compile and run your Java",
                  java: "The Java you need for LLD: what you know, what to revise, what to focus on",
                  lld: "Design notebook for LLD / machine-coding problems: guided sections + class diagram, reviewed by Claude",
                  hld: "Design notebook for system design problems: requirements, capacity, APIs, architecture diagram",
                  review: "Your mistakes, brought back on a spaced-repetition schedule",
                  progress: "Exercises, mock interviews, backups",
                }[t],
                onClick: () => this.openTab(t),''')

p.rep('''        (this.sectionsEl.replaceChildren(
          m(
            "p",
            { class: "muted progress-line" },
            `${t}/${this.catalog.length} sections written. Work top to bottom; ask Claude about any section.`,
          ),''', '''        (this.sectionsEl.replaceChildren(
          this.intro(),
          m(
            "p",
            { class: "muted progress-line" },
            `${t}/${this.catalog.length} sections written. Work top to bottom; ask Claude about any section.`,
          ),''')
p.before('''      load() {
        let e = this.data,
          t = this.catalog.filter(([n]) => (e.sections[n] ?? "").trim()).length;''', '''      intro() {
        let e = this.track === "hld",
          t = `hide${e ? "Hld" : "Lld"}Intro`;
        if (this.ctx.prefs[t]) return "";
        let n = m(
          "div",
          { class: "design-intro" },
          m("strong", {}, e ? "Your system design notebook for this problem" : "Your class-design notebook for this problem"),
          m(
            "ol",
            {},
            m("li", {}, e ? "Design in the order interviewers expect: requirements \\u2192 capacity estimates \\u2192 APIs \\u2192 data model \\u2192 architecture \\u2192 scaling and trade-offs. Fill each section below as you go." : "Design before you code: requirements \\u2192 entities \\u2192 relationships \\u2192 interfaces \\u2192 method signatures. Fill each section below as you go."),
            m("li", {}, e ? "Draw the architecture on the right with simple text, e.g. Client -> Load Balancer -> API, API -> Redis [cache]." : "Draw the class diagram on the right with simple text, or press Generate from code to build it from your Java files."),
            m("li", {}, "Press Send design for review: Claude reviews it like an interviewer. Stuck on one part? Ask Claude about that section."),
          ),
          m("p", { class: "muted small-print" }, e ? "For high-level design problems (URL shortener, chat app, payments\\u2026). Start one from the chat tools \\u2630 \\u2192 Interview \\u2192 System design." : "For LLD / machine-coding problems (Parking Lot, Elevator, Splitwise\\u2026). Start one from the chat tools \\u2630 \\u2192 Interview \\u2192 LLD."),
          j("Got it", { class: "btn tiny", onClick: () => (this.ctx.savePrefs({ [t]: !0 }), n.remove()) }),
        );
        return n;
      }
''')
p.before('''.progress-line { margin: 2px 0 8px; font-size: 12px; }''', '''.design-intro { margin: 0 0 10px; padding: 10px 12px; border: 1px solid var(--border-2); border-radius: 8px; background: var(--bg-2); font-size: 12.5px; line-height: 1.5; }
.design-intro ol { margin: 6px 0; padding-left: 18px; }
.design-intro li { margin: 3px 0; }
.design-intro .small-print { margin: 0 0 8px; }
''')
p.save()
print('18_design_intro applied')
