# ⇣ Collect = ask Claude for the complete code so far, then load its reply into the workspace and compile.
# (Scraping fragments from a long lesson was unreliable: methods out of context, skeletons with
#  // YOUR TASK, answers written as prose. Background scraping is now off by default.)
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''import { mergeFromChat } from "../prep/collect.js";''',
      '''import { mergeFromChat, applySnapshot, SNAPSHOT_PROMPT } from "../prep/collect.js";''')
p.rep('''import { listTurns } from "../tools/page.js";''', '''import { listTurns, isStreaming } from "../tools/page.js";''')

p.rep('''          j("\\u21E3 Collect", {
            class: "btn small ghost",
            title: "Add every Java class from this chat to the project: one file per class, latest version wins, your edits are kept",
            onClick: () => this.ctx.collectFromChat({ silent: !1 }),
          }),''', '''          j("\\u21E3 Collect", {
            class: "btn small ghost",
            title: "Ask Claude for the complete code written so far; its reply loads here (one file per class) and compiles",
            onClick: () => this.ctx.requestSnapshot(),
          }),''')
p.rep('''          collectFromChat: (t) => e.collectFromChat(t),''', '''          collectFromChat: (t) => e.collectFromChat(t),
          requestSnapshot: () => e.requestSnapshot(),''')

p.before('''      collectFromChat({ silent: e = !0 } = {}) {''', '''      async requestSnapshot() {
        let e = this.project;
        if (!e) return;
        try {
          await ei(SNAPSHOT_PROMPT);
        } catch (n) {
          this.toast(n.message, "error", 7e3);
          return;
        }
        ((e.pendingSnapshot = {
          at: Date.now(),
          assistants: listTurns().filter((n) => n.role === "assistant").length,
        }),
          this.changed("snapshot"),
          await this.saveNow(!1));
        let t = await aa();
        this.toast(
          t
            ? "Asked Claude for the full code. It loads here and compiles when the answer finishes."
            : "The request is in Claude's message box: press Send. The code loads here when Claude answers.",
          "ok",
          7e3,
        );
      }
      async applyPendingSnapshot() {
        let e = this.project,
          t = e?.pendingSnapshot;
        if (!t || isStreaming()) return;
        if (Date.now() - t.at > 15 * 6e4) {
          ((e.pendingSnapshot = null), this.changed("snapshot"));
          return;
        }
        let n = listTurns().filter((a) => a.role === "assistant");
        if (n.length <= t.assistants) return;
        // Read the reply's own code blocks: Mi() drops blocks whose text appeared earlier in the chat,
        // and an unchanged class repeated in the full-code reply must still be loaded.
        let s = n[t.assistants].el,
          r = [...s.querySelectorAll("pre code")].map((a) => ({
            text: (a.textContent ?? "").replace(/\\s+$/, ""),
            language: [...a.classList].find((l) => l.startsWith("language-"))?.slice(9) ?? "",
          }));
        if (((e.pendingSnapshot = null), !r.length)) {
          (this.changed("snapshot"), this.toast("Claude's reply had no code blocks. Press \\u21E3 Collect to ask again.", "warn", 7e3));
          return;
        }
        let o = applySnapshot(
          r.map((a) => ({ text: a.text, language: a.language })),
          e.files,
        );
        if (!o.total) {
          (this.changed("snapshot"), this.toast("No Java classes found in Claude's reply.", "warn", 7e3));
          return;
        }
        for (let a of o.replaced) {
          let l = e.files.find((h) => h.name === a),
            c = `${a.replace(/\\.java$/, "")} (before Collect).java`,
            d = e.references.find((h) => h.name === c);
          l && (d ? (d.content = l.content) : e.references.push({ name: c, content: l.content, kind: "reference" }));
        }
        ((e.files = o.files),
          (e.synced = Object.fromEntries(o.files.map((a) => [a.name, a.content]))),
          this.changed("files"),
          this.panel.hidden && (await this.openPanel({ focus: !1 })),
          this.openTab("code"),
          this.views.code.load(),
          this.toast(
            [
              `Loaded ${o.total} file${o.total === 1 ? "" : "s"} from Claude`,
              o.added.length ? `new: ${o.added.join(", ")}` : "",
              o.replaced.length ? `updated: ${o.replaced.join(", ")} (your previous version is under References)` : "",
              o.kept.length ? `kept: ${o.kept.join(", ")}` : "",
            ].filter(Boolean).join(" \\xB7 "),
            "ok",
            9e3,
          ),
          await this.views.code.run("compile"));
      }
''')

# Check for the awaited reply whenever the page settles.
p.rep('''          this.project &&
            this.loadedConversation === ji() &&
            this.prefs.autoCollect !== !1 &&
            this.collectFromChat(),''', '''          this.project &&
            this.loadedConversation === ji() &&
            (this.applyPendingSnapshot(), this.prefs.autoCollect === !0 && this.collectFromChat()),''')
p.rep('''          this.prefs.autoCollect !== !1 && this.collectFromChat(),''', '''          this.prefs.autoCollect === !0 && this.collectFromChat(),''')
p.rep('''      pushChat: !0,
      autoCollect: !0,''', '''      pushChat: !0,
      autoCollect: !1,''')
p.save()
print('12_snapshot applied')
