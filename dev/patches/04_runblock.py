# "▶ Run" on Java code blocks in the chat (compile + run locally, result under the block).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { selfCheck } from "../tools/selfcheck.js";
''', '''import { runCodeBlock } from "../tools/runblock.js";
import { looksLikeJava } from "../tools/snippet.js";
''')
p.rep('''    <button type="button" data-act="workspace" class="primary" title="Edit this code in the workspace">Open in workspace</button>''',
      '''    <button type="button" data-act="run" class="primary" title="Compile and run with your local JDK; the result appears under the code" hidden>\\u25B6 Run</button>
    <button type="button" data-act="workspace" class="primary" title="Edit this code in the workspace">Open in workspace</button>''')
p.rep('''          switch (s.dataset.act) {
            case "copy": {''', '''          switch (s.dataset.act) {
            case "run": {
              ((s.disabled = !0), await i.runBlock?.(r), (s.disabled = !1));
              break;
            }
            case "copy": {''')
p.rep('''    let a = t.querySelector(".lang"),
      l = u0(e);
    a.textContent !== l && (a.textContent = l);''', '''    let a = t.querySelector(".lang"),
      l = u0(e);
    a.textContent !== l && (a.textContent = l);
    let x = t.querySelector('[data-act="run"]'),
      y = !looksLikeJava(Sa(e), l);
    x.hidden !== y && (x.hidden = y);''')
p.rep('''      r = {
        openInWorkspace: i,''', '''      r = {
        openInWorkspace: i,
        runBlock: async (f) => {
          let u = await Oa().catch(() => ({}));
          return runCodeBlock(f, Sa(f), {
            runner: cd,
            timeoutSec: u.runTimeoutSec ?? 10,
            explainState: ob,
            dark: !!RP(),
            ask: async (O) => {
              try {
                (await ei(O), va("Added to your message. Press Send."));
              } catch (p) {
                va(p.message);
              }
            },
          });
        },''')
p.save()
print('04_runblock applied')
