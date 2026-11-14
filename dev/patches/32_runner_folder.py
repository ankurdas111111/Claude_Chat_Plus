# The runner setup card said "In the extension folder, run native-host/install.sh"; the Firefox build has no
# native-host/ folder (build.mjs removes it), so on Firefox it points at the repo (audit X3, 15-Nov).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { attachInlineAsk } from "../tools/inline-ask.js";
''', '''import { isFirefox } from "../prep/browser-copy.js";
''')
p.rep('''              "In the extension folder, run ",''', '''              isFirefox() ? "In a terminal, from your claude-chat-plus repo folder, run " : "In the extension folder, run ",''')
p.save()
print('32_runner_folder applied')
