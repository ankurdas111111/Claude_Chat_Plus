// Mock-round scorecards stored from the chat (F4) and the HLD/Java split of lesson evidence (F3), with a fake page.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const db = {};
globalThis.chrome = {
  storage: {
    local: {
      async get(key) {
        return key in db ? { [key]: structuredClone(db[key]) } : {};
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) db[k] = structuredClone(v);
      },
    },
  },
};
globalThis.location = { pathname: '/chat/conv-9' };
let page = [];
// The page shows rendered markdown: no ** around the problem title.
const el = (role, text) => ({ innerText: role === 'user' ? text.replace(/\*\*/g, '') : text, parentElement: null, closest: () => null, querySelector: () => null, matches: (sel) => role === 'user' && sel.includes('user-message') && !sel.includes(',') });
globalThis.document = { querySelectorAll: () => page };
const { checkScorecard, chatIsHld } = await import('../../src/tools/learn.js');
const { hldPrompt, lldPrompt, HLD_PROBLEMS, LLD_PROBLEMS } = await import('../../src/prep/kit.js');

const hldScores = { requirements: 2, estimation: 1, api_data_model: 1, high_level_design: 2, deep_dive: 0, tradeoffs: 1, communication: 2 };
const reply = (extra = {}) => `Thanks, that was a good round.\n\n\`\`\`scorecard\n${JSON.stringify({ dimensions: hldScores, first_gap: 'No estimates', missed: ['hot keys'], ...extra })}\n\`\`\``;
const markerOf = (prompt) => prompt.split('\n')[0].replace(/\*\*/g, '').replace(/\.$/, '');
const startRound = (kind, p, conv) => {
  for (const k of Object.keys(db)) delete db[k];
  const prompt = kind === 'hld' ? hldPrompt(p) : lldPrompt(p);
  db.ccpRound = { kind, id: p.id, title: p.title, conv, startedAt: Date.now(), marker: markerOf(prompt) };
  return prompt;
};

test('a scorecard in the bound chat is stored once, marks the problem attempted, and gives a toast line', async () => {
  const prompt = startRound('hld', HLD_PROBLEMS[0], 'conv-9');
  page = [el('user', prompt), el('assistant', reply())];
  const els = [page[1]];
  const card = await checkScorecard(els);
  assert.equal(card.id, 'url-shortener');
  assert.match(card.line, /^Requirements 2 · Estimation 1 · API & data model 1/);
  assert.equal(card.first_gap, 'No estimates');
  const list = db.ccpRounds.hld['url-shortener'];
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].scores, hldScores);
  assert.deepEqual([list[0].conv, list[0].first_gap, list[0].missed], ['conv-9', 'No estimates', ['hot keys']]);
  assert.equal(db.ccpKit.hld['url-shortener'].status, 'attempted');
  assert.equal(await checkScorecard(els), null, 'the same message is not stored twice');
  assert.equal(db.ccpRounds.hld['url-shortener'].length, 1);
});

test('an existing status is kept; a second round appends', async () => {
  const prompt = startRound('hld', HLD_PROBLEMS[0], 'conv-9');
  db.ccpKit = { lld: {}, hld: { 'url-shortener': { status: 'done', at: 1 } } };
  page = [el('user', prompt), el('assistant', reply())];
  await checkScorecard([page[1]]);
  assert.equal(db.ccpKit.hld['url-shortener'].status, 'done');
  page = [el('user', prompt), el('assistant', reply({ first_gap: 'Different gap' })), el('user', 'again'), el('assistant', reply({ first_gap: 'Another message' }))];
  await checkScorecard([page[1], page[3]]);
  assert.equal(db.ccpRounds.hld['url-shortener'].length, 2);
});

test('garbled, absent or other-chat scorecards store nothing', async () => {
  const prompt = startRound('hld', HLD_PROBLEMS[0], 'conv-9');
  page = [el('user', prompt), el('assistant', 'Round over. The dimensions were fine. {"dimensions": {"requirements": 5}}')];
  assert.equal(await checkScorecard([page[1]]), null);
  assert.equal(db.ccpRounds, undefined);
  page = [el('user', prompt), el('assistant', reply())];
  db.ccpRound.conv = 'some-other-chat';
  assert.equal(await checkScorecard([page[1]]), null);
  assert.equal(db.ccpRounds, undefined);
  delete db.ccpRound;
  assert.equal(await checkScorecard([page[1]]), null, 'no round, no capture');
});

test('an LLD scorecard is rejected for an HLD round and accepted for an LLD round', async () => {
  const lld = { communication: 2, problem_solving: 1, technical_competency: 2, testing: 0, design_extensibility: 1 };
  const lldReply = `Feedback.\n\n\`\`\`scorecard\n${JSON.stringify({ dimensions: lld, first_gap: 'No tests', missed: [] })}\n\`\`\``;
  let prompt = startRound('hld', HLD_PROBLEMS[0], 'conv-9');
  page = [el('user', prompt), el('assistant', lldReply)];
  assert.equal(await checkScorecard([page[1]]), null);
  prompt = startRound('lld', LLD_PROBLEMS[0], 'conv-9');
  page = [el('user', prompt), el('assistant', lldReply)];
  const card = await checkScorecard([page[1]]);
  assert.equal(card.id, 'parking-lot');
  assert.deepEqual(db.ccpRounds.lld['parking-lot'][0].scores, lld);
});

test('a round started from /new (no conversation yet) is bound to the chat that carries its opening line', async () => {
  const prompt = startRound('lld', LLD_PROBLEMS[1], null);
  const lld = { communication: 1, problem_solving: 1, technical_competency: 1, testing: 1, design_extensibility: 1 };
  const r = `\`\`\`scorecard\n${JSON.stringify({ dimensions: lld })}\n\`\`\``;
  page = [el('user', 'unrelated chat'), el('assistant', r)];
  assert.equal(await checkScorecard([page[1]]), null, 'a chat without the round prompt is not bound');
  assert.equal(db.ccpRound.conv, null);
  page = [el('user', prompt), el('assistant', r)];
  const card = await checkScorecard([page[1]]);
  assert.ok(card);
  assert.equal(db.ccpRound.conv, 'conv-9');
});

test('chatIsHld: HLD round or quiz = true, LLD/Java = false, otherwise unknown', () => {
  page = [el('user', hldPrompt(HLD_PROBLEMS[2])), el('assistant', 'ok')];
  assert.equal(chatIsHld(), true);
  page = [el('user', lldPrompt(LLD_PROBLEMS[5])), el('assistant', 'ok')];
  assert.equal(chatIsHld(), false, 'a Rate Limiter LLD round is not system design');
  page = [el('user', 'Explain generics'), el('assistant', 'ok')];
  assert.equal(chatIsHld(), undefined);
});
