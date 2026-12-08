import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toMarkdown } from '../../src/tools/markdown.js';

// Minimal fake DOM: enough of Node/Element for markdown.js (it reads nodeType, tagName, childNodes,
// getAttribute, classList, dataset, textContent, querySelector(All) by tag name).
function el(tag, attrs = {}, ...kids) {
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    attrs,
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
  return node;
}

test('keeps prose, headings and code', () => {
  const md = toMarkdown(el('div', {}, el('h2', {}, 'Plan'), el('p', {}, 'Use a ', el('code', {}, 'Map'), '.')));
  assert.equal(md, '## Plan\n\nUse a `Map`.');
});

test('Cowork tool-use rows (role=button / summary / collapsible toggles) are not part of the answer', () => {
  const answer = el(
    'div',
    {},
    el('div', { role: 'button' }, el('span', {}, 'Loaded tools, ran a command, used a tool')),
    el('details', {}, el('summary', {}, 'Ran 6 commands, shared files'), el('pre', {}, 'ls -la')),
    el('div', { 'aria-expanded': 'false' }, 'Loaded a skill, loaded tools, and 2 more tools'),
    el('p', {}, 'Adding a check to the popup.'),
  );
  assert.equal(toMarkdown(answer), 'Adding a check to the popup.');
});

test('an expanded tool block marked as a tool row is skipped too', () => {
  const answer = el('div', {}, el('div', { 'data-testid': 'tool-use-block' }, el('pre', {}, 'npm test')), el('p', {}, 'Done.'));
  assert.equal(toMarkdown(answer), 'Done.');
});

test('a long collapsible section of real content is kept', () => {
  const long = 'x'.repeat(300);
  const answer = el('div', {}, el('div', { 'aria-expanded': 'true' }, el('p', {}, long)));
  assert.equal(toMarkdown(answer), long);
});

test('a code block inside a numbered step keeps its blank lines and its own indentation', () => {
  const code = 'class A {\n    int x;\n\n    void f() {}\n}';
  const md = toMarkdown(el('div', {}, el('ol', {}, el('li', {}, el('p', {}, 'Add this:'), el('pre', {}, el('code', { class: 'language-java' }, code))), el('li', {}, 'Run it.'))));
  assert.equal(md, `1. Add this:\n   \`\`\`java\n   class A {\n       int x;\n\n       void f() {}\n   }\n   \`\`\`\n2. Run it.`);
});

test('plain-chat content inside a clickable or collapsible wrapper is kept', () => {
  const a = el('div', {}, el('div', { 'aria-expanded': 'true' }, el('pre', {}, el('code', { class: 'language-java' }, 'int x = 1;'))), el('p', {}, 'Done.'));
  assert.match(toMarkdown(a), /```java\nint x = 1;\n```/);
  const b = el('div', {}, el('div', { role: 'button' }, el('p', {}, 'Use a HashMap here.')));
  assert.match(toMarkdown(b), /HashMap/);
});
