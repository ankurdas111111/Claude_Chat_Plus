# Syntax drills + Retype (30-Nov-2026).
# - The chat tools get the Java runner (`runner: cd`, same click-gated entry point ▶ Run uses), so Plan → Drills
#   can compile and run a typed answer against its hidden check.
# - Code blocks in the chat get a "Retype" button: the block is hidden, you type it from memory, and
#   tools/retype.js compares the two. A clean retype counts as recall evidence for the concepts in the code.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.rep('''import { runCodeBlock } from "../tools/runblock.js";''', '''import { runCodeBlock } from "../tools/runblock.js";
import { retypeBlock } from "../tools/retype.js";
import { recordEvidence } from "../tools/learn.js";
import { classify } from "../prep/concepts.js";''')

p.rep('''        insert: ei,
        send: aa,
        get workspace() {''', '''        insert: ei,
        send: aa,
        runner: cd,
        get workspace() {''')

p.rep('''    <button type="button" data-act="workspace" class="primary" title="Edit this code in the workspace">Open in workspace</button>
  `),''', '''    <button type="button" data-act="workspace" class="primary" title="Edit this code in the workspace">Open in workspace</button>
    <button type="button" data-act="retype" title="Hide this code and type it from memory; then compare line by line" hidden>Retype</button>
  `),''')

p.rep('''            case "workspace":
              i.openInWorkspace?.(Sa(r));
              break;''', '''            case "workspace":
              i.openInWorkspace?.(Sa(r));
              break;
            case "retype":
              i.retypeBlock?.(r);
              break;''')

# offered on real code (two lines or more), not on one-line commands, output samples or unlabelled non-Java text
p.rep('''    x.hidden !== y && (x.hidden = y);
  }''', '''    x.hidden !== y && (x.hidden = y);
    let rt = t.querySelector('[data-act="retype"]'),
      rh = Sa(e).split("\\n").length < 2 || /^(text|plaintext|txt|output|console|mastery|scorecard)$/i.test(l) || (!l && y);
    rt.hidden !== rh && (rt.hidden = rh);
  }''')

p.rep('''        async quoteLine(f, u, O) {''', '''        retypeBlock: (f) => {
          let u = Sa(f);
          retypeBlock(f, u, {
            dark: !!RP(),
            record: (O) => {
              O && recordEvidence("review-right", classify(u), { detail: "Retyped a code block from memory" });
            },
          });
        },
        async quoteLine(f, u, O) {''')

p.rep('''      "CX-COLLAPSED",
    ]),''', '''      "CX-COLLAPSED",
      "CX-RETYPE",
    ]),''')
p.save()
print('41_drills_runner_retype applied')
