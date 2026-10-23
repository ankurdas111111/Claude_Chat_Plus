# Review notebook ratings feed XP and the concept map; the core ignores the extension's own cards.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''import { quizSubmitted, recordRunResult } from "../tools/learn.js";''',
      '''import { quizSubmitted, recordRunResult, recordReview } from "../tools/learn.js";''')
p.rep('''      async grade(e, t) {''', '''      async grade(e, t) {
        recordReview(e, t).then((x) => {
          let n = [x.levelUp ? `Level ${x.levelUp.level}: ${x.levelUp.name}` : "", ...x.badges.map((s) => `Badge: ${s}`)].filter(Boolean);
          this.ctx.toast(`+${x.xp} XP${n.length ? ` \\xB7 ${n.join(" \\xB7 ")}` : ""}`, "ok");
        });''')
p.rep('''      "CX-QUICK",
      "CX-TOAST",
    ]),''', '''      "CX-QUICK",
      "CX-TOAST",
      "CX-RUN",
      "CX-RESULTS",
    ]),''')
p.save()
print('09_motivation applied')
