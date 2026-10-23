# Exact-match patch helper: every anchor must occur exactly `count` times.
import sys
class Patch:
    def __init__(self, path):
        self.path = path; self.s = open(path).read()
    def rep(self, old, new, count=1):
        n = self.s.count(old)
        if n != count:
            sys.exit(f"anchor found {n}x (want {count}) in {self.path}:\n{old[:300]}")
        self.s = self.s.replace(old, new)
    def before(self, anchor, text, count=1): self.rep(anchor, text + anchor, count)
    def after(self, anchor, text, count=1): self.rep(anchor, anchor + text, count)
    def save(self): open(self.path, 'w').write(self.s)
