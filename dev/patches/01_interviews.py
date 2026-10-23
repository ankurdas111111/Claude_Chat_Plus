# Interview history: every finished Interview-mode session is kept; Progress shows them with a self-rating.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.after('// Workspace core (de-bundled from v1.0.1). Bundled by esbuild with src/prep and src/tools.\n',
        'import { summarizeInterviews } from "../prep/interviews.js";\n')

p.rep('''        let e = this.project.interview,
          t = Math.max(1, Math.round((Date.now() - e.startedAt) / 6e4));
        ((e.endedAt = Date.now()),
          this.changed("interview"),
          this.renderInterview());''', '''        let e = this.project.interview,
          t = Math.max(1, Math.round((Date.now() - e.startedAt) / 6e4));
        ((e.endedAt = Date.now()),
          (this.project.interviews = [
            ...(this.project.interviews ?? []),
            {
              startedAt: e.startedAt,
              endedAt: e.endedAt,
              limitMin: e.limitMin || null,
              minutesUsed: t,
              hintsUsed: this.project.stats.hintsUsed ?? 0,
              track: this.project.meta.track || "java",
              selfScore: null,
            },
          ].slice(-30)),
          this.changed("interview"),
          this.renderInterview());''')
p.rep('''          { kind: "interview" },
        );
      }
      async showAttempts() {''', '''          { kind: "interview" },
        );
        this.toast("Interview saved to Progress. Rate yourself there after Claude's review.", "ok", 6e3);
      }
      async showAttempts() {''')

p.rep('''        m("h4", {}, "Exercises"),
        e.length
          ? this.table(e)''', '''        this.interviewSection(e),
        m("h4", {}, "Exercises"),
        e.length
          ? this.table(e)''')
p.before('''    nextStep(e, t) {
      if (t)''', '''    interviewSection(e) {
      let t = summarizeInterviews(e),
        n = t.list.filter((r) => r.endedAt).slice(0, 12);
      if (!n.length)
        return m(
          "div",
          {},
          m("h4", {}, "Mock interviews"),
          m("p", { class: "muted" }, "Switch an exercise to Interview mode and press Start interview. Finished sessions are recorded here."),
        );
      let s = (r, o) => m("div", { class: "stat" }, m("strong", {}, r == null ? "\\u2014" : String(r)), m("span", {}, o));
      return m(
        "div",
        {},
        m("h4", {}, "Mock interviews"),
        m(
          "div",
          { class: "stats" },
          s(t.count, "sessions"),
          s(t.avgMinutes == null ? null : `${t.avgMinutes} min`, "average time"),
          s(t.inTimeRate == null ? null : `${t.inTimeRate}%`, "finished in time"),
          s(t.avgSelfScore == null ? null : `${t.avgSelfScore}/5`, "self-rating"),
        ),
        m(
          "div",
          { class: "table-wrap" },
          m(
            "table",
            { class: "progress-table" },
            m("thead", {}, m("tr", {}, ["When", "Problem", "Track", "Time", "Hints", "Your rating"].map((r) => m("th", {}, r)))),
            m(
              "tbody",
              {},
              n.map((r) => {
                let o = m(
                  "select",
                  {
                    class: "select small",
                    "aria-label": `Rate the ${r.title} interview`,
                    onChange: () => this.rateInterview(r, Number(o.value)),
                  },
                  new Option("Rate\\u2026", ""),
                  [1, 2, 3, 4, 5].map((a) => new Option(`${a} \\u2013 ${["struggled", "partial", "working", "good", "strong hire"][a - 1]}`, String(a))),
                );
                return (
                  (o.value = r.selfScore ? String(r.selfScore) : ""),
                  m(
                    "tr",
                    {},
                    m("td", {}, Ds(r.endedAt)),
                    m("td", {}, r.title, " ", Hb(r.key, "open")),
                    m("td", {}, (r.track ?? "java").toUpperCase()),
                    m("td", { class: r.limitMin && r.minutesUsed > r.limitMin ? "level-note warn" : "" }, `${r.minutesUsed} min${r.limitMin ? ` / ${r.limitMin}` : ""}`),
                    m("td", {}, String(r.hintsUsed ?? 0)),
                    m("td", {}, o),
                  )
                );
              }),
            ),
          ),
        ),
      );
    }
    async rateInterview(e, t) {
      let n = (this.projects ?? []).find((o) => o.key === e.key);
      if (!n) return;
      let s = (n.project.interviews ?? []).find((o) => o.startedAt === e.startedAt);
      if (!s) return;
      if (((s.selfScore = t || null), this.ctx.projectKey() === n.key)) {
        let o = this.ctx.project?.interviews?.find((a) => a.startedAt === e.startedAt);
        (o && (o.selfScore = s.selfScore), this.ctx.changed("interview"), await this.ctx.saveNow(!1));
      } else await ua(n.key, n.project);
      (this.ctx.toast("Rating saved.", "ok"), this.render());
    }
''')
p.save()
print('01_interviews applied')
