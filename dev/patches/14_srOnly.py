# Exercise title came out as "Claude responded: Q1 — correct" (live screenshot 24-Oct): claude.ai puts a
# screen-reader-only heading in each reply. Skip .sr-only when reading lesson text.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''        if (
          t.closest("cx-quiz, cx-code-toolbar") ||''', '''        if (
          t.closest("cx-quiz, cx-code-toolbar, .sr-only") ||''')
p.save()
print('14_srOnly applied')
