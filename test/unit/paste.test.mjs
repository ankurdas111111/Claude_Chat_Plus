import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlToMarkdown, pasteToMarkdown } from '../../src/tools/paste.js';

// The same minimal fake DOM as markdown.test.mjs, plus a "parser" that returns a prepared tree (DOMParser is not in Node).
function el(tag, attrs = {}, ...kids) {
  return {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    childNodes: kids.map((k) => (typeof k === 'string' ? { nodeType: 3, textContent: k } : k)),
    getAttribute: (n) => attrs[n] ?? null,
    hasAttribute: (n) => n in attrs,
    classList: { contains: (c) => (attrs.class ?? '').split(/\s+/).includes(c), [Symbol.iterator]: function* () { yield* (attrs.class ?? '').split(/\s+/).filter(Boolean); } },
    dataset: {},
    get textContent() {
      return this.childNodes.map((c) => c.textContent).join('');
    },
    querySelectorAll(sel) {
      const tags = sel.split(',').map((s) => s.trim().toUpperCase());
      const out = [];
      const walk = (n) => n.childNodes.forEach((c) => c.nodeType === 1 && (tags.includes(c.tagName) && out.push(c), walk(c)));
      walk(this);
      return out;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] ?? null;
    },
  };
}

const reply = el('div', {}, el('h2', {}, 'Heap'), el('p', {}, 'A ', el('strong', {}, 'min-heap'), ' and ', el('em', {}, 'max'), '.'), el('ul', {}, el('li', {}, 'one'), el('li', {}, 'two')), el('pre', {}, el('code', { class: 'language-java' }, 'int x = 1;')));
const html = '<h2>Heap</h2><p>A <strong>min-heap</strong></p>';

test('a Claude reply pasted as HTML becomes Markdown: heading, bold, italic, list, fenced code', () => {
  const md = htmlToMarkdown(html, () => reply);
  assert.match(md, /^## Heap/);
  assert.match(md, /A \*\*min-heap\*\* and \*max\*\./);
  assert.match(md, /^- one\n- two/m);
  assert.match(md, /```java\nint x = 1;\n```/);
});

test('HTML with no structure (a styled span) and an empty result fall back to the plain text', () => {
  assert.equal(pasteToMarkdown({ html: '<span style="color:red">just text</span>', text: 'just text' }, () => assert.fail('not parsed')), 'just text');
  assert.equal(pasteToMarkdown({ html: '<p><b>x</b></p>', text: 'fallback' }, () => el('div')), 'fallback');
  assert.equal(pasteToMarkdown({ html: '<b>x</b>', text: 'fallback' }, () => { throw new Error('boom'); }), 'fallback');
  assert.equal(pasteToMarkdown({ text: '# keep **as is**' }), '# keep **as is**');
  assert.equal(pasteToMarkdown({}), '');
});

test('blocks and pictures get their own paragraph; inline text stays where it is', async () => {
  const { spaced, isBlockText } = await import('../../src/tools/paste.js');
  assert.equal(spaced('![a](ccp-img:i1)', 'text', ''), '\n\n![a](ccp-img:i1)\n\n');
  assert.equal(spaced('x', 'a\n', 'b'), '\nx\n\n');
  assert.equal(spaced('x', 'a\n\n', '\n\nb'), 'x');
  assert.equal(spaced('x', '', ''), 'x\n\n');
  assert.ok(isBlockText('## Heap') && isBlockText('a\nb') && isBlockText('![x](ccp-img:i)') && isBlockText('- item'));
  assert.ok(!isBlockText('just a **bold** word') && !isBlockText('3 - 4'));
});
