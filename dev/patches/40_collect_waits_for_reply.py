# ⇣ Collect did not load Claude's reply on claude.ai (user report, 30-Nov-2026): the reply arrived in the chat, the
# workspace never updated. The pending request was only re-checked from the page MutationObserver (childList), and
# the end of a claude.ai answer is often just data-is-streaming flipping to "false": no node is added, so the last
# check ran while the reply was still streaming and nothing ran after it. A pause of 400 ms mid-answer could also
# apply (or clear) the request against a half-written reply.
# Now, while a request is pending, the workspace re-checks every second on its own, and applies the reply only once
# it is finished (no streaming flag, no Stop button) and its text has stopped changing for 1.5 s. The status line
# says it is waiting, so you can see the request is alive.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.rep('''          this.changed("snapshot"),
          await this.saveNow(!1));
        let t = await aa();''', '''          this.changed("snapshot"),
          await this.saveNow(!1),
          this.watchSnapshot());
        let t = await aa();''')

p.rep('''      async applyPendingSnapshot() {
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
        let s = n[t.assistants].el,''', '''      // Re-check a pending ⇣ Collect every second: the end of an answer may add no node to the page.
      watchSnapshot() {
        (clearTimeout(this.snapshotTimer),
          this.project?.pendingSnapshot &&
            (this.snapshotTimer = setTimeout(() => {
              this.project?.pendingSnapshot && this.loadedConversation === ji() && this.applyPendingSnapshot();
            }, 1e3)));
      }
      async applyPendingSnapshot() {
        let e = this.project,
          t = e?.pendingSnapshot;
        if (!t) return;
        if (Date.now() - t.at > 15 * 6e4) {
          ((e.pendingSnapshot = null),
            (this.snapshotSeen = null),
            this.changed("snapshot"),
            this.toast("Claude's full code did not arrive within 15 minutes. Press \\u21E3 Collect to ask again.", "warn", 9e3));
          return;
        }
        this.watchSnapshot();
        if (isStreaming()) return this.setStatus("Waiting for Claude to finish the full code\\u2026");
        let n = listTurns().filter((a) => a.role === "assistant");
        if (n.length <= t.assistants) return this.setStatus("Waiting for Claude's full code\\u2026");
        // Read the reply's own code blocks: Mi() drops blocks whose text appeared earlier in the chat,
        // and an unchanged class repeated in the full-code reply must still be loaded.
        let s = n[t.assistants].el,
          len = (s.textContent ?? "").length;
        // Apply only a finished reply: its text unchanged for 1.5 s (a pause mid-answer is not the end).
        if (this.snapshotSeen?.el !== s || this.snapshotSeen.len !== len) {
          this.snapshotSeen = { el: s, len, at: Date.now() };
          return this.setStatus("Waiting for Claude to finish the full code\\u2026");
        }
        if (Date.now() - this.snapshotSeen.at < 1500) return;
        (clearTimeout(this.snapshotTimer), (this.snapshotSeen = null));
        let''')
# the original `let s = ..., r = ...` declaration continues as `let r = ...` after the split above
p.rep('''        (clearTimeout(this.snapshotTimer), (this.snapshotSeen = null));
        let
          r = [...s.querySelectorAll("pre code")]''', '''        (clearTimeout(this.snapshotTimer), (this.snapshotSeen = null));
        let r = [...s.querySelectorAll("pre code")]''')

p.rep('''          this.setStatus(s ? "Draft restored" : "New exercise"),
          this.prefs.autoCollect === !0 && this.collectFromChat(),''', '''          this.setStatus(s ? "Draft restored" : "New exercise"),
          this.watchSnapshot(),
          this.prefs.autoCollect === !0 && this.collectFromChat(),''')
p.save()
print('40_collect_waits_for_reply applied')
