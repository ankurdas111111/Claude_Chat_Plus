# DSA track + pattern picker, sample-case auto import on detect, interview history, Progress sections.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.after('''} from "../prep/cases.js";
''', '''import {
  PATTERNS as DsaPatterns,
  PATTERN_LABEL as DsaPatternLabel,
  detectPattern as detectPattern,
  summarizePatterns as summarizePatterns,
  nextPattern as nextPattern,
  problemRequestPrompt as problemRequestPrompt,
  summarizeInterviews as summarizeInterviews,
} from "../prep/patterns.js";
''')

# ---- DSA track ----
p.rep('''    Kg = ["java", "lld", "hld"],''', '''    Kg = ["java", "dsa", "lld", "hld"],''')
p.rep('''              (n) => new Option({ java: "Java", lld: "LLD", hld: "HLD" }[n], n),''',
      '''              (n) => new Option({ java: "Java", dsa: "DSA", lld: "LLD", hld: "HLD" }[n], n),''')

# ---- pattern select next to topic ----
p.rep('''          (this.level = m(
            "select",
            {
              class: "select small",
              "aria-label": "How well you know this",''', '''          (this.pattern = m(
            "select",
            {
              class: "select small",
              "aria-label": "DSA pattern",
              title: "The technique this problem practises. Progress tracks your strength per pattern.",
              onChange: () => this.setMeta("pattern", this.pattern.value),
            },
            new Option("Pattern\\u2026", ""),
            DsaPatterns.map((n) => new Option(n.label, n.id)),
          )),
          (this.level = m(
            "select",
            {
              class: "select small",
              "aria-label": "How well you know this",''')
p.rep('''                this.track,
                this.topic,
                this.level,''', '''                this.track,
                this.topic,
                this.pattern,
                this.level,''')
p.rep('''          (this.track.value = e.track ?? "java"),
          (this.topic.value = e.topic ?? ""),''', '''          (this.track.value = e.track ?? "java"),
          (this.topic.value = e.topic ?? ""),
          (this.pattern.value = e.pattern ?? ""),''')

# ---- detect: also import sample cases and guess the pattern/track ----
p.rep('''          r = gb(Sb(s ?? document.querySelector("main") ?? document.body)),
          o = Object.keys(r).filter((d) => r[d]);
        if (!o.length) {''', '''          r = gb(Sb(s ?? document.querySelector("main") ?? document.body)),
          o = Object.keys(r).filter((d) => r[d]),
          xc = this.detectPractice(s, r, e);
        if (!o.length) {
          if (xc) return;''')
p.before('''      renderBlocks() {
        let e = Mi();''', '''      detectPractice(e, t, n) {
        let s = this.project,
          r = s.meta,
          o = (e?.innerText ?? "").slice(0, 2e4),
          a = [],
          l = !(s.cases ?? []).length ? parseCases(o) : [];
        l.length &&
          ((s.cases = l.slice(0, CaseMax)),
          a.push(`${s.cases.length} example case${s.cases.length === 1 ? "" : "s"}`));
        let c = detectPattern([t.title, t.goal, r.title, r.goal, o.slice(0, 4e3)].filter(Boolean).join("\\n"));
        return (
          !r.pattern && c && ((r.pattern = c), a.push(`pattern: ${DsaPatternLabel[c]}`)),
          (!r.track || r.track === "java") &&
            (s.cases ?? []).length &&
            !/\\b(design|class diagram|lld|uml)\\b/i.test(o.slice(0, 3e3)) &&
            (r.track = "dsa"),
          a.length &&
            (this.load(),
            this.ctx.changed("meta"),
            this.ctx.refreshCases?.(),
            n && this.ctx.toast(`Found ${a.join(" and ")}.`, "ok")),
          a.length > 0
        );
      }
''')
p.rep('''          importBlock: (t, n) => e.importBlock(t, n),''', '''          importBlock: (t, n) => e.importBlock(t, n),
          refreshCases: () => e.views.code.renderBottom(),''')

# ---- interview history ----
p.rep('''        let e = this.project.interview,
          t = Math.max(1, Math.round((Date.now() - e.startedAt) / 6e4));
        ((e.endedAt = Date.now()),
          this.changed("interview"),
          this.renderInterview());
        let n = this.project.files.filter((s) => s.name.endsWith(".java"));''', '''        let e = this.project.interview,
          t = Math.max(1, Math.round((Date.now() - e.startedAt) / 6e4));
        e.endedAt = Date.now();
        let n = this.project.files.filter((s) => s.name.endsWith(".java")),
          xh = Jt(n),
          xl = this.project.lastCases?.codeHash === xh ? summarizeCases(this.project.lastCases.judged) : null;
        ((this.project.interviews = [
          ...(this.project.interviews ?? []),
          {
            startedAt: e.startedAt,
            endedAt: e.endedAt,
            limitMin: e.limitMin || null,
            minutesUsed: t,
            hintsUsed: this.project.stats.hintsUsed ?? 0,
            cases: xl ? { passed: xl.passed, total: xl.total } : null,
            pattern: this.project.meta.pattern || null,
            selfScore: null,
          },
        ].slice(-30)),
          this.changed("interview"),
          this.renderInterview());''')
p.rep('''            runText: sa(this.project.lastRun, Jt(n)),
          }),
          { kind: "interview" },
        );
      }''', '''            runText: [sa(this.project.lastRun, xh), this.project.lastCases?.codeHash === xh ? casesReport(this.project.cases ?? [], this.project.lastCases.judged) : ""]
              .filter(Boolean)
              .join(`

`),
          }),
          { kind: "interview" },
        );
        this.toast("Interview saved to Progress. Rate yourself there after Claude's review.", "ok", 6e3);
      }''')

# ---- Progress: tracks line includes DSA; pattern + interview sections ----
p.rep('''        l = { java: 0, lld: 0, hld: 0 };''', '''        l = { java: 0, dsa: 0, lld: 0, hld: 0 };''')
p.rep('''          `Tracks: Java ${l.java} \\xB7 LLD ${l.lld} \\xB7 HLD ${l.hld}''', '''          `Tracks: Java ${l.java} \\xB7 DSA ${l.dsa} \\xB7 LLD ${l.lld} \\xB7 HLD ${l.hld}''')
p.rep('''        m("h4", {}, "Exercises"),
        e.length
          ? this.table(e)''', '''        this.patternSection(e),
        this.interviewSection(e),
        m("h4", {}, "Exercises"),
        e.length
          ? this.table(e)''')
p.before('''    nextStep(e, t) {
      if (t)''', '''    patternSection(e) {
      let t = summarizePatterns(e.map((a) => a.project)),
        n = nextPattern(t),
        s = t.filter((a) => a.problems > 0),
        r = m(
          "select",
          { class: "select small", "aria-label": "Difficulty" },
          ["easy", "medium", "hard"].map((a) => new Option(a[0].toUpperCase() + a.slice(1), a)),
        );
      r.value = "medium";
      let o = (a) =>
        j(`Ask Claude for a ${DsaPatternLabel[a]} problem`, {
          class: "btn tiny",
          onClick: () => this.ctx.submit(problemRequestPrompt(a, r.value), { kind: "exercise" }),
        });
      return m(
        "div",
        { class: "patterns" },
        m("h4", {}, "DSA patterns"),
        n
          ? m(
              "p",
              { class: "next-step" },
              m("strong", {}, "Practise next: "),
              `${n.label} (${n.reason}). `,
              r,
              " ",
              o(n.id),
            )
          : null,
        s.length
          ? m(
              "div",
              { class: "table-wrap" },
              m(
                "table",
                { class: "progress-table" },
                m(
                  "thead",
                  {},
                  m("tr", {}, ["Pattern", "Problems", "All cases pass", "Without hints", "Last practised", "Strength", ""].map((a) => m("th", {}, a))),
                ),
                m(
                  "tbody",
                  {},
                  s.map((a) =>
                    m(
                      "tr",
                      {},
                      m("td", {}, a.label),
                      m("td", {}, String(a.problems)),
                      m("td", {}, String(a.solved)),
                      m("td", {}, String(a.independent)),
                      m("td", {}, a.daysSince == null ? "\\u2014" : a.daysSince === 0 ? "today" : `${a.daysSince} d ago`),
                      m(
                        "td",
                        {},
                        m("span", { class: "meter", title: `${a.strength}/100` }, m("span", { style: { width: `${a.strength}%` } })),
                      ),
                      m("td", {}, o(a.id)),
                    ),
                  ),
                ),
              ),
            )
          : m(
              "p",
              { class: "muted" },
              "Tag DSA exercises with a pattern (Exercise panel) and run their test cases; strength per pattern shows here.",
            ),
      );
    }
    interviewSection(e) {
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
          s(t.passRate == null ? null : `${t.passRate}%`, "cases passed"),
          s(t.avgSelfScore == null ? null : `${t.avgSelfScore}/5`, "self-rating"),
        ),
        m(
          "div",
          { class: "table-wrap" },
          m(
            "table",
            { class: "progress-table" },
            m("thead", {}, m("tr", {}, ["When", "Problem", "Time", "Cases", "Hints", "Your rating"].map((r) => m("th", {}, r)))),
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
                    m("td", { class: r.limitMin && r.minutesUsed > r.limitMin ? "level-note warn" : "" }, `${r.minutesUsed} min${r.limitMin ? ` / ${r.limitMin}` : ""}`),
                    m("td", {}, r.cases ? `${r.cases.passed}/${r.cases.total}` : "\\u2014"),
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

p.before('''/* ---------- dialogs ---------- */''', '''.meter { display: inline-block; width: 80px; height: 6px; border-radius: 3px; background: var(--bg-3); overflow: hidden; vertical-align: middle; }
.meter > span { display: block; height: 100%; background: var(--accent); }
.patterns .next-step { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

''')
p.save()
print('02_prep applied')
