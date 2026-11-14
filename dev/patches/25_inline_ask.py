# Inline questions about your own code (user, 28-Oct: "select and ask claude questions inline from the
# code I have written inside the helper; it should not show in main chat"). The editor and the Output
# panel get an Ask button / Cmd+Shift+K; answers come from a separate code-helper chat (src/tools/inline-ask.js).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { lookCss, paletteDark, normalizeLook } from "../tools/look.js";
''', '''import { attachInlineAsk } from "../tools/inline-ask.js";
''')
p.rep('''            (this.editor = Fg({ parent: this.editHost, callbacks: e })),
            this.ctx.setStatus(
              "Code editor unavailable: using a plain text fallback",
              "error",
            ));
        }
      }''', '''            (this.editor = Fg({ parent: this.editHost, callbacks: e })),
            this.ctx.setStatus(
              "Code editor unavailable: using a plain text fallback",
              "error",
            ));
        }
        try {
          attachInlineAsk({
            host: this.editHost,
            output: this.bottomBody,
            editor: this.editor,
            file: () => (this.ctx.flushEditor?.(), this.currentFile()),
            language: this.project?.language ?? "java",
          });
        } catch (t) {
          console.error("[Claude Chat Plus] Inline ask failed to start:", t);
        }
      }''')
p.save()
print('25_inline_ask applied')
