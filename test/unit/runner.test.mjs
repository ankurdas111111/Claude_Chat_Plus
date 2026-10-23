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
