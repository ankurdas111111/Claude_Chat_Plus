# Security audit (26-Nov-2026), finding 6: "Replace" deleted every matching key BEFORE writing the backup, so a
# write that failed (Chrome's 10 MB storage.local quota, a full disk) left the user with nothing. Now the backup
# is written first and only the keys it does not contain are removed afterwards: the same end state when the
# write succeeds, and nothing lost when it fails.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''  async function Vb(i, e = "merge") {
    let { data: t, counts: n, version: v } = Sd(i);
    if (e === "replace") {
      let { value: r } = await zi(null),
        // A version-1 backup has no learning history: replacing must not wipe the history on this browser.
        o = Object.keys(r).filter((a) => da.some((l) => l.test(a)) && (v >= 2 || !isLearningKey(a)));
      o.length && (await Lb(o));
    } else {''', '''  async function Vb(i, e = "merge") {
    let { data: t, counts: n, version: v } = Sd(i),
      stale = [];
    if (e === "replace") {
      let { value: r } = await zi(null);
      // A version-1 backup has no learning history: replacing must not wipe the history on this browser.
      // Removed only after the backup has been written (below), so a failed write loses nothing.
      stale = Object.keys(r).filter((a) => da.some((l) => l.test(a)) && (v >= 2 || !isLearningKey(a)) && !(a in t));
    } else {''')
p.rep('''    if (!(await fa(t)))
      throw new Error(
        "Could not write the backup into browser storage (it may be full).",
      );''', '''    if (!(await fa(t)))
      throw new Error(
        "Could not write the backup into browser storage (it may be full). Nothing was changed.",
      );
    stale.length && (await Lb(stale));''')
p.save()
print('37_backup_replace_safe applied')
