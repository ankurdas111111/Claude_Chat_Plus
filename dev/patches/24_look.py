# Page palettes, accent colour and code font (src/tools/look.js). The palette decides light/dark itself,
# so the high-contrast text theme steps aside while one is chosen.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.after('''import { conversationKey, isConversationPath } from "../tools/route.js";
''', '''import { lookCss, paletteDark, normalizeLook } from "../tools/look.js";
''')
p.rep('''${t} [data-cx-sidebar] {
  display: none !important;
}
`;''', '''${t} [data-cx-sidebar] {
  display: none !important;
}
${lookCss(i)}
`;''')
p.rep('''        let f = RP();
        if (f !== n) {''', '''        let f = paletteDark(t) ?? RP(),
          pal = normalizeLook(t).palette;
        if (f !== n) {''')
p.rep('''          Ed("data-cx-theme", s0(t, f)),''', '''          Ed("data-cx-theme", pal === "claude" ? s0(t, f) : null),
          Ed("data-cx-palette", t.enabled && pal !== "claude" ? pal : null),''')
p.save()
print('24_look applied')
