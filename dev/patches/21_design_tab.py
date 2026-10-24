# "LLD design" (15 empty text boxes + a hand-written diagram) becomes "Design": a live class diagram of the
# workspace code, design checks with file:line, and one-click interviewer review (user: "are they even
# useful?" → chose this). It takes the old lld slot, so layouts and the Design layout keep working.
# System design shows only when the exercise track is HLD (or it is the open tab).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.after('''import { createJavaView, javaViewSheet } from "../tools/java-view.js";
''', '''import { createDesignView } from "../tools/design-view.js";
''')
p.rep('''      ["lld", "LLD design"],''', '''      ["lld", "Design"],''')
p.rep('''          lld: new _s(e, "lld"),''', '''          lld: createDesignView(e, {
            files: () => this.project?.files ?? [],
            toModel: Tb,
            toText: $b,
            parse: vb,
            render: qb,
            jump: (t, n) => (this.openTab("code"), this.views.code.jumpTo(t, n)),
            send: (t) => this.submit(t, { kind: "design" }),
          }),''')
# Redraw while the Design tab is visible and the code changes.
p.rep('''      changed(e) {
        this.project &&''', '''      changed(e) {
        (e === "files" || e === "run") && this.views?.lld?.refreshSoon?.();
        this.project &&''')
p.rep('''          e === "java" && (await this.views.java.load()),
          e === "review" && this.views.review.render());''', '''          e === "java" && (await this.views.java.load()),
          e === "lld" && this.views.lld.load(),
          e === "review" && this.views.review.render());''')
# System design tab only for HLD work.
p.rep('''        let r = t;
        (this.tabButtons.forEach((o) => {
          let a = o.dataset.tab === r;''', '''        let r = t;
        (this.tabButtons.forEach((o) => {
          o.dataset.tab === "hld" && (o.hidden = !(t === "hld" || this.project?.meta?.track === "hld"));
          let a = o.dataset.tab === r;''')
p.rep('''                  lld: "Design notebook for LLD / machine-coding problems: guided sections + class diagram, reviewed by Claude",''',
      '''                  lld: "Your design, drawn from your code: class diagram, design checks, interviewer review",''')
p.rep('''e("Design review", "LLD notes + class diagram + code", () =>''', '''e("Design review", "Class diagram + code, reviewed like an interview", () =>''')
p.before('''/* ---------- review ---------- */''', '''/* ---------- design (live) ---------- */
.design-live { flex: 1; min-height: 0; overflow: auto; padding: 8px 12px 16px; display: flex; flex-direction: column; gap: 8px; }
.design-live h4 { margin: 8px 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }
.design-note { margin: 0; }
.design-live .diagram-canvas { min-height: 160px; }
.check { border: 1px solid var(--border); border-left: 3px solid var(--warn); border-radius: 8px; padding: 7px 10px; background: var(--bg-2); }
.check-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: space-between; }
.check-why, .check-fix { margin: 4px 0 0; font-size: 12.5px; }
.check-why { color: var(--muted); }

''')
p.save()
print('21_design_tab applied')
