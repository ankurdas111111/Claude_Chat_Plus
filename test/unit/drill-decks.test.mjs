// Every code drill is proven with a real JDK: its reference answer passes its hidden check, and an empty
// answer does not. Skipped when no JDK is on PATH. Blank and choice drills are checked for shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ALL_DRILLS, DECKS, DSA_DRILLS, LLD_DRILLS, SPRING_DRILLS, SPRING_TYPED } from '../../src/prep/drill-decks.js';
import { buildCheck, missingIdiom, readCheck, blankCount, gradeBlanks, ERROR_DRILLS, OK_MARK } from '../../src/prep/drills.js';
import { CONCEPT_BY_ID } from '../../src/prep/concepts.js';

const run = promisify(execFile);
let jdk = true;
try {
  execFileSync('javac', ['-version'], { stdio: 'ignore' });
} catch {
  jdk = false;
}
const root = jdk ? fs.mkdtempSync(path.join(os.tmpdir(), 'ccp-drills-')) : null;

/** Compile and run one answer the way the native host does; returns a response shaped like the host's. */
async function check(drill, answer, tag) {
  const built = buildCheck(drill, answer);
  const dir = path.join(root, `${drill.id}-${tag}`);
  fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
  for (const f of built.files) fs.writeFileSync(path.join(dir, f.name), f.content);
  try {
    await run('javac', ['-encoding', 'UTF-8', '-d', path.join(dir, 'out'), ...built.files.map((f) => path.join(dir, f.name))]);
  } catch (e) {
    // javac prints the source line and a caret between the message and its "symbol:" / "location:" lines; the host's message has only the latter.
    const diagnostics = String(e.stderr).split(/^(?=[\w./-]+\.java:\d+: error:)/m).map((block) => {
      const m = block.match(/([\w.]+\.java):(\d+): error: (.*)/);
      return m && { file: m[1], line: Number(m[2]), kind: 'error', message: [m[3], ...block.split('\n').filter((l) => /^\s+(symbol|location):/.test(l))].join('\n') };
    }).filter(Boolean);
    return { built, res: { compile: { success: false, diagnostics } }, raw: String(e.stderr) };
  }
  const r = await run('java', ['-cp', path.join(dir, 'out'), built.mainClass], { timeout: 20000 }).catch((e) => ({ stdout: e.stdout ?? '', stderr: e.stderr ?? '', code: e.code }));
  return { built, res: { compile: { success: true, diagnostics: [] }, run: { stdout: r.stdout, stderr: r.stderr, exitCode: r.code ?? 0, timedOut: false } }, raw: `${r.stdout}${r.stderr}` };
}

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    for (let it = queue.shift(); it; it = queue.shift()) await fn(it);
  }));
}

for (const [name, drills] of [['DSA', DSA_DRILLS], ['LLD', LLD_DRILLS], ['Spring (typed)', SPRING_TYPED]]) {
  test(`${name} deck: every reference answer passes its check, and an empty answer does not`, { skip: !jdk, timeout: 600000 }, async () => {
    const problems = [];
    await pool(drills, 6, async (d) => {
      const good = await check(d, d.answer, 'ok');
      const verdict = readCheck(good.res, good.built, d.answer);
      if (!verdict.ok) problems.push(`${d.id}: reference answer rejected: ${verdict.lines.join(' | ')}\n${good.raw}`);
      if (missingIdiom(d, d.answer)) problems.push(`${d.id}: reference answer lacks its own required idiom (${missingIdiom(d, d.answer)})`);
      const empty = await check(d, d.scope === 'stmt' ? '// nothing typed' : '', 'empty');
      if (readCheck(empty.res, empty.built, '').ok) problems.push(`${d.id}: an empty answer passes`);
    });
    assert.deepEqual(problems, []);
  });
}

test('a wrong answer is reported in your own line numbers, and a failed check says why', { skip: !jdk, timeout: 120000 }, async () => {
  const d = DSA_DRILLS.find((x) => x.id === 'dsa-list-basic');
  const typo = 'List<Integer> list = new ArrayList<>();\nlist.add(4)\nlist.add(8);';
  const bad = await check(d, typo, 'typo');
  const v = readCheck(bad.res, bad.built, typo);
  assert.equal(v.kind, 'compile');
  assert.match(v.lines[0], /^line 2: ';' expected/);
  const wrong = 'List<Integer> list = new ArrayList<>();\nlist.add(4);';
  const failed = await check(d, wrong, 'wrong');
  const w = readCheck(failed.res, failed.built, wrong);
  assert.equal(w.kind, 'fail');
  assert.match(w.lines[0], /Not yet: list should be \[8, 15\]/);
  // a name the question asked for is missing: the error is in the check, not in your lines
  const renamed = await check(d, 'List<Integer> xs = new ArrayList<>();', 'renamed');
  assert.match(readCheck(renamed.res, renamed.built, 'List<Integer> xs = new ArrayList<>();').lines[0], /could not use your answer.*list/);
});

test('a type drill accepts `public` on every type, and reports errors on your lines', { skip: !jdk, timeout: 120000 }, async () => {
  const d = LLD_DRILLS.find((x) => x.id === 'lld-interface-impl');
  const all = d.answer.replace(/^class /gm, 'public class ');
  const ok = await check(d, all, 'public');
  assert.equal(readCheck(ok.res, ok.built, all).ok, true, ok.raw);
  const broken = d.answer.replace('double area();', 'double area()');
  const bad = await check(d, broken, 'broken');
  assert.match(readCheck(bad.res, bad.built, broken).lines[0], /^line 2: /);
});

test('decks: ids are unique, concepts exist, blanks and choices are well formed, error drills exist', () => {
  const ids = ALL_DRILLS.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(DSA_DRILLS.length >= 40 && LLD_DRILLS.length >= 30 && SPRING_DRILLS.length >= 24, `${DSA_DRILLS.length}/${LLD_DRILLS.length}/${SPRING_DRILLS.length}`);
  assert.deepEqual(DECKS.map((d) => d.id), ['dsa', 'lld', 'spring']);
  for (const d of ALL_DRILLS) {
    assert.ok(d.title && d.ask, d.id);
    for (const c of d.concepts) assert.ok(CONCEPT_BY_ID[c], `${d.id}: unknown concept ${c}`);
    if (d.kind === 'code') {
      assert.ok(['stmt', 'method', 'type'].includes(d.scope) && d.post && d.answer, d.id);
      assert.ok(!d.post.includes(OK_MARK), d.id);
      for (const [re] of d.must) assert.doesNotThrow(() => new RegExp(re), d.id);
    } else if (d.kind === 'blank') {
      assert.equal(blankCount(d), d.answers.length, `${d.id}: blanks and answers differ`);
      assert.ok(d.why, d.id);
      assert.equal(gradeBlanks(d, d.answers.map((a) => a[0])).ok, true, d.id);
      assert.equal(gradeBlanks(d, d.answers.map(() => 'nope')).ok, false, d.id);
    } else {
      assert.equal(d.kind, 'choice', d.id);
      assert.ok(d.options.length >= 3 && d.correct >= 0 && d.correct < d.options.length && d.why, d.id);
    }
  }
  for (const [, list] of ERROR_DRILLS) for (const id of list) assert.ok(ids.includes(id), `error table names an unknown drill: ${id}`);
});
