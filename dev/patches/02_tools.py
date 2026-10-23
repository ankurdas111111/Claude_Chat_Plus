# Start the chat tools from the core, "tools" pref, and keep the workspace off non-chat pages.
# (popup.js/popup.html/build.mjs/tools edits from this step were applied once and are in git.)
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

root = os.path.expanduser('~/Documents/GitHub/claude-chat-plus')
p = Patch(f'{root}/src/core/content.js')

p.after('''import { summarizeInterviews } from "../prep/interviews.js";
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

print('02_tools applied')
