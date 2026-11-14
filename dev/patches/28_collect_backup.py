# X1 (thinktank audit 15-Nov): Collect must never destroy the user's own unsent code, and its toast must not
# claim a backup that was not made. Before: a replaced file was always saved as 'X (before Collect).java'
# and a second Collect overwrote that reference with Claude's EARLIER version (synced holds Claude's output),
# so the user's v1 was lost. Now (src/prep/collect-backup.js, tested): a file is backed up only when it differs
# from what was last taken from Claude; an existing reference with identical content is not added twice; a
# different one gets a numbered sibling 'X (before Collect 2).java' (max 3 per file and reason).
# Also U4(c): the result toast is one line, e.g. 'Collected 3 files · 1 new · 2 updated (your edits kept
# under References)'.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.after('import { mergeFromChat, applySnapshot, SNAPSHOT_PROMPT } from "../prep/collect.js";\n',
        'import { planBackups, addReference } from "../prep/collect-backup.js";\n')

# applyPendingSnapshot: back up only what the user changed; remember what was really kept.
p.rep('''        for (let a of o.replaced) {
          let l = e.files.find((h) => h.name === a);
          l && keepReference(e, a, "before Collect", l.content);
        }
        for (let a of o.backups) o.replaced.includes(a.name) || keepReference(e, a.name, "before Collect", a.content);
        for (let a of o.retired) keepReference(e, a.name, "not in Claude's latest", a.content);''', '''        let kept = [],
          synced = e.synced ?? {},
          saveRef = (a, why) => {
            let k = keepReference(e, a.name, why, a.content);
            k && kept.push(k);
          };
        for (let a of planBackups({ files: e.files, synced, incoming: o.replaced })) saveRef(a, "before Collect");
        for (let a of planBackups({ files: o.backups, synced, incoming: o.backups.map((h) => h.name).filter((h) => !o.replaced.includes(h)) })) saveRef(a, "before Collect");
        for (let a of planBackups({ files: o.retired, synced, incoming: o.retired.map((h) => h.name) })) saveRef(a, "not in Claude's latest");''')

p.rep('''          this.toast(
            [
              `Loaded ${o.total} file${o.total === 1 ? "" : "s"} from Claude`,
              o.added.length ? `new: ${o.added.join(", ")}` : "",
              o.replaced.length ? `updated: ${o.replaced.join(", ")} (your previous version is under References)` : "",
              o.trimmed.length ? `removed duplicate classes from ${o.trimmed.map((a) => a.name).join(", ")}` : "",
              o.retired.length ? `moved to References (no longer used): ${o.retired.map((a) => a.name).join(", ")}` : "",
              o.kept.length ? `kept: ${o.kept.join(", ")}` : "",
              xt,
            ].filter(Boolean).join(" \\xB7 "),
            "ok",
            9e3,
          ),''', '''          this.toast(
            [
              `Collected ${o.total} file${o.total === 1 ? "" : "s"}`,
              o.added.length ? `${o.added.length} new` : "",
              o.replaced.length ? `${o.replaced.length} updated` : "",
              o.trimmed.length ? `duplicate classes removed from ${o.trimmed.length}` : "",
              o.retired.length ? `${o.retired.length} no longer used` : "",
              xt,
            ].filter(Boolean).join(" \\xB7 ") + (kept.length ? ` (your edits kept under References)` : ""),
            "ok",
            9e3,
          ),''')

# collectFromChat: count what was really kept.
p.rep('''        for (let a of s.backups) keepReference(t, a.name, "your version", a.content);''',
      '''        let nKept = 0;
        for (let a of s.backups) keepReference(t, a.name, "your version", a.content) && (nKept += 1);''')
p.rep('''          s.backups.length ? `Your previous version${s.backups.length === 1 ? " is" : "s are"} under References` : "",''',
      '''          nKept ? `Your previous version${nKept === 1 ? " is" : "s are"} under References` : "",''')

# helper
p.rep('''  function keepReference(project, name, label, content) {
    let n = `${name.replace(/\\.java$/, "")} (${label}).java`,
      r = (project.references = project.references ?? []).find((h) => h.name === n);
    r ? (r.content = content) : project.references.push({ name: n, content, kind: "reference" });
  }''', '''  // Never overwrites: identical content is skipped, other content gets a numbered sibling (max 3 per file).
  // Returns the reference's name, or null when nothing was added.
  function keepReference(project, name, label, content) {
    let r = addReference(project.references, name, label, content);
    return ((project.references = r.references), r.kept);
  }''')
p.save()
print('28_collect_backup applied')
