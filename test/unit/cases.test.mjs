import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareOutput, judgeCase, parseCases, summarize, casesReport } from '../../src/prep/cases.js';

test('trim mode ignores trailing spaces and final blank lines, not inner differences', () => {
  assert.equal(compareOutput('1 2 \n3\n\n', '1 2\n3').pass, true);
  assert.equal(compareOutput('1 2\r\n3\r\n', '1 2\n3\n').pass, true);
  const d = compareOutput('1 2\n4\n', '1 2\n3\n');
  assert.equal(d.pass, false);
  assert.equal(d.line, 2);
  assert.equal(d.got, '4');
  assert.equal(d.want, '3');
  assert.equal(compareOutput('1\n', '1\n2\n').want, '2');
});

test('tokens, unordered, float and exact modes', () => {
  assert.equal(compareOutput('1\n2   3', '1 2 3', 'tokens').pass, true);
  assert.equal(compareOutput('1 2', '1 2 3', 'tokens').pass, false);
  assert.equal(compareOutput('b\na\n', 'a\nb', 'unordered').pass, true);
  assert.equal(compareOutput('a\na\n', 'a\nb', 'unordered').pass, false);
  assert.equal(compareOutput('0.3333333', '0.33333333', 'float').pass, true);
  assert.equal(compareOutput('0.34', '0.33', 'float').pass, false);
  assert.equal(compareOutput('1000000.0000001', '1000000', 'float').pass, true);
  assert.equal(compareOutput('x ', 'x', 'exact').pass, false);
  assert.equal(compareOutput('x\r\n', 'x\n', 'exact').pass, true);
});

test('unordered mode counts repeated lines correctly in the note', () => {
  const d = compareOutput('a\n', 'a\na\nb\n', 'unordered');
  assert.equal(d.pass, false);
  assert.equal(d.note, '2 missing, 0 unexpected lines');
  assert.equal(d.want, 'a');
});

test('judgeCase verdicts', () => {
  assert.equal(judgeCase({ exitCode: 0, stdout: '6\n' }, '6').verdict, 'pass');
  assert.equal(judgeCase({ exitCode: 0, stdout: '7\n' }, '6').verdict, 'wa');
  assert.equal(judgeCase({ exitCode: null, timedOut: true }, '6').verdict, 'tle');
  const re = judgeCase({ exitCode: 1, stderr: '\nException in thread "main" java.lang.ArithmeticException: / by zero\n\tat Main.main(Main.java:5)' }, '6');
  assert.equal(re.verdict, 're');
  assert.match(re.detail, /ArithmeticException/);
  assert.equal(judgeCase({ exitCode: 0, stdout: 'x' }, '').verdict, 'ran');
  assert.equal(judgeCase({ skipped: true }, '1').verdict, 'skipped');
});

test('summarize counts only checked cases toward allPassed', () => {
  assert.deepEqual(summarize([{ verdict: 'pass' }, { verdict: 'pass' }]), { total: 2, passed: 2, checked: 2, allPassed: true });
  assert.equal(summarize([{ verdict: 'pass' }, { verdict: 'ran' }]).allPassed, false);
  assert.equal(summarize([]).allPassed, false);
});

test('parseCases: the ```cases format Claude is asked for', () => {
  const t = '```cases\n### input\n3\n1 2 3\n### output\n6\n### input\n0\n### output\n0\n```';
  assert.deepEqual(parseCases(t), [
    { input: '3\n1 2 3', expected: '6' },
    { input: '0', expected: '0' },
  ]);
});

test('parseCases: problem-statement samples with explanations and examples', () => {
  const t = `Example 1:
Input: 5
Output: 120
Explanation: 5! = 120

Example 2:
Input:
3
1 2 3
Output:
6

Constraints:
1 <= n <= 20`;
  assert.deepEqual(parseCases(t), [
    { input: '5', expected: '120' },
    { input: '3\n1 2 3', expected: '6' },
  ]);
});

test('parseCases: Sample Input N / bold headings; ignores prose that merely mentions input', () => {
  const t = `The input consists of one line.
Input format: n then n numbers.
**Sample Input 1**
2
4 5
**Sample Output 1**
9`;
  const got = parseCases(t);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0], { input: '2\n4 5', expected: '9' });
});

test('parseCases: output stops at the end of its code block or at following prose', () => {
  const md = `## Examples

Example 1:

\`\`\`
Input:
3
1 2 3
Output:
6
\`\`\`

Example 2:

\`\`\`
Input:
2
-5 10
Output:
5
\`\`\`

### Starter code

Here is the starter code:

\`\`\`java
public class Main {}
\`\`\``;
  assert.deepEqual(parseCases(md), [
    { input: '3\n1 2 3', expected: '6' },
    { input: '2\n-5 10', expected: '5' },
  ]);
  const plain = 'Input:\n4\nOutput:\n24\n\nWe multiply all numbers.\nInput:\n1\nOutput:\n1';
  assert.deepEqual(parseCases(plain), [
    { input: '4', expected: '24' },
    { input: '1', expected: '1' },
  ]);
});

test('casesReport lists failures with expected vs got', () => {
  const cases = [{ input: '1', expected: '1' }, { input: '2\n3', expected: '5' }];
  const judged = [judgeCase({ exitCode: 0, stdout: '1' }, '1'), judgeCase({ exitCode: 0, stdout: '6' }, '5')];
  const r = casesReport(cases, judged);
  assert.match(r, /1\/2 passed/);
  assert.match(r, /Case 2: Wrong answer/);
  assert.match(r, /expected: 5 \| got: 6/);
});
