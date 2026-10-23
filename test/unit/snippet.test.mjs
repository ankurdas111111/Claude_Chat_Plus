import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeJava, planRun, fileNameFor, mapDiagnostics } from '../../src/tools/snippet.js';

test('looksLikeJava: language class wins, else content', () => {
  assert.equal(looksLikeJava('x', 'java'), true);
  assert.equal(looksLikeJava('class A {}', 'python'), false);
  assert.equal(looksLikeJava('public class A {}', ''), true);
  assert.equal(looksLikeJava('System.out.println(1);', ''), true);
  assert.equal(looksLikeJava('ls -la', 'bash'), false);
  assert.equal(looksLikeJava('3\n1 2 3', ''), false);
});

test('planRun: full program, classes only, loose statements', () => {
  const prog = planRun('public class Hello {\n  public static void main(String[] a) { System.out.println("hi"); }\n}');
  assert.equal(prog.kind, 'program');
  assert.equal(prog.lineOffset, 0);
  assert.equal(fileNameFor(prog.source), 'Hello.java');

  assert.equal(planRun('interface Shape { double area(); }').kind, 'classes');

  const snip = planRun('List<Integer> xs = new ArrayList<>(List.of(3, 1, 2));\nCollections.sort(xs);\nSystem.out.println(xs);');
  assert.equal(snip.kind, 'snippet');
  assert.match(snip.source, /import java\.util\.\*;/);
  assert.match(snip.source, /public static void main\(String\[\] args\) throws Exception \{\nList<Integer> xs/);
  assert.equal(fileNameFor(snip.source), 'Main.java');
  // line 1 of the block sits right after the wrapper header
  assert.equal(snip.source.split('\n')[snip.lineOffset], 'List<Integer> xs = new ArrayList<>(List.of(3, 1, 2));');
});

test('planRun: imports in a snippet keep line numbers aligned', () => {
  const p = planRun('import java.util.Map;\nMap<String, Integer> m = new HashMap<>();\nint x = ;');
  const lines = p.source.split('\n');
  assert.equal(lines[p.lineOffset + 2], 'int x = ;'); // block line 3
  assert.ok(lines.includes('import java.util.Map;'));
});

test('planRun: top-level methods go into the class body', () => {
  const p = planRun('static int twice(int x) { return 2 * x; }\npublic static void main(String[] a) { System.out.println(twice(21)); }');
  assert.equal(p.kind, 'program');
  assert.ok(!/main\(String\[\] args\) throws Exception/.test(p.source));
});

test('planRun: several public types in one block compile as one file', () => {
  const p = planRun('public interface Shape { double area(); }\npublic class Circle implements Shape { public double area() { return 3; } }\npublic class Main { public static void main(String[] a) { System.out.println(new Circle().area()); } }');
  assert.equal((p.source.match(/^public /gm) ?? []).length, 0);
  assert.equal(p.source.split('\n').length, 4);
  assert.match(p.source, /public double area\(\)/); // member modifiers untouched
});

test('mapDiagnostics maps wrapper lines back to the block and hides header lines', () => {
  const d = mapDiagnostics([{ line: 12, message: 'x' }, { line: 2, message: 'y' }, { line: null, message: 'z' }], 10, 5);
  assert.deepEqual(d.map((x) => x.line), [2, null, null]);
  assert.deepEqual(mapDiagnostics([{ line: 4 }], 0, 5), [{ line: 4 }]);
});
