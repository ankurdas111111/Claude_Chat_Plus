# With the extension switched off, a chosen palette must not decide light/dark (review, 28-Oct: it was
# written to chatStatus.darkPage and passed to quick replies while off).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''        let f = paletteDark(t) ?? RP(),''', '''        let f = (t.enabled ? paletteDark(t) : null) ?? RP(),''')
p.save()
print('27_palette_off applied')
