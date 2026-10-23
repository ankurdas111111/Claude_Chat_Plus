# Workspace "Java" tab: Java-for-LLD topic mastery next to the code (same data as the Concepts tab).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { parseAssessment, quizPrompt } from "../prep/concepts.js";
''', '''import { createJavaView, javaViewSheet } from "../tools/java-view.js";
''')
p.rep('''    e0 = [
      ["code", "Code"],''', '''    e0 = [
      ["code", "Code"],
      ["java", "Java"],''')
p.rep('''          progress: new ga(e),
        }),''', '''          progress: new ga(e),
          java: createJavaView(e, {
            send: async (t) => {
              try {
                (await ei(quizPrompt(t)), (await aa()) || this.toast("Quiz added to Claude's message box. Press Send.", "ok"));
              } catch (n) {
                this.toast(n.message, "error");
              }
            },
          }),
        }),''')
p.rep('''          this.prefs.tab === "progress" && (await this.views.progress.load()),''', '''          this.prefs.tab === "progress" && (await this.views.progress.load()),
          this.prefs.tab === "java" && (await this.views.java.load()),''')
p.rep('''          e && this.prefs.tab === "code" && this.views.code.editor?.focus());''', '''          e && this.prefs.tab === "code" && this.views.code.editor?.focus(),
          this.prefs.tab === "java" && this.views.java.load());''')
p.rep('''          e === "progress" && (await this.views.progress.load()),''', '''          e === "progress" && (await this.views.progress.load()),
          e === "java" && (await this.views.java.load()),''')
p.rep('''    (n.replaceSync(Kb),
      (t.adoptedStyleSheets = [n]),''', '''    (n.replaceSync(Kb),
      (t.adoptedStyleSheets = [n, javaViewSheet()]),''')
p.save()
print('16_java_tab applied')
