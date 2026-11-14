import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LLD_PROBLEMS, HLD_PROBLEMS, PATTERNS, HLD_PHASES, capacity, capacityText, bytes, rate, lldPrompt, hldPrompt } from '../../src/prep/kit.js';
import { splitTypes } from '../../src/prep/collect.js';

test('problem banks: unique ids, prompts name the problem', () => {
  for (const list of [LLD_PROBLEMS, HLD_PROBLEMS, PATTERNS]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.match(lldPrompt(LLD_PROBLEMS[0]), /\*\*Parking Lot\*\*/);
  assert.match(hldPrompt(HLD_PROBLEMS[0]), /system design round: \*\*URL Shortener/);
  assert.equal(HLD_PHASES.reduce((s, p) => s + p.min, 0), 45);
});

test('every design-pattern skeleton is real Java with at least one type', () => {
  for (const p of PATTERNS) assert.ok(splitTypes(p.java).length >= 1, p.id);
});

test('capacity: URL shortener style numbers', () => {
  const r = capacity({ dau: 100e6, writesPerUser: 1, readsPerWrite: 100, payloadBytes: 500, retentionYears: 5, peakFactor: 3, replication: 3 });
  assert.equal(Math.round(r.writeQps), 1157);
  assert.equal(Math.round(r.readQps), 115741);
  assert.equal(bytes(r.storagePerDay), '50 GB');
  assert.equal(bytes(r.storageTotal), '274 TB');
  assert.equal(rate(r.peakReadQps), '347.2k/s');
  assert.match(capacityText({ dau: 100e6, writesPerUser: 1, readsPerWrite: 100, payloadBytes: 500, retentionYears: 5, peakFactor: 3, replication: 3 }, r), /Writes: 1\.2k\/s avg, 3\.5k\/s peak/);
});

test('formatting helpers', () => {
  assert.equal(bytes(999), '999 B');
  assert.equal(bytes(1500), '1.5 KB');
  assert.equal(rate(0.5), '0.5/s');
  assert.equal(rate(2_500_000), '2.5M/s');
});

test('round prompts carry the marker the learning layer uses to spot a system design chat', async () => {
  const { HLD_CONTEXT_RE } = await import('../../src/prep/concepts.js');
  assert.ok(HLD_CONTEXT_RE.test(hldPrompt(HLD_PROBLEMS[0])));
  assert.ok(!HLD_CONTEXT_RE.test(lldPrompt(LLD_PROBLEMS[0])));
  const { LLD_CONTEXT_RE } = await import('../../src/prep/concepts.js');
  assert.ok(LLD_CONTEXT_RE.test(lldPrompt(LLD_PROBLEMS[0])) && !LLD_CONTEXT_RE.test(hldPrompt(HLD_PROBLEMS[0])));
  assert.match(hldPrompt(HLD_PROBLEMS[0]).split('\n')[0], /^Act as my interviewer/, 'first line is what a round is bound by');
});
