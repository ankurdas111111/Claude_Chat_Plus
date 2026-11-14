import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScorecard, trendText, scoreLine, oldestFirst, DIMENSIONS } from '../../src/prep/scorecard.js';
import { lldPrompt, hldPrompt, LLD_PROBLEMS, HLD_PROBLEMS } from '../../src/prep/kit.js';

const hld = { requirements: 2, estimation: 1, api_data_model: 1, high_level_design: 2, deep_dive: 0, tradeoffs: 1, communication: 2 };
const lld = { communication: 2, problem_solving: 1, technical_competency: 2, testing: 0, design_extensibility: 1 };
const fence = (o) => `\`\`\`scorecard\n${JSON.stringify(o, null, 2)}\n\`\`\``;

test('parses a fenced scorecard surrounded by prose and infers the round type', () => {
  const text = `That was a solid round. You ran out of time on the deep dive.\n\n${fence({ dimensions: hld, first_gap: 'No QPS estimate before picking storage', missed: ['hot keys', 'idempotent retries'] })}\n\nGood luck next time!`;
  const c = parseScorecard(text);
  assert.equal(c.kind, 'hld');
  assert.deepEqual(c.scores, hld);
  assert.equal(c.first_gap, 'No QPS estimate before picking storage');
  assert.deepEqual(c.missed, ['hot keys', 'idempotent retries']);
  assert.equal(parseScorecard(fence({ dimensions: lld }), 'lld').kind, 'lld');
});

test('reads the rendered text of a code block (label line, no backticks)', () => {
  const rendered = `Feedback above.\n\nscorecard\nCopy\n${JSON.stringify({ dimensions: lld, first_gap: 'No tests', missed: [] })}`;
  assert.equal(parseScorecard(rendered).kind, 'lld');
  assert.equal(parseScorecard(rendered).first_gap, 'No tests');
});

test('the last scorecard wins; first_gap and missed are optional', () => {
  const text = `${fence({ dimensions: { ...lld, testing: 0 } })}\nLet me correct that.\n${fence({ dimensions: { ...lld, testing: 2 } })}`;
  assert.equal(parseScorecard(text).scores.testing, 2);
  const c = parseScorecard(fence({ dimensions: hld }));
  assert.equal(c.first_gap, '');
  assert.deepEqual(c.missed, []);
});

test('rejects garbled, missing, unknown, incomplete and out-of-scale blocks (nothing is clamped)', () => {
  assert.equal(parseScorecard('Great round, you scored well.'), null, 'no block');
  assert.equal(parseScorecard(''), null);
  assert.equal(parseScorecard(null), null);
  assert.equal(parseScorecard('```scorecard\n{"dimensions": {"requirements": 2,\n```'), null, 'cut off JSON');
  assert.equal(parseScorecard(fence({ dimensions: { ...hld, deep_dive: 3 } })), null, '3 is outside 0/1/2');
  assert.equal(parseScorecard(fence({ dimensions: { ...hld, deep_dive: -1 } })), null);
  assert.equal(parseScorecard(fence({ dimensions: { ...hld, deep_dive: 1.5 } })), null);
  assert.equal(parseScorecard(fence({ dimensions: { ...hld, deep_dive: '2' } })), null, 'strings are not scores');
  assert.equal(parseScorecard(fence({ dimensions: { ...hld, style: 2 } })), null, 'unknown dimension');
  const { deep_dive, ...missing } = hld;
  assert.equal(parseScorecard(fence({ dimensions: missing })), null, 'missing dimension');
  assert.equal(parseScorecard(fence({ dimensions: { ...hld, ...lld } })), null, 'mixed round types');
  assert.equal(parseScorecard(fence({ dimensions: hld, missed: 'not a list' })), null);
  assert.equal(parseScorecard(fence({ dimensions: hld, first_gap: 4 })), null);
  assert.equal(parseScorecard(fence({ dimensions: hld }), 'lld'), null, 'wrong round type for the bound round');
});

test('the placeholder template from the prompt is not a scorecard', () => {
  const echoed = '{"dimensions": {"requirements": 0|1|2, "estimation": 0|1|2}, "first_gap": "x"}';
  assert.equal(parseScorecard(echoed), null);
});

test('both round prompts ask for the fenced block with exactly their dimensions', () => {
  for (const [prompt, kind] of [[lldPrompt(LLD_PROBLEMS[0]), 'lld'], [hldPrompt(HLD_PROBLEMS[0]), 'hld']]) {
    assert.match(prompt, /language is `scorecard`/);
    assert.match(prompt, /first_gap/);
    for (const d of DIMENSIONS[kind]) assert.ok(prompt.includes(`"${d}"`), `${kind} prompt names ${d}`);
    for (const d of DIMENSIONS[kind === 'lld' ? 'hld' : 'lld'].filter((x) => !DIMENSIONS[kind].includes(x))) assert.ok(!prompt.includes(`"${d}"`), `${kind} prompt has no ${d}`);
  }
});

test('trendText: oldest to newest, needs two scored rounds', () => {
  const rounds = [
    { at: 300, scores: { ...hld, tradeoffs: 2 } },
    { at: 100, scores: { ...hld, tradeoffs: 0 } },
    { at: 200, scores: { ...hld, tradeoffs: 1 } },
  ];
  assert.equal(trendText(rounds, 'tradeoffs'), 'Trade-offs 0 → 1 → 2');
  assert.equal(trendText(rounds.slice(1), 'tradeoffs'), 'Trade-offs 0 → 1', 'two rounds: first → last');
  assert.equal(trendText(oldestFirst(rounds), 'tradeoffs', { sorted: true }), 'Trade-offs 0 → 1 → 2', 'pre-sorted rounds');
  assert.deepEqual(rounds.map((r) => r.at), [300, 100, 200], 'the caller\'s list is not reordered');
  const five = [0, 1, 2, 1, 2].map((v, i) => ({ at: i, scores: { tradeoffs: v } }));
  assert.equal(trendText(five, 'tradeoffs'), 'Trade-offs 1 → 2 → 1 → 2', 'the last four rounds at most');
  assert.equal(trendText([rounds[0]], 'tradeoffs'), null);
  assert.equal(trendText([], 'tradeoffs'), null);
  assert.equal(trendText(undefined, 'tradeoffs'), null);
  assert.equal(trendText(rounds, 'nonexistent'), null);
  assert.equal(trendText([{ at: 1, scores: { a: 1 } }, { at: 2, scores: {} }], 'a'), null, 'a round without the dimension is skipped');
});

test('scoreLine follows the round type order', () => {
  assert.equal(scoreLine(hld, 'hld'), 'Requirements 2 · Estimation 1 · API & data model 1 · High-level design 2 · Deep dive 0 · Trade-offs 1 · Communication 2');
});

test('a scorecard after Java code with more than 400 braces is still found (search runs from the end)', () => {
  const java = Array.from({ length: 250 }, (_, i) => `class C${i} { void m() { } }`).join('\n'); // 500 opening braces
  assert.equal((java.match(/\{/g) ?? []).length, 500);
  const text = `Here is a reference solution:\n\n\`\`\`java\n${java}\n\`\`\`\n\nFeedback above.\n\n${fence({ dimensions: hld, first_gap: 'No estimates' })}`;
  const c = parseScorecard(text, 'hld');
  assert.ok(c, 'found');
  assert.deepEqual(c.scores, hld);
  assert.equal(c.first_gap, 'No estimates');
  const two = `${fence({ dimensions: { ...hld, tradeoffs: 0 } })}\n${java}\n${fence({ dimensions: { ...hld, tradeoffs: 2 } })}`;
  assert.equal(parseScorecard(two).scores.tradeoffs, 2, 'the last valid block wins');
  assert.equal(parseScorecard(`${fence({ dimensions: { ...hld, tradeoffs: 2 } })}\n${java}\n{"dimensions": {"requirements": 5}}`).scores.tradeoffs, 2, 'an invalid later block falls back to the earlier valid one');
});
