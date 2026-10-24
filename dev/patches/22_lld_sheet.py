# LLD expertise sheet next to the Java one (user: "same as the JAVA maintain a expertise sheet for lld
# patterns and concepts"). The Design tab also records evidence from the code: patterns applied (+) and
# design smells (-), one snapshot per project.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''import { quizSubmitted, recordRunResult, recordReview, applyAssessment } from "../tools/learn.js";''',
      '''import { quizSubmitted, recordRunResult, recordReview, applyAssessment, recordCodeEvidence } from "../tools/learn.js";''')
p.rep('''    e0 = [
      ["code", "Code"],
      ["java", "Java"],
      ["lld", "Design"],''', '''    e0 = [
      ["code", "Code"],
      ["lld", "Design"],
      ["java", "Java"],
      ["lldsheet", "LLD"],''')
p.rep('''                  java: "The Java you need for LLD: what you know, what to revise, what to focus on",''',
      '''                  java: "The Java you need for LLD: what you know, what to revise, what to focus on",
                  lldsheet: "LLD principles, design patterns and interview skills: what you know, what to revise",''')
p.rep('''          java: createJavaView(e, {
            send: async (t) => {''', '''          lldsheet: createJavaView(e, {
            sheet: "lld",
            send: async (t) => {
              try {
                (await ei(quizPrompt(t)), (await aa()) || this.toast("Quiz added to Claude's message box. Press Send.", "ok"));
              } catch (n) {
                this.toast(n.message, "error");
              }
            },
          }),
          java: createJavaView(e, {
            send: async (t) => {''')
p.rep('''          e === "java" && (await this.views.java.load()),''', '''          e === "java" && (await this.views.java.load()),
          e === "lldsheet" && (await this.views.lldsheet.load()),''')
p.rep('''          this.prefs.tab === "java" && (await this.views.java.load()),''', '''          this.prefs.tab === "java" && (await this.views.java.load()),
          this.prefs.tab === "lldsheet" && (await this.views.lldsheet.load()),''')
p.rep('''          this.prefs.tab === "java" && this.views.java.load());''', '''          this.prefs.tab === "java" && this.views.java.load(),
          this.prefs.tab === "lldsheet" && this.views.lldsheet.load());''')
p.rep('''            send: (t) => this.submit(t, { kind: "design" }),
          }),''', '''            send: (t) => this.submit(t, { kind: "design" }),
            record: (t, n) => recordCodeEvidence(this.key, t, n),
          }),''')
p.save()
print('22_lld_sheet applied')

# Collect updates the LLD sheet right away (patterns/smells in the newly loaded code).
p2 = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p2.rep('''          this.openTab("code"),
          this.views.code.load(),''', '''          this.openTab("code"),
          this.views.code.load(),
          recordCodeEvidence(this.key, e.files),''')
p2.save()
print('22_lld_sheet (collect evidence) applied')
