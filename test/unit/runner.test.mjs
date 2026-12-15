// Talks to the real JavaRunnerHost over the native-messaging wire format.
// Skipped when no JDK is on PATH.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const hostSrc = path.resolve('native-host/JavaRunnerHost.java');
let classes = null;
try {
  execFileSync('javac', ['-version'], { stdio: 'ignore' });
  classes = fs.mkdtempSync(path.join(os.tmpdir(), 'ccp-host-'));
} catch {}

before(() => {
  if (classes) execFileSync('javac', ['-encoding', 'UTF-8', '-d', classes, hostSrc]);
});

function call(request) {
  return new Promise((resolve, reject) => {
    const p = spawn('java', ['-cp', classes, 'JavaRunnerHost']);
    const chunks = [];
    p.stdout.on('data', (c) => chunks.push(c));
    p.on('error', reject);
    p.on('close', () => {
      const buf = Buffer.concat(chunks);
      const len = buf.readUInt32LE(0);
      resolve(JSON.parse(buf.subarray(4, 4 + len).toString('utf8')));
    });
    const body = Buffer.from(JSON.stringify(request), 'utf8');
    const head = Buffer.alloc(4);
    head.writeUInt32LE(body.length);
    p.stdin.end(Buffer.concat([head, body]));
  });
}

const SUM = {
  name: 'Main.java',
  content: `import java.util.*;
public class Main {
  public static void main(String[] a) {
    Scanner s = new Scanner(System.in);
    int n = s.nextInt(); long t = 0;
    for (int i = 0; i < n; i++) t += s.nextInt();
    if (t < 0) throw new IllegalStateException("negative");
    System.out.println(t);
  }
}
`,
};

test('ping lists supported actions', { skip: !classes }, async () => {
  const r = await call({ action: 'ping' });
  assert.equal(r.ok, true);
  assert.ok(r.actions.includes('cases'));
});

test('cases: compiles once and runs every input', { skip: !classes }, async () => {
  const r = await call({
    action: 'cases',
    files: [SUM],
    cases: [{ stdin: '3\n1 2 3\n' }, { stdin: '2\n-5 1\n' }, { stdin: '0\n' }],
  });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.compile.success, true);
  assert.equal(r.cases.length, 3);
  assert.equal(r.cases[0].stdout.trim(), '6');
  assert.equal(r.cases[0].exitCode, 0);
  assert.match(r.cases[1].stderr, /IllegalStateException: negative/);
  assert.notEqual(r.cases[1].exitCode, 0);
  assert.equal(r.cases[2].stdout.trim(), '0');
});

test('cases: compile error stops before running', { skip: !classes }, async () => {
  const r = await call({ action: 'cases', files: [{ name: 'Main.java', content: 'public class Main { int x = ; }' }], cases: [{ stdin: '' }] });
  assert.equal(r.compile.success, false);
  assert.equal(r.cases, undefined);
});

test('cases: rejects more than 50 cases', { skip: !classes }, async () => {
  const r = await call({ action: 'cases', files: [SUM], cases: Array.from({ length: 51 }, () => ({ stdin: '0' })) });
  assert.equal(r.ok, false);
  assert.match(r.error, /max 50/);
});

test('run still works with the shared execute()', { skip: !classes }, async () => {
  const r = await call({ action: 'run', files: [SUM], stdin: '2\n4 5\n' });
  assert.equal(r.run.stdout.trim(), '9');
});

const SPIN = { name: 'Main.java', content: 'public class Main { public static void main(String[] a) { while (true) { } } }' };

test('a program that never reads a large input still times out (input is written off the main thread)', { skip: !classes }, async () => {
  const started = Date.now();
  const r = await call({ action: 'run', files: [SPIN], stdin: 'x'.repeat(512 * 1024), timeoutMs: 1000 });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.run.timedOut, true);
  assert.ok(Date.now() - started < 15000, `took ${Date.now() - started} ms`);
});

test('class names that the java launcher would read as options are refused', { skip: !classes }, async () => {
  for (const mainClass of ['-XX:+PrintFlagsFinal', '@args', '-agentpath:/tmp/x.dylib', 'a..b']) {
    const r = await call({ action: 'run', files: [SUM], mainClass, stdin: '0' });
    assert.equal(r.ok, false, mainClass);
    assert.match(r.error, /Invalid main class name/);
  }
  const t = await call({ action: 'test', files: [SUM], tests: ['-version'] });
  assert.equal(t.ok, false);
  assert.match(t.error, /Invalid test class name/);
  assert.equal((await call({ action: 'run', files: [SUM], mainClass: 'Main', stdin: '1\n7\n' })).run.stdout.trim(), '7');
});

test('one reply stays under the 1 MB native-messaging limit: big outputs are trimmed, then cases are skipped', { skip: !classes }, async () => {
  const LOUD = { name: 'Main.java', content: 'public class Main { public static void main(String[] a) { String s = "é".repeat(4000); for (int i = 0; i < 40; i++) { System.out.println(s); System.err.println(s); } } }' };
  const r = await call({ action: 'cases', files: [LOUD], cases: Array.from({ length: 50 }, () => ({ stdin: '' })) });
  assert.equal(r.ok, true, r.error);
  const size = Buffer.byteLength(JSON.stringify(r), 'utf8');
  assert.ok(size < 1024 * 1024, `reply is ${size} bytes`);
  assert.equal(r.cases.length, 50);
  assert.ok(r.cases.some((c) => c.skipped && /limits a reply to 1 MB/.test(c.stderr)), 'later cases are skipped with a reason');
  assert.equal(r.cases[0].exitCode, 0, 'the first cases still ran');
});

// ---- C++ (skipped when the machine has no C++ compiler) ----
let cxx = false;
try {
  execFileSync('c++', ['--version'], { stdio: 'ignore' });
  cxx = true;
} catch {}
const noCpp = !classes || !cxx;

const SOLUTION = {
  name: 'Solution.cpp',
  content: `#include <bits/stdc++.h>
using namespace std;
class Solution {
public:
  int sum(const vector<int>& v) { long long t = 0; for (int x : v) t += x; return (int)t; }
};
`,
};
const DRIVER = {
  name: 'main.cpp',
  content: `#include "Solution.cpp"
int main() { int n; cin >> n; vector<int> v(n); for (auto& x : v) cin >> x; cout << Solution().sum(v) << "\\n"; }
`,
};

test('cpp: ping reports the compiler and both languages', { skip: noCpp }, async () => {
  const r = await call({ action: 'ping' });
  assert.deepEqual(r.languages, ['java', 'cpp']);
  assert.ok(r.cxx, 'a compiler path');
  assert.ok(r.cxxVersion);
});

test('cpp: cases compile the entry once (bits/stdc++.h works everywhere) and run every input', { skip: noCpp }, async () => {
  const r = await call({ action: 'cases', language: 'cpp', files: [SOLUTION, DRIVER], entry: ['main.cpp'], cases: [{ stdin: '3\n1 2 3\n' }, { stdin: '0\n' }] });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.compile.success, true, r.compile.output);
  assert.deepEqual(r.cases.map((c) => c.stdout.trim()), ['6', '0']);
  assert.equal(r.cases[0].exitCode, 0);
});

test('cpp: compile errors point at the user file and line', { skip: noCpp }, async () => {
  const bad = { name: 'Solution.cpp', content: '#include <vector>\nclass Solution {\npublic:\n  int f() { return y; }\n};\n' };
  const r = await call({ action: 'compile', language: 'cpp', files: [bad, DRIVER], entry: ['main.cpp'] });
  assert.equal(r.compile.success, false);
  const e = r.compile.diagnostics.find((d) => d.kind === 'error');
  assert.equal(e.file, 'Solution.cpp');
  assert.equal(e.line, 4);
  assert.match(e.message, /undeclared identifier|not declared/);
  assert.ok(!r.compile.output.includes('ccp-cpp-'), 'temporary paths are stripped');
});

test('cpp: out-of-range access is caught by the sanitizer; a crash gives the signal', { skip: noCpp }, async () => {
  const oob = { name: 'main.cpp', content: '#include <vector>\n#include <cstdio>\nint main(){ std::vector<int> v(3); int i = 3; std::printf("%d\\n", v[i]); }\n' };
  const r = await call({ action: 'run', language: 'cpp', files: [oob] });
  assert.equal(r.ok, true, r.error);
  if (r.compile.sanitized) assert.match(r.run.stderr, /AddressSanitizer: (heap|container)-buffer-overflow/);
  assert.notEqual(r.run.exitCode, 0);
});

test('cpp: an endless loop times out', { skip: noCpp }, async () => {
  const spin = { name: 'main.cpp', content: 'int main(){ volatile int x = 0; while (true) { x = x + 1; } }\n' };
  const r = await call({ action: 'run', language: 'cpp', files: [spin], timeoutMs: 1000 });
  assert.equal(r.run.timedOut, true);
});

test('cpp: file names that a compiler would read as options, paths and unknown entries are refused', { skip: noCpp }, async () => {
  for (const name of ['-o.cpp', '../x.cpp', 'a/b.cpp', 'x.txt', '@args.cpp']) {
    const r = await call({ action: 'compile', language: 'cpp', files: [{ name, content: 'int main(){}' }] });
    assert.equal(r.ok, false, name);
    assert.match(r.error, /Invalid C\+\+ file name/);
  }
  const e = await call({ action: 'compile', language: 'cpp', files: [DRIVER, SOLUTION], entry: ['Solution.h'] });
  assert.match(e.error, /Entry file not found/);
  const t = await call({ action: 'test', language: 'cpp', files: [DRIVER] });
  assert.equal(t.ok, false);
  const s = await call({ action: 'compile', language: 'cpp', files: [DRIVER, SOLUTION], std: 'c++17 -fplugin=x' });
  assert.match(s.error, /Unsupported C\+\+ standard/);
});
