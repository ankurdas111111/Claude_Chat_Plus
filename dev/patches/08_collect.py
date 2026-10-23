# Workspace collects every Java class written in the chat into one runnable project (latest version wins,
# no duplicates, your edits never overwritten: newer chat versions become read-only references).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { listTurns } from "../tools/page.js";
''', '''import { mergeFromChat } from "../prep/collect.js";
''')

# Toolbar button next to Compare.
p.rep('''          j("Compare", {
            class: "btn small ghost",
            title: "Compare this file with the starter code",
            onClick: () => this.compare(),
          }),''', '''          j("\\u21E3 Collect", {
            class: "btn small ghost",
            title: "Add every Java class from this chat to the project: one file per class, latest version wins, your edits are kept",
            onClick: () => this.ctx.collectFromChat({ silent: !1 }),
          }),
          j("Compare", {
            class: "btn small ghost",
            title: "Compare this file with the starter code",
            onClick: () => this.compare(),
          }),''')
p.rep('''          refreshCases: () => e.views.code.renderBottom(),''', '''          collectFromChat: (t) => e.collectFromChat(t),''') if 'refreshCases: () => e.views.code.renderBottom(),' in p.s else p.rep('''          importBlock: (t, n) => e.importBlock(t, n),''', '''          importBlock: (t, n) => e.importBlock(t, n),
          collectFromChat: (t) => e.collectFromChat(t),''')

# The workspace method.
p.before('''      changed(e) {
        this.project &&''', '''      collectFromChat({ silent: e = !0 } = {}) {
        let t = this.project;
        if (!t || (t.language ?? "java") !== "java") return;
        if (document.querySelector('[data-is-streaming="true"]')) return;
        let n = Object.fromEntries((t.starter ?? []).map((a) => [a.name, a.content])),
          s = mergeFromChat(
            Mi().map((a) => ({ text: a.text, language: a.language })),
            t.files,
            t.synced ?? {},
            n,
          ),
          r = s.added.length + s.updated.length,
          seen = (t.chatConflicts = t.chatConflicts ?? {});
        // Report each conflicting chat version once, not on every page update.
        s.conflicts = s.conflicts.filter((a) => seen[a.name] !== a.chat && (seen[a.name] = a.chat));
        for (let a of s.conflicts) {
          let l = `${a.name.replace(/\\.java$/, "")} (chat).java`,
            c = t.references.find((h) => h.name === l);
          c ? (c.content = a.chat) : t.references.push({ name: l, content: a.chat, kind: "reference" });
        }
        if (((t.synced = s.synced), r || s.conflicts.length)) {
          let a = t.active;
          ((t.files = s.files),
            this.views.code.load(),
            t.files.some((l) => l.name === a) && this.views.code.editor?.open?.(a),
            this.changed("files"));
        }
        let o = [
          s.added.length ? `Added ${s.added.join(", ")}` : "",
          s.updated.length ? `Updated ${s.updated.join(", ")}` : "",
          s.conflicts.length
            ? `${s.conflicts.map((a) => a.name).join(", ")}: you edited ${s.conflicts.length === 1 ? "it" : "them"}, so Claude's newer version is under References`
            : "",
        ].filter(Boolean);
        o.length
          ? this.toast(`${o.join(". ")}.`, s.conflicts.length ? "warn" : "ok", 7e3)
          : e || this.toast("Already up to date: every class in the chat is in the project.", "ok");
      }
''')

# Automatic: after a project loads, and whenever Claude finishes a message.
p.rep('''          this.setStatus(s ? "Draft restored" : "New exercise"),''', '''          this.setStatus(s ? "Draft restored" : "New exercise"),
          this.prefs.autoCollect !== !1 && this.collectFromChat(),''')
p.rep('''          !this.panel.hidden &&
            this.prefs.tab === "code" &&
            !this.views.exercise.root.hidden &&
            this.views.exercise.renderBlocks(),''', '''          !this.panel.hidden &&
            this.prefs.tab === "code" &&
            !this.views.exercise.root.hidden &&
            this.views.exercise.renderBlocks(),
          this.project &&
            this.loadedConversation === ji() &&
            this.prefs.autoCollect !== !1 &&
            this.collectFromChat(),''')
p.rep('''      runTimeoutSec: 10,
      pushChat: !0,
    };''', '''      runTimeoutSec: 10,
      pushChat: !0,
      autoCollect: !0,
    };''')
p.save()
print('08_collect applied')
