# Exercise detection: Claude often ends a task with an "Expected:" usage snippet after the real starter.
# Prefer the block that is actually the starter (TODO / YOUR TASK / numbered steps), then one that
# declares a type, before falling back to the last block. (Seen live 24-Oct: picked `Ticket t = lot.park(...)`.)
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''      r = i.filter((o) => !s(o));
    return r.length ? r[r.length - 1] : i[i.length - 1];
  }''', '''      r = i.filter((o) => !s(o));
    if (!r.length) return i[i.length - 1];
    let l = r[r.length - 1].message,
      a = r.filter((o) => o.message === l),
      c = (o) => /\\bTODO\\b|YOUR TASK|your code here|\\/\\/\\s*\\d+\\.\\s|throw new UnsupportedOperationException/i.test(o.text);
    return a.findLast(c) ?? a.findLast((o) => Fo(o.text).length) ?? r[r.length - 1];
  }''')
p.save()
print('11_starter applied')
