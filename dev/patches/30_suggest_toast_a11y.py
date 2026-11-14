# U4 (subset, thinktank audit 15-Nov): (a) the 'Claude posted a coding exercise ... [Not now]' banner came
# back after every reload because `dismissed` lived only in memory: dismissals are now kept per conversation
# in chrome.storage.local (ccpSuggestDismissed: ['<conversation>:<exercise hash>', ... newest 300]);
# (b) the workspace toast was role=alert (interrupting screen readers for routine messages): now
# role=status, aria-live=polite. (The one-line Collect toast is in 28_collect_backup.py.)
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))

p.rep('''          (this.prefs = await Oa()),
          this.applyGeometry(),
          await this.views.review.load(),''', '''          (this.prefs = await Oa()),
          (this.dismissed = new Set(((await Wb("ccpSuggestDismissed")) ?? []).filter((t) => typeof t == "string"))),
          this.applyGeometry(),
          await this.views.review.load(),''')

p.rep('''                (this.suggestKey && this.dismissed.add(this.suggestKey),
                  (this.suggest.hidden = !0));''', '''                (this.suggestKey &&
                  (this.dismissed.add(`${ji()}:${this.suggestKey}`), fa({ ccpSuggestDismissed: [...this.dismissed].slice(-300) })),
                  (this.suggest.hidden = !0));''')

p.rep('''((this.suggestKey = t), (this.suggest.hidden = this.dismissed.has(t)));''',
      '''((this.suggestKey = t), (this.suggest.hidden = this.dismissed.has(`${ji()}:${t}`)));''')

p.rep('''            id: "toast",
            role: "alert",
            hidden: !0,''', '''            id: "toast",
            role: "status",
            "aria-live": "polite",
            hidden: !0,''')
p.save()
print('30_suggest_toast_a11y applied')
