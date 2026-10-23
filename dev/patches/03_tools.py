# Start the chat tools from the core, "tools" pref, and keep the workspace off non-chat pages.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

root = os.path.expanduser('~/Documents/GitHub/claude-chat-plus')
p = Patch(f'{root}/src/core/content.js')

p.after('''} from "../prep/patterns.js";
''', '''import { startTools } from "../tools/index.js";
''')

# The workspace launcher only belongs on chat pages (it covered the cookie banner on /login).
p.before('''  var T0 = "claude-java-ide-host";''', '''  function isChatRoute() {
    return /^\\/(chat\\/|new\\b|project\\/)/.test(location.pathname);
  }
''')
p.rep('''      onPageSettled() {
        (document.getElementById(this.host.id) ||
          document.body.appendChild(this.host),''', '''      onPageSettled() {
        (this.host.style.setProperty("display", isChatRoute() ? "block" : "none"),
          document.getElementById(this.host.id) ||
          document.body.appendChild(this.host),''')
p.rep('''      async init() {
        ((this.prefs = await Oa()),''', '''      async init() {
        (this.host.style.setProperty("display", isChatRoute() ? "block" : "none"),
          (this.prefs = await Oa()),''')

# Start the tools with the shared helpers.
p.rep('''      P0({ openInWorkspace: (e) => i?.openWithStarter(e) }).catch((e) =>''', '''      startTools({
        insert: ei,
        send: aa,
        get workspace() {
          return i;
        },
      }),
      P0({ openInWorkspace: (e) => i?.openWithStarter(e) }).catch((e) =>''')

# "tools" chat preference (default on).
p.rep('''      quickReplies: !0,
      lineQuote: !0,
    },
    _k = {''', '''      quickReplies: !0,
      lineQuote: !0,
      tools: !0,
    },
    _k = {''')
p.rep('''      "quickReplies",
      "lineQuote",
    ];
  function Qa(i) {''', '''      "quickReplies",
      "lineQuote",
      "tools",
    ];
  function Qa(i) {''')
p.save()

q = Patch(f'{root}/src/core/popup.js')
q.rep('''      quickReplies: !0,
      lineQuote: !0,
    },''', '''      quickReplies: !0,
      lineQuote: !0,
      tools: !0,
    },''')
for end in ("];", "],"):
    q.rep(f'''      "quickReplies",
      "lineQuote",
    {end}''', f'''      "quickReplies",
      "lineQuote",
      "tools",
    {end}''')
q.save()

h = Patch(f'{root}/static/popup.html')
h.rep('''    <label class="check"><input type="checkbox" id="lineQuote"> Click a line number to ask about it</label>
  </section>''', '''    <label class="check"><input type="checkbox" id="lineQuote"> Click a line number to ask about it</label>
  </section>

  <section aria-labelledby="h-tools">
    <h2 id="h-tools">Chat tools</h2>
    <label class="check"><input type="checkbox" id="tools"> Outline, prompt library, bookmarks and export</label>
    <p class="hint"><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> tools panel · <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> prompt palette</p>
  </section>''')
h.save()

t = Patch(f'{root}/src/tools/index.js')
t.rep('''    this.host.toggleAttribute('data-shift', !!document.querySelector('#claude-java-ide-host')?.shadowRoot?.querySelector('.panel:not([hidden])'));
  }''', '''    this.syncShift();
  }

  /** Step aside while the code workspace is open (its panel owns the right edge). */
  syncShift() {
    const panel = this.api.workspace?.panel;
    this.host.toggleAttribute('data-shift', !!panel && !panel.hidden);
  }''')
t.rep('''    this.sync();
    this.resumeJump();''', '''    setInterval(() => this.syncShift(), 1000);
    this.sync();
    this.resumeJump();''')
t.save()

b = Patch(f'{root}/build.mjs')
b.rep('''
await esbuild.build({
  entryPoints: [path.join(root, 'src/tools/index.js')],
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  charset: 'utf8',
  minify,
  outfile: path.join(out, 'tools.js'),
  logLevel: 'warning',
});
''', '')
b.rep('''//   src/core/content.js  the original workspace (de-minified ES module, edited in place) + src/prep -> content.js''', '''//   src/core/content.js  the original workspace (de-minified ES module, edited in place)
//                        + src/prep (interview prep logic) + src/tools (chat tools) -> content.js''')
b.rep('''//   src/tools/      new chat tools + interview-prep modules -> tools.js (esbuild IIFE)
''', '')
b.save()
print('03_tools applied')
