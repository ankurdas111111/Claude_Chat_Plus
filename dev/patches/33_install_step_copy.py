# Firefox bug (simplify review 15-Nov): patch 32 only swapped the lead-in of the runner setup card's install
# step, so on Firefox it still showed native-host/install-windows.bat (not in the add-on) and left out `bash`.
# The step now comes from copyFor().installStep (src/prep/browser-copy.js), the same [text, tag] parts the
# popup shows, so the workspace card and the popup cannot drift apart. Supersedes 32's ternary (32 stays as
# history; this patch replaces its output). The restart lines stay as they were: they already say "your
# browser" on both browsers.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''import { isFirefox } from "../prep/browser-copy.js";
''', '''import { copyFor } from "../prep/browser-copy.js";
''')
p.rep('''            m(
              "li",
              {},
              isFirefox() ? "In a terminal, from your claude-chat-plus repo folder, run " : "In the extension folder, run ",
              m("code", {}, "native-host/install-windows.bat"),
              " (Windows) or ",
              m("code", {}, "native-host/install.sh"),
              " (macOS/Linux).",
            ),''', '''            m(
              "li",
              {},
              ...copyFor().installStep.map(([text, tag]) => (tag ? m(tag, {}, text) : text)),
            ),''')
p.save()
print('33_install_step_copy applied')
