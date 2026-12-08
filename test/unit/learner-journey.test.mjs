import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nextDue, dueWords, dayStart } from '../../src/prep/drills.js';
import { previewText } from '../../src/tools/plan-view.js';

const DAY = 86400000;
const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('quick-reply prompts keep to one step and wait: none asks for a full solution, several questions or starter code', () => {
  const src = read('src/core/content.js');
  const block = src.slice(src.indexOf('wP = ['), src.indexOf('vP = `'));
  const prompts = [...block.matchAll(/prompt:\s*\n?\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  assert.equal(prompts.length, 6);
  for (const p of prompts) {
    assert.doesNotMatch(p, /complete|improved version|5 questions|starter code(?! and no)|full (answer|solution)/i, p);
    assert.match(p, /wait|reply|try|predict|check it/i, `${p} must hand the turn back`);
  }
});

test('the plan and drill views carry no inline style attribute (classes live in style.js)', () => {
  for (const f of ['plan-view', 'drills-view']) assert.doesNotMatch(read(`src/tools/${f}.js`), /\bstyle:\s*[`'"]/, f);
});

test('the record-form preview line: hints first, then what saving does', () => {
  assert.equal(previewText({ ok: false, reason: 'hints' }), 'Choose how many hints you used.');
  assert.match(previewText({ ok: false, reason: 'nothing' }), /^Tick what you showed/);
  assert.equal(previewText({ ok: true, label: 'Reproduce', interval: 4 }), 'Saves: Reproduce, back in 4 days.');
  assert.equal(previewText({ ok: true, label: 'Understand', interval: 1, relearn: true }), 'Saves: Relearn, Understand, back in 1 day.');
});

test('nextDue and dueWords: the next day any drill returns, in words', () => {
  const now = Date.UTC(2026, 11, 3, 10);
  const at = (d) => dayStart(now, d) + 3600000;
  const data = { state: { a: { dueAt: at(3) }, b: { dueAt: at(1) }, c: { dueAt: at(1) + 60000 }, d: { dueAt: now - DAY }, e: {} } };
  const n = nextDue(data, now);
  assert.deepEqual([n.at, n.count], [at(1), 2]);
  assert.equal(nextDue({ state: {} }, now), null);
  assert.equal(dueWords(at(1), now), 'tomorrow');
  assert.equal(dueWords(at(3), now), 'in 3 days');
  assert.equal(dueWords(now + 3600000, now), 'later today');
});
