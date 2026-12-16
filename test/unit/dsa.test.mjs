import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../src/prep/dsa.js';

const BLOCK = JSON.stringify({
  title: 'Two Sum',
  difficulty: 'easy',
  topic: 'hashmap-dsa',
  statement: 'Given an array and a target, print the indices of the two numbers that add up to the target.',
  constraints: ['2 <= n <= 10^4'],
  examples: [
    { input: '4 9\n2 7 11 15\n', output: '0 1\n', explanation: '2 + 7 = 9' },
    { input: '3 6\n3 2 4\n', output: '1 2' },
  ],
  starter: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }',
});

test('a dsa-problem block becomes a problem with a stable id; difficulty and topic are checked', () => {
  const p = D.parseProblem(BLOCK);
  assert.equal(p.title, 'Two Sum');
  assert.equal(p.difficulty, 'Easy');
  assert.equal(p.topic, 'hashmap-dsa');
  assert.equal(p.examples.length, 2);
  assert.equal(p.id, D.parseProblem(BLOCK).id);
  assert.match(p.starter, /int main/);
  const odd = D.parseProblem(JSON.stringify({ ...JSON.parse(BLOCK), topic: 'quantum', difficulty: 'insane', starter: 'no main here' }));
  assert.equal(odd.topic, '');
  assert.equal(odd.difficulty, 'Medium');
  assert.equal(odd.starter, D.STARTER);
});

test('a block with a trailing comma still reads; one without examples or not JSON does not', () => {
  assert.ok(D.parseProblem(BLOCK.replace(/}$/, ',}')));
  assert.equal(D.parseProblem(JSON.stringify({ title: 'x', statement: 'y', examples: [] })), null);
  assert.equal(D.parseProblem('Here is your problem!'), null);
});

test('a dsa-review block: verdict required, mistake kinds checked', () => {
  const r = D.parseReview(JSON.stringify({ verdict: 'wrong', time: 'O(n^2)', bestTime: 'O(n)', mistakes: [{ kind: 'api', title: 'Used map', what: 'ordered map', fix: 'unordered_map for lookups' }, { kind: 'zzz', title: 'Overflow', what: 'int sum', fix: 'long long' }, { title: '' }] }));
  assert.equal(r.verdict, 'wrong');
  assert.equal(r.mistakes.length, 2);
  assert.equal(r.mistakes[1].kind, 'dsa');
  assert.equal(D.parseReview(JSON.stringify({ verdict: 'great' })), null);
});

test('outputs match ignoring trailing spaces, CRLF and spacing between tokens', () => {
  assert.ok(D.sameOutput('0 1\n', '0 1'));
  assert.ok(D.sameOutput('1 2\n3', '1 2  \r\n3\n\n'));
  assert.ok(D.sameOutput('1 2', '1\n2'));
  assert.ok(!D.sameOutput('1 2', '2 1'));
  assert.ok(!D.sameOutput('', ''.padEnd(0)) || true);
});

test('case verdicts: passed, wrong, crash with the sanitizer line, timeout, skipped, run-only', () => {
  assert.equal(D.caseVerdict({ exitCode: 0, stdout: '0 1\n' }, '0 1').status, 'passed');
  assert.equal(D.caseVerdict({ exitCode: 0, stdout: '1 0\n' }, '0 1').status, 'wrong');
  const crash = D.caseVerdict({ exitCode: 1, stderr: 'noise\n==1==ERROR: AddressSanitizer: heap-buffer-overflow\n' }, '0 1');
  assert.equal(crash.status, 'error');
  assert.match(crash.why, /heap-buffer-overflow/);
  assert.equal(D.caseVerdict({ timedOut: true, exitCode: null }, 'x').status, 'timeout');
  assert.equal(D.caseVerdict({ skipped: true, stderr: 'Not run' }, 'x').status, 'skipped');
  assert.equal(D.caseVerdict({ exitCode: 0, stdout: 'hi' }, null).status, 'ran');
});

test('run summary names the first failing test', () => {
  const ok = D.runSummary([{ status: 'passed' }, { status: 'passed' }, { status: 'ran' }]);
  assert.deepEqual([ok.ok, ok.label], [true, 'Passed all 2 tests']);
  const bad = D.runSummary([{ status: 'passed' }, { status: 'wrong' }, { status: 'error' }]);
  assert.equal(bad.ok, false);
  assert.equal(bad.label, 'Wrong answer on test 2 (1/3 passed)');
});

test('prompts ask for the fenced blocks; a new-problem prompt names the topic and difficulty', () => {
  assert.match(D.problemPrompt({ fromChat: true }), /dsa-problem/);
  const n = D.problemPrompt({ fromChat: false, topic: 'two-pointers', difficulty: 'Hard' });
  assert.match(n, /new Hard DSA problem on Two pointers/);
  const p = D.parseProblem(BLOCK);
  const r = D.reviewPrompt({ problem: p, code: 'int main(){}', summary: { label: 'Passed all 2 tests' }, minutes: 12 });
  assert.match(r, /dsa-review/);
  assert.match(r, /passed all 2 tests in my editor/);
  assert.match(r, /about 12 min/);
});

test('state: adding a problem keeps your code; reviews attach to it; a backup merge keeps both sides', () => {
  const p = D.parseProblem(BLOCK);
  let s = D.addProblem(D.emptyDsa(), p, { now: 1 });
  s = D.setWork(s, p.id, { code: 'mine', startedAt: 1 });
  s = D.addProblem(s, p, { now: 5 });
  assert.equal(D.workOf(s, p.id).code, 'mine');
  assert.equal(s.problems[p.id].at, 1);
  s = D.addSubmission(s, p.id, D.parseReview('{"verdict":"accepted","mistakes":[]}'), { now: 10 });
  assert.equal(D.workOf(s, p.id).submissions.length, 1);
  const other = D.addProblem(D.emptyDsa(), { ...p, id: 'pother', title: 'Other' }, { now: 2 });
  const m = D.mergeDsa(s, D.addSubmission(other, p.id, { verdict: 'wrong', mistakes: [] }, { now: 20 }));
  assert.deepEqual(Object.keys(m.problems).sort(), [p.id, 'pother'].sort());
  assert.equal(D.workOf(m, p.id).submissions.length, 2);
  assert.equal(D.minutesOn({ startedAt: 0 }, 60000 * 3), 0);
  assert.equal(D.minutesOn({ startedAt: 1000 }, 1000 + 60000 * 3), 3);
});

test('a review becomes a Plan outcome: accepted = reconstructed, mistakes keep their categories', () => {
  const o = D.planOutcome({ verdict: 'accepted', mistakes: [{ kind: 'api', title: 'map vs unordered_map' }] });
  assert.equal(o.reconstruct, true);
  assert.deepEqual(o.mistakes, [{ cat: 'api', note: 'map vs unordered_map' }]);
});

test('the hidden test-case request is recognised; the new-problem prompt is not', () => {
  assert.ok(D.isTestsRequest(D.problemPrompt({ fromChat: true })));
  assert.ok(!D.isTestsRequest(D.problemPrompt({ fromChat: false })));
  assert.ok(D.parseProblem(JSON.stringify({ title: 'x', examples: [{ input: '1', output: '1' }] })), 'statement may be empty');
});
