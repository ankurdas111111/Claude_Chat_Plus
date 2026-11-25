# Security audit (26-Nov-2026), finding 1: a script running in the claude.ai page (an XSS, another extension's
# main-world script) could .click() the ▶ Run / Run / Test buttons inside the extension's open shadow roots and
# have the local Java runner execute code on the user's machine. Every runner request goes through cd(), so the
# gate sits there: requests that EXECUTE code (run, test, cases) need transient user activation, i.e. a real
# click or key press within the last few seconds; a synthetic .click() never grants it. Compile (javac only,
# nothing executes; Collect compiles on its own after Claude answers) and ping stay ungated.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''  async function cd(i) {
    try {
      return (''', '''  async function cd(i) {
    if (
      ["run", "test", "cases"].includes(i?.action) &&
      navigator.userActivation &&
      !navigator.userActivation.isActive
    )
      return {
        ok: !1,
        state: "error",
        error:
          "Running code needs your own click or key press. Press Run again.",
      };
    try {
      return (''')
p.save()
print('36_runner_gesture applied')
