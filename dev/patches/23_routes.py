# Cowork and Claude Code pages are conversations too (live report 27-Oct, /cowork/cse_…: workspace host
# hidden with its panel open, chat tools off, every Cowork session saving into the shared "new" draft).
# The core now asks src/tools/route.js, the one place that knows claude.ai's URL shapes.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { listTurns, isStreaming } from "../tools/page.js";
''', '''import { conversationKey, isConversationPath } from "../tools/route.js";
''')
p.rep('''  function ji() {
    let i = location.pathname.match(/\\/(?:chat|code)\\/([^/?#]+)/);
    return i ? i[1] : "new";
  }''', '''  function ji() {
    return conversationKey(location.pathname) ?? "new";
  }''')
p.rep('''  function isChatRoute() {
    return /^\\/(chat\\/|new\\b|project\\/)/.test(location.pathname);
  }''', '''  function isChatRoute() {
    return isConversationPath(location.pathname);
  }''')
p.save()
print('23_routes applied')
