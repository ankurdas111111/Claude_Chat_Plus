# Collect: the latest version wins (user, 28-Oct: "it should upgrade all the files intelligently on the code
# received and take latest; still having error when claude is giving back correct files"). Causes fixed in
# src/prep/collect.js: edited files kept Claude's fix out (it went to References), a starter Main.java still
# declared the classes now in their own files (duplicate class), and stale files stayed in the build.
# Here: every replaced / trimmed / retired file is kept under References, and the toast says what changed.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# applyPendingSnapshot: keep every version that left the build.
p.rep('''        for (let a of o.replaced) {
          let l = e.files.find((h) => h.name === a),
            c = `${a.replace(/\\.java$/, "")} (before Collect).java`,
            d = e.references.find((h) => h.name === c);
          l && (d ? (d.content = l.content) : e.references.push({ name: c, content: l.content, kind: "reference" }));
        }''', '''        for (let a of o.replaced) {
          let l = e.files.find((h) => h.name === a);
          l && keepReference(e, a, "before Collect", l.content);
        }
        for (let a of o.backups) o.replaced.includes(a.name) || keepReference(e, a.name, "before Collect", a.content);
        for (let a of o.retired) keepReference(e, a.name, "not in Claude's latest", a.content);''')
p.rep('''              o.kept.length ? `kept: ${o.kept.join(", ")}` : "",
              xt,''', '''              o.trimmed.length ? `removed duplicate classes from ${o.trimmed.map((a) => a.name).join(", ")}` : "",
              o.retired.length ? `moved to References (no longer used): ${o.retired.map((a) => a.name).join(", ")}` : "",
              o.kept.length ? `kept: ${o.kept.join(", ")}` : "",
              xt,''')

# collectFromChat: latest wins; no more conflicts.
p.rep('''          r = s.added.length + s.updated.length,
          seen = (t.chatConflicts = t.chatConflicts ?? {});
        // Report each conflicting chat version once, not on every page update.
        s.conflicts = s.conflicts.filter((a) => seen[a.name] !== a.chat && (seen[a.name] = a.chat));
        for (let a of s.conflicts) {
          let l = `${a.name.replace(/\\.java$/, "")} (chat).java`,
            c = t.references.find((h) => h.name === l);
          c ? (c.content = a.chat) : t.references.push({ name: l, content: a.chat, kind: "reference" });
        }
        if (((t.synced = s.synced), r || s.conflicts.length)) {''', '''          r = s.added.length + s.updated.length + s.trimmed.length;
        for (let a of s.backups) keepReference(t, a.name, "your version", a.content);
        if (((t.synced = s.synced), r)) {''')
p.rep('''          s.updated.length ? `Updated ${s.updated.join(", ")}` : "",
          s.conflicts.length
            ? `${s.conflicts.map((a) => a.name).join(", ")}: you edited ${s.conflicts.length === 1 ? "it" : "them"}, so Claude's newer version is under References`
            : "",
        ].filter(Boolean);
        o.length
          ? this.toast(`${o.join(". ")}.`, s.conflicts.length ? "warn" : "ok", 7e3)''', '''          s.updated.length ? `Updated ${s.updated.join(", ")} to Claude's latest` : "",
          s.trimmed.length ? `Removed duplicate classes from ${s.trimmed.map((a) => a.name).join(", ")}` : "",
          s.backups.length ? `Your previous version${s.backups.length === 1 ? " is" : "s are"} under References` : "",
        ].filter(Boolean);
        o.length
          ? this.toast(`${o.join(". ")}.`, "ok", 7e3)''')

# helper used by both
p.rep('''      collectFromChat({ silent: e = !0 } = {}) {''', '''      collectFromChat({ silent: e = !0 } = {}) {''')
p.before('''  var An = "chatPrefs",''', '''  // A copy of a file that left the build (replaced, trimmed or retired by Collect), as a read-only reference.
  function keepReference(project, name, label, content) {
    let n = `${name.replace(/\\.java$/, "")} (${label}).java`,
      r = (project.references = project.references ?? []).find((h) => h.name === n);
    r ? (r.content = content) : project.references.push({ name: n, content, kind: "reference" });
  }
''')
p.save()
print('26_collect_latest applied')
