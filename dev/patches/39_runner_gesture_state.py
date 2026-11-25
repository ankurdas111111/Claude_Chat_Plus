# Follow-up to 36_runner_gesture.py (e2e, 26-Nov-2026): a run refused for lack of a real click came back as
# state "error", which ▶ Run and the workspace show as "Java runner not available" plus install steps. It now has
# its own state, "needs-gesture": the workspace chip reads "Not run" with the reason, and ▶ Run (runblock.js)
# says the same without setup instructions.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''      return {
        ok: !1,
        state: "error",
        error:
          "Running code needs your own click or key press. Press Run again.",
      };''', '''      return {
        ok: !1,
        state: "needs-gesture",
        error: ob("needs-gesture"),
      };''')
p.rep('''      "extension-reloaded": "The extension was updated. Refresh this page.",
    };''', '''      "extension-reloaded": "The extension was updated. Refresh this page.",
      "needs-gesture":
        "Not run: running code needs your own click or key press. Press Run again.",
    };''')
p.rep('''        state: "unavailable",
        label: tt.unavailable,''', '''        state: "unavailable",
        label: e.state === "needs-gesture" ? "Not run" : tt.unavailable,''')
p.save()
print('39_runner_gesture_state applied')
