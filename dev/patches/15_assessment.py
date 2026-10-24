# ⇣ Collect also reads Claude's ```mastery block (ratings of your Java-for-LLD topics) into the concept map.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''import { quizSubmitted, recordRunResult, recordReview } from "../tools/learn.js";''',
      '''import { quizSubmitted, recordRunResult, recordReview, applyAssessment } from "../tools/learn.js";
import { parseAssessment, quizPrompt } from "../prep/concepts.js";''')
p.rep('''        if (!o.total) {
          (this.changed("snapshot"), this.toast("No Java classes found in Claude's reply.", "warn", 7e3));
          return;
        }''', '''        let xm = [...s.querySelectorAll("pre code")].find((a) => /language-(mastery|json)/.test(a.className) || /"level"\\s*:/.test(a.textContent ?? "")),
          xa = xm ? parseAssessment(xm.textContent) : [],
          xr = xa.length ? await applyAssessment(xa) : null,
          xt = xr ? `Topics rated: ${xr.strong} strong, ${xr.ok} ok, ${xr.weak} weak (see the Java and LLD tabs)` : "";
        if (!o.total) {
          (this.changed("snapshot"), this.toast(xt || "No Java classes found in Claude's reply.", xt ? "ok" : "warn", 7e3));
          return;
        }''')
p.rep('''              o.kept.length ? `kept: ${o.kept.join(", ")}` : "",
            ].filter(Boolean).join(" \\xB7 "),''', '''              o.kept.length ? `kept: ${o.kept.join(", ")}` : "",
              xt,
            ].filter(Boolean).join(" \\xB7 "),''')
p.save()
print('15_assessment applied')
