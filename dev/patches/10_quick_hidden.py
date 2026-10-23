# Quick-reply pills: `hidden` never hid them (:host { display: block } beats the [hidden] UA rule),
# so they covered the conversation. Hide with an inline display instead.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''    let i = Ms();
    if (!i) {
      ye.hidden = !0;
      return;
    }''', '''    let i = Ms();
    if (!i) {
      ye.style.display = "none";
      return;
    }''')
p.rep('''    if (!t.width || !cxAtBottom()) {
      ye.hidden = !0;
      return;
    }
    ((ye.hidden = !1),''', '''    if (!t.width || !cxAtBottom()) {
      ye.style.display = "none";
      return;
    }
    ((ye.style.display = ""),''')
p.save()
print('10_quick_hidden applied')
