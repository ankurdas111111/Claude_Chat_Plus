# F1 (thinktank audit 15-Nov): backups lost the learning history. The allowlist `da` only held drafts, quiz
# answers, prefs and mistakes, so Export / Import / Delete all skipped evidence, marks, XP, badges, quiz
# history, bookmarks, prompts and the interview kit. Now they are in the allowlist (src/prep/backup.js; the
# transient ccp keys that hold tab ids stay out). Export writes version 2; import merges lists (dedupe, keep
# the newest cap) or replaces; a version-1 file never wipes learning history on 'Replace'.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.after('import { planBackups, addReference } from "../prep/collect-backup.js";\n',
        'import { LEARNING_KEY_PATTERN, isLearningKey, mergeLearningData, learningCount, validLearningValue, BACKUP_VERSION } from "../prep/backup.js";\n')

p.rep('''      /^chatStatus$/,
      /^mistakes$/,
    ],''', '''      /^chatStatus$/,
      /^mistakes$/,
      LEARNING_KEY_PATTERN,
    ],''')

p.rep('''      format: zb,
      version: 1,''', '''      format: zb,
      version: BACKUP_VERSION,''')

p.rep('''    for (let [n, s] of Object.entries(i.data))
      da.some((r) => r.test(n)) && (e[n] = s);''', '''    for (let [n, s] of Object.entries(i.data))
      da.some((r) => r.test(n)) && (!isLearningKey(n) || validLearningValue(n, s)) && (e[n] = s);''')

p.rep('''      mistakes: e.mistakes?.length ?? 0,
    };
    return { data: e, counts: t };''', '''      mistakes: e.mistakes?.length ?? 0,
      learning: learningCount(e),
    };
    return { data: e, counts: t, version: Number(i.version) || 1 };''')

p.rep('''    let { data: t, counts: n } = Sd(i);
    if (e === "replace") {
      let { value: r } = await zi(null),
        o = Object.keys(r).filter((a) => da.some((l) => l.test(a)));
      o.length && (await Lb(o));
    } else if (t.mistakes) {
      let r = await yd(),
        o = new Map(r.map((a) => [a.id, a]));
      (t.mistakes.forEach((a) => o.set(a.id, a)),
        (t.mistakes = [...o.values()]));
    }''', '''    let { data: t, counts: n, version: v } = Sd(i);
    if (e === "replace") {
      let { value: r } = await zi(null),
        // A version-1 backup has no learning history: replacing must not wipe the history on this browser.
        o = Object.keys(r).filter((a) => da.some((l) => l.test(a)) && (v >= 2 || !isLearningKey(a)));
      o.length && (await Lb(o));
    } else {
      if (t.mistakes) {
        let r = await yd(),
          o = new Map(r.map((a) => [a.id, a]));
        (t.mistakes.forEach((a) => o.set(a.id, a)),
          (t.mistakes = [...o.values()]));
      }
      let l = Object.keys(t).filter(isLearningKey);
      if (l.length) {
        let { value: c } = await zi(l);
        Object.assign(t, mergeLearningData(c, Object.fromEntries(l.map((a) => [a, t[a]]))));
      }
    }''')

p.rep('''`This backup has ${s.projects} exercise(s) and ${s.mistakes} mistake(s).`,''',
      '''`This backup has ${s.projects} exercise(s) and ${s.mistakes} mistake(s)${s.learning ? ", and your learning history (progress, XP, bookmarks, prompts)" : ""}.`,''')
p.rep('''                    hint: "Deletes current exercises, notes and mistakes first.",''',
      '''                    hint: s.learning ? "Deletes current exercises, notes, mistakes and learning history first." : "Deletes current exercises, notes and mistakes first.",''')
p.rep('''          ? "all exercises, notes, mistakes, answers and settings"''',
      '''          ? "all exercises, notes, mistakes, answers, learning history and settings"''')
p.save()
print('29_backup_learning applied')
