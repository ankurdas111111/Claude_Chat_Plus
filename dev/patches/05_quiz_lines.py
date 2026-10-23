# Answer cards: read questions and options line by line. claude.ai renders paragraphs with
# white-space: pre-wrap, so "A) …\nB) …" (or <br>-separated options) arrive in ONE <p>; 1.0.1 glued the
# lines together and missed every option after the first.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch

p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''  function hP(i) {
    let e = "";
    return (
      i.childNodes.forEach((t) => {
        (t.nodeType === Node.TEXT_NODE ||
          (t.nodeType === Node.ELEMENT_NODE &&
            !["UL", "OL", "PRE"].includes(t.tagName) &&
            !t.tagName.startsWith("CX-"))) &&
          (e += t.textContent);
      }),
      e.replace(/\\s+/g, " ").trim()
    );
  }''', '''  function hP(i) {
    let e = "",
      t = (n) => {
        n.childNodes.forEach((s) => {
          s.nodeType === Node.TEXT_NODE
            ? (e += s.nodeValue)
            : s.nodeType === Node.ELEMENT_NODE &&
              (s.tagName === "BR"
                ? (e += "\\n")
                : ["UL", "OL", "PRE"].includes(s.tagName) || s.tagName.startsWith("CX-") || t(s));
        });
      };
    return (
      t(i),
      e
        .split("\\n")
        .map((n) => n.replace(/\\s+/g, " ").trim())
        .filter(Boolean)
        .join("\\n")
    );
  }''')
# One entry per visible line; the element stays the anchor for placement and list nesting.
p.rep('''      t = e.map(hP),
      n = [],
      s = null;
    e.forEach((r, o) => {
      let a = t[o];''', '''      xe = e.flatMap((r) => hP(r).split("\\n").filter(Boolean).map((a) => ({ r, a }))),
      t = xe.map((x) => x.a),
      n = [],
      s = null;
    xe.forEach(({ r }, o) => {
      let a = t[o];''')
p.save()
print('05_quiz_lines applied')
