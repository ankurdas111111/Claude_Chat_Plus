# D3, U6 and X3 (thinktank audit 15-Nov).
# D3: white text on --accent #c96442 is 3.9:1. The workspace primary button and badge now fill with
#     --accent-2 #b35634 (4.89:1 with white, same orange family); hover goes to the new --accent-strong
#     #9f4a2a (6.02:1). Asserted in test/unit/look.test.mjs.
# U6: (a) the inline-ask card is always inside the dark workspace: attachInlineAsk gets `dark: true`;
#     (b) the workspace --mono follows the chosen code font (chatPrefs.codeFont via codeFontStack), set on the
#     host on load and on change; the System default removes the override so the CSS default is unchanged.
# X3: runner guidance said 'Chrome'; the extension also ships for Firefox, so it says 'your browser'.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

# ---- D3
p.rep('''  --accent-2: #b35634;
''', '''  --accent-2: #b35634;
  --accent-strong: #9f4a2a;
''')
p.rep('''border-radius: 9px; background: var(--accent); color: #fff; font: 700 11px/18px var(--sans);''',
      '''border-radius: 9px; background: var(--accent-2); color: #fff; font: 700 11px/18px var(--sans);''')
p.rep('''.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
.btn.primary:hover:not(:disabled) { background: var(--accent-2); }''',
      '''.btn.primary { background: var(--accent-2); border-color: var(--accent-2); color: #fff; font-weight: 600; }
.btn.primary:hover:not(:disabled) { background: var(--accent-strong); border-color: var(--accent-strong); }''')

# ---- U6
p.rep('import { lookCss, paletteDark, normalizeLook } from "../tools/look.js";',
      'import { lookCss, paletteDark, normalizeLook, codeFontStack } from "../tools/look.js";')
p.rep('''            file: () => (this.ctx.flushEditor?.(), this.currentFile()),
            language: this.project?.language ?? "java",
          });''', '''            file: () => (this.ctx.flushEditor?.(), this.currentFile()),
            language: this.project?.language ?? "java",
            dark: !0,
          });''')
p.rep('''      async init() {
        (this.host.style.setProperty("display", isChatRoute() ? "block" : "none"),
          (this.prefs = await Oa()),''', '''      // The workspace code font follows the chosen chat code font; System leaves the stylesheet default.
      applyCodeFont(e) {
        let t = normalizeLook(e).codeFont;
        t === "system" ? this.host.style.removeProperty("--mono") : this.host.style.setProperty("--mono", codeFontStack(e));
      }
      async init() {
        (this.host.style.setProperty("display", isChatRoute() ? "block" : "none"),
          this.applyCodeFont(await r0()),
          (this.prefs = await Oa()),''')
p.rep('''          chrome.storage.onChanged.addListener((t, n) => {
            n === "local" &&
              t.mistakes &&''', '''          chrome.storage.onChanged.addListener((t, n) => {
            n === "local" && t[An] && this.applyCodeFont(Qa(t[An].newValue));
            n === "local" &&
              t.mistakes &&''')

# ---- X3
p.rep('''"The local Java runner is not installed (or Chrome has not been restarted since installing it).",''',
      '''"The local Java runner is not installed (or your browser has not been restarted since installing it).",''')
p.rep('''"Restart Chrome to finish enabling the local Java runner.",''',
      '''"Restart your browser to finish enabling the local Java runner.",''')
p.rep('''"Click the extension icon in Chrome's toolbar and press ",''',
      '''"Click the extension icon in your browser's toolbar and press ",''')
p.rep('''m("li", {}, "Restart Chrome, then press Compile again."),''',
      '''m("li", {}, "Restart your browser, then press Compile again."),''')
p.save()
print('31_contrast_font_neutral applied')
