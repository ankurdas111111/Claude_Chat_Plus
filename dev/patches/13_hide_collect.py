# Code inside hidden ⇣ Collect exchanges is not lesson material: keep it out of exercise detection,
# the "Claude posted a coding exercise" banner and the lesson code-block list.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''      document.querySelectorAll("pre code").forEach((t) => {
        if (xb(t)) return;''', '''      document.querySelectorAll("pre code").forEach((t) => {
        if (xb(t) || t.closest("[data-ccp-hidden]")) return;''')
p.rep('''      "CX-RUN",
      "CX-RESULTS",
    ]),''', '''      "CX-RUN",
      "CX-RESULTS",
      "CX-COLLAPSED",
    ]),''')
p.save()
print('13_hide_collect applied')
