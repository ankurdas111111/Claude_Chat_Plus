# 1.0.1 bug fixes + the popup's "Check this page" hook.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# A literal "null" was rendered in Progress when there were no recurring mistakes (replaceChildren(null)).
p.rep('''              c.map(([u, O]) => m("span", { class: "tag" }, `${u} \\xD7 ${O}`)),
            )
          : null,''', '''              c.map(([u, O]) => m("span", { class: "tag" }, `${u} \\xD7 ${O}`)),
            )
          : "",''')

# Popup "Check this page": run the live self-check in this tab.
p.after('''import { startTools } from "../tools/index.js";
''', '''import { selfCheck } from "../tools/selfcheck.js";
''')
p.rep('''      chrome.runtime.onMessage.addListener((e, t, n) => {
        (e?.type === "toggle-workspace" && i?.togglePanel(),''', '''      chrome.runtime.onMessage.addListener((e, t, n) => {
        if (e?.type === "self-check")
          return (
            selfCheck(
              { findComposer: Ms, findSend: pk, codeBlocks: Mi, detectExercise: pd, findQuestions: fP, quizHosts: () => document.querySelectorAll(Ls).length },
              { save: e.save !== !1 },
            )
              .then((s) => n({ ok: !0, report: s }))
              .catch((s) => n({ ok: !1, error: String(s?.message ?? s) })),
            !0
          );
        (e?.type === "toggle-workspace" && i?.togglePanel(),''')
p.save()
print('03_fixes applied')
