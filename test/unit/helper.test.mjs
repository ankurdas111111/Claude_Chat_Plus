import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helperMessage, HELPER_MARK, ASK_CHIPS, mdToHtml } from '../../src/prep/helper-message.js';

const code = 'int sum = 0;\nfor (int x : xs) sum += x;';

test('first message introduces the helper chat once; later ones do not', () => {
  const first = helperMessage({ first: true, title: 'Arrays lesson', file: 'Main.java', from: 3, to: 4, code, question: 'Why 0?' });
  assert.ok(first.startsWith(HELPER_MARK));
  assert.match(first, /code-helper chat for my lesson "Arrays lesson"/);
  const later = helperMessage({ first: false, title: 'Arrays lesson', file: 'Main.java', from: 3, to: 4, code, question: 'Why 0?' });
  assert.ok(later.startsWith(HELPER_MARK));
  assert.ok(!/code-helper chat for my lesson/.test(later));
});

test('code selection: file, line range, fenced java, question last', () => {
  const m = helperMessage({ first: false, file: 'Main.java', from: 3, to: 4, code, question: 'Is this O(n)?' });
  assert.match(m, /Main\.java, lines 3–4:\n```java\nint sum = 0;\nfor \(int x : xs\) sum \+= x;\n```/);
  assert.match(m, /Question: Is this O\(n\)\?$/);
});

test('output selection carries the output and the open file for context', () => {
  const m = helperMessage({ first: false, file: 'Main.java', output: 'Exception in thread "main" java.lang.NullPointerException', fileCode: 'class Main {}', question: '' });
  assert.match(m, /My program printed this:\n```\nException in thread/);
  assert.match(m, /The open file \(Main\.java\):\n```java\nclass Main \{\}\n```/);
  assert.match(m, /Question: Explain this/);
});

test('a compiler error carries the message, where it is, the lines around it, and the question', () => {
  const m = helperMessage({ first: false, lead: 'The compiler reported this', file: 'Dog.java', line: 6, problem: 'method does not override or implement a method from a supertype', code: '5    @Override\n6 >  public void speak() {}', question: 'Give me a hint.' });
  assert.match(m, /The compiler reported this \(Dog\.java, line 6\):\n```\nmethod does not override/);
  assert.match(m, /The code around it \(> marks the line\):\n```java\n5 {4}@Override\n6 > {2}public void speak\(\) \{\}\n```/);
  assert.match(m, /Question: Give me a hint\.$/);
  assert.ok(!/My program printed this/.test(m));
});

test('a failing test sends its output and the whole files', () => {
  const m = helperMessage({ first: false, lead: 'My test DogTest failed with this', file: 'DogTest.java', problem: 'AssertionError: FAILED: bark', files: [{ name: 'DogTest.java', content: 'class DogTest {}' }, { name: 'Dog.java', content: 'class Dog {}' }], question: 'Why?' });
  assert.match(m, /My test DogTest failed with this \(DogTest\.java\):\n```\nAssertionError/);
  assert.match(m, /DogTest\.java:\n```java\nclass DogTest \{\}\n```\n\nDog\.java:\n```java\nclass Dog \{\}\n```/);
});

test('a fence inside the code gets a longer fence', () => {
  const m = helperMessage({ first: false, file: 'A.java', from: 1, to: 1, code: 'String s = "```";', question: 'x' });
  assert.match(m, /````java\nString s = "```";\n````/);
});

test('chips are short and each has a question', () => {
  assert.ok(ASK_CHIPS.length >= 4);
  for (const c of ASK_CHIPS) assert.ok(c.label.length <= 14 && c.question.length > 10, c.label);
});

test('mdToHtml escapes HTML from the reply and renders the common markdown', () => {
  const html = mdToHtml('## Why\n\nUse **final** and `List<T>`.\n\n- one\n- two\n\n```java\nif (a < b) {}\n```\n\n<img src=x onerror=alert(1)>');
  assert.match(html, /<h4>Why<\/h4>/);
  assert.match(html, /<strong>final<\/strong>/);
  assert.match(html, /<code>List&lt;T&gt;<\/code>/);
  assert.match(html, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<pre data-lang="java"><code>if \(a &lt; b\) \{\}<\/code><\/pre>/);
  assert.ok(!/<img/.test(html), html);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('mdToHtml: numbered lists and an unfinished fence while streaming', () => {
  assert.match(mdToHtml('1. a\n2. b'), /<ol><li>a<\/li><li>b<\/li><\/ol>/);
  assert.match(mdToHtml('text\n\n```java\nint x'), /<pre data-lang="java"><code>int x<\/code><\/pre>/);
});

test('mdToHtml: code inside a numbered step is a code block (so a hint can fold it), and the numbering carries on', () => {
  const html = mdToHtml('1. Add this:\n   ```java\n   class A {\n       int x;\n\n   }\n   ```\n2. Run it.');
  assert.ok(html.includes('<ol><li>Add this:</li></ol><pre data-lang="java"><code>class A {\n    int x;\n\n}</code></pre><ol start="2"><li>Run it.</li></ol>'), html);
  assert.match(mdToHtml('~~~\nx\n~~~'), /<pre><code>x<\/code><\/pre>/);
});
