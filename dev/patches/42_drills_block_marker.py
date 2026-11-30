# Drills written by Claude (1-Dec-2026): tools/claude-drills-chat.js puts a <cx-drills> marker under a hidden
# ```drills block. It is one of the extension's own elements, so adding it must not re-trigger the chat
# enhancements' page observer.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''      "CX-RETYPE",
    ]),''', '''      "CX-RETYPE",
      "CX-DRILLS",
    ]),''')
p.save()
print('42_drills_block_marker applied')
