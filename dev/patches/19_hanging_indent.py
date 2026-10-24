# Soft-wrapped lines restarted at column 0 (hard to read). Hanging indent: continuation lines of a wrapped
# line start 4 characters past that line's own indentation. Only active while wrapping is on.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import Patch
p = Patch(os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js'))
p.rep('''  function As(i) {
    return P.theme({ ".cm-scroller": { fontSize: `${i}px` } });
  }''', '''  function As(i) {
    return P.theme({ ".cm-scroller": { fontSize: `${i}px` } });
  }
  // X = Decoration, te = ViewPlugin (CodeMirror, minified in this bundle).
  var xHang = te.fromClass(
      class {
        constructor(i) {
          ((this.cache = new Map()), (this.decorations = this.build(i)));
        }
        update(i) {
          (i.docChanged || i.viewportChanged) && (this.decorations = this.build(i.view));
        }
        build(i) {
          let e = [];
          for (let { from: t, to: n } of i.visibleRanges)
            for (let s = t; s <= n; ) {
              let r = i.state.doc.lineAt(s),
                o = /^[ \\t]*/.exec(r.text)[0].replace(/\\t/g, "    ").length + 4,
                a = this.cache.get(o);
              (a ||
                ((a = X.line({ attributes: { style: `padding-left: calc(${o}ch + 6px); text-indent: -${o}ch` } })),
                this.cache.set(o, a)),
                e.push(a.range(r.from)),
                (s = r.to + 1));
            }
          return X.set(e);
        }
      },
      { decorations: (i) => i.decorations },
    ),
    xWrap = [P.lineWrapping, xHang];''')
for old, new in [('xc.of(d.wrap ? P.lineWrapping : [])', 'xc.of(d.wrap ? xWrap : [])'),
                 ('xc.reconfigure(d.wrap ? P.lineWrapping : [])', 'xc.reconfigure(d.wrap ? xWrap : [])'),
                 ('xc.reconfigure(b ? P.lineWrapping : [])', 'xc.reconfigure(b ? xWrap : [])')]:
    p.rep(old, new)
# Alt+Shift+F toggled chat focus mode even while typing in the workspace editor, where it means Format.
p.rep('''          if (!(
            f.altKey &&
            f.shiftKey &&
            !f.ctrlKey &&
            !f.metaKey &&
            f.code === "KeyF"
          ))
            return;''', '''          if (
            !(
              f.altKey &&
              f.shiftKey &&
              !f.ctrlKey &&
              !f.metaKey &&
              f.code === "KeyF"
            ) ||
            f.composedPath().some((n) => n.id === "claude-java-ide-host")
          )
            return;''')
p.save()
print('19_hanging_indent applied')
