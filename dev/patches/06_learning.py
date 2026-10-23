# Learning evidence from the core: answer-card submissions, compile/run results; review notebook reloads
# when mistakes are added automatically.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { looksLikeJava } from "../tools/snippet.js";
''', '''import { quizSubmitted, recordRunResult } from "../tools/learn.js";
import { listTurns } from "../tools/page.js";
''')

# Ask Claude to grade in a shape the concept map can read back.
p.rep('''      t.push(
        "Please check each answer, tell me which ones are wrong, and explain why.",
      ),''', '''      t.push(
        "Please grade each answer on its own line, starting with the question number and \\u2705 or \\u274C, then explain the wrong ones.",
      ),''')

# Remember what was answered so the grading reply can be matched to questions and concepts.
p.rep('''          if ((await ei(gP(i, t)), x)) {''', '''          if (
            (await ei(gP(i, t)),
            quizSubmitted(i, t, listTurns().filter((xa) => xa.role === "assistant").length),
            x)
          ) {''')

# Workspace Compile / Run / Test results count as evidence.
p.rep('''        let a = ta(e, o);
        if ((this.setChip(a.label, a.tone), a.unavailable)) {''', '''        let a = ta(e, o);
        if ((o?.ok !== !1 || o?.compile) && recordRunResult(o), this.setChip(a.label, a.tone), a.unavailable) {''')

# Review notebook: reload when mistakes are written by the concept map (not while a dialog is open).
p.rep('''          document.addEventListener("visibilitychange", () => {
            document.visibilityState === "hidden" && this.saveNow(!1);
          }),''', '''          document.addEventListener("visibilitychange", () => {
            document.visibilityState === "hidden" && this.saveNow(!1);
          }),
          chrome.storage.onChanged.addListener((t, n) => {
            n === "local" &&
              t.mistakes &&
              !this.dialogs.isOpen() &&
              JSON.stringify(t.mistakes.newValue ?? []) !== JSON.stringify(this.views.review.mistakes ?? []) &&
              this.views.review.load().then(() => this.updateBadges());
          }),''')
p.save()
print('06_learning applied')
