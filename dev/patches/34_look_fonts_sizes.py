# Look & feel round 2 (1.2.2): bigger text, bundled fonts, and the shared reading-font table.
# - Reading text may go 14-32 px (was 14-24) and code text 12-24 px (was 12-20): the clamps in `_k`.
# - `kd` (the reading font list) is now the READING_FONTS table from src/tools/look.js, the same object the
#   popup uses. Ids are unchanged (claude, sans, modern, verdana, hyperlegible, sitka, charter, georgia, serif)
#   so saved prefs keep working; `modern` and `hyperlegible` now start with the packaged "CCP Inter" /
#   "CCP Atkinson" families, and `literata` and `lexend` are new.
# - ensureFonts() (src/tools/fonts.js) registers only the selected reading font and code font from the
#   extension's own static/fonts/ files. Called after every reading-stylesheet apply (which also runs when
#   chatPrefs changes) and from the workspace code-font path.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.rep('import { lookCss, paletteDark, normalizeLook, codeFontStack } from "../tools/look.js";',
      'import { lookCss, paletteDark, normalizeLook, codeFontStack, READING_FONTS } from "../tools/look.js";\nimport { ensureFonts } from "../tools/fonts.js";')

p.rep(r'''    kd = {
      claude: { label: "Claude's own", stack: "" },
      sans: {
        label: "System sans (Segoe UI / SF Pro)",
        stack:
          'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      },
      modern: {
        label: "Modern sans (Inter / Aptos)",
        stack:
          'Inter, Aptos, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
      },
      verdana: {
        label: "Verdana (very legible)",
        stack: 'Verdana, "DejaVu Sans", Tahoma, Geneva, sans-serif',
      },
      hyperlegible: {
        label: "Atkinson Hyperlegible (if installed)",
        stack:
          '"Atkinson Hyperlegible Next", "Atkinson Hyperlegible", Verdana, Tahoma, sans-serif',
      },
      sitka: {
        label: "Sitka Text (Windows reading serif)",
        stack: '"Sitka Text", "Sitka Small", Charter, Georgia, Cambria, serif',
      },
      charter: {
        label: "Charter (book serif)",
        stack:
          'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif',
      },
      georgia: {
        label: "Georgia (classic screen serif)",
        stack: 'Georgia, "Sitka Text", Cambria, "Times New Roman", serif',
      },
      serif: {
        label: "Palatino / Iowan (elegant serif)",
        stack:
          '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
      },
    },
''', '    kd = READING_FONTS,\n')

p.rep('''      fontSize: [14, 24],
      lineWidth: [560, 1600],
      lineSpacing: [1.3, 2.2],
      codeFontSize: [12, 20],''', '''      fontSize: [14, 32],
      lineWidth: [560, 1600],
      lineSpacing: [1.3, 2.2],
      codeFontSize: [12, 24],''')

p.rep('''        (e.replaceSync(f0(t)),
          a(),''', '''        (e.replaceSync(f0(t)),
          ensureFonts(t),
          a(),''')

p.rep('''        let t = normalizeLook(e).codeFont;
        t === "system" ?''', '''        let t = normalizeLook(e).codeFont;
        ensureFonts({ codeFont: t });
        t === "system" ?''')
p.save()
print('34_look_fonts_sizes applied')
