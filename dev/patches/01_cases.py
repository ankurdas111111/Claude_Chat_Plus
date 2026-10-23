# Cases tab (DSA test cases) in the code view + runner "cases" action + submission report.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# ---- imports ----
p.rep('// Workspace core (de-bundled from v1.0.1). Bundled by esbuild with src/prep and src/tools.\n',
'''// Workspace core (de-bundled from v1.0.1). Bundled by esbuild with src/prep and src/tools.
import {
  COMPARE_MODES as CaseModes,
  MAX_CASES as CaseMax,
  judgeCase as judgeCase,
  summarize as summarizeCases,
  parseCases as parseCases,
  edgeCasePrompt as edgeCasePrompt,
  casesReport as casesReport,
} from "../prep/cases.js";
''')

# ---- toolbar button ----
p.rep('''          (this.inputBtn = j("Input", {''', '''          (this.casesBtn = j("\\u2713 Cases", {
            class: "btn small",
            title: "Run every test case (input \\u2192 expected output)",
            onClick: () => this.runCases(),
          })),
          (this.inputBtn = j("Input", {''')
p.rep('''          this.testBtn,
          this.inputBtn,''', '''          this.testBtn,
          this.casesBtn,
          this.inputBtn,''')

# ---- bottom tab ----
p.rep('''          (this.bottomBody = m("div", {
            class: "bottom-body",''', '''          (this.tabCases = m(
            "button",
            {
              type: "button",
              role: "tab",
              class: "btab",
              onClick: () => this.showBottom("cases"),
            },
            "Cases",
          )),
          (this.bottomBody = m("div", {
            class: "bottom-body",''')
p.rep('''              this.tabTests,
              m("span", { class: "spacer" }),''', '''              this.tabTests,
              this.tabCases,
              m("span", { class: "spacer" }),''')

# ---- renderBottom ----
p.rep('''          (this.tabTests.textContent = n.length
            ? `Tests (${n.filter((r) => r.passed).length}/${n.length})`
            : "Tests"),
          [
            ["problems", this.tabProblems],
            ["output", this.tabOutput],
            ["tests", this.tabTests],
          ].forEach''', '''          (this.tabTests.textContent = n.length
            ? `Tests (${n.filter((r) => r.passed).length}/${n.length})`
            : "Tests"),
          (this.tabCases.textContent = this.casesTabLabel()),
          [
            ["problems", this.tabProblems],
            ["output", this.tabOutput],
            ["tests", this.tabTests],
            ["cases", this.tabCases],
          ].forEach''')
p.rep('''            : this.bottomTab === "output"
              ? (s = this.renderOutput(e))
              : (s = this.renderTests(n)),''', '''            : this.bottomTab === "output"
              ? (s = this.renderOutput(e))
              : this.bottomTab === "cases"
                ? (s = this.renderCases())
                : (s = this.renderTests(n)),''')

# ---- disable while busy ----
p.rep('''        ((this.busy = !0),
          [this.compileBtn, this.runBtn, this.testBtn].forEach((c) => {
            c.disabled = !0;
          }),''', '''        ((this.busy = !0),
          [this.compileBtn, this.runBtn, this.testBtn, this.casesBtn].forEach((c) => {
            c.disabled = !0;
          }),''')
p.rep('''        let r = e.length > 0;
        ((this.compileBtn.disabled = !r),
          (this.runBtn.disabled = !r || !t.length));''', '''        let r = e.length > 0;
        ((this.compileBtn.disabled = !r),
          (this.runBtn.disabled = !r || !t.length),
          (this.casesBtn.disabled = !r || !t.length),
          (this.casesBtn.title = t.length
            ? `Run every test case against ${t.length === 1 ? t[0] : "the selected class"}`
            : "Add a class with a main method that reads System.in"));''')

# ---- submission includes the case report when it matches the current code ----
p.rep('''          s = Jt(this.javaFiles()),
          r = sa(t.lastRun, s),
          o;''', '''          s = Jt(this.javaFiles()),
          r = [sa(t.lastRun, s), t.lastCases?.codeHash === s ? casesReport(t.cases ?? [], t.lastCases.judged) : ""]
            .filter(Boolean)
            .join(`

`),
          o;''')

# ---- the Cases methods ----
p.before('''      askAboutTest(e) {''', r'''      casesTabLabel() {
        let e = this.project?.cases ?? [],
          t = this.project?.lastCases;
        if (!e.length) return "Cases";
        if (!t || t.codeHash !== Jt(this.javaFiles()) || t.judged.length !== e.length)
          return `Cases (${e.length})`;
        let n = summarizeCases(t.judged);
        return `Cases ${n.passed}/${n.total}${n.allPassed ? " ✓" : ""}`;
      }
      caseList() {
        return (this.project.cases = this.project.cases ?? []);
      }
      casesChanged() {
        (this.ctx.changed("cases"), (this.tabCases.textContent = this.casesTabLabel()));
      }
      renderCases() {
        let e = this.caseList(),
          t = this.project.lastCases,
          n = Jt(this.javaFiles()),
          s = t && t.codeHash === n && t.judged.length === e.length,
          r = m(
            "select",
            {
              class: "select small",
              "aria-label": "How output is compared",
              title: CaseModes.find(([c]) => c === (this.project.caseMode ?? "trim"))?.[2],
              onChange: () => {
                ((this.project.caseMode = r.value),
                  (r.title = CaseModes.find(([c]) => c === r.value)?.[2] ?? ""),
                  t && (t.judged = t.results.map((c, h) => judgeCase(c, e[h]?.expected, r.value))),
                  this.casesChanged(),
                  this.renderBottom());
              },
            },
            CaseModes.map(([c, h]) => new Option(h, c)),
          );
        r.value = this.project.caseMode ?? "trim";
        let o = s ? summarizeCases(t.judged) : null,
          a = m(
            "div",
            { class: "cases-bar" },
            j("Run all", {
              class: "btn tiny primary",
              disabled: !e.length || this.busy,
              onClick: () => this.runCases(),
            }),
            j("+ Case", {
              class: "btn tiny ghost",
              disabled: e.length >= CaseMax,
              onClick: () => {
                (e.push({ input: "", expected: "" }),
                  this.casesChanged(),
                  this.renderBottom(),
                  requestAnimationFrame(() =>
                    [...this.bottomBody.querySelectorAll(".case-in")].pop()?.focus(),
                  ));
              },
            }),
            j("Import from lesson", {
              class: "btn tiny ghost",
              title: "Read Input/Output examples from Claude's latest messages",
              onClick: () => this.importCases(),
            }),
            j("Ask Claude for edge cases", {
              class: "btn tiny ghost",
              title: "Claude replies with a cases block; then press Import from lesson",
              onClick: () => this.askEdgeCases(),
            }),
            m("span", { class: "spacer" }),
            m("label", { class: "muted small-print" }, "Compare ", r),
          ),
          l = o
            ? m(
                "p",
                { class: `run-status ${o.allPassed ? "ok" : "error"}` },
                `${o.passed}/${o.total} passed \xB7 ${Ds(t.at)}${t.fallback ? " \xB7 runner without batch mode (update it for faster runs)" : ""}`,
              )
            : t && e.length
              ? m("p", { class: "muted" }, "The code or cases changed since the last run. Press Run all.")
              : null;
        if (!e.length)
          return m(
            "div",
            { class: "cases" },
            a,
            m(
              "p",
              { class: "empty" },
              "No test cases yet. A case is the input your program reads (System.in) and the output it should print. Import the examples from the problem, ask Claude for edge cases, or add your own.",
            ),
          );
        let c = e.map((h, d) => {
          let f = s ? t.judged[d] : null,
            u = s ? t.results[d] : null,
            O = m("textarea", {
              class: "textarea mono case-in",
              rows: Math.min(6, Math.max(2, h.input.split("\n").length)),
              placeholder: "stdin",
              "aria-label": `Case ${d + 1} input`,
              value: h.input,
              onInput: () => {
                ((h.input = O.value), this.casesChanged());
              },
            }),
            p = m("textarea", {
              class: "textarea mono",
              rows: Math.min(6, Math.max(2, h.expected.split("\n").length)),
              placeholder: "expected stdout (leave empty to just run)",
              "aria-label": `Case ${d + 1} expected output`,
              value: h.expected,
              onInput: () => {
                ((h.expected = p.value), this.casesChanged());
              },
            });
          return m(
            "div",
            { class: `case ${f ? `v-${f.verdict}` : ""}` },
            m(
              "div",
              { class: "case-hdr" },
              m("strong", {}, `Case ${d + 1}`),
              f ? m("span", { class: `verdict v-${f.verdict}` }, f.label) : null,
              u?.durationMs != null ? m("span", { class: "muted" }, `${u.durationMs} ms`) : null,
              m("span", { class: "spacer" }),
              j("Use as input", {
                class: "btn tiny ghost",
                title: "Copy this input into the Run input box",
                onClick: () => {
                  ((this.stdin.value = h.input),
                    (this.project.runConfig = { ...(this.project.runConfig ?? {}), stdin: h.input }),
                    this.ctx.changed("config"),
                    this.stdinRow.hidden && this.toggleStdin());
                },
              }),
              f && f.verdict !== "pass" && f.verdict !== "ran"
                ? j("Ask why", {
                    class: "btn tiny ghost",
                    onClick: () => this.askAboutCase(d),
                  })
                : null,
              Pe("✕", `Delete case ${d + 1}`, {
                class: "icon tiny",
                onClick: () => {
                  (e.splice(d, 1),
                    t && ((t.judged = t.judged.filter((x, b) => b !== d)), (t.results = t.results.filter((x, b) => b !== d))),
                    this.casesChanged(),
                    this.renderBottom());
                },
              }),
            ),
            m(
              "div",
              { class: "case-io" },
              m("label", { class: "field" }, m("span", { class: "field-label" }, "Input"), O),
              m("label", { class: "field" }, m("span", { class: "field-label" }, "Expected output"), p),
            ),
            f?.diff
              ? m(
                  "p",
                  { class: "case-diff" },
                  f.diff.line ? `Line ${f.diff.line}: ` : f.diff.note ? `${f.diff.note}: ` : "",
                  "expected ",
                  m("code", {}, f.diff.want),
                  ", got ",
                  m("code", {}, f.diff.got),
                )
              : null,
            f?.detail ? m("p", { class: "case-diff" }, f.detail) : null,
            u && (u.stdout || u.stderr) && f?.verdict !== "pass"
              ? m(
                  "details",
                  { class: "case-out" },
                  m("summary", {}, "Your output"),
                  u.stdout ? m("pre", { class: "stdout" }, u.stdout) : m("p", { class: "muted" }, "(no output)"),
                  u.stderr ? m("pre", { class: "stderr" }, u.stderr) : null,
                )
              : null,
          );
        });
        return m("div", { class: "cases" }, a, l, c);
      }
      async runCases() {
        if (this.busy) return;
        let e = this.caseList();
        if (!e.length) {
          (this.showBottom("cases"),
            this.ctx.toast("Add a test case first, or import the examples from the lesson.", "warn"));
          return;
        }
        let t = this.javaFiles();
        if (!t.length) {
          this.ctx.toast("There are no .java files to compile.", "warn");
          return;
        }
        this.ctx.flushEditor?.();
        let n = ad(t),
          s = n.length > 1 ? this.mainSelect.value : (n[0] ?? null),
          r = t.map((d) => ({ name: d.name, content: d.content })),
          o = (this.ctx.prefs.runTimeoutSec ?? 10) * 1e3,
          a = Jt(t);
        ((this.busy = !0),
          [this.compileBtn, this.runBtn, this.testBtn, this.casesBtn].forEach((d) => {
            d.disabled = !0;
          }),
          this.setChip(`Running ${e.length} case${e.length === 1 ? "" : "s"}…`, "busy"));
        let l,
          c = !1;
        try {
          ((l = await cd({
            action: "cases",
            files: r,
            mainClass: s,
            cases: e.map((d) => ({ stdin: d.input })),
            timeoutMs: o,
          })),
            l?.ok === !1 &&
              /Unknown action/i.test(l.error ?? "") &&
              ((c = !0), (l = await this.runCasesOneByOne(r, s, e, o))));
        } finally {
          ((this.busy = !1), this.refreshRunTargets());
        }
        let h = ta("compile", l);
        if (h.unavailable) {
          (this.setChip(h.label, h.tone),
            (this.unavailable = { detail: h.detail }),
            this.showBottom("problems"));
          return;
        }
        if (((this.unavailable = null), l.compile && !l.compile.success)) {
          ((this.project.lastRun = {
            at: Date.now(),
            action: "compile",
            codeHash: a,
            compile: l.compile,
            run: null,
            tests: null,
            error: null,
            javaVersion: l.javaVersion,
          }),
            (this.lastResponse = this.project.lastRun),
            this.applyDiagnostics(h.diagnostics),
            this.setChip(h.label, h.tone),
            this.ctx.changed("run"),
            this.showBottom("problems"));
          return;
        }
        if (!l.cases) {
          (this.setChip("Cases failed", "error"),
            this.ctx.toast(l.error ?? "The runner did not return case results.", "error", 7e3));
          return;
        }
        let f = this.project.caseMode ?? "trim",
          u = l.cases.map((d) => ({
            ...d,
            stdout: (d.stdout ?? "").slice(0, 4e3),
            stderr: (d.stderr ?? "").slice(0, 2e3),
          })),
          O = u.map((d, x) => judgeCase(d, e[x]?.expected, f)),
          p = summarizeCases(O);
        ((this.project.lastCases = { at: Date.now(), codeHash: a, results: u, judged: O, fallback: c }),
          (this.project.caseRuns = [...(this.project.caseRuns ?? []), { at: Date.now(), passed: p.passed, total: p.total }].slice(-50)),
          (this.project.stats.caseRuns = (this.project.stats.caseRuns ?? 0) + 1),
          l.compile && ((this.project.stats.compiles += 1), (this.project.stats.compileOk += 1)),
          this.applyDiagnostics(ta("compile", l).diagnostics),
          this.setChip(
            `Cases ${p.passed}/${p.total}`,
            p.allPassed ? "ok" : p.passed ? "busy" : "error",
          ),
          this.ctx.changed("run"),
          this.showBottom("cases"),
          p.allPassed && this.ctx.toast(`All ${p.total} cases pass.`, "ok"));
      }
      async runCasesOneByOne(e, t, n, s) {
        let r = { ok: !0, cases: [] };
        for (let o of n) {
          let a = await cd({ action: "run", files: e, mainClass: t, stdin: o.input, timeoutMs: s });
          if (!a.ok && !a.compile) return a;
          if (((r.compile = a.compile), (r.javaVersion = a.javaVersion), a.compile && !a.compile.success)) return r;
          r.cases.push(a.run ?? { exitCode: null, stderr: a.error ?? "Run failed" });
        }
        return r;
      }
      lessonText() {
        let e = [...document.querySelectorAll(Od)].filter((t) => !xb(t));
        return e
          .filter((t) => !e.some((n) => n !== t && n.contains(t)))
          .slice(-4)
          .reverse()
          .map((t) => t.innerText ?? "");
      }
      async importCases() {
        let e = this.caseList(),
          t = [];
        for (let o of this.lessonText()) if (((t = parseCases(o)), t.length)) break;
        if (
          (!t.length && (t = parseCases(this.project.meta.expected ?? "")),
          !t.length)
        ) {
          (this.ctx.toast(
            "No Input/Output examples found in Claude's latest messages. Ask Claude for edge cases, or add them yourself.",
            "warn",
            6e3,
          ),
            this.showBottom("cases"));
          return;
        }
        let n = new Set(e.map((o) => `${o.input.trim()}\0${o.expected.trim()}`)),
          s = t.filter((o) => !n.has(`${o.input.trim()}\0${o.expected.trim()}`)),
          r = s.slice(0, CaseMax - e.length);
        (e.push(...r),
          this.casesChanged(),
          this.showBottom("cases"),
          this.ctx.toast(
            r.length
              ? `Added ${r.length} case${r.length === 1 ? "" : "s"}${s.length > r.length ? ` (limit ${CaseMax})` : ""}.`
              : "Those cases are already in the list.",
            r.length ? "ok" : "warn",
          ));
      }
      askEdgeCases() {
        let e = this.project;
        (this.ctx.submit(
          edgeCasePrompt({
            title: e.meta.title || e.meta.topic,
            goal: e.meta.goal,
            files: this.javaFiles(),
            existing: (e.cases ?? []).length,
          }),
          { kind: "cases" },
        ),
          this.ctx.toast("When Claude answers, press Import from lesson.", "ok", 6e3));
      }
      askAboutCase(e) {
        let t = this.project.cases[e],
          n = this.project.lastCases?.judged[e],
          s = this.project.lastCases?.results[e],
          r = [
            `My solution fails this test case (${n?.label ?? "failed"}). Give me a hint about why, without giving me the fixed code.`,
            "Input:\n```\n" + t.input + "\n```",
            "Expected output:\n```\n" + t.expected + "\n```",
            s?.stdout ? "My output:\n```\n" + s.stdout.slice(0, 2e3) + "\n```" : "",
            s?.stderr ? "Errors:\n```\n" + s.stderr.slice(0, 2e3) + "\n```" : "",
            ...this.javaFiles().map((o) => `**${o.name}**\n\`\`\`java\n${o.content.trim()}\n\`\`\``),
          ].filter(Boolean).join(`

`);
        this.ctx.submit(r, { kind: "error" });
      }
''')

# ---- styles ----
p.before('''/* ---------- exercise ---------- */''', '''/* ---------- test cases ---------- */
.cases { display: flex; flex-direction: column; gap: 8px; }
.cases-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; position: sticky; top: -6px; background: var(--bg-2); padding: 4px 0; z-index: 1; }
.case { border: 1px solid var(--border); border-radius: 8px; padding: 6px 8px; background: var(--bg); }
.case.v-pass { border-color: #2f5a39; }
.case.v-wa, .case.v-re, .case.v-tle { border-color: #6b3a3a; }
.case-hdr { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; flex-wrap: wrap; }
.case-io { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.case-io .textarea { min-height: 2.6em; }
.verdict { font: 700 10.5px var(--sans); text-transform: uppercase; padding: 1px 6px; border-radius: 4px; background: var(--bg-3); color: var(--muted); }
.verdict.v-pass { background: #1f3a26; color: var(--ok); }
.verdict.v-wa, .verdict.v-re, .verdict.v-tle { background: #5b2424; color: var(--error); }
.case-diff { margin: 6px 0 0; font-size: 12px; color: var(--error); }
.case-diff code { color: var(--text); background: var(--bg-input); padding: 1px 4px; border-radius: 4px; white-space: pre-wrap; }
.case-out summary { cursor: pointer; font-size: 12px; color: var(--muted); margin-top: 4px; }
@media (max-width: 760px) { .case-io { grid-template-columns: minmax(0, 1fr); } }

''')
p.save()
print('01_cases applied')
