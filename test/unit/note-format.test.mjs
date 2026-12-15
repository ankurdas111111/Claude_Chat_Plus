import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown, parseInline, imageIds, imageToken, runsText } from '../../src/prep/note-format.js';

test('inline: bold, italic, code, links and snake_case', () => {
  assert.deepEqual(parseInline('a **b** *c* `d` e'), [{ text: 'a ' }, { text: 'b', b: true }, { text: ' ' }, { text: 'c', i: true }, { text: ' ' }, { text: 'd', code: true }, { text: ' e' }]);
  assert.equal(runsText(parseInline('use snake_case_name and 2 * 3 * 4')), 'use snake_case_name and 2 * 3 * 4');
  assert.deepEqual(parseInline('[docs](https://x.dev/a)'), [{ text: 'docs', href: 'https://x.dev/a' }]);
  assert.equal(runsText(parseInline('[bad](javascript:alert(1))')), '[bad](javascript:alert(1))'.replace('\\', ''));
  assert.deepEqual(parseInline('***both***'), [{ text: 'both', b: true, i: true }]);
  assert.equal(runsText(parseInline('\\*not italic\\*')), '*not italic*');
});

test('inline: image tokens', () => {
  const t = imageToken('iabc12', 'My [shot]');
  assert.equal(t, '![My shot](ccp-img:iabc12)');
  assert.deepEqual(parseInline(`x ${t}`), [{ text: 'x ' }, { img: 'iabc12', alt: 'My shot' }]);
  assert.deepEqual(imageIds(`${t}\n${t}\n![a](ccp-img:i2)`), ['iabc12', 'i2']);
});

test('headings, paragraphs (line breaks kept), rules', () => {
  const b = parseMarkdown('# One\n\nline a\nline b\n\n---\n\n### Three ###');
  assert.deepEqual(b.map((x) => x.type), ['heading', 'para', 'hr', 'heading']);
  assert.equal(b[0].level, 1);
  assert.equal(runsText(b[1].runs), 'line a\nline b');
  assert.equal(b[3].level, 3);
  assert.equal(runsText(b[3].runs), 'Three');
});

test('lists: bullets, numbers with a start, nesting, tasks', () => {
  const [l] = parseMarkdown('- a\n  - b\n    - c\n- d\n');
  assert.deepEqual(l.items.map((i) => [i.depth, runsText(i.runs)]), [[0, 'a'], [1, 'b'], [2, 'c'], [0, 'd']]);
  const [n] = parseMarkdown('3. x\n4. y continued\n   more');
  assert.deepEqual(n.items.map((i) => [i.ordered, i.num]), [[true, 3], [true, 4]]);
  assert.equal(runsText(n.items[1].runs), 'y continued\nmore');
  assert.equal(runsText(parseMarkdown('- [x] done')[0].items[0].runs), '☑ done');
});

test('fenced code keeps its text, language and an unclosed fence runs to the end', () => {
  const [c] = parseMarkdown('```java\nclass A {\n\n  int x;\n}\n```');
  assert.deepEqual([c.type, c.lang, c.text], ['code', 'java', 'class A {\n\n  int x;\n}']);
  assert.equal(parseMarkdown('```\nopen')[0].text, 'open');
  assert.equal(parseMarkdown('~~~\n```\n~~~')[0].text, '```');
});

test('quotes can hold paragraphs and lists', () => {
  const [q] = parseMarkdown('> note\n>\n> - a\n> - b');
  assert.equal(q.type, 'quote');
  assert.deepEqual(q.blocks.map((x) => x.type), ['para', 'list']);
});

test('pipe tables: header, alignment, short rows, escaped pipes', () => {
  const [t] = parseMarkdown('| A | B |\n|:--|--:|\n| 1 | x \\| y |\n| 2 |');
  assert.equal(t.type, 'table');
  assert.deepEqual(t.align, ['left', 'right']);
  assert.equal(runsText(t.rows[0][1]), 'x | y');
  assert.equal(t.rows[1].length, 2);
  assert.equal(parseMarkdown('a | b\nplain').length, 1);
});

test('empty and odd input never throws', () => {
  assert.deepEqual(parseMarkdown(''), []);
  assert.deepEqual(parseMarkdown(null), []);
  assert.doesNotThrow(() => parseMarkdown('|\n|-|\n**\n`\n![](\n[a](b'));
});
