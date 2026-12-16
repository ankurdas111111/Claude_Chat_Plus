import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageOf } from '../../src/tools/hide-collect.js';

test('a Collect marker names each stage of the newest request', () => {
  const base = { newest: true, hasReply: true, live: false, streaming: false, pending: false };
  assert.equal(stageOf({ ...base, hasReply: false, pending: true }), 'asked');
  assert.equal(stageOf({ ...base, live: true, streaming: true, pending: true }), 'writing');
  assert.equal(stageOf({ ...base, pending: true }), 'loading');
  assert.equal(stageOf(base), 'done');
});

test('older Collect requests always read collected', () => {
  assert.equal(stageOf({ newest: false, hasReply: true, live: false, streaming: true, pending: true }), 'done');
  // a request Claude never answered and nothing waits for: not shown as busy forever
  assert.equal(stageOf({ newest: true, hasReply: false, live: false, streaming: false, pending: false }), 'done');
});
