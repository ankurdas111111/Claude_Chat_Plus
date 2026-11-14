import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptsDelivery, mayAdopt } from '../../src/prep/helper-rules.js';
import { routeOf } from '../../src/tools/route.js';

const LESSON = '11111111-aaaa-bbbb-cccc-000000000001';
const HELPER = '22222222-aaaa-bbbb-cccc-000000000002';
const OTHER = '33333333-aaaa-bbbb-cccc-000000000003';

test('before the helper chat has an address, only a /new page takes a question', () => {
  const link = { tabId: 7 };
  assert.equal(acceptsDelivery(routeOf('/new'), link, LESSON), true);
  assert.equal(acceptsDelivery(routeOf(`/chat/${LESSON}`), link, LESSON), false);
  assert.equal(acceptsDelivery(routeOf(`/chat/${OTHER}`), link, LESSON), false);
  assert.equal(acceptsDelivery(routeOf('/project/abc'), link, LESSON), false);
  assert.equal(acceptsDelivery(routeOf('/recents'), link, LESSON), false);
  assert.equal(acceptsDelivery(routeOf('/new'), {}, LESSON), true);
});

test('once known, only the helper chat itself takes a question', () => {
  const link = { helperConv: HELPER, tabId: 7 };
  assert.equal(acceptsDelivery(routeOf(`/chat/${HELPER}`), link, LESSON), true);
  assert.equal(acceptsDelivery(routeOf('/new'), link, LESSON), false);
  assert.equal(acceptsDelivery(routeOf(`/chat/${LESSON}`), link, LESSON), false);
  assert.equal(acceptsDelivery(routeOf(`/chat/${OTHER}`), link, LESSON), false);
  assert.equal(acceptsDelivery(routeOf('/cowork/abc'), { helperConv: 'cowork-abc' }, LESSON), true);
});

test('a lesson chat recorded as its own helper (older versions) never takes a question', () => {
  assert.equal(acceptsDelivery(routeOf(`/chat/${LESSON}`), { helperConv: LESSON }, LESSON), false);
});

test('the address is adopted only from the tab that was just handed the first question', () => {
  const link = { tabId: 7, awaitingTab: 7 };
  const ctx = { tabId: 7, taken: [LESSON] };
  assert.equal(mayAdopt({ conv: HELPER }, link, ctx), true);
  // no address
  assert.equal(mayAdopt({ conv: null }, link, ctx), false);
  assert.equal(mayAdopt({}, link, ctx), false);
  // another tab, or nothing awaiting
  assert.equal(mayAdopt({ conv: HELPER }, link, { ...ctx, tabId: 8 }), false);
  assert.equal(mayAdopt({ conv: HELPER }, { tabId: 7 }, ctx), false);
  assert.equal(mayAdopt({ conv: HELPER }, link, { ...ctx, tabId: undefined }), false);
  // already has a helper chat: never re-pointed
  assert.equal(mayAdopt({ conv: OTHER }, { ...link, helperConv: HELPER }, ctx), false);
  assert.equal(mayAdopt({ conv: HELPER }, undefined, ctx), false);
});

test('the lesson chat, or any chat already in use, is never adopted', () => {
  const link = { tabId: 7, awaitingTab: 7 };
  // The lesson's own key is always in `taken` (its link is stored under it, see adopt in src/background/helper.js).
  assert.equal(mayAdopt({ conv: LESSON }, link, { tabId: 7, taken: [LESSON] }), false);
  assert.equal(mayAdopt({ conv: OTHER }, link, { tabId: 7, taken: [LESSON, OTHER] }), false);
});
